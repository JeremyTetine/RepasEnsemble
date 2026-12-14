-- Align the survey cycle to Thursday 14:00 Europe/Paris and add one
-- idempotency record per family, period, and reminder recipient.
-- This migration does not rewrite, delete, or copy existing response data.

begin;

do $$
declare
  missing text;
  incompatible text;
begin
  select string_agg(required.column_name, ', ')
  into missing
  from (
    values
      ('families', 'id'),
      ('families', 'name'),
      ('family_members', 'id'),
      ('family_members', 'family_id'),
      ('family_members', 'name'),
      ('family_members', 'auth_user_id'),
      ('meal_responses', 'week_start'),
      ('meal_responses', 'day_index'),
      ('meal_responses', 'meal_id'),
      ('meal_responses', 'member_id'),
      ('meal_responses', 'family_id'),
      ('weekly_menus', 'week_start'),
      ('weekly_menus', 'day_index'),
      ('weekly_menus', 'family_id'),
      ('weekly_meal_recipes', 'week_start'),
      ('weekly_meal_recipes', 'day_index'),
      ('push_tokens', 'family_id'),
      ('push_tokens', 'member_id'),
      ('push_tokens', 'token'),
      ('push_tokens', 'active')
  ) as required(table_name, column_name)
  where not exists (
    select 1
    from information_schema.columns column_info
    where column_info.table_schema = 'public'
      and column_info.table_name = required.table_name
      and column_info.column_name = required.column_name
  );

  if missing is not null then
    raise exception 'Survey-cycle migration prerequisites missing: %', missing;
  end if;

  select string_agg(
    format('%s.%s expected %s, found %s', expected.table_name, expected.column_name, expected.data_type, actual.data_type),
    ', '
  )
  into incompatible
  from (
    values
      ('families', 'id', 'uuid'),
      ('families', 'name', 'text'),
      ('family_members', 'id', 'text'),
      ('family_members', 'family_id', 'uuid'),
      ('family_members', 'auth_user_id', 'uuid'),
      ('meal_responses', 'week_start', 'date'),
      ('weekly_menus', 'week_start', 'date'),
      ('weekly_meal_recipes', 'week_start', 'date'),
      ('weekly_meal_recipes', 'day_index', 'smallint'),
      ('push_tokens', 'family_id', 'uuid'),
      ('push_tokens', 'member_id', 'text'),
      ('push_tokens', 'token', 'text'),
      ('push_tokens', 'active', 'boolean')
  ) as expected(table_name, column_name, data_type)
  join information_schema.columns actual
    on actual.table_schema = 'public'
    and actual.table_name = expected.table_name
    and actual.column_name = expected.column_name
  where actual.data_type <> expected.data_type;

  if incompatible is not null then
    raise exception 'Survey-cycle migration has incompatible column types: %', incompatible;
  end if;
end;
$$;

create or replace function public.current_survey_week_start(p_now timestamptz default now())
returns date
language plpgsql
stable
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
declare
  paris_now timestamp without time zone;
  period_start date;
  paris_weekday integer;
begin
  paris_now := p_now at time zone 'Europe/Paris';
  paris_weekday := extract(isodow from paris_now)::integer;
  period_start :=
    paris_now::date - mod(paris_weekday - 4 + 7, 7);

  if paris_weekday = 4 and paris_now::time < time '14:00' then
    period_start := period_start - 7;
  end if;

  return period_start;
end;
$$;

revoke all on function public.current_survey_week_start(timestamptz)
  from public, anon;
grant execute on function public.current_survey_week_start(timestamptz)
  to authenticated, service_role;

do $$
declare
  old_constraint record;
begin
  for old_constraint in
    select conrelid::regclass as relation_name, conname
    from pg_constraint
    where conrelid in (
      'public.meal_responses'::regclass,
      'public.weekly_menus'::regclass,
      'public.weekly_meal_recipes'::regclass
    )
      and contype = 'c'
      and pg_get_constraintdef(oid) ~* 'day_index.*(<= *6|< *7|between *0 *and *6)'
  loop
    execute format(
      'alter table %s drop constraint %I',
      old_constraint.relation_name,
      old_constraint.conname
    );
  end loop;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.meal_responses'::regclass
      and conname = 'meal_responses_survey_cycle_day_index_check'
  ) then
    alter table public.meal_responses
      add constraint meal_responses_survey_cycle_day_index_check
      check (day_index between 0 and 7) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.weekly_menus'::regclass
      and conname = 'weekly_menus_survey_cycle_day_index_check'
  ) then
    alter table public.weekly_menus
      add constraint weekly_menus_survey_cycle_day_index_check
      check (day_index between 0 and 7) not valid;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.weekly_meal_recipes'::regclass
      and conname = 'weekly_meal_recipes_survey_cycle_day_index_check'
  ) then
    alter table public.weekly_meal_recipes
      add constraint weekly_meal_recipes_survey_cycle_day_index_check
      check (day_index between 0 and 7) not valid;
  end if;
end;
$$;

create or replace function public.block_closed_meal_response()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
declare
  response_week date;
  response_meal text;
  response_day integer;
  closing_at timestamptz;
begin
  if tg_op = 'DELETE' then
    response_week := old.week_start;
    response_meal := old.meal_id;
    response_day := old.day_index;
  else
    response_week := new.week_start;
    response_meal := new.meal_id;
    response_day := new.day_index;
  end if;

  if extract(isodow from response_week) <> 4 then
    raise exception 'week_start must be a Thursday';
  end if;

  if response_week <> public.current_survey_week_start(now()) then
    raise exception 'responses are only available for the current survey period';
  end if;

  if tg_op = 'UPDATE'
    and old.week_start <> public.current_survey_week_start(now()) then
    raise exception 'historical responses cannot be modified';
  end if;

  closing_at :=
    ((response_week + 7)::timestamp + interval '14 hours')
    at time zone 'Europe/Paris';
  if now() >= closing_at then
    raise exception 'responses closed';
  end if;

  if response_meal = 'breakfast' then
    raise exception 'breakfast is no longer part of the survey';
  end if;

  if tg_op <> 'DELETE' and (
    response_day not between 0 and 7
    or (response_day = 0 and response_meal <> 'dinner')
    or (response_day between 1 and 6 and response_meal not in ('lunch', 'dinner'))
    or (response_day = 7 and response_meal <> 'lunch')
  ) then
    raise exception 'meal is not a valid survey slot';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create or replace function public.block_closed_weekly_menu()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
declare
  menu_week date;
  menu_day integer;
  closing_at timestamptz;
begin
  if tg_op = 'DELETE' then
    menu_week := old.week_start;
    menu_day := old.day_index;
  else
    menu_week := new.week_start;
    menu_day := new.day_index;
  end if;

  if extract(isodow from menu_week) <> 4 then
    raise exception 'week_start must be a Thursday';
  end if;

  if menu_week <> public.current_survey_week_start(now()) then
    raise exception 'menus are only available for the current survey period';
  end if;

  if tg_op = 'UPDATE'
    and old.week_start <> public.current_survey_week_start(now()) then
    raise exception 'historical menus cannot be modified';
  end if;

  closing_at :=
    ((menu_week + 7)::timestamp + interval '14 hours')
    at time zone 'Europe/Paris';
  if now() >= closing_at then
    raise exception 'menu period closed';
  end if;

  if menu_day not between 0 and 7 then
    raise exception 'day_index must be between 0 and 7';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists meal_responses_close_trigger on public.meal_responses;
create trigger meal_responses_close_trigger
  before insert or update or delete on public.meal_responses
  for each row execute function public.block_closed_meal_response();

drop trigger if exists weekly_menus_close_trigger on public.weekly_menus;
create trigger weekly_menus_close_trigger
  before insert or update or delete on public.weekly_menus
  for each row execute function public.block_closed_weekly_menu();

drop trigger if exists weekly_meal_recipes_close_trigger on public.weekly_meal_recipes;
create trigger weekly_meal_recipes_close_trigger
  before insert or update or delete on public.weekly_meal_recipes
  for each row execute function public.block_closed_weekly_menu();

revoke all on function public.block_closed_meal_response()
  from public, anon, authenticated;
revoke all on function public.block_closed_weekly_menu()
  from public, anon, authenticated;

create table if not exists public.weekly_reminder_deliveries (
  family_id uuid not null references public.families(id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 4),
  member_id text not null references public.family_members(id) on delete cascade,
  claimed_at timestamptz not null default now(),
  email_sent_at timestamptz,
  push_sent_at timestamptz,
  error text,
  primary key (family_id, week_start, member_id)
);

do $$
declare
  missing text;
begin
  select string_agg(required.column_name, ', ')
  into missing
  from (
    values
      ('family_id'),
      ('week_start'),
      ('member_id'),
      ('claimed_at'),
      ('email_sent_at'),
      ('push_sent_at'),
      ('error')
  ) as required(column_name)
  where not exists (
    select 1
    from information_schema.columns column_info
    where column_info.table_schema = 'public'
      and column_info.table_name = 'weekly_reminder_deliveries'
      and column_info.column_name = required.column_name
  );

  if missing is not null then
    raise exception 'Reminder delivery table is missing columns: %', missing;
  end if;

  if not exists (
    select 1
    from pg_index
    where indrelid = 'public.weekly_reminder_deliveries'::regclass
      and indisunique
      and pg_get_indexdef(indexrelid) like '%(family_id, week_start, member_id)%'
  ) then
    create unique index weekly_reminder_deliveries_idempotency_idx
      on public.weekly_reminder_deliveries(family_id, week_start, member_id);
  end if;
end;
$$;

alter table public.weekly_reminder_deliveries enable row level security;
revoke all on table public.weekly_reminder_deliveries
  from public, anon, authenticated;
revoke all privileges (
  family_id,
  week_start,
  member_id,
  claimed_at,
  email_sent_at,
  push_sent_at,
  error
) on table public.weekly_reminder_deliveries
  from public, anon, authenticated;
grant select, insert, update on table public.weekly_reminder_deliveries
  to service_role;

commit;

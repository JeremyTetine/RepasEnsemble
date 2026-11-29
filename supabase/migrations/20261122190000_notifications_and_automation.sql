create table if not exists public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  member_id text not null references public.family_members(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  token text not null,
  platform text not null,
  active boolean not null default true,
  updated_at timestamptz not null default timezone('utc', now()),
  unique(member_id, token)
);

create index if not exists push_tokens_family_active_idx
  on public.push_tokens(family_id, active);

alter table public.push_tokens enable row level security;

drop policy if exists "members manage own push tokens" on public.push_tokens;
create policy "members manage own push tokens"
on public.push_tokens
for all
to authenticated
using (
  exists (
    select 1
    from public.family_members fm
    where fm.id = member_id
      and fm.family_id = family_id
      and fm.auth_user_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.family_members fm
    where fm.id = member_id
      and fm.family_id = family_id
      and fm.auth_user_id = auth.uid()
  )
);

create table if not exists public.weekly_jobs (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  week_start date not null,
  status text not null default 'pending'
    check (status in ('pending', 'closed', 'summary_ready', 'sent', 'failed')),
  closed_at timestamptz,
  summary_sent_at timestamptz,
  error text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique(family_id, week_start)
);

create table if not exists public.weekly_summaries (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  week_start date not null,
  content jsonb not null,
  sent_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  unique(family_id, week_start)
);

alter table public.weekly_jobs enable row level security;
alter table public.weekly_summaries enable row level security;

drop policy if exists "family reads weekly jobs" on public.weekly_jobs;
create policy "family reads weekly jobs"
on public.weekly_jobs
for select
to authenticated
using (public.is_family_member(family_id));

drop policy if exists "family reads weekly summaries" on public.weekly_summaries;
create policy "family reads weekly summaries"
on public.weekly_summaries
for select
to authenticated
using (public.is_family_member(family_id));

create or replace function public.block_closed_meal_response()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  closure timestamptz;
  response_week date;
begin
  if tg_op = 'DELETE' then
    response_week := old.week_start;
  else
    response_week := new.week_start;
  end if;

  closure := ((response_week::timestamp + interval '4 days 21 hours')
              at time zone 'Europe/Paris');

  if now() >= closure then
    raise exception 'responses closed';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

drop trigger if exists meal_responses_close_trigger on public.meal_responses;
create trigger meal_responses_close_trigger
before insert or update or delete
on public.meal_responses
for each row execute function public.block_closed_meal_response();

create or replace function public.block_closed_weekly_menu()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  closure timestamptz;
  response_week date;
begin
  response_week := coalesce(new.week_start, old.week_start);
  closure := ((response_week::timestamp + interval '4 days 21 hours')
              at time zone 'Europe/Paris');

  if now() >= closure then
    raise exception 'menu period closed';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

drop trigger if exists weekly_menus_close_trigger on public.weekly_menus;
create trigger weekly_menus_close_trigger
before insert or update or delete
on public.weekly_menus
for each row execute function public.block_closed_weekly_menu();

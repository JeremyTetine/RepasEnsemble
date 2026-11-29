create table public.family_events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  title text not null check (btrim(title) <> ''),
  description text,
  event_date date not null,
  start_time time not null,
  end_time time,
  location text,
  participant_member_ids text[] not null default '{}',
  category text not null default 'family'
    check (category in ('family', 'school', 'activity', 'appointment', 'other')),
  reminder_minutes integer
    check (reminder_minutes is null or reminder_minutes between 1 and 10080),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time is null or end_time > start_time)
);

create index family_events_family_date_start_idx
  on public.family_events(family_id, event_date, start_time);

alter table public.family_events replica identity full;

alter table public.family_events enable row level security;

revoke all on public.family_events from public, anon, authenticated;
grant select, insert, update, delete on public.family_events to authenticated;

drop policy if exists "family members read calendar events"
  on public.family_events;
create policy "family members read calendar events"
on public.family_events
for select
to authenticated
using (public.is_family_member(family_id));

drop policy if exists "family members create calendar events"
  on public.family_events;
create policy "family members create calendar events"
on public.family_events
for insert
to authenticated
with check (
  public.is_family_member(family_id)
  and created_by = auth.uid()
);

drop policy if exists "owners and admins update calendar events"
  on public.family_events;
create policy "owners and admins update calendar events"
on public.family_events
for update
to authenticated
using (
  public.is_family_member(family_id)
  and (
    created_by = auth.uid()
    or public.is_family_admin(family_id)
  )
)
with check (
  public.is_family_member(family_id)
  and (
    created_by = auth.uid()
    or public.is_family_admin(family_id)
  )
);

drop policy if exists "owners and admins delete calendar events"
  on public.family_events;
create policy "owners and admins delete calendar events"
on public.family_events
for delete
to authenticated
using (
  public.is_family_member(family_id)
  and (
    created_by = auth.uid()
    or public.is_family_admin(family_id)
  )
);

create or replace function public.validate_family_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_distinct_participants integer;
begin
  if tg_op = 'UPDATE' and new.family_id <> old.family_id then
    raise exception 'event family cannot be changed';
  end if;

  if cardinality(new.participant_member_ids) < 1 then
    raise exception 'at least one event participant is required';
  end if;

  select count(distinct participant_id)
  into v_distinct_participants
  from unnest(new.participant_member_ids) as participants(participant_id);

  if cardinality(new.participant_member_ids) <> v_distinct_participants then
    raise exception 'event participants must be unique';
  end if;

  if exists (
    select 1
    from unnest(new.participant_member_ids) as participants(member_id)
    where not exists (
      select 1
      from public.family_members fm
      where fm.id = participants.member_id
        and fm.family_id = new.family_id
    )
  ) then
    raise exception 'event participants must belong to the same family';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists family_events_validate_trigger
  on public.family_events;
create trigger family_events_validate_trigger
before insert or update on public.family_events
for each row execute function public.validate_family_event();

revoke all on function public.validate_family_event() from public, anon, authenticated;

do $$
begin
  if exists (
    select 1
    from pg_publication
    where pubname = 'supabase_realtime'
  ) then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'family_events'
    ) then
      execute 'alter publication supabase_realtime add table public.family_events';
    end if;
  else
    raise notice 'supabase_realtime publication is unavailable; calendar updates will use refreshes only';
  end if;
end;
$$;

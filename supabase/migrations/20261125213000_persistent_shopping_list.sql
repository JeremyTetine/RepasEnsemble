create table if not exists public.weekly_shopping_items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  week_start date not null,
  source_key text not null,
  name text not null check (length(btrim(name)) > 0),
  quantity numeric not null default 0 check (quantity >= 0),
  unit text not null default '',
  checked boolean not null default false,
  is_manual boolean not null default false,
  is_removed boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (family_id, week_start, source_key)
);

create index if not exists weekly_shopping_items_family_week_idx
  on public.weekly_shopping_items(family_id, week_start);

alter table public.weekly_shopping_items enable row level security;

revoke all on public.weekly_shopping_items from public, anon, authenticated;
grant select, insert, update on public.weekly_shopping_items to authenticated;

drop policy if exists "family members manage weekly shopping items"
  on public.weekly_shopping_items;
create policy "family members manage weekly shopping items"
on public.weekly_shopping_items
for all
to authenticated
using (public.is_family_member(family_id))
with check (public.is_family_member(family_id));

do $$
begin
  if exists (
    select 1
    from pg_publication
    where pubname = 'supabase_realtime'
  ) and not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'weekly_shopping_items'
  ) then
    alter publication supabase_realtime
      add table public.weekly_shopping_items;
  end if;
end;
$$;

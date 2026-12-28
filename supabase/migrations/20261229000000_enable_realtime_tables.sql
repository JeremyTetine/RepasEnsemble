-- Active Supabase Realtime (postgres_changes) sur les tables écoutées
-- par l'application : planning (réponses + menus), calendrier et
-- famille. Idempotent : n'ajoute que les tables absentes de la
-- publication et n'écrit aucune donnée.
do $$
declare
  v_table text;
begin
  if not exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) then
    raise notice 'supabase_realtime publication unavailable; realtime updates will use refreshes only';
    return;
  end if;

  foreach v_table in array array[
    'meal_responses',
    'weekly_menus',
    'family_events',
    'family_members',
    'weekly_shopping_items'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = v_table
    ) then
      execute format(
        'alter publication supabase_realtime add table public.%I',
        v_table
      );
    end if;
  end loop;
end $$;

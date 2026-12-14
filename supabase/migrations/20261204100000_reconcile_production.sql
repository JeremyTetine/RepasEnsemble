-- =====================================================================
-- Migration de réconciliation — Repas Ensemble (2026-12-04)
-- Projet : rjcspcpjeoimnmpkmgbf (production, PostgreSQL 17)
--
-- Contexte : l'historique schema_migrations est vide et la base ne contient
-- que les 4 tables fondatrices (families, family_members, meal_responses,
-- weekly_menus) + les 3 fonctions is_*. Cette migration condense le contenu
-- des 12 migrations locales (20261122180000 → 20261203170000) en une seule
-- exécution idempotente, appliquable à la main (Dashboard SQL Editor) sans
-- passer par `supabase db push`.
--
-- Garanties :
--   * aucun DROP TABLE / aucun truncate / aucune modification de données
--   * les 2 familles et 2 membres existants ne sont pas mis à jour/supprimés
--   * les helpers is_family_* sont remplacés et une policy SELECT propre est
--     ajoutée sur family_members ; les grants des 4 tables fondatrices restent
--     inchangés
--   * les objets métier sont créés de façon ré-exécutable pour le schéma
--     attendu ; IF NOT EXISTS ne valide pas à lui seul un objet préexistant
-- =====================================================================
-- ---------------------------------------------------------------------
-- Étape 0 — Contrôles préalables (garde-fou)
-- Ces colonnes doivent exister sur les tables fondatrices. La migration
-- s'arrête net si le schéma réel ne correspond pas aux hypothèses.
-- ---------------------------------------------------------------------
do $$ begin if not exists (
  select 1
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'families'
    and column_name = 'owner_user_id'
) then raise exception 'Prerequisite missing: public.families.owner_user_id';
end if;
end $$;
do $$
declare missing text;
begin -- family_members doit avoir id / family_id / name / role / auth_user_id
select coalesce(string_agg(col, ', '), '') into missing
from unnest(
    array ['id', 'family_id', 'name', 'role', 'auth_user_id']
  ) as c(col)
where not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'family_members'
      and column_name = c.col
  );
if missing <> '' then raise exception 'Prerequisite missing on public.family_members: %',
missing;
end if;
-- meal_responses doit avoir week_start / day_index / meal_id / status / guests
select coalesce(string_agg(col, ', '), '') into missing
from unnest(
    array ['family_id', 'member_id', 'week_start', 'day_index', 'meal_id', 'status', 'guests']
  ) as c(col)
where not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'meal_responses'
      and column_name = c.col
  );
if missing <> '' then raise exception 'Prerequisite missing on public.meal_responses: %',
missing;
end if;
-- weekly_menus doit avoir week_start / day_index / meal_id / dish
select coalesce(string_agg(col, ', '), '') into missing
from unnest(
    array ['family_id', 'week_start', 'day_index', 'meal_id', 'dish']
  ) as c(col)
where not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'weekly_menus'
      and column_name = c.col
  );
if missing <> '' then raise exception 'Prerequisite missing on public.weekly_menus: %',
missing;
end if;
end $$;
-- ---------------------------------------------------------------------
-- Étape 1 — Extensions nécessaires
-- ---------------------------------------------------------------------
-- Extensions pg_net / pg_cron : reportées à l'étape de configuration du cron
-- (supabase/cron/weekly_summary.sql). Elles ne sont pas nécessaires au schéma
-- lui-même et élargiraient inutilement le périmètre de cette migration.
-- pgcrypto : inutile, gen_random_uuid() est natif depuis PostgreSQL 13.
-- ---------------------------------------------------------------------
-- Étape 2 — Tables métier (jamais destructif)
-- ---------------------------------------------------------------------
-- 20261122180000 ------------------------------------------------------
create table if not exists public.food_preferences (
  family_id uuid not null references public.families(id) on delete cascade,
  member_id text not null references public.family_members(id) on delete cascade,
  preferences text [] not null default '{}',
  allergies text [] not null default '{}',
  dislikes text [] not null default '{}',
  restrictions text [] not null default '{}',
  notes text,
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (family_id, member_id)
);
create table if not exists public.family_invitations (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  token text not null unique,
  invited_email text,
  created_by uuid not null,
  created_at timestamptz not null default timezone('utc', now()),
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz,
  used_by uuid
);
create index if not exists family_invitations_family_id_idx on public.family_invitations(family_id);
-- 20261122190000 ------------------------------------------------------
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
create index if not exists push_tokens_family_active_idx on public.push_tokens(family_id, active);
create table if not exists public.weekly_jobs (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  week_start date not null,
  status text not null default 'pending' check (
    status in (
      'pending',
      'closed',
      'summary_ready',
      'sent',
      'failed'
    )
  ),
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
-- 20261124195200 : colonnes de retry (idempotent) --------------------
alter table public.weekly_jobs
add column if not exists attempt_count integer not null default 0,
  add column if not exists next_attempt_at timestamptz,
  add column if not exists locked_at timestamptz,
  add column if not exists push_attempted_at timestamptz,
  add column if not exists push_sent_at timestamptz,
  add column if not exists push_error text;
create index if not exists weekly_jobs_retry_idx on public.weekly_jobs(next_attempt_at)
where summary_sent_at is null;
-- 20261124195200 : livres de recettes --------------------------------
create table if not exists public.family_recipes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  base_servings integer not null check (base_servings > 0),
  notes text,
  verified boolean not null default false,
  created_by uuid references auth.users(id) on delete
  set null,
    created_at timestamptz not null default timezone('utc', now()),
    updated_at timestamptz not null default timezone('utc', now()),
    unique (family_id, id)
);
create unique index if not exists family_recipes_name_idx on public.family_recipes(family_id, lower(btrim(name)));
create table if not exists public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  recipe_id uuid not null,
  name text not null check (btrim(name) <> ''),
  quantity numeric not null check (quantity > 0),
  unit text not null check (btrim(unit) <> ''),
  position integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  foreign key (family_id, recipe_id) references public.family_recipes(family_id, id) on delete cascade
);
create index if not exists recipe_ingredients_family_recipe_idx on public.recipe_ingredients(family_id, recipe_id, position);
create table if not exists public.weekly_meal_recipes (
  family_id uuid not null references public.families(id) on delete cascade,
  week_start date not null,
  day_index smallint not null check (
    day_index between 0 and 6
  ),
  meal_id text not null check (meal_id in ('breakfast', 'lunch', 'dinner')),
  recipe_id uuid not null,
  updated_at timestamptz not null default timezone('utc', now()),
  primary key (family_id, week_start, day_index, meal_id),
  foreign key (family_id, recipe_id) references public.family_recipes(family_id, id) on delete restrict
);
-- 20261124230000 : colonnes du livre de cuisine ----------------------
alter table public.family_recipes
add column if not exists description text,
  add column if not exists photo_url text,
  add column if not exists category text not null default 'other',
  add column if not exists prep_minutes integer,
  add column if not exists cook_minutes integer,
  add column if not exists steps text,
  add column if not exists source text;
-- Les 4 contraintes ci-dessous ne doivent être ajoutées qu'une fois.
-- L'idempotence est gérée par une recherche dans pg_constraint.
do $$ begin if not exists (
  select 1
  from pg_constraint
  where conname = 'family_recipes_category_check'
    and conrelid = 'public.family_recipes'::regclass
) then
alter table public.family_recipes
add constraint family_recipes_category_check check (
    category in (
      'starter',
      'main',
      'dessert',
      'breakfast',
      'side',
      'other'
    )
  );
end if;
if not exists (
  select 1
  from pg_constraint
  where conname = 'family_recipes_photo_url_check'
    and conrelid = 'public.family_recipes'::regclass
) then
alter table public.family_recipes
add constraint family_recipes_photo_url_check check (
    photo_url is null
    or photo_url ~* '^https://[^[:space:]]+$'
  );
end if;
if not exists (
  select 1
  from pg_constraint
  where conname = 'family_recipes_prep_minutes_check'
    and conrelid = 'public.family_recipes'::regclass
) then
alter table public.family_recipes
add constraint family_recipes_prep_minutes_check check (
    prep_minutes is null
    or prep_minutes >= 0
  );
end if;
if not exists (
  select 1
  from pg_constraint
  where conname = 'family_recipes_cook_minutes_check'
    and conrelid = 'public.family_recipes'::regclass
) then
alter table public.family_recipes
add constraint family_recipes_cook_minutes_check check (
    cook_minutes is null
    or cook_minutes >= 0
  );
end if;
end $$;
-- 20261124214000 : contrainte meal_id -------------------------------
-- Idempotent : on supprime d'abord la contrainte si elle existe (par exemple
-- une version à 2 repas posée par un run partiel), puis on la recrée à
-- l'état final (breakfast / lunch / dinner).
alter table public.weekly_meal_recipes
  drop constraint if exists weekly_meal_recipes_meal_id_check;

alter table public.weekly_meal_recipes
  add constraint weekly_meal_recipes_meal_id_check
  check (meal_id in ('breakfast', 'lunch', 'dinner'));
-- 20261124214500 : agenda familial ----------------------------------
create table if not exists public.family_events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  created_by uuid references auth.users(id) on delete
  set null,
    title text not null check (btrim(title) <> ''),
    description text,
    event_date date not null,
    start_time time not null,
    end_time time,
    location text,
    participant_member_ids text [] not null default '{}',
    category text not null default 'family' check (
      category in (
        'family',
        'school',
        'activity',
        'appointment',
        'other'
      )
    ),
    reminder_minutes integer check (
      reminder_minutes is null
      or reminder_minutes between 1 and 10080
    ),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (
      end_time is null
      or end_time > start_time
    )
);
create index if not exists family_events_family_date_start_idx on public.family_events(family_id, event_date, start_time);
alter table public.family_events replica identity full;
-- 20261125213000 : liste de courses persistante ---------------------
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
create index if not exists weekly_shopping_items_family_week_idx on public.weekly_shopping_items(family_id, week_start);
-- 20261124190000 : colonne meal_wish --------------------------------
alter table public.meal_responses
add column if not exists meal_wish text;
-- ---------------------------------------------------------------------
-- Étape 3 — RLS : activation + politiques
-- ---------------------------------------------------------------------
alter table public.food_preferences enable row level security;
alter table public.family_invitations enable row level security;
alter table public.push_tokens enable row level security;
alter table public.weekly_jobs enable row level security;
alter table public.weekly_summaries enable row level security;
alter table public.family_recipes enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.weekly_meal_recipes enable row level security;
alter table public.family_events enable row level security;
alter table public.weekly_shopping_items enable row level security;
alter table public.family_members enable row level security;
-- Helpers (sécurité invoker, comme dans les migrations d'origine) ----
create or replace function public.is_family_member(p_family_id uuid) returns boolean language sql stable security invoker
set search_path = public as $$
select exists (
    select 1
    from public.family_members fm
    where fm.family_id = p_family_id
      and fm.auth_user_id = auth.uid()
  );
$$;
create or replace function public.is_family_admin(p_family_id uuid) returns boolean language sql stable security invoker
set search_path = public as $$
select exists (
    select 1
    from public.family_members fm
    where fm.family_id = p_family_id
      and fm.auth_user_id = auth.uid()
      and fm.role = 'admin'
  );
$$;
create or replace function public.is_own_family_member(p_family_id uuid, p_member_id text) returns boolean language sql stable security invoker
set search_path = public as $$
select exists (
    select 1
    from public.family_members fm
    where fm.family_id = p_family_id
      and fm.id = p_member_id
      and fm.auth_user_id = auth.uid()
  );
$$;
-- food_preferences ---------------------------------------------------
drop policy if exists "family members read preferences" on public.food_preferences;
create policy "family members read preferences" on public.food_preferences for
select to authenticated using (public.is_family_member(family_id));
drop policy if exists "members insert own preferences" on public.food_preferences;
create policy "members insert own preferences" on public.food_preferences for
insert to authenticated with check (
    public.is_own_family_member(family_id, member_id)
  );
drop policy if exists "members modify own preferences" on public.food_preferences;
create policy "members modify own preferences" on public.food_preferences for
update to authenticated using (
    public.is_own_family_member(family_id, member_id)
  ) with check (
    public.is_own_family_member(family_id, member_id)
  );
drop policy if exists "members delete own preferences" on public.food_preferences;
create policy "members delete own preferences" on public.food_preferences for delete to authenticated using (
  public.is_own_family_member(family_id, member_id)
);
-- family_invitations -------------------------------------------------
drop policy if exists "admins create invitations" on public.family_invitations;
create policy "admins create invitations" on public.family_invitations for
insert to authenticated with check (public.is_family_admin(family_id));
drop policy if exists "admins read invitations" on public.family_invitations;
create policy "admins read invitations" on public.family_invitations for
select to authenticated using (public.is_family_admin(family_id));
drop policy if exists "admins revoke invitations" on public.family_invitations;
create policy "admins revoke invitations" on public.family_invitations for
update to authenticated using (public.is_family_admin(family_id)) with check (public.is_family_admin(family_id));
-- push_tokens ---------------------------------------------------------
drop policy if exists "members manage own push tokens" on public.push_tokens;
create policy "members manage own push tokens" on public.push_tokens for all to authenticated using (
  exists (
    select 1
    from public.family_members fm
    where fm.id = member_id
      and fm.family_id = family_id
      and fm.auth_user_id = auth.uid()
  )
) with check (
  exists (
    select 1
    from public.family_members fm
    where fm.id = member_id
      and fm.family_id = family_id
      and fm.auth_user_id = auth.uid()
  )
);
-- weekly_jobs / weekly_summaries -------------------------------------
drop policy if exists "family reads weekly jobs" on public.weekly_jobs;
create policy "family reads weekly jobs" on public.weekly_jobs for
select to authenticated using (public.is_family_member(family_id));
drop policy if exists "family reads weekly summaries" on public.weekly_summaries;
create policy "family reads weekly summaries" on public.weekly_summaries for
select to authenticated using (public.is_family_member(family_id));
-- family_recipes ------------------------------------------------------
drop policy if exists "family members read recipes" on public.family_recipes;
create policy "family members read recipes" on public.family_recipes for
select to authenticated using (public.is_family_member(family_id));
drop policy if exists "family admins create recipes" on public.family_recipes;
create policy "family admins create recipes" on public.family_recipes for
insert to authenticated with check (public.is_family_admin(family_id));
drop policy if exists "family admins update recipes" on public.family_recipes;
create policy "family admins update recipes" on public.family_recipes for
update to authenticated using (public.is_family_admin(family_id)) with check (public.is_family_admin(family_id));
drop policy if exists "family admins delete recipes" on public.family_recipes;
create policy "family admins delete recipes" on public.family_recipes for delete to authenticated using (public.is_family_admin(family_id));
-- recipe_ingredients --------------------------------------------------
drop policy if exists "family members read recipe ingredients" on public.recipe_ingredients;
create policy "family members read recipe ingredients" on public.recipe_ingredients for
select to authenticated using (public.is_family_member(family_id));
drop policy if exists "family admins manage recipe ingredients" on public.recipe_ingredients;
create policy "family admins manage recipe ingredients" on public.recipe_ingredients for all to authenticated using (public.is_family_admin(family_id)) with check (public.is_family_admin(family_id));
-- weekly_meal_recipes -------------------------------------------------
drop policy if exists "family members read weekly meal recipes" on public.weekly_meal_recipes;
create policy "family members read weekly meal recipes" on public.weekly_meal_recipes for
select to authenticated using (public.is_family_member(family_id));
drop policy if exists "family admins manage weekly meal recipes" on public.weekly_meal_recipes;
create policy "family admins manage weekly meal recipes" on public.weekly_meal_recipes for all to authenticated using (public.is_family_admin(family_id)) with check (public.is_family_admin(family_id));
-- family_events -------------------------------------------------------
drop policy if exists "family members read calendar events" on public.family_events;
create policy "family members read calendar events" on public.family_events for
select to authenticated using (public.is_family_member(family_id));
drop policy if exists "family members create calendar events" on public.family_events;
create policy "family members create calendar events" on public.family_events for
insert to authenticated with check (
    public.is_family_member(family_id)
    and created_by = auth.uid()
  );
drop policy if exists "owners and admins update calendar events" on public.family_events;
create policy "owners and admins update calendar events" on public.family_events for
update to authenticated using (
    public.is_family_member(family_id)
    and (
      created_by = auth.uid()
      or public.is_family_admin(family_id)
    )
  ) with check (
    public.is_family_member(family_id)
    and (
      created_by = auth.uid()
      or public.is_family_admin(family_id)
    )
  );
drop policy if exists "owners and admins delete calendar events" on public.family_events;
create policy "owners and admins delete calendar events" on public.family_events for delete to authenticated using (
  public.is_family_member(family_id)
  and (
    created_by = auth.uid()
    or public.is_family_admin(family_id)
  )
);
-- weekly_shopping_items ----------------------------------------------
drop policy if exists "family members manage weekly shopping items" on public.weekly_shopping_items;
create policy "family members manage weekly shopping items" on public.weekly_shopping_items for all to authenticated using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
-- family_members : lecture de sa propre appartenance (harden 03/12) ---
drop policy if exists "members read own family membership" on public.family_members;
create policy "members read own family membership" on public.family_members for
select to authenticated using (auth_user_id = auth.uid());
-- ---------------------------------------------------------------------
-- Étape 4 — Grants (permissions)
-- ---------------------------------------------------------------------
revoke all on public.family_recipes,
public.recipe_ingredients
from public,
  anon,
  authenticated;
grant select on public.family_recipes,
  public.recipe_ingredients to authenticated;
grant delete on public.family_recipes to authenticated;
revoke all on public.weekly_meal_recipes
from public,
  anon,
  authenticated;
grant select,
  insert,
  update,
  delete on public.weekly_meal_recipes to authenticated;
revoke all on public.family_events
from public,
  anon,
  authenticated;
grant select,
  insert,
  update,
  delete on public.family_events to authenticated;
revoke all on public.weekly_shopping_items
from public,
  anon,
  authenticated;
grant select,
  insert,
  update on public.weekly_shopping_items to authenticated;
-- ---------------------------------------------------------------------
-- Étape 5 — Déclencheurs (triggers) et leurs fonctions
-- ---------------------------------------------------------------------
-- Capacité familiale + unicité de l'administrateur (état final du 03/12)
create or replace function public.enforce_family_capacity() returns trigger language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_owner_user_id uuid;
v_member_count integer;
v_admin_count integer;
begin perform pg_advisory_xact_lock(hashtext(new.family_id::text));
select owner_user_id into v_owner_user_id
from public.families
where id = new.family_id;
if new.role = 'admin' then if auth.uid() is null
or auth.uid() <> v_owner_user_id
or new.auth_user_id <> v_owner_user_id then raise exception 'only the family owner can hold the administrator role';
end if;
end if;
select count(*),
  count(*) filter (
    where role = 'admin'
  ) into v_member_count,
  v_admin_count
from public.family_members
where family_id = new.family_id;
if tg_op = 'INSERT'
or new.family_id <> old.family_id then v_member_count := v_member_count + 1;
end if;
if v_member_count > 6 then raise exception 'family capacity exceeded';
end if;
if new.role = 'admin'
and (
  tg_op = 'INSERT'
  or old.role <> 'admin'
)
and v_admin_count > 0 then raise exception 'family already has an administrator';
end if;
return new;
end;
$$;
drop trigger if exists family_members_capacity_trigger on public.family_members;
create trigger family_members_capacity_trigger before
insert
  or
update of role,
  family_id on public.family_members for each row execute function public.enforce_family_capacity();
-- Clôture du questionnaire (état final : jeudi 14:00 Europe/Paris)
create or replace function public.block_closed_meal_response() returns trigger language plpgsql security invoker
set search_path = public as $$
declare closure timestamptz;
response_week date;
begin if tg_op = 'DELETE' then response_week := old.week_start;
else response_week := new.week_start;
end if;
if extract(
  isodow
  from response_week
) <> 1 then raise exception 'week_start must be a Monday';
end if;
if response_week <> date_trunc(
  'week',
  timezone('Europe/Paris', now())
)::date then raise exception 'responses are only available for the current week';
end if;
closure := (
  (
    response_week::timestamp + interval '3 days 14 hours'
  ) at time zone 'Europe/Paris'
);
if now() >= closure then raise exception 'responses closed';
end if;
if tg_op = 'DELETE' then return old;
end if;
return new;
end;
$$;
drop trigger if exists meal_responses_close_trigger on public.meal_responses;
create trigger meal_responses_close_trigger before
insert
  or
update
  or delete on public.meal_responses for each row execute function public.block_closed_meal_response();
create or replace function public.block_closed_weekly_menu() returns trigger language plpgsql security invoker
set search_path = public as $$
declare closure timestamptz;
menu_week date;
begin if tg_op = 'DELETE' then menu_week := old.week_start;
else menu_week := new.week_start;
end if;
if extract(
  isodow
  from menu_week
) <> 1 then raise exception 'week_start must be a Monday';
end if;
if menu_week <> date_trunc(
  'week',
  timezone('Europe/Paris', now())
)::date then raise exception 'menus are only available for the current week';
end if;
closure := (
  (
    menu_week::timestamp + interval '3 days 14 hours'
  ) at time zone 'Europe/Paris'
);
if now() >= closure then raise exception 'menu period closed';
end if;
if tg_op = 'DELETE' then return old;
end if;
return new;
end;
$$;
drop trigger if exists weekly_menus_close_trigger on public.weekly_menus;
create trigger weekly_menus_close_trigger before
insert
  or
update
  or delete on public.weekly_menus for each row execute function public.block_closed_weekly_menu();
drop trigger if exists weekly_meal_recipes_close_trigger on public.weekly_meal_recipes;
create trigger weekly_meal_recipes_close_trigger before
insert
  or
update
  or delete on public.weekly_meal_recipes for each row execute function public.block_closed_weekly_menu();
-- Validation des événements d'agenda (sécurité definer, comme l'origine)
create or replace function public.validate_family_event() returns trigger language plpgsql security definer
set search_path = pg_catalog, public,
  pg_temp as $$
declare v_distinct_participants integer;
begin if tg_op = 'UPDATE'
and new.family_id <> old.family_id then raise exception 'event family cannot be changed';
end if;
if cardinality(new.participant_member_ids) < 1 then raise exception 'at least one event participant is required';
end if;
select count(distinct participant_id) into v_distinct_participants
from unnest(new.participant_member_ids) as participants(participant_id);
if cardinality(new.participant_member_ids) <> v_distinct_participants then raise exception 'event participants must be unique';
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
) then raise exception 'event participants must belong to the same family';
end if;
new.updated_at := now();
return new;
end;
$$;
drop trigger if exists family_events_validate_trigger on public.family_events;
create trigger family_events_validate_trigger before
insert
  or
update on public.family_events for each row execute function public.validate_family_event();
revoke all on function public.validate_family_event()
from public,
  anon,
  authenticated;
-- ---------------------------------------------------------------------
-- Étape 6 — RPC
-- ---------------------------------------------------------------------
-- claim_weekly_summary_job : réservé au service_role (cron + Edge Function)
create or replace function public.claim_weekly_summary_job(p_family_id uuid, p_week_start date) returns uuid language plpgsql security definer
set search_path = public,
  pg_temp as $$
declare claimed_id uuid;
begin
insert into public.weekly_jobs(family_id, week_start, status)
values (p_family_id, p_week_start, 'pending') on conflict (family_id, week_start) do nothing;
update public.weekly_jobs as job
set locked_at = timezone('utc', now()),
  attempt_count = job.attempt_count + 1,
  updated_at = timezone('utc', now())
where job.family_id = p_family_id
  and job.week_start = p_week_start
  and job.status <> 'sent'
  and job.attempt_count < 6
  and (
    job.locked_at is null
    or job.locked_at < now() - interval '10 minutes'
  )
  and (
    job.next_attempt_at is null
    or job.next_attempt_at <= now()
  )
returning job.id into claimed_id;
return claimed_id;
end;
$$;
revoke all on function public.claim_weekly_summary_job(uuid, date)
from public,
  anon,
  authenticated;
grant execute on function public.claim_weekly_summary_job(uuid, date) to service_role;
-- create_family (état final du 03/12)
create or replace function public.create_family(p_name text) returns table(family_id uuid, member_id text) language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_family_id uuid;
v_member_id text;
begin if auth.uid() is null then raise exception 'authentication required';
end if;
perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
if btrim(coalesce(p_name, '')) = '' then raise exception 'family name required';
end if;
if exists (
  select 1
  from public.family_members
  where auth_user_id = auth.uid()
)
or exists (
  select 1
  from public.families
  where owner_user_id = auth.uid()
) then raise exception 'user already belongs to a family';
end if;
insert into public.families(owner_user_id, name)
values (auth.uid(), btrim(p_name))
returning id into v_family_id;
v_member_id := 'member_' || replace(gen_random_uuid()::text, '-', '');
insert into public.family_members(
    id,
    family_id,
    name,
    role,
    auth_user_id
  )
values (
    v_member_id,
    v_family_id,
    coalesce(
      auth.jwt()->'user_metadata'->>'name',
      split_part(coalesce(auth.email(), 'Membre'), '@', 1)
    ),
    'admin',
    auth.uid()
  );
return query
select v_family_id,
  v_member_id;
end;
$$;
revoke all on function public.create_family(text)
from public;
grant execute on function public.create_family(text) to authenticated;
-- create_family_invitation (signature finale uuid, text)
drop function if exists public.create_family_invitation(uuid);
create or replace function public.create_family_invitation(p_family_id uuid, p_invited_email text) returns table(id uuid, token text, expires_at timestamptz) language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_email text;
v_invitation public.family_invitations;
begin if auth.uid() is null then raise exception 'authentication required';
end if;
if not public.is_family_admin(p_family_id) then raise exception 'not authorized';
end if;
v_email := lower(btrim(coalesce(p_invited_email, '')));
if v_email = '' then raise exception 'invited email required';
end if;
perform pg_advisory_xact_lock(hashtext(p_family_id::text));
if exists (
  select 1
  from auth.users u
    join public.family_members fm on fm.auth_user_id = u.id
  where lower(u.email) = v_email
) then raise exception 'invitee already belongs to a family';
end if;
if (
  select count(*)
  from public.family_members
  where family_id = p_family_id
) >= 6 then raise exception 'family capacity exceeded';
end if;
select * into v_invitation
from public.family_invitations
where family_id = p_family_id
  and lower(invited_email) = v_email
  and used_at is null
  and revoked_at is null
  and expires_at > timezone('utc', now())
order by created_at desc
limit 1 for
update;
if v_invitation.id is not null then return query
select v_invitation.id,
  v_invitation.token,
  v_invitation.expires_at;
return;
end if;
insert into public.family_invitations(
    family_id,
    token,
    invited_email,
    created_by,
    expires_at
  )
values (
    p_family_id,
    replace(
      gen_random_uuid()::text || gen_random_uuid()::text,
      '-',
      ''
    ),
    v_email,
    auth.uid(),
    timezone('utc', now()) + interval '7 days'
  )
returning * into v_invitation;
return query
select v_invitation.id,
  v_invitation.token,
  v_invitation.expires_at;
end;
$$;
revoke all on function public.create_family_invitation(uuid, text)
from public;
grant execute on function public.create_family_invitation(uuid, text) to authenticated;
-- accept_family_invitation (état final du 03/12)
create or replace function public.accept_family_invitation(p_token text) returns uuid language plpgsql security definer
set search_path = pg_catalog, public, pg_temp as $$
declare v_invitation public.family_invitations;
v_member_count integer;
begin if auth.uid() is null then raise exception 'authentication required';
end if;
perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
select * into v_invitation
from public.family_invitations
where token = p_token
  and used_at is null
  and revoked_at is null
  and expires_at > timezone('utc', now()) for
update;
if v_invitation.id is null then raise exception 'invalid or expired invitation';
end if;
if v_invitation.invited_email is null
or lower(btrim(v_invitation.invited_email)) <> lower(btrim(coalesce(auth.email(), ''))) then raise exception 'invitation email does not match authenticated user';
end if;
if exists (
  select 1
  from public.family_members
  where auth_user_id = auth.uid()
) then raise exception 'user already belongs to a family';
end if;
select count(*) into v_member_count
from public.family_members
where family_id = v_invitation.family_id;
if v_member_count >= 6 then raise exception 'family capacity exceeded';
end if;
insert into public.family_members(
    id,
    family_id,
    name,
    role,
    auth_user_id
  )
values (
    'member_' || replace(gen_random_uuid()::text, '-', ''),
    v_invitation.family_id,
    coalesce(
      auth.jwt()->'user_metadata'->>'name',
      split_part(coalesce(auth.email(), 'Membre'), '@', 1)
    ),
    'member',
    auth.uid()
  );
update public.family_invitations
set used_at = timezone('utc', now()),
  used_by = auth.uid()
where id = v_invitation.id;
return v_invitation.family_id;
end;
$$;
revoke all on function public.accept_family_invitation(text)
from public;
grant execute on function public.accept_family_invitation(text) to authenticated;
-- save_family_recipe (signature finale à 14 arguments)
drop function if exists public.save_family_recipe(
  uuid,
  uuid,
  text,
  integer,
  text,
  boolean,
  jsonb
);
create or replace function public.save_family_recipe(
    p_family_id uuid,
    p_recipe_id uuid,
    p_name text,
    p_base_servings integer,
    p_description text,
    p_photo_url text,
    p_category text,
    p_prep_minutes integer,
    p_cook_minutes integer,
    p_steps text,
    p_source text,
    p_notes text,
    p_verified boolean,
    p_ingredients jsonb
  ) returns uuid language plpgsql security definer
set search_path = pg_catalog,
  public,
  pg_temp as $$
declare saved_recipe_id uuid;
is_admin boolean;
can_edit_proposal boolean;
begin if auth.uid() is null
or not public.is_family_member(p_family_id) then raise exception 'not authorized';
end if;
is_admin := public.is_family_admin(p_family_id);
if not is_admin
and coalesce(p_verified, false) then raise exception 'only family administrators can verify recipes';
end if;
if p_recipe_id is not null
and not is_admin then
select exists (
    select 1
    from public.family_recipes
    where id = p_recipe_id
      and family_id = p_family_id
      and created_by = auth.uid()
      and not verified
  ) into can_edit_proposal;
if not coalesce(can_edit_proposal, false) then raise exception 'only your own unverified proposal can be edited';
end if;
end if;
if btrim(coalesce(p_name, '')) = ''
or p_base_servings is null
or p_base_servings <= 0 then raise exception 'recipe name and positive serving count are required';
end if;
if p_category is null
or p_category not in (
  'starter',
  'main',
  'dessert',
  'breakfast',
  'side',
  'other'
) then raise exception 'invalid recipe category';
end if;
if p_prep_minutes < 0
or p_cook_minutes < 0 then raise exception 'recipe times cannot be negative';
end if;
if nullif(btrim(coalesce(p_photo_url, '')), '') is not null
and btrim(p_photo_url) !~* '^https://[^[:space:]]+$' then raise exception 'photo URL must use HTTPS';
end if;
if jsonb_typeof(coalesce(p_ingredients, '[]'::jsonb)) <> 'array' then raise exception 'ingredients must be an array';
end if;
if is_admin
and coalesce(p_verified, false)
and jsonb_array_length(coalesce(p_ingredients, '[]'::jsonb)) = 0 then raise exception 'a verified recipe must have at least one ingredient';
end if;
if exists (
  select 1
  from jsonb_to_recordset(coalesce(p_ingredients, '[]'::jsonb)) as ingredient(name text, quantity numeric, unit text)
  where btrim(coalesce(ingredient.name, '')) = ''
    or ingredient.quantity is null
    or ingredient.quantity <= 0
    or btrim(coalesce(ingredient.unit, '')) = ''
) then raise exception 'each ingredient requires a name, positive quantity, and unit';
end if;
if p_recipe_id is null then
insert into public.family_recipes(
    family_id,
    name,
    description,
    photo_url,
    category,
    base_servings,
    prep_minutes,
    cook_minutes,
    steps,
    source,
    notes,
    verified,
    created_by
  )
values (
    p_family_id,
    btrim(p_name),
    nullif(btrim(coalesce(p_description, '')), ''),
    nullif(btrim(coalesce(p_photo_url, '')), ''),
    p_category,
    p_base_servings,
    p_prep_minutes,
    p_cook_minutes,
    nullif(btrim(coalesce(p_steps, '')), ''),
    nullif(btrim(coalesce(p_source, '')), ''),
    nullif(btrim(coalesce(p_notes, '')), ''),
    is_admin
    and coalesce(p_verified, false),
    auth.uid()
  )
returning id into saved_recipe_id;
else
update public.family_recipes
set name = btrim(p_name),
  description = nullif(btrim(coalesce(p_description, '')), ''),
  photo_url = nullif(btrim(coalesce(p_photo_url, '')), ''),
  category = p_category,
  base_servings = p_base_servings,
  prep_minutes = p_prep_minutes,
  cook_minutes = p_cook_minutes,
  steps = nullif(btrim(coalesce(p_steps, '')), ''),
  source = nullif(btrim(coalesce(p_source, '')), ''),
  notes = nullif(btrim(coalesce(p_notes, '')), ''),
  verified = is_admin
  and coalesce(p_verified, false),
  updated_at = timezone('utc', now())
where id = p_recipe_id
  and family_id = p_family_id
  and (
    is_admin
    or (
      created_by = auth.uid()
      and not verified
    )
  )
returning id into saved_recipe_id;
if saved_recipe_id is null then raise exception 'recipe not found or not editable';
end if;
end if;
delete from public.recipe_ingredients
where family_id = p_family_id
  and recipe_id = saved_recipe_id;
insert into public.recipe_ingredients(
    family_id,
    recipe_id,
    name,
    quantity,
    unit,
    position
  )
select p_family_id,
  saved_recipe_id,
  btrim(ingredient.value->>'name'),
  (ingredient.value->>'quantity')::numeric,
  btrim(ingredient.value->>'unit'),
  (ingredient.ordinality - 1)::integer
from jsonb_array_elements(coalesce(p_ingredients, '[]'::jsonb)) with ordinality as ingredient(value, ordinality);
return saved_recipe_id;
end;
$$;
revoke all on function public.save_family_recipe(
  uuid,
  uuid,
  text,
  integer,
  text,
  text,
  text,
  integer,
  integer,
  text,
  text,
  text,
  boolean,
  jsonb
)
from public,
  anon,
  authenticated;
grant execute on function public.save_family_recipe(
    uuid,
    uuid,
    text,
    integer,
    text,
    text,
    text,
    integer,
    integer,
    text,
    text,
    text,
    boolean,
    jsonb
  ) to authenticated;
-- ---------------------------------------------------------------------
-- Étape 7 — Realtime (publications) — idempotent, sans écrire de données
-- ---------------------------------------------------------------------
-- Les écrans planning et famille écoutent les trois tables fondatrices.
-- Agenda et courses nécessitent également leurs tables métier.
do $$ begin if exists (
  select 1
  from pg_publication
  where pubname = 'supabase_realtime'
) then
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'family_members'
  ) then
    execute 'alter publication supabase_realtime add table public.family_members';
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'meal_responses'
  ) then
    execute 'alter publication supabase_realtime add table public.meal_responses';
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'weekly_menus'
  ) then
    execute 'alter publication supabase_realtime add table public.weekly_menus';
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'family_events'
  ) then
    execute 'alter publication supabase_realtime add table public.family_events';
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'weekly_shopping_items'
  ) then
    execute 'alter publication supabase_realtime add table public.weekly_shopping_items';
  end if;
else raise notice 'supabase_realtime publication unavailable; realtime updates will use refreshes only';
end if;
end $$;
-- =====================================================================
-- FIN — Contrôles post-exécution dans docs/sync-plan-20261130.md §6
-- =====================================================================
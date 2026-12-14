-- =====================================================================
-- Contrôles post-exécution (lecture seule) — à coller dans le
-- Dashboard Supabase → SQL Editor après la migration de réconciliation.
-- Projet : rjcspcpjeoimnmpkmgbf — PostgreSQL 17
-- Toutes les requêtes retournent des lignes : aucune écriture.
-- =====================================================================
-- 1) Tables attendues (14 au total) -----------------------------------
select table_name
from information_schema.tables
where table_schema = 'public'
  and table_type = 'BASE TABLE'
  and table_name in (
    'families',
    'family_members',
    'meal_responses',
    'weekly_menus',
    'food_preferences',
    'family_invitations',
    'family_recipes',
    'recipe_ingredients',
    'weekly_meal_recipes',
    'family_events',
    'weekly_shopping_items',
    'push_tokens',
    'weekly_jobs',
    'weekly_summaries'
  )
order by table_name;
-- Attendu : 14 lignes.
-- 2) RLS activé partout ------------------------------------------------
select c.relname,
  c.relrowsecurity
from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in (
    'families',
    'family_members',
    'meal_responses',
    'weekly_menus',
    'food_preferences',
    'family_invitations',
    'family_recipes',
    'recipe_ingredients',
    'weekly_meal_recipes',
    'family_events',
    'weekly_shopping_items',
    'push_tokens',
    'weekly_jobs',
    'weekly_summaries'
  )
order by c.relname;
-- Attendu : relrowsecurity = true (t) pour les 14 lignes.
-- 3) Politiques RLS -----------------------------------------------------
select tablename,
  policyname,
  cmd
from pg_policies
where schemaname = 'public'
order by tablename,
  policyname;
-- Attendu : au moins les politiques listées dans la migration
-- (food_preferences ×4, family_invitations ×3, push_tokens ×1, weekly_jobs ×1,
--  weekly_summaries ×1, family_recipes ×4, recipe_ingredients ×2,
--  weekly_meal_recipes ×2, family_events ×4, weekly_shopping_items ×1,
--  family_members ×1).
-- 4) Fonctions attendues (nom, identité d'arguments, sécurité) ----------
select p.proname,
  pg_get_function_identity_arguments(p.oid) as args,
  case when p.prosecdef then 'SECURITY DEFINER'
       else 'SECURITY INVOKER' end as security_mode,
  coalesce(array_to_string(p.proconfig, ', '), '(default)') as function_settings
from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'is_family_member',
    'is_family_admin',
    'is_own_family_member',
    'create_family',
    'create_family_invitation',
    'accept_family_invitation',
    'save_family_recipe',
    'claim_weekly_summary_job',
    'enforce_family_capacity',
    'block_closed_meal_response',
    'block_closed_weekly_menu',
    'validate_family_event'
  )
order by p.proname,
  args;
-- Attendu : is_family_member / is_family_admin / is_own_family_member
-- SECURITY INVOKER avec search_path=public ; les fonctions SECURITY DEFINER
-- utilisent un chemin commençant par pg_catalog et terminant par pg_temp.
-- create_family,
-- create_family_invitation, accept_family_invitation,
-- enforce_family_capacity et validate_family_event SECURITY DEFINER.
-- Vérifier les autres fonctions selon leur définition ci-dessus.
-- 5) Permissions EXECUTE -----------------------------------------------
--    Aucun accès pour anon/public ; authenticated pour les RPC utilisateur ;
--    service_role uniquement pour claim_weekly_summary_job.
select p.proname,
  pg_get_function_identity_arguments(p.oid) as args,
  roles.role_name,
  has_function_privilege(roles.role_name, p.oid, 'EXECUTE') as can_execute
from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  cross join (values ('anon'), ('authenticated'), ('service_role'))
    as roles(role_name)
where n.nspname = 'public'
  and p.proname in (
    'create_family',
    'create_family_invitation',
    'accept_family_invitation',
    'save_family_recipe',
    'claim_weekly_summary_job'
  )
order by p.proname;
-- has_function_privilege inclut les droits hérités / accordés à PUBLIC ;
-- attendu : anon=false pour tous, authenticated=true sauf claim_weekly_summary_job,
-- service_role=true pour claim_weekly_summary_job.
-- 6) Triggers attendus ---------------------------------------------------
select e.relname as table_name,
  t.tgname as trigger_name,
  p.proname as function_name
from pg_trigger t
  join pg_class e on e.oid = t.tgrelid
  join pg_namespace n on n.oid = e.relnamespace
  join pg_proc p on p.oid = t.tgfoid
where n.nspname = 'public'
  and not t.tgisinternal
order by e.relname,
  t.tgname;
-- Attendu :
--   family_members      → family_members_capacity_trigger
--   meal_responses      → meal_responses_close_trigger
--   weekly_menus        → weekly_menus_close_trigger
--   weekly_meal_recipes → weekly_meal_recipes_close_trigger
--   family_events       → family_events_validate_trigger
-- 7) Colonne meal_wish présente ----------------------------------------
select column_name
from information_schema.columns
where table_schema = 'public'
  and table_name = 'meal_responses'
  and column_name = 'meal_wish';
-- 8) Colonnes de retry de weekly_jobs ----------------------------------
select column_name
from information_schema.columns
where table_schema = 'public'
  and table_name = 'weekly_jobs'
  and column_name in (
    'attempt_count',
    'next_attempt_at',
    'locked_at',
    'push_attempted_at',
    'push_sent_at',
    'push_error'
  );
-- Attendu : 6 lignes.
-- 9) Contenu existant intact (aucune écriture, simple compte) ----------
select 'families' as t,
  count(*)
from public.families
union all
select 'family_members',
  count(*)
from public.family_members
union all
select 'meal_responses',
  count(*)
from public.meal_responses
union all
select 'weekly_menus',
  count(*)
from public.weekly_menus;
-- Attendu : 2 / 2 / 1 / 0 (état du 04/12/2026).
-- 10) Realtime ----------------------------------------------------------
select pubname
from pg_publication
where pubname = 'supabase_realtime';
-- Attendu : 1 ligne pour que les flux Realtime soient activés.

select pubname,
  schemaname,
  tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
  and tablename in (
    'family_members',
    'meal_responses',
    'weekly_menus',
    'family_events',
    'weekly_shopping_items'
  )
order by tablename;
-- Attendu : 5 lignes. L'application a des abonnements Realtime sur les cinq.

-- 11) Déclencheurs d'événement (lecture seule) -------------------------
select evtname, evtenabled
from pg_event_trigger
order by evtname;
-- Comparer à l'inventaire pris avant toute migration : la réconciliation
-- ne contient aucune instruction CREATE/DROP/ALTER EVENT TRIGGER.

-- 12) Clôture correcte : jeudi 14 h (3 jours 14 heures) ----------------
select p.proname,
  pg_get_functiondef(p.oid) as definition
from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('block_closed_meal_response', 'block_closed_weekly_menu');
-- Vérifier que les deux définitions contiennent bien : interval '3 days 14 hours'

-- 13) Extensions (lecture seule ; aucune extension n'est modifiée) -------
select exists (
  select 1 from pg_extension where extname = 'pgcrypto'
) as pgcrypto_installed;
-- Attendu : true selon l'inventaire production.

select extname, extversion
from pg_extension
where extname in ('pg_net', 'pg_cron', 'pgcrypto');
-- Attendu : pgcrypto présente d'après l'inventaire initial. pg_net / pg_cron
-- sont facultatives ici et peuvent être activées séparément pour le cron.

-- 14) Permissions sur les tables métier nouvelles (étape 4) -------------
select table_name,
  (array_agg(distinct privilege_type))::text as privileges,
  (array_agg(distinct grantee))::text        as grantees
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in (
    'family_recipes', 'recipe_ingredients', 'weekly_meal_recipes',
    'family_events', 'weekly_shopping_items'
  )
  and grantee in ('authenticated', 'anon', 'service_role')
group by table_name
order by table_name;
-- Attendu :
--   family_recipes       → authenticated : SELECT, DELETE (definer only)
--   recipe_ingredients   → authenticated : SELECT
--   weekly_meal_recipes  → authenticated : SELECT, INSERT, UPDATE, DELETE
--   family_events        → authenticated : SELECT, INSERT, UPDATE, DELETE
--   weekly_shopping_items→ authenticated : SELECT, INSERT, UPDATE (pas DELETE)
--   anon : aucune ligne (aucun droit anon)

-- 15) Contraintes sur les tables fondatrices (lecture seule) ------------
select c.conrelid::regclass as table_name,
  c.conname,
  c.contype,
  pg_get_constraintdef(c.oid) as definition
from pg_constraint c
join pg_class t on t.oid = c.conrelid
join pg_namespace n on n.oid = t.relnamespace
where n.nspname = 'public'
  and t.relname in (
    'families', 'family_members', 'meal_responses', 'weekly_menus'
  )
order by t.relname, c.conname;
-- Comparer les clés primaires, clés étrangères et contraintes avec le
-- modèle attendu ; l'inventaire initial ne contenait pas ces définitions.

-- 16) Privilèges effectifs sur les quatre tables fondatrices ------------
-- Cette migration ne les modifie pas : comparer ces résultats au relevé
-- antérieur. Ne pas changer les grants sur la seule base de ce rapport.
select roles.role_name,
  tables.table_name,
  privileges.privilege_name,
  has_table_privilege(
    roles.role_name,
    format('public.%I', tables.table_name),
    privileges.privilege_name
  ) as effective_privilege
from (values ('anon'), ('authenticated'), ('service_role')) as roles(role_name)
cross join (
  values ('families'), ('family_members'), ('meal_responses'), ('weekly_menus')
) as tables(table_name)
cross join (
  values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')
) as privileges(privilege_name)
order by roles.role_name, tables.table_name, privileges.privilege_name;
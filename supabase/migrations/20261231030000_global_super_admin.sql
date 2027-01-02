-- Superadministrateur global (Jérémy) — multi-familles.
--
-- Principe : un compte « superadmin » possède une ligne
-- family_members (role = 'member', is_super_admin = true) dans
-- CHAQUE famille. Comme il est membre, toutes les policies RLS
-- existantes (is_family_member) fonctionnent sans modification.
-- is_family_admin() est étendu pour reconnaître les superadmins,
-- ce qui leur donne les droits d'administration dans toutes les
-- familles sans jamais créer de second « admin » (la règle
-- « un seul admin par famille, réservé au propriétaire » est
-- préservée : le trigger enforce_family_capacity est inchangé).
--
-- Provisioning :
--   * table super_admins(user_id) — identifiant par UUID Auth,
--     résolu une fois depuis l'e-mail côté serveur. Aucune policy
--     RLS : la table n'est lisible que par les fonctions
--     SECURITY DEFINER.
--   * trigger AFTER INSERT ON families : chaque nouvelle famille
--     reçoit automatiquement une ligne membre superadmin.
--   * backfill : les lignes existantes du compte sont marquées.
--
-- Gardes ajoutées :
--   * leave_family      : un superadmin ne peut pas « quitter »
--                         sa ligne d'accès automatique.
--   * remove_family_member : un admin ne peut pas retirer la
--                         ligne superadmin.
--   * set_member_access_role : impossible de passer un superadmin
--                         en « invite » (lecture seule).
--
-- Aucune table de données, policy RLS ou fonction existante n'est
-- supprimée ; les ajouts sont idempotents (if not exists /
-- on conflict / create or replace).

-- ------------------------------------------------------------------
-- 1. Registre des superadmins (UUID Auth, jamais l'e-mail)
-- ------------------------------------------------------------------

create table if not exists public.super_admins (
  user_id uuid primary key
);

alter table public.super_admins enable row level security;

-- Aucune policy : la table n'est pas exposée via l'API. Seules les
-- fonctions SECURITY DEFINER ci-dessous peuvent la lire.
revoke all on public.super_admins from public, anon, authenticated;

-- Compte de Jérémy, résolu par e-mail côté serveur (une seule fois,
-- l'UUID est ensuite la seule référence utilisée). La migration
-- ÉCHOUE si le compte est introuvable : un superadmin absent
-- passerait inaperçu sinon.
-- Adresse nettoyée du dépôt (placeholder ci-dessous) : à remplacer
-- avant tout rejeu éventuel. Déjà appliquée en production, ne pas rejouer.
do $$
declare
  v_user_id uuid;
begin
  select u.id
  into v_user_id
  from auth.users u
  where lower(u.email) = 'super-admin@example.invalid';

  if v_user_id is null then
    raise exception
      'super admin account not found: super-admin@example.invalid';
  end if;

  insert into public.super_admins (user_id)
  values (v_user_id)
  on conflict (user_id) do nothing;
end;
$$;

-- ------------------------------------------------------------------
-- 2. Helper is_super_admin() + colonne family_members.is_super_admin
-- ------------------------------------------------------------------

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, pg_temp
as $$
  select exists (
    select 1
    from public.super_admins sa
    where sa.user_id = auth.uid()
  );
$$;

revoke all on function public.is_super_admin() from public, anon;
grant execute on function public.is_super_admin() to authenticated;

alter table public.family_members
  add column if not exists is_super_admin boolean not null default false;

-- Marque les appartenances déjà existantes du/des superadmin(s).
update public.family_members fm
set is_super_admin = true
from public.super_admins sa
where fm.auth_user_id = sa.user_id
  and fm.is_super_admin = false;

-- Backfill complet : crée une ligne membre superadmin dans CHAQUE
-- famille existante, y compris celles où le compte n'avait pas
-- encore d'appartenance. On saute les associations déjà présentes
-- (nom + rôle existants préservés, jamais de doublon).
-- role = 'member' : le trigger enforce_family_capacity n'exige le
-- rôle propriétaire que pour role = 'admin', donc l'insertion est
-- valide telle quelle.
do $$
declare
  v_admin record;
  v_family record;
  v_name text;
begin
  for v_admin in
    select sa.user_id from public.super_admins sa
  loop
    select coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
      nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
      'Superadmin'
    )
    into v_name
    from auth.users u
    where u.id = v_admin.user_id;

    for v_family in
      select f.id from public.families f
    loop
      insert into public.family_members (
        id,
        family_id,
        name,
        role,
        auth_user_id,
        is_super_admin
      )
      select
        'member_' || replace(gen_random_uuid()::text, '-', ''),
        v_family.id,
        coalesce(v_name, 'Superadmin'),
        'member',
        v_admin.user_id,
        true
      where not exists (
        select 1
        from public.family_members fm
        where fm.family_id = v_family.id
          and fm.auth_user_id = v_admin.user_id
      );
    end loop;
  end loop;
end;
$$;

-- ------------------------------------------------------------------
-- 3. is_family_admin : les superadmins administrent toutes les
--    familles (en plus des admins familiaux classiques).
-- ------------------------------------------------------------------

create or replace function public.is_family_admin(p_family_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
select exists (
    select 1
    from public.family_members fm
    where fm.family_id = p_family_id
      and fm.auth_user_id = auth.uid()
      and fm.role = 'admin'
  )
  or public.is_super_admin();
$$;

-- ------------------------------------------------------------------
-- 4. Provisioning automatique des nouvelles familles
-- ------------------------------------------------------------------

create or replace function public.provision_super_admin_members()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  v_admin record;
  v_name text;
begin
  for v_admin in
    select sa.user_id from public.super_admins sa
  loop
    select coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
      nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
      'Superadmin'
    )
    into v_name
    from auth.users u
    where u.id = v_admin.user_id;

    insert into public.family_members (
      id,
      family_id,
      name,
      role,
      auth_user_id,
      is_super_admin
    )
    select
      'member_' || replace(gen_random_uuid()::text, '-', ''),
      new.id,
      coalesce(v_name, 'Superadmin'),
      'member',
      v_admin.user_id,
      true
    where not exists (
      select 1
      from public.family_members fm
      where fm.family_id = new.id
        and fm.auth_user_id = v_admin.user_id
    );
  end loop;

  return new;
end;
$$;

drop trigger if exists provision_super_admin_on_family on public.families;
create trigger provision_super_admin_on_family
  after insert on public.families
  for each row
  execute function public.provision_super_admin_members();

-- ------------------------------------------------------------------
-- 5. Gardes : un superadmin ne peut ni quitter sa ligne d'accès
--    automatique, ni être retiré ou rétrogradé par un admin.
-- ------------------------------------------------------------------

create or replace function public.leave_family(p_family_id uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_user_id uuid;
  v_member record;
  v_member_count integer;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'authentication required';
  end if;
  if p_family_id is null then
    raise exception 'family id required';
  end if;

  select fm.id, fm.family_id, fm.role, fm.is_super_admin
  into v_member
  from public.family_members fm
  where fm.auth_user_id = v_user_id
    and fm.family_id = p_family_id;

  if v_member.id is null then
    raise exception 'not a family member';
  end if;

  if v_member.is_super_admin then
    raise exception 'superadmin membership cannot be left';
  end if;

  select count(*)
  into v_member_count
  from public.family_members fm
  where fm.family_id = v_member.family_id;

  if v_member_count <= 1 then
    begin
      delete from public.family_members where id = v_member.id;
      delete from public.families where id = v_member.family_id;
      return 'family_deleted';
    exception when others then
      raise exception 'family cannot be deleted automatically';
    end;
  end if;

  if v_member.role = 'admin' then
    raise exception 'family owner cannot leave while other members remain';
  end if;

  delete from public.family_members where id = v_member.id;
  return 'left';
end;
$$;

revoke all on function public.leave_family(uuid) from public, anon;
grant execute on function public.leave_family(uuid) to authenticated;

create or replace function public.set_member_access_role(
  p_member_id text,
  p_access_role text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_member record;
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;
  if p_access_role not in ('membre', 'invite') then
    raise exception 'invalid access role';
  end if;

  select fm.id, fm.family_id, fm.role, fm.is_super_admin
  into v_member
  from public.family_members fm
  where fm.id = p_member_id;

  if v_member.id is null then
    raise exception 'member not found';
  end if;
  if v_member.role = 'admin' then
    raise exception 'cannot change admin role';
  end if;
  if v_member.is_super_admin then
    raise exception 'cannot change superadmin access role';
  end if;
  if not public.is_family_admin(v_member.family_id) then
    raise exception 'family admin required';
  end if;

  update public.family_members
  set access_role = p_access_role
  where id = p_member_id;
end;
$$;

revoke all on function public.set_member_access_role(text, text) from public, anon;
grant execute on function public.set_member_access_role(text, text) to authenticated;

create or replace function public.remove_family_member(
  p_member_id text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_member record;
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

  select fm.id, fm.family_id, fm.role, fm.is_super_admin
  into v_member
  from public.family_members fm
  where fm.id = p_member_id;

  if v_member.id is null then
    raise exception 'member not found';
  end if;
  if v_member.role = 'admin' then
    raise exception 'cannot remove admin';
  end if;
  if v_member.is_super_admin then
    raise exception 'cannot remove superadmin';
  end if;
  if not public.is_family_admin(v_member.family_id) then
    raise exception 'family admin required';
  end if;

  delete from public.family_members where id = p_member_id;
end;
$$;

revoke all on function public.remove_family_member(text) from public, anon;
grant execute on function public.remove_family_member(text) to authenticated;

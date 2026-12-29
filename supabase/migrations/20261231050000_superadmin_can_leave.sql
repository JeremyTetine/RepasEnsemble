-- Superadmin : permettre de quitter une famille.
--
-- Demande produit : le superadministrateur global doit pouvoir
-- retirer sa ligne family_members d'une famille (par ex. ne plus
-- avoir accès à Trapp tout en gardant Zolver). Quitter = perdre
-- l'accès à CETTE famille ; le compte reste superadmin global et
-- est reprovisionné automatiquement dans les NOUVELLES familles.
--
-- Trois ajustements cohérents :
--
--   1. leave_family : suppression du blocage superadmin. Un
--      superadmin ne déclenche JAMAIS la suppression de la
--      famille (même s'il était le dernier membre listé) : on
--      retire uniquement sa ligne et on retourne 'left'.
--
--   2. is_family_admin : les droits admin d'un superadmin
--      supposent désormais une appartenance effective à la
--      famille. Avant, is_super_admin() rendait vrai même sans
--      ligne membre → droits admin résiduels après un départ.
--
--   3. accept_family_invitation : si un superadmin rejoint une
--      famille par invitation (après l'avoir quittée), sa nouvelle
--      ligne retrouve is_super_admin = true — sinon il perdrait
--      le badge et les protections (impossible à retirer,
--      impossible à rétrograder).
--
-- Aucune policy RLS, table ou donnée n'est modifiée.

-- ------------------------------------------------------------------
-- 1. leave_family : le superadmin peut partir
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

  -- Superadmin : on retire uniquement sa ligne d'accès. La famille
  -- n'est jamais supprimée par ce départ, même en dernier membre.
  if v_member.is_super_admin then
    delete from public.family_members where id = v_member.id;
    return 'left';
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

-- ------------------------------------------------------------------
-- 2. is_family_admin : superadmin = membre de la famille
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
      and (fm.role = 'admin' or public.is_super_admin())
  );
$$;

-- ------------------------------------------------------------------
-- 3. accept_family_invitation : restaurer le flag superadmin
-- ------------------------------------------------------------------

create or replace function public.accept_family_invitation(p_token text)
returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'auth', 'pg_temp'
as $function$
declare
  v_user_id uuid;
  v_user_email text;
  v_invitation public.family_invitations%rowtype;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'authentication required';
  end if;

  if nullif(pg_catalog.btrim(coalesce(p_token, '')), '') is null then
    raise exception 'invalid or expired invitation';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 0)
  );

  select fi.*
  into v_invitation
  from public.family_invitations fi
  where fi.token = pg_catalog.btrim(p_token)
  for update;

  if v_invitation.id is null then
    raise exception 'invalid or expired invitation';
  end if;

  if v_invitation.used_at is not null then
    if v_invitation.used_by = v_user_id
       and exists (
         select 1
         from public.family_members fm
         where fm.auth_user_id = v_user_id
           and fm.family_id = v_invitation.family_id
       ) then
      return v_invitation.family_id;
    end if;

    raise exception 'invalid or expired invitation';
  end if;

  if v_invitation.revoked_at is not null
     or v_invitation.expires_at <= pg_catalog.now() then
    raise exception 'invalid or expired invitation';
  end if;

  v_user_email := pg_catalog.lower(
    pg_catalog.btrim(coalesce(auth.email(), ''))
  );

  if v_invitation.invited_email is not null
     and (
       v_user_email = ''
       or pg_catalog.lower(pg_catalog.btrim(v_invitation.invited_email))
          <> v_user_email
     ) then
    raise exception 'invitation email does not match authenticated user';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_invitation.family_id::text, 0)
  );

  -- Déjà membre de cette famille : acceptation idempotente, sans
  -- doublon. L'invitation est marquée utilisée pour éviter qu'elle
  -- ne circule encore.
  if exists (
    select 1
    from public.family_members fm
    where fm.auth_user_id = v_user_id
      and fm.family_id = v_invitation.family_id
  ) then
    update public.family_invitations
    set used_at = pg_catalog.now(),
        used_by = v_user_id
    where id = v_invitation.id;

    return v_invitation.family_id;
  end if;

  insert into public.family_members(
    id,
    family_id,
    name,
    role,
    auth_user_id,
    is_super_admin
  )
  values (
    'member_' || pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''),
    v_invitation.family_id,
    coalesce(
      nullif(pg_catalog.btrim(auth.jwt() -> 'user_metadata' ->> 'name'), ''),
      nullif(pg_catalog.split_part(v_user_email, '@', 1), ''),
      'Membre'
    ),
    'member',
    v_user_id,
    exists (
      select 1
      from public.super_admins sa
      where sa.user_id = v_user_id
    )
  );

  update public.family_invitations
  set used_at = pg_catalog.now(),
      used_by = v_user_id
  where id = v_invitation.id;

  return v_invitation.family_id;
end;
$function$;

revoke all on function public.accept_family_invitation(text) from public;
grant execute on function public.accept_family_invitation(text) to authenticated;

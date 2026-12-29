-- Multi-familles : trois ajustements pour qu'un compte puisse
-- appartenir à plusieurs familles sans effets de bord.
--
-- 1. set_my_birth_date(p_birth_date, p_family_id)
--    L'ancienne version (une famille supposée) mettait à jour TOUTES
--    les lignes family_members du compte : avec plusieurs familles,
--    la date de naissance était modifiée partout. La nouvelle
--    signature cible la famille active et vérifie l'appartenance.
--    L'ancienne signature à un argument est supprimée : le client
--    envoie désormais les deux paramètres.
--
-- 2. accept_family_invitation(p_token)
--    L'ancien contrôle « user already belongs to a family » bloquait
--    toute seconde appartenance. Désormais on refuse seulement si
--    l'utilisateur est DÉJÀ membre de la famille visée (auquel cas
--    l'acceptation est idempotente : l'invitation est marquée
--    utilisée et la famille retournée, sans doublon de membre).
--    Les autres protections sont conservées : token valide, non
--    expiré, non révoqué, e-mail correspondant si renseigné.
--
-- 3. create_family_invitation(p_family_id, p_invited_email)
--    L'ancien contrôle refusait d'inviter quiconque appartenait à
--    une famille. Désormais on refuse seulement si l'invité est
--    déjà membre de CETTE famille. Inviter un membre d'une autre
--    famille est autorisé.
--
-- Aucune table, donnée ou policy RLS n'est modifiée : seules les
-- fonctions sont remplacées. Un échec laisse tout inchangé.

-- ------------------------------------------------------------------
-- 1. Date de naissance ciblée sur la famille active
-- ------------------------------------------------------------------

drop function if exists public.set_my_birth_date(date);
drop function if exists public.set_my_birth_date(date, uuid);

create or replace function public.set_my_birth_date(
  p_birth_date date,
  p_family_id uuid
)
returns date
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_birth_date date;
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;
  if p_family_id is null then
    raise exception 'family id required';
  end if;
  if p_birth_date is null then
    raise exception 'birth date required';
  end if;

  update public.family_members
  set birth_date = p_birth_date
  where auth_user_id = auth.uid()
    and family_id = p_family_id
  returning birth_date into v_birth_date;

  if v_birth_date is null then
    raise exception 'not a family member';
  end if;

  return v_birth_date;
end;
$$;

revoke all on function public.set_my_birth_date(date, uuid) from public, anon;
grant execute on function public.set_my_birth_date(date, uuid) to authenticated;

-- ------------------------------------------------------------------
-- 2. accept_family_invitation : multi-appartenances autorisées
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
    auth_user_id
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
    v_user_id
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

-- ------------------------------------------------------------------
-- 3. create_family_invitation : inviter un membre d'une autre famille
-- ------------------------------------------------------------------

create or replace function public.create_family_invitation(
  p_family_id uuid,
  p_invited_email text
)
returns table(id uuid, token text, expires_at timestamptz)
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'auth', 'pg_temp'
as $function$
declare
  v_user_id uuid;
  v_email text;
  v_invitation public.family_invitations%rowtype;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'authentication required';
  end if;

  if not exists (
    select 1
    from public.family_members fm
    where fm.family_id = p_family_id
      and fm.auth_user_id = v_user_id
      and fm.role = 'admin'
  ) then
    raise exception 'not authorized';
  end if;

  v_email := nullif(
    pg_catalog.lower(pg_catalog.btrim(coalesce(p_invited_email, ''))),
    ''
  );

  if v_email is not null
     and v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'invited email required or invalid';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_family_id::text, 0)
  );

  -- On refuse seulement si l'invité est DÉJÀ membre de cette
  -- famille. Appartenir à une autre famille n'empêche plus
  -- l'invitation (multi-familles).
  if v_email is not null and exists (
    select 1
    from auth.users u
    join public.family_members fm on fm.auth_user_id = u.id
    where pg_catalog.lower(u.email) = v_email
      and fm.family_id = p_family_id
  ) then
    raise exception 'invitee already belongs to this family';
  end if;

  select fi.*
  into v_invitation
  from public.family_invitations fi
  where fi.family_id = p_family_id
    and fi.invited_email is not distinct from v_email
    and fi.used_at is null
    and fi.revoked_at is null
    and fi.expires_at > pg_catalog.now()
  order by fi.created_at desc
  limit 1
  for update;

  if v_invitation.id is null then
    insert into public.family_invitations(
      family_id,
      token,
      invited_email,
      created_by,
      expires_at
    )
    values (
      p_family_id,
      pg_catalog.replace(
        pg_catalog.gen_random_uuid()::text
          || pg_catalog.gen_random_uuid()::text,
        '-',
        ''
      ),
      v_email,
      v_user_id,
      pg_catalog.now() + interval '7 days'
    )
    returning * into v_invitation;
  end if;

  return query
  select v_invitation.id, v_invitation.token, v_invitation.expires_at;
end;
$function$;

revoke all on function public.create_family_invitation(uuid, text) from public;
grant execute on function public.create_family_invitation(uuid, text) to authenticated;

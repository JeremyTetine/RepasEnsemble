-- =====================================================================
-- LOT 2-A — PHASE 2 : bascule hash seul (après phase 1 + déploiement web)
-- PRÉPARATION UNIQUEMENT — NE PAS APPLIQUER sans validation spécifique
-- de l'utilisateur, objet par objet. Jamais `supabase db push`.
-- Projet cible : rjcspcpjeoimnmpkmgbf (production), à revérifier avant
-- chaque requête.
--
-- Conditions préalables (toutes requises) :
--  1. Phase 1 appliquée et contrôles verts (token_hash = token partout).
--  2. Client web Repas Ensemble déployé : il ne lit plus la colonne
--     `token` (liste d'invitations) et envoie /aide à jour.
--  3. Inventaire Recettes Ensemble terminé : aucun lecteur de la
--     colonne `token`, ou adaptation déployée de son côté.
--  4. Re-dump prod des 3 RPC et diff avec ce fichier avant application.
--
-- Effets : création stockée en hash seul (clair retourné une fois à
-- l'appelant autorisé), renvoi = nouvelle invitation (l'ancienne en
-- attente est révoquée), acceptation/get par hash seul, puis
-- annulation du clair restant en base.
-- =====================================================================

-- 0. Contrôles préalables (lecture seule)
-- select count(*) total,
--        count(token) tokens_clairs,
--        count(token_hash) tokens_hashes,
--        count(*) filter (where used_at is null and revoked_at is null
--                         and expires_at > now()) actives
-- from public.family_invitations;

-- 1. Lever le NOT NULL sur token (requis avant insertion hash seul et
--    annulation du clair ; token est NOT NULL sans défaut en prod au
--    2027-01-02, index unique family_invitations_token_key présent).
alter table public.family_invitations
  alter column token drop not null;

-- 2. accept_family_invitation : hash seul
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
  where fi.token_hash = pg_catalog.encode(
          extensions.digest(pg_catalog.btrim(p_token), 'sha256'), 'hex')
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
      select 1 from public.super_admins sa where sa.user_id = v_user_id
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

-- 3. get_invitation_details : hash seul
create or replace function public.get_invitation_details(p_token text)
returns table(family_name text, inviter_name text)
language sql
security definer
set search_path to 'public'
as $function$
  select
    f.name as family_name,
    fm.name as inviter_name
  from public.family_invitations as fi
  join public.families as f
    on f.id = fi.family_id
  left join public.family_members as fm
    on fm.auth_user_id = fi.created_by
   and fm.family_id = fi.family_id
  where fi.token_hash = encode(extensions.digest(btrim(p_token), 'sha256'), 'hex')
    and fi.used_at is null
    and fi.revoked_at is null
    and fi.expires_at > now()
  limit 1;
$function$;

revoke all on function public.get_invitation_details(text) from public;
grant execute on function public.get_invitation_details(text) to authenticated;

-- 4. create_family_invitation : hash seul, renvoi = nouvelle invitation
--    (l'attente en cours pour la même famille/e-mail est révoquée),
--    clair retourné une seule fois via la variable v_token.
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
  v_token text;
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

  if v_invitation.id is not null then
    update public.family_invitations
    set revoked_at = pg_catalog.now()
    where id = v_invitation.id;
  end if;

  v_token := pg_catalog.replace(
    pg_catalog.gen_random_uuid()::text
      || pg_catalog.gen_random_uuid()::text,
    '-',
    ''
  );

  insert into public.family_invitations(
    family_id,
    token_hash,
    invited_email,
    created_by,
    expires_at
  )
  values (
    p_family_id,
    pg_catalog.encode(extensions.digest(v_token, 'sha256'), 'hex'),
    v_email,
    v_user_id,
    pg_catalog.now() + interval '7 days'
  )
  returning * into v_invitation;

  return query
  select v_invitation.id, v_token, v_invitation.expires_at;
end;
$function$;

revoke all on function public.create_family_invitation(uuid, text) from public;
grant execute on function public.create_family_invitation(uuid, text) to authenticated;

-- 5. Annulation du clair restant (modification de données, validation
--    spécifique requise). Irréversible pour les anciens liens déjà
--    présents en base : ils restent valables via token_hash.
update public.family_invitations
set token = null
where token is not null;

-- 6. Contrôle (lecture seule, après bascule)
-- select count(*) total,
--        count(token) tokens_clairs_restants,
--        count(token_hash) tokens_hashes
-- from public.family_invitations;
-- (Attendu : tokens_clairs_restants = 0.)

-- Supprime la limite de 6 membres par famille.
-- Trois verrous sont levés : create_family_invitation,
-- accept_family_invitation et le trigger enforce_family_capacity
-- sur family_members. Les autres contrôles (auth, admin, email
-- d'invitation, unicité admin) sont conservés à l'identique.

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

  if v_email is not null and (
    exists (
      select 1
      from auth.users u
      join public.family_members fm on fm.auth_user_id = u.id
      where pg_catalog.lower(u.email) = v_email
    ) or exists (
      select 1
      from auth.users u
      join public.families f on f.owner_user_id = u.id
      where pg_catalog.lower(u.email) = v_email
    )
  ) then
    raise exception 'invitee already belongs to a family';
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

  if exists (
    select 1
    from public.family_members fm
    where fm.auth_user_id = v_user_id
  ) or exists (
    select 1
    from public.families f
    where f.owner_user_id = v_user_id
  ) then
    raise exception 'user already belongs to a family';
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


-- Trigger family_members : suppression du plafond de 6 membres.
-- Les protections conservées : seul le propriétaire peut être admin,
-- et une seule famille ne peut avoir qu'un seul administrateur.
create or replace function public.enforce_family_capacity() returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_owner_user_id uuid;
  v_admin_count integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(hashtext(new.family_id::text));

  select owner_user_id into v_owner_user_id
  from public.families
  where id = new.family_id;

  if new.role = 'admin' then
    if auth.uid() is null
       or auth.uid() <> v_owner_user_id
       or new.auth_user_id <> v_owner_user_id then
      raise exception 'only the family owner can hold the administrator role';
    end if;
  end if;

  select count(*) filter (where role = 'admin')
  into v_admin_count
  from public.family_members
  where family_id = new.family_id;

  if new.role = 'admin'
     and (tg_op = 'INSERT' or old.role <> 'admin')
     and v_admin_count > 0 then
    raise exception 'family already has an administrator';
  end if;

  return new;
end;
$$;

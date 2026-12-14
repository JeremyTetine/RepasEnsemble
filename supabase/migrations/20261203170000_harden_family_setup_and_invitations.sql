create or replace function public.enforce_family_capacity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner_user_id uuid;
  v_member_count integer;
  v_admin_count integer;
begin
  perform pg_advisory_xact_lock(hashtext(new.family_id::text));

  select owner_user_id
  into v_owner_user_id
  from public.families
  where id = new.family_id;

  if new.role = 'admin' then
    if auth.uid() is null
       or auth.uid() <> v_owner_user_id
       or new.auth_user_id <> v_owner_user_id then
      raise exception 'only the family owner can hold the administrator role';
    end if;
  end if;

  select count(*), count(*) filter (where role = 'admin')
  into v_member_count, v_admin_count
  from public.family_members
  where family_id = new.family_id;

  if tg_op = 'INSERT' or new.family_id <> old.family_id then
    v_member_count := v_member_count + 1;
  end if;

  if v_member_count > 6 then
    raise exception 'family capacity exceeded';
  end if;

  if new.role = 'admin'
     and (tg_op = 'INSERT' or old.role <> 'admin')
     and v_admin_count > 0 then
    raise exception 'family already has an administrator';
  end if;

  return new;
end;
$$;

alter table public.family_members enable row level security;

drop policy if exists "members read own family membership"
on public.family_members;
create policy "members read own family membership"
on public.family_members
for select
to authenticated
using (auth_user_id = auth.uid());

create or replace function public.create_family(p_name text)
returns table(family_id uuid, member_id text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_family_id uuid;
  v_member_id text;
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));

  if btrim(coalesce(p_name, '')) = '' then
    raise exception 'family name required';
  end if;

  if exists (
    select 1
    from public.family_members
    where auth_user_id = auth.uid()
  ) or exists (
    select 1
    from public.families
    where owner_user_id = auth.uid()
  ) then
    raise exception 'user already belongs to a family';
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
      auth.jwt() -> 'user_metadata' ->> 'name',
      split_part(coalesce(auth.email(), 'Membre'), '@', 1)
    ),
    'admin',
    auth.uid()
  );

  return query select v_family_id, v_member_id;
end;
$$;

revoke all on function public.create_family(text) from public;
grant execute on function public.create_family(text) to authenticated;

create or replace function public.create_family_invitation(
  p_family_id uuid,
  p_invited_email text
)
returns table(id uuid, token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_email text;
  v_invitation public.family_invitations;
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;
  if not public.is_family_admin(p_family_id) then
    raise exception 'not authorized';
  end if;

  v_email := lower(btrim(coalesce(p_invited_email, '')));
  if v_email = '' then
    raise exception 'invited email required';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_family_id::text));

  if exists (
    select 1
    from auth.users u
    join public.family_members fm on fm.auth_user_id = u.id
    where lower(u.email) = v_email
  ) then
    raise exception 'invitee already belongs to a family';
  end if;

  if (
    select count(*)
    from public.family_members
    where family_id = p_family_id
  ) >= 6 then
    raise exception 'family capacity exceeded';
  end if;

  select *
  into v_invitation
  from public.family_invitations
  where family_id = p_family_id
    and lower(invited_email) = v_email
    and used_at is null
    and revoked_at is null
    and expires_at > timezone('utc', now())
  order by created_at desc
  limit 1
  for update;

  if v_invitation.id is not null then
    return query
    select v_invitation.id, v_invitation.token, v_invitation.expires_at;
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
    replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
    v_email,
    auth.uid(),
    timezone('utc', now()) + interval '7 days'
  )
  returning * into v_invitation;

  return query
  select v_invitation.id, v_invitation.token, v_invitation.expires_at;
end;
$$;

revoke all on function public.create_family_invitation(uuid, text) from public;
grant execute on function public.create_family_invitation(uuid, text) to authenticated;

create or replace function public.accept_family_invitation(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_invitation public.family_invitations;
  v_member_count integer;
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));

  select *
  into v_invitation
  from public.family_invitations
  where token = p_token
    and used_at is null
    and revoked_at is null
    and expires_at > timezone('utc', now())
  for update;

  if v_invitation.id is null then
    raise exception 'invalid or expired invitation';
  end if;

  if v_invitation.invited_email is null
     or lower(btrim(v_invitation.invited_email))
        <> lower(btrim(coalesce(auth.email(), ''))) then
    raise exception 'invitation email does not match authenticated user';
  end if;

  if exists (
    select 1
    from public.family_members
    where auth_user_id = auth.uid()
  ) then
    raise exception 'user already belongs to a family';
  end if;

  select count(*)
  into v_member_count
  from public.family_members
  where family_id = v_invitation.family_id;

  if v_member_count >= 6 then
    raise exception 'family capacity exceeded';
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
      auth.jwt() -> 'user_metadata' ->> 'name',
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

revoke all on function public.accept_family_invitation(text) from public;
grant execute on function public.accept_family_invitation(text) to authenticated;

drop function if exists public.create_family_invitation(uuid);

create function public.create_family_invitation(
  p_family_id uuid,
  p_invited_email text
)
returns table(id uuid, token text, expires_at timestamptz)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_token text;
  v_expiry timestamptz;
  v_invitation public.family_invitations;
begin
  if not public.is_family_admin(p_family_id) then
    raise exception 'not authorized';
  end if;

  if nullif(btrim(p_invited_email), '') is null then
    raise exception 'invited email required';
  end if;

  if (
    select count(*)
    from public.family_members
    where family_id = p_family_id
  ) >= 6 then
    raise exception 'family capacity exceeded';
  end if;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_expiry := timezone('utc', now()) + interval '7 days';

  insert into public.family_invitations(
    family_id,
    token,
    invited_email,
    created_by,
    expires_at
  )
  values (
    p_family_id,
    v_token,
    lower(btrim(p_invited_email)),
    auth.uid(),
    v_expiry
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
set search_path = public
as $$
declare
  v_invitation public.family_invitations;
  v_member_count integer;
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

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
    coalesce(auth.jwt() -> 'user_metadata' ->> 'name',
             split_part(coalesce(auth.email(), 'Membre'), '@', 1)),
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

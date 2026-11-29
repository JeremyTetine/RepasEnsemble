create table if not exists public.food_preferences (
  family_id uuid not null references public.families(id) on delete cascade,
  member_id text not null references public.family_members(id) on delete cascade,
  preferences text[] not null default '{}',
  allergies text[] not null default '{}',
  dislikes text[] not null default '{}',
  restrictions text[] not null default '{}',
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

create index if not exists family_invitations_family_id_idx
  on public.family_invitations(family_id);

alter table public.food_preferences enable row level security;
alter table public.family_invitations enable row level security;

create or replace function public.is_family_member(p_family_id uuid)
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
  );
$$;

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
  );
$$;

create or replace function public.is_own_family_member(p_family_id uuid, p_member_id text)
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
      and fm.id = p_member_id
      and fm.auth_user_id = auth.uid()
  );
$$;

drop policy if exists "family members read preferences" on public.food_preferences;
create policy "family members read preferences"
on public.food_preferences
for select
to authenticated
using (public.is_family_member(family_id));

drop policy if exists "members insert own preferences" on public.food_preferences;
create policy "members insert own preferences"
on public.food_preferences
for insert
to authenticated
with check (public.is_own_family_member(family_id, member_id));

drop policy if exists "members modify own preferences" on public.food_preferences;
create policy "members modify own preferences"
on public.food_preferences
for update
to authenticated
using (public.is_own_family_member(family_id, member_id))
with check (public.is_own_family_member(family_id, member_id));

drop policy if exists "members delete own preferences" on public.food_preferences;
create policy "members delete own preferences"
on public.food_preferences
for delete
to authenticated
using (public.is_own_family_member(family_id, member_id));

drop policy if exists "admins create invitations" on public.family_invitations;
create policy "admins create invitations"
on public.family_invitations
for insert
to authenticated
with check (public.is_family_admin(family_id));

drop policy if exists "admins read invitations" on public.family_invitations;
create policy "admins read invitations"
on public.family_invitations
for select
to authenticated
using (public.is_family_admin(family_id));

drop policy if exists "admins revoke invitations" on public.family_invitations;
create policy "admins revoke invitations"
on public.family_invitations
for update
to authenticated
using (public.is_family_admin(family_id))
with check (public.is_family_admin(family_id));

create or replace function public.enforce_family_capacity()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  current_count integer;
  admin_count integer;
begin
  perform pg_advisory_xact_lock(hashtext(coalesce(new.family_id::text, '')));
  select count(*), count(*) filter (where role = 'admin')
  into current_count, admin_count
  from public.family_members
  where family_id = new.family_id;

  if tg_op = 'INSERT' then
    current_count := current_count + 1;
  elsif new.family_id <> old.family_id then
    current_count := current_count + 1;
  end if;

  if current_count > 6 then
    raise exception 'family capacity exceeded';
  end if;

  if tg_op = 'INSERT' and new.role = 'admin' then
    if admin_count > 0 then
      raise exception 'family already has an administrator';
    end if;
  end if;

  if tg_op = 'UPDATE' and new.role = 'admin' and old.role <> 'admin' then
    if admin_count > 0 then
      raise exception 'family already has an administrator';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists family_members_capacity_trigger on public.family_members;
create trigger family_members_capacity_trigger
before insert or update of role, family_id
on public.family_members
for each row execute function public.enforce_family_capacity();

create or replace function public.create_family_invitation(p_family_id uuid)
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

  if (select count(*) from public.family_members where family_id = p_family_id) >= 6 then
    raise exception 'family capacity exceeded';
  end if;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_expiry := timezone('utc', now()) + interval '7 days';

  insert into public.family_invitations(family_id, token, created_by, expires_at)
  values (p_family_id, v_token, auth.uid(), v_expiry)
  returning * into v_invitation;

  return query
  select v_invitation.id, v_invitation.token, v_invitation.expires_at;
end;
$$;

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

revoke all on function public.create_family_invitation(uuid) from public;
grant execute on function public.create_family_invitation(uuid) to authenticated;

revoke all on function public.accept_family_invitation(text) from public;
grant execute on function public.accept_family_invitation(text) to authenticated;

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

  if btrim(coalesce(p_name, '')) = '' then
    raise exception 'family name required';
  end if;

  if exists (
    select 1
    from public.family_members
    where auth_user_id = auth.uid()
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
    coalesce(auth.jwt() -> 'user_metadata' ->> 'name',
             split_part(coalesce(auth.email(), 'Membre'), '@', 1)),
    'admin',
    auth.uid()
  );

  return query select v_family_id, v_member_id;
end;
$$;

revoke all on function public.create_family(text) from public;
grant execute on function public.create_family(text) to authenticated;

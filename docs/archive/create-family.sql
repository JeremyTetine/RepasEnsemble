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

-- Actions d'administration de la famille pilotées par des RPC
-- SECURITY DEFINER, car les policies RLS existantes n'autorisent pas
-- l'UPDATE/DELETE direct sur family_members ni l'UPDATE sur families.
--
-- Trois fonctions :
--   * rename_family(p_family_id, p_name)
--       renomme la famille, réservé à l'administrateur.
--   * set_member_access_role(p_member_id, p_access_role)
--       passe un membre en « membre » complet ou « invite » (lecture seule).
--       Réservé à l'administrateur ; la cible ne peut pas être admin.
--   * remove_family_member(p_member_id)
--       retire un membre de la famille. Réservé à l'administrateur ;
--       la cible ne peut pas être admin (la famille doit garder
--       son administrateur).
--
-- Toutes vérifient auth.uid() et le rôle admin via is_family_admin().
-- Aucune table ni donnée existante n'est modifiée : seules les
-- fonctions sont ajoutées. Un échec laisse tout inchangé.

create or replace function public.rename_family(
  p_family_id uuid,
  p_name text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;
  if not public.is_family_admin(p_family_id) then
    raise exception 'family admin required';
  end if;
  if p_name is null or length(trim(p_name)) = 0 or length(p_name) > 60 then
    raise exception 'invalid family name';
  end if;
  update public.families
  set name = trim(p_name)
  where id = p_family_id;
end;
$$;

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

  select fm.id, fm.family_id, fm.role
  into v_member
  from public.family_members fm
  where fm.id = p_member_id;

  if v_member.id is null then
    raise exception 'member not found';
  end if;
  if v_member.role = 'admin' then
    raise exception 'cannot change admin role';
  end if;
  if not public.is_family_admin(v_member.family_id) then
    raise exception 'family admin required';
  end if;

  update public.family_members
  set access_role = p_access_role
  where id = p_member_id;
end;
$$;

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

  select fm.id, fm.family_id, fm.role
  into v_member
  from public.family_members fm
  where fm.id = p_member_id;

  if v_member.id is null then
    raise exception 'member not found';
  end if;
  if v_member.role = 'admin' then
    raise exception 'cannot remove admin';
  end if;
  if not public.is_family_admin(v_member.family_id) then
    raise exception 'family admin required';
  end if;

  delete from public.family_members where id = p_member_id;
end;
$$;

revoke all on function public.rename_family(uuid, text) from public, anon;
grant execute on function public.rename_family(uuid, text) to authenticated;

revoke all on function public.set_member_access_role(text, text) from public, anon;
grant execute on function public.set_member_access_role(text, text) to authenticated;

revoke all on function public.remove_family_member(text) from public, anon;
grant execute on function public.remove_family_member(text) to authenticated;

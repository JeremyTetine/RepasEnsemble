-- Permet à un compte de quitter UNE de ses familles (un compte peut
-- appartenir à plusieurs familles : la fonction cible la famille
-- passée en paramètre au lieu de prendre une ligne arbitraire).
--
-- Règles :
--   * Seul membre de la famille  -> la famille est supprimée
--     (les tables métier sont en on delete cascade).
--   * Membre non administrateur -> seule sa ligne family_members
--     est supprimée.
--   * Administrateur (propriétaire) avec d'autres membres -> refusé :
--     la famille n'a qu'un seul admin par conception, il ne peut pas
--     partir en laissant les autres sans administrateur.
--
-- La fonction est additive : aucune table ni donnée existante
-- n'est modifiée, et un échec laisse tout inchangé (transaction).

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

  select fm.id, fm.family_id, fm.role
  into v_member
  from public.family_members fm
  where fm.auth_user_id = v_user_id
    and fm.family_id = p_family_id;

  if v_member.id is null then
    raise exception 'not a family member';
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

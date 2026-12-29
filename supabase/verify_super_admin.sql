-- Vérification post-migration super_admin (lecture seule).
-- À exécuter dans le SQL Editor après 20261231030000_global_super_admin.sql.

-- 1. Le registre contient bien le compte de Jérémy (1 ligne attendue).
select user_id from public.super_admins;

-- 2. Une ligne superadmin par famille existante :
--    le compte doit égaler le nombre de familles.
select
  (select count(*) from public.families) as nb_familles,
  (select count(*) from public.family_members where is_super_admin)
    as nb_lignes_superadmin,
  (select count(*) from public.family_members where is_super_admin)
    = (select count(*) from public.families) as ok_egalite;

-- 3. Détail : chaque famille a exactement une ligne superadmin,
--    et le propriétaire/admin familial est inchangé.
select
  f.id as family_id,
  f.name as famille,
  f.owner_user_id,
  count(fm.id) filter (where fm.is_super_admin) as superadmins,
  count(fm.id) filter (where fm.role = 'admin') as admins
from public.families f
left join public.family_members fm on fm.family_id = f.id
group by f.id, f.name, f.owner_user_id
order by f.name;

-- 4. is_super_admin() avec le JWT de Jérémy doit retourner true ;
--    avec un autre compte, false (à tester connecté).
select public.is_super_admin() as is_super_admin;

-- 5. Aucune ligne superadmin orpheline (family_id inexistant).
select fm.id, fm.family_id
from public.family_members fm
where fm.is_super_admin
  and not exists (select 1 from public.families f where f.id = fm.family_id);

-- 6. Unicité de l'administrateur familial : après la migration de
--    normalisation, chaque famille doit avoir au plus un admin
--    (sauf cas particulier documenté : superadmin ET propriétaire).
select f.id as family_id, f.name as famille, count(fm.id) as admins
from public.families f
join public.family_members fm
  on fm.family_id = f.id and fm.role = 'admin'
group by f.id, f.name
having count(fm.id) > 1;

-- Normalisation des rôles après l'arrivée du superadministrateur.
--
-- Contexte : la migration super_admin a conservé les rôles
-- existants. Résultat possible : une famille où le compte
-- superadmin possède à la fois is_super_admin ET role = 'admin'
-- en plus de l'administrateur familial « historique » — ce qui
-- viole la règle « un seul admin par famille ».
--
-- Le rôle 'admin' du superadmin est redondant : is_family_admin()
-- lui donne déjà tous les droits d'administration dans toutes les
-- familles. On le rétrograde donc à 'member' pour rétablir
-- l'unicité de l'administrateur familial.
--
-- Garde-fous :
--   * on ne touche PAS la ligne si le superadmin est le
--     propriétaire (families.owner_user_id) de la famille ;
--   * on ne rétrograde QUE si un autre admin subsiste dans la
--     famille (jamais de famille sans administrateur).
--
-- Aucune autre donnée n'est modifiée : seules les lignes
-- family_members.is_super_admin = true avec role = 'admin'
-- concernedes sont rétrogradées. Idempotent : une seconde
-- exécution ne trouve plus rien à changer.

update public.family_members fm
set role = 'member'
from public.families f
where f.id = fm.family_id
  and fm.is_super_admin = true
  and fm.role = 'admin'
  and f.owner_user_id is distinct from fm.auth_user_id
  and exists (
    select 1
    from public.family_members other
    where other.family_id = fm.family_id
      and other.role = 'admin'
      and other.id <> fm.id
  );

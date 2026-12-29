import type { FamilyMember } from '@/contexts/UserContext';

// Un membre « invite » consulte l'app en lecture seule : il peut voir
// le sondage, le calendrier, l'historique et la carte, mais aucune
// donnée partagée ne doit être modifiée depuis son compte.
export function isReadOnlyMember(
  member: Pick<FamilyMember, 'accessRole'> | null | undefined
) {
  return member?.accessRole === 'invite';
}

// Le superadministrateur global a role = 'member' dans chaque
// famille (la règle « un seul admin = propriétaire » est
// préservée) mais administre partout : is_family_admin() le
// reconnaît côté serveur, et l'interface doit faire de même.
export function isFamilyAdmin(
  member: Pick<FamilyMember, 'role' | 'isSuperAdmin'> | null | undefined
) {
  return member?.role === 'admin' || member?.isSuperAdmin === true;
}

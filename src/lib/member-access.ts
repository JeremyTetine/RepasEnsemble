import type { FamilyMember } from '@/contexts/UserContext';

// Un membre « invite » consulte l'app en lecture seule : il peut voir
// le sondage, le calendrier, l'historique et la carte, mais aucune
// donnée partagée ne doit être modifiée depuis son compte.
export function isReadOnlyMember(
  member: Pick<FamilyMember, 'accessRole'> | null | undefined
) {
  return member?.accessRole === 'invite';
}

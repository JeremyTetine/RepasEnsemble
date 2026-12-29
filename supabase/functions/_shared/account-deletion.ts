// Logique pure de suppression de compte, testable hors Deno.

export type MembershipRow = {
  id: string;
  family_id: string;
  auth_user_id: string | null;
  role: string;
};

/** Membre lu dans family_members, toutes appartenances confondues. */
export type FamilyMemberLite = {
  id: string;
  family_id: string;
  auth_user_id: string | null;
  role: string;
};

export type OwnerTransfer = {
  familyId: string;
  newOwnerId: string;
};

export type DeletionPlan =
  | { status: 'blocked'; reason: 'admin' | 'owner_without_admin' }
  | {
      status: 'ok';
      // Familles où l'utilisateur est le seul membre : supprimées
      // en cascade avec toutes leurs données.
      deleteFamilyIds: string[];
      // Lignes family_members à anonymiser ('Ancien membre') dans
      // les familles qui continuent : l'historique reste lisible.
      anonymizeMemberIds: string[];
      // Propriétés à transmettre à un autre admin de la famille.
      transferOwner: OwnerTransfer[];
    };

/**
 * Un compte admin ne peut pas être supprimé tant qu'il administre
 * une famille : il doit d'abord transférer l'administration ou
 * quitter la famille (leave_family gère le cas « dernier membre »).
 * Le superadmin a role = 'member' : non concerné.
 */
export function hasBlockingAdminMembership(
  memberships: MembershipRow[]
): boolean {
  return memberships.some(membership => membership.role === 'admin');
}

/**
 * Planifie la suppression :
 * - une famille est supprimée si TOUS ses membres appartiennent au
 *   compte (auth_user_id = userId) — cas « dernier membre » ;
 * - sinon les lignes du compte sont anonymisées et les données
 *   partagées (réponses, menus, historique) survivent ;
 * - si le compte est owner_user_id d'une famille conservée, la
 *   propriété est transmise à un autre admin ; sans autre admin,
 *   la suppression est refusée (jamais de famille sans propriétaire
 *   ni de propriétaire sans droits).
 */
export function planAccountDeletion(
  userId: string,
  memberships: MembershipRow[],
  familyMembers: FamilyMemberLite[],
  ownedFamilyIds: string[]
): DeletionPlan {
  if (hasBlockingAdminMembership(memberships)) {
    return { status: 'blocked', reason: 'admin' };
  }

  const familyIds = [...new Set(memberships.map(m => m.family_id))];
  const membersByFamily = new Map<string, FamilyMemberLite[]>();
  for (const member of familyMembers) {
    const list = membersByFamily.get(member.family_id) ?? [];
    list.push(member);
    membersByFamily.set(member.family_id, list);
  }

  // Familles où tous les membres appartiennent au compte → suppression.
  const deleteFamilyIds: string[] = [];
  const survivingFamilyIds: string[] = [];
  for (const familyId of familyIds) {
    const members = membersByFamily.get(familyId) ?? [];
    const onlyMine =
      members.length > 0 &&
      members.every(member => member.auth_user_id === userId);
    (onlyMine ? deleteFamilyIds : survivingFamilyIds).push(familyId);
  }

  // Propriété : transfert à un autre admin, ou refus si aucun.
  const transferOwner: OwnerTransfer[] = [];
  for (const familyId of ownedFamilyIds) {
    if (deleteFamilyIds.includes(familyId)) continue;
    const members = membersByFamily.get(familyId) ?? [];
    const otherAdmin = members.find(
      member =>
        member.role === 'admin' &&
        member.auth_user_id !== null &&
        member.auth_user_id !== userId
    );
    if (!otherAdmin?.auth_user_id) {
      return { status: 'blocked', reason: 'owner_without_admin' };
    }
    transferOwner.push({
      familyId,
      newOwnerId: otherAdmin.auth_user_id,
    });
  }

  const anonymizeMemberIds = memberships
    .filter(m => survivingFamilyIds.includes(m.family_id))
    .map(m => m.id);

  return {
    status: 'ok',
    deleteFamilyIds,
    anonymizeMemberIds,
    transferOwner,
  };
}

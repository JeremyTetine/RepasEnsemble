// Logique pure de suppression de compte, testable hors Deno.

export type MembershipRow = {
  id: string;
  family_id: string;
  role: string;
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
 * Familles qui n'ont plus aucun membre après le retrait des
 * appartenances de l'utilisateur : elles doivent être supprimées
 * (cascade) pour ne pas rester orphelines.
 * `remainingCounts` associe family_id → nombre de membres restants.
 */
export function findEmptyFamilyIds(
  familyIds: string[],
  remainingCounts: Map<string, number>
): string[] {
  return [...new Set(familyIds)].filter(
    familyId => (remainingCounts.get(familyId) ?? 0) === 0
  );
}

export type CreatedFamily = {
  family_id: string;
  member_id: string;
};

export type CreatedFamilyMember = {
  id: string;
  family_id: string;
  auth_user_id: string;
  name: string;
  role: string;
};

export async function createFamilyForAuthenticatedUser(
  createFamily: (name: string) => Promise<unknown>,
  name: string
): Promise<CreatedFamily> {
  const cleanName = name.trim();
  if (!cleanName) throw new Error('Entre le nom de ta famille.');

  const result = await createFamily(cleanName);
  const row = Array.isArray(result) ? result[0] : null;
  if (
    !row ||
    typeof row.family_id !== 'string' ||
    typeof row.member_id !== 'string'
  ) {
    throw new Error('Le service n’a pas confirmé la création de la famille.');
  }

  return {
    family_id: row.family_id,
    member_id: row.member_id,
  };
}

export function verifyCreatedFamilyOwner(
  member: CreatedFamilyMember | null,
  family: CreatedFamily,
  authenticatedUserId: string
): CreatedFamilyMember {
  if (!member) {
    throw new Error('Le membre administrateur n’a pas été retrouvé.');
  }
  if (
    member.id !== family.member_id ||
    member.family_id !== family.family_id ||
    member.auth_user_id !== authenticatedUserId
  ) {
    throw new Error(
      'Le membre créé ne correspond pas au compte connecté et à sa famille.'
    );
  }
  if (member.role !== 'admin') {
    throw new Error(
      'La famille a été créée, mais le compte connecté n’a pas reçu le rôle administrateur.'
    );
  }

  return member;
}

export function familyCreationErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
      ? error.code
      : '';
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' &&
          error !== null &&
          'message' in error &&
          typeof error.message === 'string'
        ? error.message
        : '';
  const normalized = message.toLowerCase();

  if (
    code === 'PGRST202' ||
    normalized.includes('could not find the function') ||
    normalized.includes('schema cache')
  ) {
    return 'Le service de création de famille n’est pas installé sur Supabase. Les migrations locales doivent être vérifiées puis appliquées par un administrateur.';
  }
  if (
    normalized.includes('authentication required') ||
    normalized.includes('jwt')
  ) {
    return 'Ta session a expiré. Reconnecte-toi puis réessaie.';
  }
  if (normalized.includes('user already belongs to a family')) {
    return 'Ce compte est déjà associé à une famille. Recharge l’application pour vérifier son accès.';
  }
  if (normalized.includes('family name required')) {
    return 'Entre le nom de ta famille.';
  }
  if (normalized.includes('failed to fetch') || normalized.includes('network')) {
    return 'Le service est momentanément inaccessible. Vérifie ta connexion puis réessaie.';
  }

  return message
    ? `La famille n’a pas pu être créée. ${message}`
    : 'La famille n’a pas pu être créée. Vérifie ta connexion et réessaie.';
}

import type { SupportedStorage } from '@supabase/supabase-js';

export const PENDING_INVITATION_STORAGE_KEY = '@repas_pending_invitation';

type InvitationStorage = Pick<
  SupportedStorage,
  'getItem' | 'removeItem' | 'setItem'
>;
type AcceptInvitation = (token: string) => Promise<string | null>;
type PendingAcceptanceState = {
  activeCalls: number;
  inFlight: Map<string, Promise<string>>;
  acceptedFamilyIds: Map<string, string>;
};

const pendingAcceptanceStates = new WeakMap<
  InvitationStorage,
  PendingAcceptanceState
>();

function getPendingAcceptanceState(
  storage: InvitationStorage
): PendingAcceptanceState {
  let state = pendingAcceptanceStates.get(storage);
  if (!state) {
    state = {
      activeCalls: 0,
      inFlight: new Map(),
      acceptedFamilyIds: new Map(),
    };
    pendingAcceptanceStates.set(storage, state);
  }
  return state;
}

function beginPendingAcceptance(
  storage: InvitationStorage
): PendingAcceptanceState {
  const state = getPendingAcceptanceState(storage);
  state.activeCalls += 1;
  return state;
}

function finishPendingAcceptance(state: PendingAcceptanceState): void {
  state.activeCalls -= 1;
  if (state.activeCalls === 0) {
    state.acceptedFamilyIds.clear();
  }
}

export const FAMILY_PLANNING_ROUTE = '/';

export function getInitialAppUrl(
  linkingUrl: string | null,
  browserUrl?: string | null
): string | null {
  return linkingUrl?.trim() || browserUrl?.trim() || null;
}

export async function savePendingFamilyInvitation(
  storage: InvitationStorage,
  token: string
): Promise<void> {
  const cleanToken = token.trim();
  if (!cleanToken) throw new Error('Le lien ne contient aucun code.');

  await storage.setItem(PENDING_INVITATION_STORAGE_KEY, cleanToken);
}

export class InvitationAcceptedCleanupError extends Error {
  constructor(
    readonly familyId: string,
    readonly token: string
  ) {
    super('Invitation accepted, but its saved link could not be cleared.');
    this.name = 'InvitationAcceptedCleanupError';
  }
}

export function getFamilyInvitationErrorMessage(error: unknown): string {
  if (error instanceof InvitationAcceptedCleanupError) {
    return 'Invitation acceptée, mais impossible d’effacer le lien enregistré sur cet appareil.';
  }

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

  if (normalized.includes('invalid or expired invitation')) {
    return 'Cette invitation est invalide, expirée ou déjà utilisée.';
  }
  if (normalized.includes('invitation email does not match')) {
    return 'Cette invitation a été envoyée à une autre adresse e-mail.';
  }
  if (normalized.includes('already belongs to this family')) {
    return 'Cette personne fait déjà partie de cette famille.';
  }
  if (normalized.includes('already belongs to a family')) {
    return 'Ce compte est déjà associé à une famille.';
  }
  if (normalized.includes('family capacity exceeded')) {
    return 'Cette famille a atteint sa limite de membres.';
  }
  if (normalized.includes('not authorized')) {
    return 'Seul un administrateur de cette famille peut gérer les invitations.';
  }
  return message || 'Impossible d’accepter cette invitation.';
}

export function getFamilyInvitationToken(url: string): string | null {
  try {
    const parsedUrl = new URL(url);
    const route = `${parsedUrl.hostname}${parsedUrl.pathname}`
      .toLowerCase()
      .replace(/\/+$/, '');
    const isInvitationRoute = route === 'invite' || route.endsWith('/invite');
    if (!isInvitationRoute) return null;

    return parsedUrl.searchParams.get('token')?.trim() || null;
  } catch {
    return null;
  }
}

export async function acceptFamilyInvitation(
  token: string,
  accept: AcceptInvitation
): Promise<string> {
  const cleanToken = token.trim();
  if (!cleanToken) throw new Error('Le lien ne contient aucun code.');

  const familyId = await accept(cleanToken);
  if (!familyId) throw new Error('Invitation non acceptée.');

  return familyId;
}

export async function clearPendingFamilyInvitation(
  storage: InvitationStorage,
  expectedToken?: string
): Promise<void> {
  if (expectedToken !== undefined) {
    const storedToken = await storage.getItem(PENDING_INVITATION_STORAGE_KEY);
    if (storedToken !== expectedToken) return;
  }

  try {
    await storage.removeItem(PENDING_INVITATION_STORAGE_KEY);
  } catch {
    await storage.setItem(PENDING_INVITATION_STORAGE_KEY, '');
  }
}

export async function acceptPendingFamilyInvitation(
  storage: InvitationStorage,
  accept: AcceptInvitation,
  authenticatedUserId: string
): Promise<string | null> {
  const state = beginPendingAcceptance(storage);
  try {
    const token = await storage.getItem(PENDING_INVITATION_STORAGE_KEY);
    if (!token) return null;

    return await acceptFamilyInvitationWithState(
      storage,
      token,
      accept,
      authenticatedUserId,
      state
    );
  } finally {
    finishPendingAcceptance(state);
  }
}

export async function acceptFamilyInvitationOnce(
  storage: InvitationStorage,
  token: string,
  accept: AcceptInvitation,
  authenticatedUserId: string
): Promise<string> {
  const state = beginPendingAcceptance(storage);
  try {
    return await acceptFamilyInvitationWithState(
      storage,
      token,
      accept,
      authenticatedUserId,
      state
    );
  } finally {
    finishPendingAcceptance(state);
  }
}

async function acceptFamilyInvitationWithState(
  storage: InvitationStorage,
  token: string,
  accept: AcceptInvitation,
  authenticatedUserId: string,
  state: PendingAcceptanceState
): Promise<string> {
  const cleanToken = token.trim();
  const cleanUserId = authenticatedUserId.trim();
  if (!cleanUserId) throw new Error('Une session doit être active.');
  if (!cleanToken) throw new Error('Le lien ne contient aucun code.');

  const acceptanceKey = JSON.stringify([cleanUserId, cleanToken]);

  const clearAcceptedToken = async (familyId: string) => {
    try {
      await clearPendingFamilyInvitation(storage, cleanToken);
    } catch {
      throw new InvitationAcceptedCleanupError(familyId, cleanToken);
    }
  };

  const acceptedFamilyId = state.acceptedFamilyIds.get(acceptanceKey);
  if (acceptedFamilyId) {
    await clearAcceptedToken(acceptedFamilyId);
    return acceptedFamilyId;
  }

  const existingAcceptance = state.inFlight.get(acceptanceKey);
  if (existingAcceptance) return existingAcceptance;

  const acceptance = (async () => {
    const familyId = await acceptFamilyInvitation(cleanToken, accept);
    state.acceptedFamilyIds.set(acceptanceKey, familyId);
    await clearAcceptedToken(familyId);
    return familyId;
  })();
  state.inFlight.set(acceptanceKey, acceptance);

  try {
    return await acceptance;
  } finally {
    if (state.inFlight.get(acceptanceKey) === acceptance) {
      state.inFlight.delete(acceptanceKey);
    }
  }
}

export function assertInvitationFamilyMatch(
  memberFamilyId: string,
  invitedFamilyId: string
): void {
  if (memberFamilyId !== invitedFamilyId) {
    throw new Error(
      'Le compte n’est pas associé à la famille de cette invitation.'
    );
  }
}

export async function navigateToPlanningAfterInvitation(
  familyId: string | null,
  loadMember: () => Promise<boolean>,
  navigate: (route: typeof FAMILY_PLANNING_ROUTE) => void
): Promise<boolean> {
  if (!familyId || !(await loadMember())) return false;

  navigate(FAMILY_PLANNING_ROUTE);
  return true;
}

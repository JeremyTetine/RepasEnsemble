import { describe, expect, it, vi } from 'vitest';
import {
  acceptFamilyInvitation,
  acceptFamilyInvitationOnce,
  acceptPendingFamilyInvitation,
  assertInvitationFamilyMatch,
  clearPendingFamilyInvitation,
  FAMILY_PLANNING_ROUTE,
  getInitialAppUrl,
  getFamilyInvitationErrorMessage,
  getFamilyInvitationToken,
  InvitationAcceptedCleanupError,
  navigateToPlanningAfterInvitation,
  PENDING_INVITATION_STORAGE_KEY,
  savePendingFamilyInvitation,
} from './family-invitation';

describe('getInitialAppUrl', () => {
  it('uses the browser URL when Linking has no initial URL', () => {
    expect(
      getInitialAppUrl(
        null,
        'https://repasensemble.expo.app/invite?token=abc123'
      )
    ).toBe('https://repasensemble.expo.app/invite?token=abc123');
    expect(
      getInitialAppUrl(
        '',
        'https://repasensemble.expo.app/invite?token=abc123'
      )
    ).toBe('https://repasensemble.expo.app/invite?token=abc123');
  });

  it('prefers the URL returned by Linking', () => {
    expect(
      getInitialAppUrl(
        'repasensemble://invite?token=abc123',
        'https://repasensemble.expo.app/'
      )
    ).toBe('repasensemble://invite?token=abc123');
  });
});

describe('getFamilyInvitationToken', () => {
  it('reads an invitation token from web and native links', () => {
    expect(
      getFamilyInvitationToken(
        'https://repasensemble.expo.app/invite?token=abc123'
      )
    ).toBe('abc123');
    expect(
      getFamilyInvitationToken('repasensemble://invite?token=abc123')
    ).toBe('abc123');
    expect(
      getFamilyInvitationToken(
        'exp://127.0.0.1:8081/--/invite?token=abc123'
      )
    ).toBe('abc123');
  });

  it('returns null for malformed links or missing tokens', () => {
    expect(getFamilyInvitationToken('not a url')).toBeNull();
    expect(getFamilyInvitationToken('https://repasensemble.expo.app/invite'))
      .toBeNull();
    expect(
      getFamilyInvitationToken(
        'https://repasensemble.expo.app/?token=not-an-invitation'
      )
    ).toBeNull();
  });
});

describe('acceptFamilyInvitation', () => {
  it('returns the family id after a successful acceptance', async () => {
    const accept = vi.fn().mockResolvedValue('family-1');

    await expect(acceptFamilyInvitation(' token-1 ', accept)).resolves.toBe(
      'family-1'
    );
    expect(accept).toHaveBeenCalledWith('token-1');
  });

  it('surfaces acceptance errors and empty results', async () => {
    const error = new Error('Invitation invalide ou expirée.');
    await expect(
      acceptFamilyInvitation('token-1', vi.fn().mockRejectedValue(error))
    ).rejects.toBe(error);
    await expect(
      acceptFamilyInvitation('token-1', vi.fn().mockResolvedValue(null))
    ).rejects.toThrow('Invitation non acceptée.');
  });

  it.each([
    'invitation email does not match authenticated user',
    'invalid or expired invitation',
    'user already belongs to a family',
  ])('surfaces server rejection: %s', async message => {
    await expect(
      acceptFamilyInvitation(
        'token-1',
        vi.fn().mockRejectedValue(new Error(message))
      )
    ).rejects.toThrow(message);
  });

  it('translates invalid, expired, used, and mismatched-email errors', () => {
    expect(
      getFamilyInvitationErrorMessage(
        new Error('invalid or expired invitation')
      )
    ).toContain('invalide, expirée ou déjà utilisée');
    expect(
      getFamilyInvitationErrorMessage(
        new Error('invitation email does not match authenticated user')
      )
    ).toContain('autre adresse e-mail');
  });
});

describe('acceptPendingFamilyInvitation', () => {
  it('preserves a web invitation until a later login can accept it', async () => {
    const storedValues = new Map<string, string>();
    const initialUrl = getInitialAppUrl(
      null,
      'https://repasensemble.expo.app/invite?token=token-1'
    );
    const storage = {
      getItem: vi.fn(async (key: string) => storedValues.get(key) ?? null),
      removeItem: vi.fn(async (key: string) => {
        storedValues.delete(key);
      }),
      setItem: vi.fn(async (key: string, value: string) => {
        storedValues.set(key, value);
      }),
    };

    expect(initialUrl).not.toBeNull();
    const token = getFamilyInvitationToken(initialUrl ?? '');
    expect(token).toBe('token-1');
    await savePendingFamilyInvitation(storage, token ?? '');
    const accept = vi.fn().mockResolvedValue('family-1');

    await expect(
      acceptPendingFamilyInvitation(storage, accept, 'user-1')
    ).resolves.toBe('family-1');
    expect(storage.setItem).toHaveBeenCalledWith(
      PENDING_INVITATION_STORAGE_KEY,
      'token-1'
    );
    expect(accept).toHaveBeenCalledWith('token-1');
  });

  it('accepts a saved invitation when an authenticated session is already active', async () => {
    const storage = {
      getItem: vi.fn().mockResolvedValue('token-1'),
      removeItem: vi.fn().mockResolvedValue(undefined),
      setItem: vi.fn(),
    };
    const accept = vi.fn().mockResolvedValue('family-1');

    await expect(
      acceptPendingFamilyInvitation(storage, accept, 'user-1')
    ).resolves.toBe('family-1');
    expect(accept).toHaveBeenCalledOnce();
  });

  it('coalesces overlapping acceptance requests for the same token', async () => {
    const storage = {
      getItem: vi.fn().mockResolvedValue('token-1'),
      removeItem: vi.fn().mockResolvedValue(undefined),
      setItem: vi.fn(),
    };
    let resolveAcceptance!: (familyId: string) => void;
    const accept = vi.fn(() => {
      if (accept.mock.calls.length > 1) {
        return Promise.resolve('family-1');
      }
      return new Promise<string>(resolve => {
        resolveAcceptance = resolve;
      });
    });

    const first = acceptPendingFamilyInvitation(storage, accept, 'user-1');
    const second = acceptPendingFamilyInvitation(storage, accept, 'user-1');
    await vi.waitFor(() => expect(accept).toHaveBeenCalledOnce());
    resolveAcceptance('family-1');

    await expect(Promise.all([first, second])).resolves.toEqual([
      'family-1',
      'family-1',
    ]);
    expect(accept).toHaveBeenCalledOnce();
  });

  it('does not re-accept a token after acceptance while a stale read is pending', async () => {
    let resolveStaleRead!: (token: string) => void;
    const staleRead = new Promise<string>(resolve => {
      resolveStaleRead = resolve;
    });
    let storedToken: string | null = 'token-1';
    let readCount = 0;
    const storage = {
      getItem: vi.fn(() => {
        readCount += 1;
        if (readCount === 1) return Promise.resolve('token-1');
        if (readCount === 2) return staleRead;
        return Promise.resolve(storedToken);
      }),
      removeItem: vi.fn(async () => {
        storedToken = null;
      }),
      setItem: vi.fn(),
    };
    let resolveAcceptance!: (familyId: string) => void;
    const accept = vi.fn(() => {
      if (accept.mock.calls.length > 1) {
        return Promise.resolve('family-1');
      }
      return new Promise<string>(resolve => {
        resolveAcceptance = resolve;
      });
    });

    const first = acceptPendingFamilyInvitation(storage, accept, 'user-1');
    await vi.waitFor(() => expect(accept).toHaveBeenCalledOnce());
    const second = acceptPendingFamilyInvitation(storage, accept, 'user-1');
    resolveAcceptance('family-1');
    await expect(first).resolves.toBe('family-1');
    resolveStaleRead('token-1');
    await expect(second).resolves.toBe('family-1');
    expect(accept).toHaveBeenCalledOnce();
  });

  it('does not clear a different invitation saved in the meantime', async () => {
    const storage = {
      getItem: vi.fn().mockResolvedValue('new-token'),
      removeItem: vi.fn(),
      setItem: vi.fn(),
    };

    await clearPendingFamilyInvitation(storage, 'old-token');

    expect(storage.removeItem).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('removes a saved token only after Supabase accepts it', async () => {
    const storage = {
      getItem: vi.fn().mockResolvedValue('token-1'),
      removeItem: vi.fn().mockResolvedValue(undefined),
      setItem: vi.fn().mockResolvedValue(undefined),
    };
    const accept = vi.fn().mockResolvedValue('family-1');

    await expect(
      acceptPendingFamilyInvitation(storage, accept, 'user-1')
    ).resolves.toBe('family-1');
    expect(storage.getItem).toHaveBeenCalledWith(
      PENDING_INVITATION_STORAGE_KEY
    );
    expect(accept).toHaveBeenCalledWith('token-1');
    expect(storage.removeItem).toHaveBeenCalledWith(
      PENDING_INVITATION_STORAGE_KEY
    );
  });

  it('keeps the saved token when acceptance fails', async () => {
    const storage = {
      getItem: vi.fn().mockResolvedValue('token-1'),
      removeItem: vi.fn(),
      setItem: vi.fn(),
    };
    const error = new Error('Network unavailable');

    await expect(
      acceptPendingFamilyInvitation(
        storage,
        vi.fn().mockRejectedValue(error),
        'user-1'
      )
    ).rejects.toBe(error);
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  it('does not call Supabase when there is no pending token', async () => {
    const storage = {
      getItem: vi.fn().mockResolvedValue(null),
      removeItem: vi.fn(),
      setItem: vi.fn(),
    };
    const accept = vi.fn();

    await expect(
      acceptPendingFamilyInvitation(storage, accept, 'user-1')
    ).resolves.toBeNull();
    expect(accept).not.toHaveBeenCalled();
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  it('clears the token value if removing it fails after acceptance', async () => {
    const storage = {
      getItem: vi.fn().mockResolvedValue('token-1'),
      removeItem: vi.fn().mockRejectedValue(new Error('remove failed')),
      setItem: vi.fn().mockResolvedValue(undefined),
    };

    await expect(
      acceptPendingFamilyInvitation(
        storage,
        vi.fn().mockResolvedValue('family-1'),
        'user-1'
      )
    ).resolves.toBe('family-1');
    expect(storage.setItem).toHaveBeenCalledWith(
      PENDING_INVITATION_STORAGE_KEY,
      ''
    );
  });

  it('distinguishes accepted invitations from failed local cleanup', async () => {
    const storage = {
      getItem: vi.fn().mockResolvedValue('token-1'),
      removeItem: vi.fn().mockRejectedValue(new Error('remove failed')),
      setItem: vi.fn().mockRejectedValue(new Error('write failed')),
    };

    await expect(
      acceptPendingFamilyInvitation(
        storage,
        vi.fn().mockResolvedValue('family-1'),
        'user-1'
      )
    ).rejects.toMatchObject({
      name: InvitationAcceptedCleanupError.name,
      familyId: 'family-1',
      token: 'token-1',
    });
  });

  it('coalesces the invite screen and layout through the same acceptance guard', async () => {
    let resolvePendingToken!: (token: string) => void;
    const pendingTokenRead = new Promise<string>(resolve => {
      resolvePendingToken = resolve;
    });
    let pendingReadStarted = false;
    const resolvers: ((familyId: string) => void)[] = [];
    const storage = {
      getItem: vi.fn((key: string) => {
        if (key === PENDING_INVITATION_STORAGE_KEY && !pendingReadStarted) {
          pendingReadStarted = true;
          return pendingTokenRead;
        }
        return Promise.resolve('token-1');
      }),
      removeItem: vi.fn().mockResolvedValue(undefined),
      setItem: vi.fn(),
    };
    const layoutAccept = vi.fn(
      () =>
        new Promise<string>(resolve => {
          resolvers.push(resolve);
        })
    );
    const screenAccept = vi.fn(
      () =>
        new Promise<string>(resolve => {
          resolvers.push(resolve);
        })
    );

    const layoutRequest = acceptPendingFamilyInvitation(
      storage,
      layoutAccept,
      'user-1'
    );
    const screenRequest = acceptFamilyInvitationOnce(
      storage,
      'token-1',
      screenAccept,
      'user-1'
    );
    await vi.waitFor(() => expect(resolvers.length).toBeGreaterThan(0));
    resolvePendingToken('token-1');
    await Promise.resolve();
    resolvers.forEach(resolve => resolve('family-1'));

    await expect(
      Promise.all([layoutRequest, screenRequest])
    ).resolves.toEqual(['family-1', 'family-1']);
    expect(
      layoutAccept.mock.calls.length + screenAccept.mock.calls.length
    ).toBe(1);
  });

  it('does not share acceptance results across authenticated users', async () => {
    const storage = {
      getItem: vi.fn().mockResolvedValue('token-1'),
      removeItem: vi.fn().mockResolvedValue(undefined),
      setItem: vi.fn(),
    };
    const firstUserAccept = vi.fn().mockResolvedValue('family-1');
    const wrongUserAccept = vi.fn().mockResolvedValue('family-2');

    await expect(
      acceptFamilyInvitationOnce(
        storage,
        'token-1',
        firstUserAccept,
        'user-1'
      )
    ).resolves.toBe('family-1');

    await expect(
      acceptFamilyInvitationOnce(
        storage,
        'token-1',
        wrongUserAccept,
        'user-2'
      )
    ).resolves.toBe('family-2');
    expect(firstUserAccept).toHaveBeenCalledOnce();
    expect(wrongUserAccept).toHaveBeenCalledOnce();
  });

  it('does not retry after acceptance when the pending token is cleared', async () => {
    const storedValues = new Map<string, string>();
    const storage = {
      getItem: vi.fn(async (key: string) => storedValues.get(key) ?? null),
      removeItem: vi.fn(async (key: string) => {
        storedValues.delete(key);
      }),
      setItem: vi.fn(async (key: string, value: string) => {
        storedValues.set(key, value);
      }),
    };
    const accept = vi.fn().mockResolvedValue('family-1');

    await savePendingFamilyInvitation(storage, 'token-1');
    await expect(
      acceptPendingFamilyInvitation(storage, accept, 'user-1')
    ).resolves.toBe('family-1');

    await expect(
      acceptPendingFamilyInvitation(storage, accept, 'user-1')
    ).resolves.toBeNull();
    expect(accept).toHaveBeenCalledOnce();
    expect(storedValues.get(PENDING_INVITATION_STORAGE_KEY)).toBeUndefined();
  });
});

describe('navigateToPlanningAfterInvitation', () => {
  it('rejects loading a member from a different family than the accepted invitation', () => {
    expect(() =>
      assertInvitationFamilyMatch('family-1', 'family-1')
    ).not.toThrow();
    expect(() =>
      assertInvitationFamilyMatch('family-2', 'family-1')
    ).toThrow('famille de cette invitation');
  });

  it('loads the invited member before opening the planning route', async () => {
    const sequence: string[] = [];
    const loadMember = vi.fn(async () => {
      sequence.push('load-member');
      return true;
    });
    const navigate = vi.fn((route: string) => {
      sequence.push(`navigate:${route}`);
    });

    await expect(
      navigateToPlanningAfterInvitation(
        'family-1',
        loadMember,
        navigate
      )
    ).resolves.toBe(true);

    expect(sequence).toEqual([
      'load-member',
      `navigate:${FAMILY_PLANNING_ROUTE}`,
    ]);
  });

  it('does not navigate without an accepted family member', async () => {
    const loadMember = vi.fn().mockResolvedValue(false);
    const navigate = vi.fn();

    await expect(
      navigateToPlanningAfterInvitation(
        'family-1',
        loadMember,
        navigate
      )
    ).resolves.toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
});

import { describe, expect, it, vi } from 'vitest';
import {
  consumeSignupSignInEvent,
  getConfirmationInvitationToken,
  getEmailConfirmationRedirectUrl,
  getConfirmedUser,
  signOutCurrentSession,
  signUpForManualLogin,
} from './auth-session';

describe('getEmailConfirmationRedirectUrl', () => {
  it('uses the configured Preview origin for web confirmation', () => {
    expect(
      getEmailConfirmationRedirectUrl(
        'web',
        'https://repasensemble.expo.app',
        'https://repasensemble--staging.expo.app',
        () => 'unused',
        'invite-token'
      )
    ).toBe(
      'https://repasensemble--staging.expo.app/confirm-email?invitation_token=invite-token'
    );
  });

  it('carries the invitation through email confirmation and rejects other routes', () => {
    const confirmationUrl =
      'https://repasensemble--staging.expo.app/confirm-email?invitation_token=invite-token';

    expect(getConfirmationInvitationToken(confirmationUrl)).toBe(
      'invite-token'
    );
    expect(
      getConfirmationInvitationToken(
        'https://repasensemble--staging.expo.app/?invitation_token=invite-token'
      )
    ).toBeNull();
  });

  it('uses a secure active local web origin when no app URL is configured', () => {
    expect(
      getEmailConfirmationRedirectUrl(
        'web',
        'http://localhost:8081',
        '',
        () => 'unused'
      )
    ).toBe('http://localhost:8081/confirm-email');
  });

  it('rejects insecure non-local web origins and supports native links', () => {
    expect(() =>
      getEmailConfirmationRedirectUrl(
        'web',
        'http://example.test',
        undefined,
        () => 'unused'
      )
    ).toThrow('HTTPS');
    expect(
      getEmailConfirmationRedirectUrl(
        'ios',
        null,
        undefined,
        path => `repasensemble://${path.replace(/^\//, '')}`
      )
    ).toBe('repasensemble://confirm-email');
  });
});

describe('consumeSignupSignInEvent', () => {
  it('consumes only the automatic sign-in from signup', () => {
    const signupSessionPending = { current: true };

    expect(consumeSignupSignInEvent('SIGNED_IN', signupSessionPending)).toBe(true);
    expect(signupSessionPending.current).toBe(false);
    expect(consumeSignupSignInEvent('SIGNED_IN', signupSessionPending)).toBe(false);
  });

  it('does not consume unrelated auth events', () => {
    const signupSessionPending = { current: true };

    expect(consumeSignupSignInEvent('SIGNED_OUT', signupSessionPending)).toBe(false);
    expect(signupSessionPending.current).toBe(true);
  });
});

describe('signUpForManualLogin', () => {
  const credentials = {
    email: 'new@example.com',
    password: 'password',
    options: {
      data: { name: 'New Member' },
      emailRedirectTo: 'repasensemble://confirm-email',
    },
  };

  it('closes the session Supabase creates when email confirmation is disabled', async () => {
    const auth = {
      signUp: vi.fn().mockResolvedValue({
        data: { user: { id: 'user-1' }, session: { access_token: 'test' } },
        error: null,
      }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    };

    await expect(signUpForManualLogin(auth, credentials)).resolves.toBe(
      'login-ready'
    );
    expect(auth.signUp).toHaveBeenCalledOnce();
    expect(auth.signOut).toHaveBeenCalledOnce();
  });

  it('does not sign out when Supabase requires email confirmation', async () => {
    const auth = {
      signUp: vi.fn().mockResolvedValue({
        data: { user: { id: 'user-1' }, session: null },
        error: null,
      }),
      signOut: vi.fn(),
    };

    await expect(signUpForManualLogin(auth, credentials)).resolves.toBe(
      'confirmation-required'
    );
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('surfaces failure to close the automatic session without retrying', async () => {
    const auth = {
      signUp: vi.fn().mockResolvedValue({
        data: { user: { id: 'user-1' }, session: { access_token: 'test' } },
        error: null,
      }),
      signOut: vi.fn().mockResolvedValue({
        error: new Error('sign out failed'),
      }),
    };

    await expect(signUpForManualLogin(auth, credentials)).rejects.toThrow(
      'Le compte a été créé, mais la session automatique n’a pas pu être fermée. sign out failed'
    );
    expect(auth.signOut).toHaveBeenCalledOnce();
  });
});

describe('signOutCurrentSession', () => {
  it('signs out the active session', async () => {
    const auth = {
      signOut: vi.fn().mockResolvedValue({ error: null }),
    };

    await expect(signOutCurrentSession(auth)).resolves.toBeUndefined();
    expect(auth.signOut).toHaveBeenCalledOnce();
  });

  it('surfaces sign-out failures', async () => {
    const signOutError = new Error('sign out failed');
    const auth = {
      signOut: vi.fn().mockResolvedValue({ error: signOutError }),
    };

    await expect(signOutCurrentSession(auth)).rejects.toBe(signOutError);
  });
});

describe('getConfirmedUser', () => {
  it('signs out an unconfirmed user and does not return the account', async () => {
    const user = {
      id: 'user-1',
      email: 'test@example.com',
      email_confirmed_at: null,
    };
    const auth = {
      getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    };

    await expect(getConfirmedUser(auth)).resolves.toBeNull();
    expect(auth.signOut).toHaveBeenCalledOnce();
  });

  it('returns a server-confirmed user without signing out', async () => {
    const user = {
      id: 'user-1',
      email: 'test@example.com',
      email_confirmed_at: '2026-11-24T17:00:00.000Z',
    };
    const auth = {
      getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    };

    await expect(getConfirmedUser(auth, user.id)).resolves.toEqual(user);
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it('surfaces sign-out failures instead of accepting an unconfirmed session', async () => {
    const signOutError = new Error('sign out failed');
    const auth = {
      getUser: vi.fn().mockResolvedValue({
        data: {
          user: {
            id: 'user-1',
            email: 'test@example.com',
            email_confirmed_at: null,
          },
        },
        error: null,
      }),
      signOut: vi.fn().mockResolvedValue({ error: signOutError }),
    };

    await expect(getConfirmedUser(auth)).rejects.toBe(signOutError);
  });
});

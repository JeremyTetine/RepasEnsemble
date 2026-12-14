import { describe, expect, it, vi } from 'vitest';
import {
  establishPasswordRecoverySession,
  getPasswordRecoveryErrorMessage,
  getPasswordRecoveryRedirectUrl,
  parsePasswordRecoveryCallback,
  updateRecoveredPassword,
} from './password-recovery';

describe('getPasswordRecoveryRedirectUrl', () => {
  it('uses the active local web origin', () => {
    expect(
      getPasswordRecoveryRedirectUrl(
        'web',
        'http://localhost:8081',
        () => 'unused'
      )
    ).toBe('http://localhost:8081/reset-password');
  });

  it('uses the active Expo Hosting origin', () => {
    expect(
      getPasswordRecoveryRedirectUrl(
        'web',
        'https://repasensemble--fyemdwy1mc.expo.app',
        () => 'unused'
      )
    ).toBe(
      'https://repasensemble--fyemdwy1mc.expo.app/reset-password'
    );
  });

  it('uses a native deep link on iPhone', () => {
    expect(
      getPasswordRecoveryRedirectUrl(
        'ios',
        null,
        path => `repasensemble:///${path.replace(/^\//, '')}`
      )
    ).toBe('repasensemble:///reset-password');
  });
});

describe('parsePasswordRecoveryCallback', () => {
  it('recognizes a recovery session delivered in the URL fragment', () => {
    expect(
      parsePasswordRecoveryCallback(
        'https://repasensemble--fyemdwy1mc.expo.app/reset-password#access_token=access&refresh_token=refresh&type=recovery'
      )
    ).toMatchObject({
      isResetRoute: true,
      isRecovery: true,
      accessToken: 'access',
      refreshToken: 'refresh',
      error: null,
    });
  });

  it('recognizes a PKCE recovery code', () => {
    expect(
      parsePasswordRecoveryCallback(
        'http://localhost:8081/reset-password?code=one-time-code&type=recovery'
      )
    ).toMatchObject({
      isResetRoute: true,
      isRecovery: true,
      code: 'one-time-code',
    });
  });

  it('routes invalid recovery links to an explanatory error state', () => {
    expect(
      parsePasswordRecoveryCallback(
        'https://repasensemble--fyemdwy1mc.expo.app/reset-password?error=access_denied&error_description=Email%20link%20is%20invalid%20or%20has%20expired'
      )
    ).toMatchObject({
      isResetRoute: true,
      isRecovery: false,
      error: 'Email link is invalid or has expired',
    });
  });

  it('does not treat an ordinary login as a recovery callback', () => {
    expect(
      parsePasswordRecoveryCallback(
        'https://repasensemble--fyemdwy1mc.expo.app/'
      )
    ).toMatchObject({ isResetRoute: false, isRecovery: false });
  });
});

describe('establishPasswordRecoverySession', () => {
  it('creates a recovery session from URL fragment tokens', async () => {
    const auth = {
      exchangeCodeForSession: vi.fn(),
      setSession: vi.fn().mockResolvedValue({ error: null }),
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: 'access' } },
        error: null,
      }),
    };
    const setPending = vi.fn();
    const callback = parsePasswordRecoveryCallback(
      'https://repasensemble--fyemdwy1mc.expo.app/reset-password#access_token=access&refresh_token=refresh&type=recovery'
    )!;

    await expect(
      establishPasswordRecoverySession(
        auth,
        'url',
        callback,
        setPending
      )
    ).resolves.toBeUndefined();
    expect(auth.setSession).toHaveBeenCalledWith({
      access_token: 'access',
      refresh_token: 'refresh',
    });
    expect(setPending.mock.calls).toEqual([[true], [false]]);
    expect(auth.getSession).toHaveBeenCalledOnce();
  });

  it('exchanges PKCE codes and requires an established session', async () => {
    const auth = {
      exchangeCodeForSession: vi.fn().mockResolvedValue({ error: null }),
      setSession: vi.fn(),
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: 'access' } },
        error: null,
      }),
    };
    const callback = parsePasswordRecoveryCallback(
      'http://localhost:8081/reset-password?code=one-time-code&type=recovery'
    )!;

    await expect(
      establishPasswordRecoverySession(auth, 'url', callback)
    ).resolves.toBeUndefined();
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('one-time-code');
    expect(auth.setSession).not.toHaveBeenCalled();
  });

  it('rejects a callback if Supabase did not establish a session', async () => {
    const auth = {
      exchangeCodeForSession: vi.fn().mockResolvedValue({ error: null }),
      setSession: vi.fn(),
      getSession: vi.fn().mockResolvedValue({
        data: { session: null },
        error: null,
      }),
    };
    const callback = parsePasswordRecoveryCallback(
      'http://localhost:8081/reset-password?code=one-time-code&type=recovery'
    )!;

    await expect(
      establishPasswordRecoverySession(auth, 'url', callback)
    ).rejects.toThrow('The recovery session could not be created.');
  });
});

describe('updateRecoveredPassword', () => {
  it('updates the password through Supabase Auth', async () => {
    const auth = {
      updateUser: vi.fn().mockResolvedValue({ error: null }),
    };

    await expect(
      updateRecoveredPassword(auth, 'new-password')
    ).resolves.toBeUndefined();
    expect(auth.updateUser).toHaveBeenCalledWith({
      password: 'new-password',
    });
  });

  it('surfaces password update errors', async () => {
    const error = new Error('Recovery session expired');
    const auth = {
      updateUser: vi.fn().mockResolvedValue({ error }),
    };

    await expect(
      updateRecoveredPassword(auth, 'new-password')
    ).rejects.toBe(error);
  });
});

describe('getPasswordRecoveryErrorMessage', () => {
  it('explains expired and invalid links without exposing technical details', () => {
    expect(
      getPasswordRecoveryErrorMessage(
        new Error('Email link is invalid or has expired')
      )
    ).toContain('expiré, invalide ou déjà utilisé');
  });
});

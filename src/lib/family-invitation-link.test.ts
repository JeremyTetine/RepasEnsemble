import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Clipboard from 'expo-clipboard';
import {
  copyFamilyInvitationLink,
  copyWebInvitationLink,
  getFamilyInvitationUrl,
} from './family-invitation-link';

vi.mock('expo-clipboard', () => ({
  setStringAsync: vi.fn().mockResolvedValue(undefined),
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe('family invitation link', () => {
  it('uses the production invite route by default and encodes the token', () => {
    vi.stubEnv('EXPO_PUBLIC_APP_URL', '');
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', '');

    expect(getFamilyInvitationUrl('token with spaces')).toBe(
      'https://repasensemble.expo.app/invite?token=token%20with%20spaces'
    );
  });

  it('prefers the browser Clipboard API', async () => {
    const execCommand = vi.fn().mockReturnValue(true);
    const writeText = vi.fn().mockResolvedValue(undefined);

    await expect(
      copyWebInvitationLink('https://example.test/invite', {
        execCommand,
        writeText,
      })
    ).resolves.toBeUndefined();

    expect(writeText).toHaveBeenCalledWith(
      'https://example.test/invite'
    );
    expect(execCommand).not.toHaveBeenCalled();
  });

  it('falls back to synchronous copying when the Clipboard API rejects', async () => {
    const execCommand = vi.fn().mockReturnValue(true);
    const writeText = vi.fn().mockRejectedValue(new Error('permission denied'));

    await expect(
      copyWebInvitationLink('https://example.test/invite', {
        execCommand,
        writeText,
      })
    ).resolves.toBeUndefined();

    expect(writeText).toHaveBeenCalledWith(
      'https://example.test/invite'
    );
    expect(execCommand).toHaveBeenCalledWith(
      'https://example.test/invite'
    );
  });

  it('reports when both browser copy methods are unavailable', async () => {
    await expect(
      copyWebInvitationLink('https://example.test/invite', {
        execCommand: vi.fn().mockReturnValue(false),
        writeText: vi.fn().mockRejectedValue(new Error('permission denied')),
      }),
    ).rejects.toThrow('copie automatique');
  });

  it('keeps using expo-clipboard on native platforms', async () => {
    await expect(
      copyFamilyInvitationLink('https://example.test/invite', 'ios')
    ).resolves.toBeUndefined();
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(
      'https://example.test/invite'
    );
  });
});

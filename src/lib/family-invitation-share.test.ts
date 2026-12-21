import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  buildFamilyInvitationMessage,
  buildFamilyInvitationShareText,
  buildSmsInvitationUrl,
  buildWhatsAppInvitationUrl,
} from './family-invitation-share';

vi.mock('expo-clipboard', () => ({
  setStringAsync: vi.fn().mockResolvedValue(undefined),
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe('family invitation share', () => {
  it('builds a message containing the invitation link', () => {
    const message = buildFamilyInvitationMessage(
      'https://repasensemble.expo.app/invite?token=abc'
    );
    expect(message).toContain(
      'https://repasensemble.expo.app/invite?token=abc'
    );
    expect(message).toContain('RepasEnsemble');
  });

  it('builds a wa.me URL with the encoded message', () => {
    const url = buildWhatsAppInvitationUrl('bonjour lien');
    expect(url).toBe('https://wa.me/?text=bonjour%20lien');
  });

  it('builds an sms: URL with the encoded message', () => {
    const url = buildSmsInvitationUrl('bonjour lien');
    expect(url).toBe('sms:?&body=bonjour%20lien');
  });

  it('builds share text from a raw token', () => {
    vi.stubEnv('EXPO_PUBLIC_APP_URL', '');
    vi.stubEnv('EXPO_PUBLIC_APP_ENV', '');
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', '');

    const text = buildFamilyInvitationShareText('abc 123');
    expect(text).toContain('token=abc%20123');
  });
});

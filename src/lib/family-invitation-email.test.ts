import { describe, expect, it, vi } from 'vitest';
import { sendFamilyInvitationEmail } from './family-invitation-email';
import { isAuthorizedFamilyAdmin } from '../../supabase/functions/_shared/invitation-permissions';
import { resolveInvitationAppUrl } from '../../supabase/functions/_shared/invitation-url';
import { isMailjetSendAccepted } from '../../supabase/functions/_shared/mailjet-result';

describe('isAuthorizedFamilyAdmin', () => {
  it('accepts only an explicit server-side admin result', () => {
    expect(isAuthorizedFamilyAdmin(true)).toBe(true);
    expect(isAuthorizedFamilyAdmin(false)).toBe(false);
    expect(isAuthorizedFamilyAdmin(null)).toBe(false);
    expect(isAuthorizedFamilyAdmin(undefined)).toBe(false);
  });
});

describe('resolveInvitationAppUrl', () => {
  it('requires the Preview origin when the function uses staging Supabase', () => {
    expect(
      resolveInvitationAppUrl(
        'https://repasensemble--staging.expo.app/',
        'https://aolaidoqrhinvgpnqvhd.supabase.co'
      )
    ).toBe('https://repasensemble--staging.expo.app');
    expect(() =>
      resolveInvitationAppUrl(
        'https://repasensemble.expo.app',
        'https://aolaidoqrhinvgpnqvhd.supabase.co'
      )
    ).toThrow('Preview');
    expect(() =>
      resolveInvitationAppUrl(
        'https://repasensemble--staging.expo.app',
        'https://wrong-project.supabase.co'
      )
    ).toThrow('staging backend');
  });

  it('rejects insecure and non-origin app URLs', () => {
    expect(() =>
      resolveInvitationAppUrl(
        'http://example.test',
        'https://aolaidoqrhinvgpnqvhd.supabase.co'
      )
    ).toThrow('Invalid');
    expect(() =>
      resolveInvitationAppUrl(
        'https://example.test/invite',
        'https://another-project.supabase.co'
      )
    ).toThrow('Invalid');
  });
});

describe('isMailjetSendAccepted', () => {
  it('accepts only a successful HTTP response with one successful message', () => {
    expect(
      isMailjetSendAccepted(true, { Messages: [{ Status: 'success' }] })
    ).toBe(true);
    expect(
      isMailjetSendAccepted(true, { Messages: [{ Status: 'error' }] })
    ).toBe(false);
    expect(
      isMailjetSendAccepted(false, { Messages: [{ Status: 'success' }] })
    ).toBe(false);
    expect(isMailjetSendAccepted(true, { Messages: [] })).toBe(false);
    expect(isMailjetSendAccepted(true, null)).toBe(false);
  });
});

describe('sendFamilyInvitationEmail', () => {
  it('normalizes the address and invokes the authenticated edge function', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { ok: true }, error: null });
    const client = { functions: { invoke } };

    await expect(
      sendFamilyInvitationEmail(client, 'family-1', '  TEST@example.org ')
    ).resolves.toBeUndefined();
    expect(invoke).toHaveBeenCalledWith('send-family-invitation', {
      body: { familyId: 'family-1', email: 'test@example.org' },
    });
  });

  it('surfaces invalid addresses, edge errors, and explicit send failures', async () => {
    const invoke = vi.fn();
    const client = { functions: { invoke } };

    await expect(
      sendFamilyInvitationEmail(client, 'family-1', 'invalid')
    ).rejects.toThrow('adresse e-mail valide');
    expect(invoke).not.toHaveBeenCalled();

    invoke.mockResolvedValueOnce({
      data: null,
      error: { message: 'Function unavailable' },
    });
    await expect(
      sendFamilyInvitationEmail(client, 'family-1', 'a@example.org')
    ).rejects.toThrow('Function unavailable');

    invoke.mockResolvedValueOnce({
      data: { ok: false, message: 'Le fournisseur e-mail a refusé la demande.' },
      error: null,
    });
    await expect(
      sendFamilyInvitationEmail(client, 'family-1', 'a@example.org')
    ).rejects.toThrow('refusé la demande');
  });
});

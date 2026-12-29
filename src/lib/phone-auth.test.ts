import { describe, expect, it } from 'vitest';
import {
  getPhoneAuthErrorMessage,
  maskPhoneNumber,
  normalizePhoneNumber,
  PHONE_OTP_RESEND_SECONDS,
} from './phone-auth';

describe('normalizePhoneNumber', () => {
  it('normalise un mobile français local', () => {
    expect(normalizePhoneNumber('0612345678')).toBe('+33612345678');
    expect(normalizePhoneNumber('07 12 34 56 78')).toBe('+33712345678');
  });

  it('normalise un numéro FR sans zéro initial', () => {
    expect(normalizePhoneNumber('612345678')).toBe('+33612345678');
    expect(normalizePhoneNumber('712345678')).toBe('+33712345678');
  });

  it('accepte le format international +33', () => {
    expect(normalizePhoneNumber('+33 6 12 34 56 78')).toBe('+33612345678');
    expect(normalizePhoneNumber('+33612345678')).toBe('+33612345678');
  });

  it('accepte le format 0033', () => {
    expect(normalizePhoneNumber('0033612345678')).toBe('+33612345678');
  });

  it('accepte d’autres indicatifs internationaux', () => {
    expect(normalizePhoneNumber('+1 415 555 2671')).toBe('+14155552671');
    expect(normalizePhoneNumber('+32 470 12 34 56')).toBe('+32470123456');
  });

  it('rejette les numéros invalides ou trop courts', () => {
    expect(normalizePhoneNumber('')).toBeNull();
    expect(normalizePhoneNumber('123')).toBeNull();
    expect(normalizePhoneNumber('061234567')).toBeNull(); // 9 chiffres
    expect(normalizePhoneNumber('+33')).toBeNull();
    expect(normalizePhoneNumber('abcdef')).toBeNull();
  });
});

describe('getPhoneAuthErrorMessage', () => {
  it('signale un fournisseur SMS non configuré', () => {
    expect(
      getPhoneAuthErrorMessage({
        code: 'phone_provider_disabled',
        message: 'Phone provider is not enabled',
      }),
    ).toContain('pas encore activée');
  });

  it('signale un code incorrect', () => {
    expect(
      getPhoneAuthErrorMessage({
        code: 'otp_expired',
        message: 'Token has expired or is invalid',
      }),
    ).toContain('expiré');
    expect(
      getPhoneAuthErrorMessage(new Error('Invalid OTP token')),
    ).toContain('Code incorrect');
  });

  it('signale la limite de débit', () => {
    expect(
      getPhoneAuthErrorMessage({
        code: 'over_sms_send_rate_limit',
        message: 'Too many requests',
      }),
    ).toContain('Trop de tentatives');
  });

  it('signale un SMS non envoyé', () => {
    expect(
      getPhoneAuthErrorMessage({
        code: 'sms_send_failed',
        message: 'Failed to send SMS',
      }),
    ).toContain('SMS');
  });

  it('explique qu’un numéro inconnu ne peut pas créer de compte', () => {
    expect(
      getPhoneAuthErrorMessage({
        code: 'signup_disabled',
        message: 'Signups not allowed for otp',
      }),
    ).toContain('Aucun compte');
  });

  it('signale un numéro déjà associé à un autre compte', () => {
    expect(
      getPhoneAuthErrorMessage({
        code: 'phone_exists',
        message: 'Phone number already exists',
      }),
    ).toContain('déjà associé');
  });

  it('retombe sur un message générique', () => {
    expect(getPhoneAuthErrorMessage(null)).toContain('pour le moment');
  });
});

describe('maskPhoneNumber', () => {
  it('masque le numéro en gardant l’indicatif et les derniers chiffres', () => {
    expect(maskPhoneNumber('+33612345678')).toBe('+33 •••• 78');
  });

  it('laisse tel quel un numéro trop court', () => {
    expect(maskPhoneNumber('+1234')).toBe('+1234');
  });
});

describe('PHONE_OTP_RESEND_SECONDS', () => {
  it('impose un délai avant renvoi', () => {
    expect(PHONE_OTP_RESEND_SECONDS).toBeGreaterThan(0);
  });
});

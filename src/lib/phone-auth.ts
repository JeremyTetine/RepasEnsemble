// Auth par numéro de téléphone (Supabase Auth phone + OTP SMS).
// Fonctions pures, testables sans réseau.

export const PHONE_OTP_RESEND_SECONDS = 30;

/**
 * Normalise un numéro saisi vers le format E.164 (+33XXXXXXXXX).
 * Accepte : +33…, 0033…, 06/07XXXXXXXX (FR), et les formats
 * internationaux avec indicatif explicite. Renvoie null si le
 * numéro ne peut pas être interprété de façon fiable — on préfère
 * refuser plutôt qu'envoyer un SMS au mauvais numéro.
 */
export function normalizePhoneNumber(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // On retire espaces, points, tirets et parenthèses.
  let digits = trimmed.replace(/[\s.\-()]/g, '');
  if (!digits) return null;

  // Format international explicite : +33…, 0033…
  if (digits.startsWith('+')) {
    const rest = digits.slice(1);
    if (!/^\d{8,15}$/.test(rest)) return null;
    return `+${rest}`;
  }
  if (digits.startsWith('00')) {
    const rest = digits.slice(2);
    if (!/^\d{8,15}$/.test(rest)) return null;
    return `+${rest}`;
  }

  // Mobile français local : 06/07 + 8 chiffres → +33…
  if (/^0[67]\d{8}$/.test(digits)) {
    return `+33${digits.slice(1)}`;
  }

  // FR sans indicatif ni 0 initial : 6/7 + 8 chiffres → +33…
  if (/^[67]\d{8}$/.test(digits)) {
    return `+33${digits}`;
  }

  return null;
}

/** Masque un numéro pour l'affichage : +33 6 12 34 56 78 → +33 •••• 78. */
export function maskPhoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 5) return phone;
  return `${phone.slice(0, 3)} •••• ${digits.slice(-2)}`;
}

/** Extrait un message d'erreur lisible pour l'utilisateur. */
export function getPhoneAuthErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
      ? ((error as { code: string }).code || '').toLowerCase()
      : '';
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof error === 'object' &&
          error !== null &&
          'message' in error &&
          typeof (error as { message?: unknown }).message === 'string'
        ? ((error as { message: string }).message || '').toLowerCase()
        : '';

  if (
    code === 'phone_provider_disabled' ||
    message.includes('phone provider') ||
    message.includes('sms provider')
  ) {
    return 'La connexion par SMS n’est pas encore activée. Utilise ton e-mail et ton mot de passe.';
  }
  if (
    code === 'signup_disabled' ||
    message.includes('signups not allowed') ||
    message.includes('signup is disabled')
  ) {
    return 'Aucun compte n’est associé à ce numéro. Crée d’abord ton compte par e-mail, puis associe ton numéro depuis « Mon compte → Numéro de téléphone ».';
  }
  if (
    code === 'phone_exists' ||
    message.includes('already') ||
    message.includes('already exists') ||
    message.includes('already registered')
  ) {
    return 'Ce numéro est déjà associé à un autre compte.';
  }
  if (
    message.includes('invalid phone') ||
    (message.includes('phone number') && !message.includes('already')) ||
    code === 'validation_failed'
  ) {
    return 'Ce numéro de téléphone n’est pas valide. Vérifie l’indicatif pays.';
  }
  if (
    code === 'otp_expired' ||
    message.includes('token has expired') ||
    message.includes('otp_expired') ||
    message.includes('expired')
  ) {
    return 'Le code a expiré. Demande un nouveau code.';
  }
  if (
    message.includes('invalid') &&
    (message.includes('token') || message.includes('otp') || message.includes('code'))
  ) {
    return 'Code incorrect. Vérifie le SMS reçu et réessaie.';
  }
  if (
    code === 'over_sms_send_rate_limit' ||
    code === 'over_request_rate_limit' ||
    message.includes('rate limit') ||
    message.includes('too many')
  ) {
    return 'Trop de tentatives. Attends quelques minutes avant de redemander un code.';
  }
  if (
    code === 'sms_send_failed' ||
    message.includes('sms') ||
    message.includes('failed to send')
  ) {
    return 'Le SMS n’a pas pu être envoyé. Réessaie dans un instant ou utilise ton e-mail.';
  }
  if (
    message.includes('failed to fetch') ||
    message.includes('network')
  ) {
    return 'Pas de connexion internet. Vérifie ton réseau et réessaie.';
  }
  return 'Connexion par téléphone impossible pour le moment. Réessaie ou utilise ton e-mail.';
}

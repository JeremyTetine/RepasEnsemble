import type { Platform } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';

type RecoveryPlatform = typeof Platform.OS;

export function getPasswordRecoveryRedirectUrl(
  platform: RecoveryPlatform,
  origin: string | null,
  createNativeUrl: (path: string) => string
): string {
  if (platform === 'web') {
    if (!origin) {
      throw new Error('Impossible de déterminer le domaine de l’application.');
    }

    return new URL('/reset-password', origin).toString();
  }

  return createNativeUrl('/reset-password');
}

export type PasswordRecoveryCallback = {
  isResetRoute: boolean;
  isRecovery: boolean;
  code: string | null;
  accessToken: string | null;
  refreshToken: string | null;
  error: string | null;
};

export function parsePasswordRecoveryCallback(
  rawUrl: string
): PasswordRecoveryCallback | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }

  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const path = `${url.hostname}${url.pathname}`.toLowerCase();
  const isResetRoute = path.replace(/\/+$/, '').endsWith('reset-password');
  const type = hash.get('type') ?? url.searchParams.get('type');
  const code = url.searchParams.get('code');
  const accessToken =
    hash.get('access_token') ?? url.searchParams.get('access_token');
  const refreshToken =
    hash.get('refresh_token') ?? url.searchParams.get('refresh_token');
  const error =
    hash.get('error_description') ??
    url.searchParams.get('error_description') ??
    hash.get('error') ??
    url.searchParams.get('error') ??
    url.searchParams.get('error_code');
  const isRecovery =
    type === 'recovery' ||
    (isResetRoute && Boolean(code || accessToken || refreshToken));

  return {
    isResetRoute,
    isRecovery,
    code,
    accessToken,
    refreshToken,
    error,
  };
}

type RecoveryAuthApi = Pick<
  SupabaseClient['auth'],
  'exchangeCodeForSession' | 'setSession' | 'getSession'
>;

export async function updateRecoveredPassword(
  auth: Pick<SupabaseClient['auth'], 'updateUser'>,
  password: string
): Promise<void> {
  const { error } = await auth.updateUser({ password });
  if (error) throw error;
}

export async function establishPasswordRecoverySession(
  auth: RecoveryAuthApi,
  url: string,
  callback: PasswordRecoveryCallback,
  onImplicitSession: (pending: boolean) => void = () => {}
): Promise<void> {
  if (callback.code) {
    const { error } = await auth.exchangeCodeForSession(callback.code);
    if (error) throw error;
  } else if (callback.accessToken && callback.refreshToken) {
    onImplicitSession(true);
    try {
      const { error } = await auth.setSession({
        access_token: callback.accessToken,
        refresh_token: callback.refreshToken,
      });
      if (error) throw error;
    } finally {
      onImplicitSession(false);
    }
  } else {
    throw new Error('The recovery link does not contain a session.');
  }

  const { data, error } = await auth.getSession();
  if (error) throw error;
  if (!data.session) {
    throw new Error('The recovery session could not be created.');
  }
}

export function getPasswordRecoveryErrorMessage(error: unknown): string {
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
    normalized.includes('expired') ||
    normalized.includes('invalid') ||
    normalized.includes('used') ||
    normalized.includes('token') ||
    normalized.includes('session') ||
    normalized.includes('verifier') ||
    normalized.includes('otp')
  ) {
    return 'Ce lien de récupération est expiré, invalide ou déjà utilisé. Demandez un nouveau lien et ouvrez-le rapidement.';
  }

  return message || 'Impossible de valider le lien de récupération.';
}

import type { User } from '@supabase/supabase-js';
import type { Platform } from 'react-native';

type AuthRedirectPlatform = typeof Platform.OS;
type ConfirmedUser = Pick<User, 'id' | 'email' | 'email_confirmed_at'>;

type AuthSessionApi = {
  getUser: () => Promise<{
    data: { user: ConfirmedUser | null };
    error: Error | null;
  }>;
  signOut: () => Promise<{ error: Error | null }>;
};

type SignUpCredentials = {
  email: string;
  password: string;
  options: {
    data: { name: string };
    emailRedirectTo: string;
  };
};

type SignUpAuthApi = Pick<AuthSessionApi, 'signOut'> & {
  signUp: (credentials: SignUpCredentials) => Promise<{
    data: {
      user: Pick<User, 'id'> | null;
      session: object | null;
    };
    error: Error | null;
  }>;
};

export function getEmailConfirmationRedirectUrl(
  platform: AuthRedirectPlatform,
  origin: string | null,
  configuredAppUrl: string | undefined,
  createNativeUrl: (path: string) => string,
  invitationToken?: string | null
): string {
  const redirectUrl =
    platform !== 'web'
      ? new URL(createNativeUrl('/confirm-email'))
      : (() => {
          const baseUrl = configuredAppUrl?.trim() || origin;
          if (!baseUrl) {
            throw new Error(
              'Impossible de déterminer le domaine de l’application.'
            );
          }

          const parsedUrl = new URL(baseUrl);
          const isLocalHttp =
            parsedUrl.protocol === 'http:' &&
            (parsedUrl.hostname === 'localhost' ||
              parsedUrl.hostname === '127.0.0.1');
          if (parsedUrl.protocol !== 'https:' && !isLocalHttp) {
            throw new Error('Le lien de confirmation doit utiliser HTTPS.');
          }

          return new URL('/confirm-email', parsedUrl.origin);
        })();

  if (invitationToken?.trim()) {
    redirectUrl.searchParams.set(
      'invitation_token',
      invitationToken.trim()
    );
  }

  return redirectUrl.toString();
}

export function getConfirmationInvitationToken(rawUrl: string): string | null {
  try {
    const url = new URL(rawUrl);
    const route = `${url.hostname}${url.pathname}`
      .toLowerCase()
      .replace(/\/+$/, '');
    if (route !== 'confirm-email' && !route.endsWith('/confirm-email')) {
      return null;
    }

    return url.searchParams.get('invitation_token')?.trim() || null;
  } catch {
    return null;
  }
}

export function consumeSignupSignInEvent(
  event: string,
  signupSessionPending: { current: boolean }
): boolean {
  if (event !== 'SIGNED_IN' || !signupSessionPending.current) return false;

  signupSessionPending.current = false;
  return true;
}

export async function signOutCurrentSession(
  auth: Pick<AuthSessionApi, 'signOut'>
): Promise<void> {
  const { error } = await auth.signOut();
  if (error) throw error;
}

export async function signUpForManualLogin(
  auth: SignUpAuthApi,
  credentials: SignUpCredentials
): Promise<'login-ready' | 'confirmation-required'> {
  const { data, error } = await auth.signUp(credentials);

  if (error) throw error;
  if (!data.user) throw new Error('Compte utilisateur introuvable.');

  if (data.session) {
    try {
      await signOutCurrentSession(auth);
    } catch (signOutError) {
      const detail =
        signOutError instanceof Error
          ? signOutError.message
          : 'Erreur inconnue.';

      throw new Error(
        `Le compte a été créé, mais la session automatique n’a pas pu être fermée. ${detail}`
      );
    }

    return 'login-ready';
  }

  return 'confirmation-required';
}

export async function getConfirmedUser(
  auth: AuthSessionApi,
  expectedUserId?: string
): Promise<ConfirmedUser | null> {
  const { data, error } = await auth.getUser();

  if (error) throw error;

  const user = data.user;

  if (!user) {
    const { error: signOutError } = await auth.signOut();
    if (signOutError) throw signOutError;
    return null;
  }

  if (expectedUserId && user.id !== expectedUserId) {
    throw new Error('Le compte Supabase actif ne correspond pas à la session.');
  }

  if (!user.email_confirmed_at) {
    const { error: signOutError } = await auth.signOut();
    if (signOutError) throw signOutError;
    return null;
  }

  return user;
}
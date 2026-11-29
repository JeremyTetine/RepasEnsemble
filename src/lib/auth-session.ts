import type { User } from '@supabase/supabase-js';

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

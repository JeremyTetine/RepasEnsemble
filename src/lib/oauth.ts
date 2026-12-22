import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from '@/lib/supabase';

// Connexion via fournisseur OAuth (Google). Sur le web, Supabase
// redirige la page entière vers le consentement puis revient avec
// les tokens dans l'URL — detectSessionInUrl étant désactivé, on les
// échange ici. Sur natif, on passe par une session navigateur et on
// récupère l'URL de retour via Linking.

function extractParams(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const hashIndex = url.indexOf('#');
  const queryIndex = url.indexOf('?');
  const fragment = hashIndex >= 0 ? url.slice(hashIndex + 1) : '';
  const query =
    queryIndex >= 0
      ? url.slice(queryIndex + 1, hashIndex >= 0 ? hashIndex : undefined)
      : '';
  for (const source of [query, fragment]) {
    if (!source) continue;
    for (const pair of source.split('&')) {
      const eq = pair.indexOf('=');
      if (eq < 0) continue;
      const key = decodeURIComponent(
        pair.slice(0, eq).replace(/\+/g, ' ')
      );
      const value = decodeURIComponent(
        pair.slice(eq + 1).replace(/\+/g, ' ')
      );
      if (key && !(key in params)) params[key] = value;
    }
  }
  return params;
}

async function applyOAuthCallbackUrl(
  url: string
): Promise<'success' | 'error' | 'none'> {
  const params = extractParams(url);
  if (params.error) return 'error';
  if (params.code) {
    const { error } = await supabase.auth.exchangeCodeForSession(
      params.code
    );
    return error ? 'error' : 'success';
  }
  const accessToken = params.access_token;
  const refreshToken = params.refresh_token;
  if (accessToken && refreshToken) {
    const { error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    return error ? 'error' : 'success';
  }
  return 'none';
}

// Au chargement sur le web : si l'URL contient un retour OAuth
// (tokens ou code PKCE), on crée la session puis on nettoie l'URL.
// Retourne true si un retour OAuth a été traité.
export async function consumeWebOAuthCallback(): Promise<boolean> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    return false;
  }
  const { href, pathname } = window.location;
  if (
    !href.includes('access_token') &&
    !href.includes('code=') &&
    !href.includes('error=') &&
    !href.includes('error_description')
  ) {
    return false;
  }
  const status = await applyOAuthCallbackUrl(href);
  window.history.replaceState({}, '', pathname || '/');
  return status !== 'none';
}

function oauthErrorMessage(error: { message?: string }): string {
  const message = String(error?.message || '').toLowerCase();
  if (
    message.includes('provider') ||
    message.includes('unsupported') ||
    message.includes('not enabled')
  ) {
    return 'La connexion Google n’est pas encore activée. Utilise ton e-mail et ton mot de passe.';
  }
  return 'Impossible de lancer la connexion Google. Réessaie.';
}

export async function signInWithGoogle(): Promise<{
  ok: boolean;
  message?: string;
}> {
  const redirectTo =
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? `${window.location.origin}/`
      : Linking.createURL('/');

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: Platform.OS !== 'web',
    },
  });

  if (error) {
    return { ok: false, message: oauthErrorMessage(error) };
  }

  // Sur le web, le navigateur quitte la page vers Google.
  if (Platform.OS === 'web') {
    return { ok: true };
  }

  WebBrowser.maybeCompleteAuthSession();
  const result = await WebBrowser.openAuthSessionAsync(
    data.url,
    redirectTo
  );
  if (result.type !== 'success' || !result.url) {
    return { ok: false, message: 'Connexion annulée.' };
  }
  const status = await applyOAuthCallbackUrl(result.url);
  if (status === 'success') return { ok: true };
  return {
    ok: false,
    message:
      status === 'error'
        ? 'La connexion Google a échoué. Réessaie.'
        : 'Réponse Google inattendue. Réessaie.',
  };
}

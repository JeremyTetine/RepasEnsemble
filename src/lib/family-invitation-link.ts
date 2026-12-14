import * as Clipboard from 'expo-clipboard';
import {
  PREVIEW_APP_ORIGIN,
  STAGING_SUPABASE_URL,
} from './app-environment';

type WebClipboardMethods = {
  execCommand: (text: string) => boolean;
  writeText?: (text: string) => Promise<void>;
};

export function getFamilyInvitationUrl(token: string): string {
  const configuredAppUrl = process.env.EXPO_PUBLIC_APP_URL?.trim();
  const isPreview =
    process.env.EXPO_PUBLIC_APP_ENV === 'preview' ||
    process.env.EXPO_PUBLIC_SUPABASE_URL === STAGING_SUPABASE_URL;

  if (!configuredAppUrl && isPreview) {
    throw new Error(
      'L’URL de prévisualisation des invitations n’est pas configurée.'
    );
  }

  const appUrl = new URL(
    configuredAppUrl || 'https://repasensemble.expo.app'
  );
  const isLocalHttp =
    appUrl.protocol === 'http:' &&
    (appUrl.hostname === 'localhost' || appUrl.hostname === '127.0.0.1');

  if (
    (appUrl.protocol !== 'https:' && !isLocalHttp) ||
    appUrl.username ||
    appUrl.password ||
    appUrl.pathname !== '/' ||
    appUrl.search ||
    appUrl.hash
  ) {
    throw new Error('L’URL de l’application doit être une origine HTTPS.');
  }

  if (
    isPreview &&
    appUrl.origin !== PREVIEW_APP_ORIGIN &&
    !(process.env.EXPO_PUBLIC_APP_ENV !== 'preview' && isLocalHttp)
  ) {
    throw new Error(
      'Le Preview doit utiliser son URL de site dédiée pour les invitations.'
    );
  }

  return `${appUrl.origin}/invite?token=${encodeURIComponent(token)}`;
}

function getWebClipboardMethods(): WebClipboardMethods {
  return {
    execCommand: text => {
      if (typeof document === 'undefined' || !document.body) return false;

      const input = document.createElement('textarea');
      input.value = text;
      input.setAttribute('readonly', '');
      input.setAttribute('aria-hidden', 'true');
      input.tabIndex = -1;
      input.style.position = 'fixed';
      input.style.top = '0';
      input.style.left = '0';
      input.style.width = '1px';
      input.style.height = '1px';
      input.style.padding = '0';
      input.style.border = '0';
      input.style.opacity = '0.01';
      document.body.appendChild(input);

      try {
        input.focus();
        input.select();
        return document.execCommand('copy');
      } finally {
        document.body.removeChild(input);
      }
    },
    writeText:
      typeof navigator !== 'undefined' &&
      typeof navigator.clipboard?.writeText === 'function'
        ? text => navigator.clipboard.writeText(text)
        : undefined,
  };
}

export async function copyWebInvitationLink(
  text: string,
  methods: WebClipboardMethods = getWebClipboardMethods()
): Promise<void> {
  if (methods.writeText) {
    try {
      await methods.writeText(text);
      return;
    } catch {
      // Try the synchronous fallback when browser permissions reject the API.
    }
  }

  try {
    if (methods.execCommand(text)) return;
  } catch {
    // Continue to the manual-copy fallback when the browser blocks execCommand.
  }
  throw new Error(
    'La copie automatique n’est pas disponible dans ce navigateur. Sélectionne le lien affiché pour le copier manuellement.'
  );
}

export async function copyFamilyInvitationLink(
  text: string,
  platform: string
): Promise<void> {
  if (platform === 'web') {
    await copyWebInvitationLink(text);
    return;
  }
  await Clipboard.setStringAsync(text);
}

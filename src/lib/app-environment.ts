export const STAGING_SUPABASE_URL =
  'https://aolaidoqrhinvgpnqvhd.supabase.co';
export const PREVIEW_APP_ORIGIN =
  'https://repasensemble--staging.expo.app';

type AppEnvironment = {
  appEnvironment?: string;
  appUrl?: string;
  supabaseUrl: string;
  runtimeOrigin?: string;
};

function getOrigin(value: string | undefined): string | null {
  if (!value) return null;

  try {
    const url = new URL(value);
    if (
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function assertSupabaseEnvironment({
  appEnvironment,
  appUrl,
  supabaseUrl,
  runtimeOrigin,
}: AppEnvironment): void {
  const appOrigin = getOrigin(appUrl);
  const isPreview =
    appEnvironment === 'preview' ||
    appOrigin === PREVIEW_APP_ORIGIN ||
    runtimeOrigin === PREVIEW_APP_ORIGIN;

  if (!isPreview) return;

  if (supabaseUrl !== STAGING_SUPABASE_URL) {
    throw new Error(
      'La Preview doit utiliser exclusivement le projet Supabase staging.'
    );
  }
  if (appOrigin !== PREVIEW_APP_ORIGIN) {
    throw new Error(
      'L’URL de l’application Preview doit être configurée explicitement.'
    );
  }
}

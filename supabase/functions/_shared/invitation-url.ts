const STAGING_SUPABASE_HOST = 'aolaidoqrhinvgpnqvhd.supabase.co';
const STAGING_PREVIEW_ORIGIN = 'https://repasensemble--staging.expo.app';

export function resolveInvitationAppUrl(
  configuredAppUrl: string,
  supabaseUrl: string
): string {
  const appUrl = new URL(configuredAppUrl);
  const backendUrl = new URL(supabaseUrl);
  const isLocalHttp =
    appUrl.protocol === 'http:' &&
    (appUrl.hostname === 'localhost' || appUrl.hostname === '127.0.0.1');

  if (
    (appUrl.protocol !== 'https:' && !isLocalHttp) ||
    appUrl.username ||
    appUrl.password ||
    appUrl.pathname !== '/' ||
    appUrl.search ||
    appUrl.hash ||
    backendUrl.protocol !== 'https:'
  ) {
    throw new Error('Invalid invitation application URL.');
  }

  if (
    backendUrl.hostname === STAGING_SUPABASE_HOST &&
    appUrl.origin !== STAGING_PREVIEW_ORIGIN
  ) {
    throw new Error('Staging invitations must use the Preview application.');
  }
  if (
    appUrl.origin === STAGING_PREVIEW_ORIGIN &&
    backendUrl.hostname !== STAGING_SUPABASE_HOST
  ) {
    throw new Error('The Preview application must use the staging backend.');
  }

  return appUrl.origin;
}

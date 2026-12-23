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

  return appUrl.origin;
}

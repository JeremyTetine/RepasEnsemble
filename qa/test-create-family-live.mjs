// Test direct : appeler rpc('create_family', { p_name }) depuis la page connectée
// pour distinguer « fonction absente du schéma » (404 PGRST202) d'un autre problème.
export default async function run(page, ui) {
  const result = {};
  await page.waitForTimeout(4000);

  // Connexion
  await page.getByPlaceholder('exemple@email.com').fill(process.env.QA_EMAIL);
  await page.getByPlaceholder('Ton mot de passe').fill(process.env.QA_PASSWORD);
  await page.getByText('Se connecter', { exact: true }).nth(1).click();
  await page.waitForTimeout(9000);

  // Appel direct à Supabase depuis le contexte de la page
  result.rpc = await page.evaluate(async ({ email, password }) => {
    const KEY_STORAGE = Object.keys(localStorage).find(k => k.includes('sb-') && k.includes('auth-token'));
    const session = JSON.parse(localStorage.getItem(KEY_STORAGE) || '{}');
    const token = session?.currentSession?.access_token || session?.access_token;
    if (!token) return { error: 'pas de jeton dans localStorage', keys: Object.keys(localStorage).slice(0, 10) };
    const res = await fetch(
      'https://rjcspcpjeoimnmpkmgbf.supabase.co/rest/v1/rpc/create_family',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          apikey: 'sb_publishable_6ssAOiuIbqSGLjAB6WVLjA_JPuLJ4z2',
        },
        body: JSON.stringify({ p_name: 'Famille TestQA' }),
      }
    );
    const text = await res.text();
    return { status: res.status, body: text.slice(0, 400) };
  }, { email: process.env.QA_EMAIL, password: process.env.QA_PASSWORD });

  return result;
}

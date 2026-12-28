// Lecture seule : interroger supabase_migrations.schema_migrations via la session
// authentifiée. La table est dans le schéma supabase_migrations (exposé via REST ?).
export default async function run(page, ui) {
  const result = {};
  await page.waitForTimeout(4000);
  await page.getByPlaceholder('exemple@email.com').fill(process.env.QA_EMAIL);
  await page.getByPlaceholder('Ton mot de passe').fill(process.env.QA_PASSWORD);
  await page.getByText('Se connecter', { exact: true }).nth(1).click();
  await page.waitForTimeout(9000);

  result.probe = await page.evaluate(async () => {
    const KEY = Object.keys(localStorage).find(k => k.includes('sb-') && k.includes('auth-token'));
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    const token = s?.currentSession?.access_token || s?.access_token;
    const apikey = 'sb_publishable_6ssAOiuIbqSGLjAB6WVLjA_JPuLJ4z2';
    const base = 'https://rjcspcpjeoimnmpkmgbf.supabase.co/rest/v1';
    const headers = { Authorization: `Bearer ${token}`, apikey };
    const out = [];
    // La table d'historique n'est normalement PAS exposée via REST, on sonde pour le confirmer.
    const r = await fetch(`${base}/supabase_migrations/schema_migrations?select=*&order=version`, { headers });
    out.push({ what: 'GET supabase_migrations.schema_migrations', status: r.status, body: (await r.text()).slice(0, 300) });
    return out;
  });
  return result;
}

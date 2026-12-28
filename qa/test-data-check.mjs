// Vérifie si les tables fondamentales contiennent des données (lecture seule,
// compte anonyme — le RLS limite ce qu'on voit ; on sonde aussi via anon).
export default async function run(page, ui) {
  const result = {};
  await page.waitForTimeout(4000);
  await page.getByPlaceholder('exemple@email.com').fill(process.env.QA_EMAIL);
  await page.getByPlaceholder('Ton mot de passe').fill(process.env.QA_PASSWORD);
  await page.getByText('Se connecter', { exact: true }).nth(1).click();
  await page.waitForTimeout(9000);

  result.counts = await page.evaluate(async () => {
    const KEY = Object.keys(localStorage).find(k => k.includes('sb-') && k.includes('auth-token'));
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    const token = s?.currentSession?.access_token || s?.access_token;
    const apikey = 'sb_publishable_6ssAOiuIbqSGLjAB6WVLjA_JPuLJ4z2';
    const base = 'https://rjcspcpjeoimnmpkmgbf.supabase.co/rest/v1';
    const headers = { Authorization: `Bearer ${token}`, apikey, Prefer: 'count=exact' };
    const tables = ['families', 'family_members', 'meal_responses', 'weekly_menus'];
    const out = [];
    for (const t of tables) {
      const r = await fetch(`${base}/${t}?select=*`, { headers });
      const contentRange = r.headers.get('content-range');
      const body = await r.text();
      out.push({ table: t, status: r.status, range: contentRange, rows: body.slice(0, 200) });
    }
    return out;
  });
  return result;
}

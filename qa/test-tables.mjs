// Inventaire : quelles tables existent réellement côté production ?
export default async function run(page, ui) {
  const result = {};
  await page.waitForTimeout(4000);
  await page.getByPlaceholder('exemple@email.com').fill(process.env.QA_EMAIL);
  await page.getByPlaceholder('Ton mot de passe').fill(process.env.QA_PASSWORD);
  await page.getByText('Se connecter', { exact: true }).nth(1).click();
  await page.waitForTimeout(9000);

  result.tables = await page.evaluate(async () => {
    const KEY = Object.keys(localStorage).find(k => k.includes('sb-') && k.includes('auth-token'));
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    const token = s?.currentSession?.access_token || s?.access_token;
    const apikey = 'sb_publishable_6ssAOiuIbqSGLjAB6WVLjA_JPuLJ4z2';
    const base = 'https://rjcspcpjeoimnmpkmgbf.supabase.co/rest/v1';
    const headers = { Authorization: `Bearer ${token}`, apikey };
    const names = [
      'families', 'family_members', 'meal_responses', 'weekly_menus',
      'food_preferences', 'family_invitations', 'family_recipes',
      'family_events', 'weekly_meal_recipes', 'shopping_list_items',
      'push_tokens', 'weekly_summaries', 'weekly_jobs',
    ];
    const out = [];
    for (const name of names) {
      const r = await fetch(`${base}/${name}?select=*&limit=1`, { headers });
      const body = await r.text();
      out.push({ table: name, status: r.status, hint: body.slice(0, 150) });
    }
    return out;
  });
  return result;
}

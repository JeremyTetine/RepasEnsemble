// Sonde lecture seule : pour chaque RPC, vérifier existence (404 vs autre code).
// Un 404 PGRST202 = fonction absente ; un 403/400/422 = fonction présente.
export default async function run(page, ui) {
  const result = {};
  await page.waitForTimeout(4000);
  await page.getByPlaceholder('exemple@email.com').fill(process.env.QA_EMAIL);
  await page.getByPlaceholder('Ton mot de passe').fill(process.env.QA_PASSWORD);
  await page.getByText('Se connecter', { exact: true }).nth(1).click();
  await page.waitForTimeout(9000);

  result.rpc = await page.evaluate(async () => {
    const KEY = Object.keys(localStorage).find(k => k.includes('sb-') && k.includes('auth-token'));
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    const token = s?.currentSession?.access_token || s?.access_token;
    const apikey = 'sb_publishable_6ssAOiuIbqSGLjAB6WVLjA_JPuLJ4z2';
    const base = 'https://rjcspcpjeoimnmpkmgbf.supabase.co/rest/v1';
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey };
    const probes = [
      ['create_family', { p_name: '__probe__' }],
      ['create_family_invitation', { p_family_id: '00000000-0000-0000-0000-000000000000' }],
      ['accept_family_invitation', { p_token: '__probe__' }],
      ['save_family_recipe', { p_family_id: '00000000-0000-0000-0000-000000000000' }],
      ['claim_weekly_summary_job', { p_family_id: '00000000-0000-0000-0000-000000000000', p_week_start: '2026-11-30' }],
    ];
    const out = [];
    for (const [fn, args] of probes) {
      const r = await fetch(`${base}/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) });
      const body = await r.text();
      const isMissing = r.status === 404 && body.includes('PGRST202');
      out.push({ fn, status: r.status, missing: isMissing, body: body.slice(0, 180) });
    }
    return out;
  });
  return result;
}

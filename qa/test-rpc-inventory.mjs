// Inventaire RPC : quelles fonctions postgres sont exposées côté prod ?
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
    // p_token/p_name factices : on veut savoir si la fonction existe (404 vs 4xx métier)
    const probes = [
      ['create_family', { p_name: 'Famille TestQA' }],
      ['accept_family_invitation', { p_token: 'probe-inexistant' }],
      ['create_family_invitation', { p_family_id: '00000000-0000-0000-0000-000000000000' }],
      ['claim_weekly_summary_job', { p_family_id: '00000000-0000-0000-0000-000000000000', p_week_start: '2026-11-30' }],
    ];
    const out = [];
    for (const [fn, args] of probes) {
      const r = await fetch(`${base}/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) });
      out.push({ fn, status: r.status, body: (await r.text()).slice(0, 220) });
    }
    return out;
  });
  return result;
}

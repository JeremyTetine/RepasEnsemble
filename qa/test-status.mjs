// Vérification serveur : la table families répond-elle et un autre rpc marche-t-il ?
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
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, apikey };
    const out = [];
    const fam = await fetch(`${base}/families?select=id,name&limit=3`, { headers });
    out.push({ what: 'GET families', status: fam.status, body: (await fam.text()).slice(0, 300) });
    const acc = await fetch(`${base}/rpc/accept_family_invitation`, {
      method: 'POST', headers, body: JSON.stringify({ p_token: 'probe-inexistant' }),
    });
    out.push({ what: 'POST rpc accept_family_invitation', status: acc.status, body: (await acc.text()).slice(0, 300) });
    return out;
  });
  return result;
}

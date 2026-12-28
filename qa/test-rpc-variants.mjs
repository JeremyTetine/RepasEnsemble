// Prouve que la session marche : compte les tables rpc qui répondent.
// Liste des rpc utilisées par l'application, appelées une par une en GET/POST.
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
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      apikey,
    };
    const out = [];
    // GET sur une table simple pour vérifier que la session marche
    const fam = await fetch(`${base}/families?select=id,name&limit=1`, { headers });
    out.push({ what: 'GET families', status: fam.status, body: (await fam.text()).slice(0, 200) });
    // POST rpc create_family
    const rpc = await fetch(`${base}/rpc/create_family`, {
      method: 'POST', headers,
      body: JSON.stringify({ p_name: 'Famille TestQA' }),
    });
    out.push({ what: 'POST rpc create_family', status: rpc.status, body: (await rpc.text()).slice(0, 300) });
    return out;
  });
  return result;
}

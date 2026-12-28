// Connexion puis création de famille, avec capture des requêtes et du DOM final.
export default async function run(page, ui) {
  const result = { steps: [], calls: [] };
  const log = (step, data) => result.steps.push({ step, ...data });
  const bodyText = () => page.evaluate(() => document.body.innerText);

  page.on('response', async r => {
    const url = r.url();
    if (url.includes('supabase')) {
      let body = '';
      try { body = (await r.text()).slice(0, 250); } catch { /* noop */ }
      result.calls.push({ url: url.slice(0, 130), status: r.status(), body });
    }
  });

  await page.waitForTimeout(3000);

  // --- Connexion
  await page.getByPlaceholder('exemple@email.com').fill(process.env.QA_EMAIL);
  await page.getByPlaceholder('Ton mot de passe').fill(process.env.QA_PASSWORD);
  await page.getByText('Se connecter', { exact: true }).nth(1).click();
  await page.waitForTimeout(10000);
  log('connecte', { texte: (await bodyText()).slice(0, 300), url: page.url() });

  // --- Remplir le nom puis cliquer
  await page.getByPlaceholder('Exemple : Famille Martin').fill('Famille TestQA');
  await page.getByText('Créer ma famille', { exact: true }).click();
  // attendre le retour réseau réel jusqu'à 60 s
  const deadline = Date.now() + 60000;
  let seen = false;
  while (Date.now() < deadline) {
    await page.waitForTimeout(2000);
    const t = await bodyText();
    if (!t.includes('Créer ma famille')) { seen = true; break; }
    if (result.calls.some(c => c.url.includes('rpc'))) break;
  }
  log('famille-etape', { texte: (await bodyText()).slice(0, 500), clicAChangeEcran: seen, url: page.url() });
  return result;
}

// Parcours familial complet : connexion + création famille + modules.
export default async function run(page, ui) {
  const result = { steps: [] };
  const log = (step, data) => result.steps.push({ step, ...data });
  const bodyText = () => page.evaluate(() => document.body.innerText);
  const snapText = (n = 600) => bodyText().then(t => t.slice(0, n));
  const clickText = async (txt, i = 0) => {
    const loc = page.getByText(txt, { exact: true }).nth(i);
    await loc.waitFor({ state: 'visible', timeout: 8000 }).catch(() => null);
    if ((await loc.count()) === 0) { log('introuvable', { texte: txt }); return false; }
    await loc.click().catch(e => log('clic-échec', { txt, err: String(e).slice(0, 200) }));
    return true;
  };

  await page.waitForTimeout(3000);

  // --- Connexion
  await page.getByPlaceholder('exemple@email.com').fill(process.env.QA_EMAIL);
  await page.getByPlaceholder('Ton mot de passe').fill(process.env.QA_PASSWORD);
  await page.getByText('Se connecter', { exact: true }).nth(1).click();
  await page.waitForTimeout(9000);
  log('connecte', { texte: await snapText(300), url: page.url() });

  // --- Créer la famille fictive
  await page.getByPlaceholder('Exemple : Famille Martin').fill('Famille TestQA');
  await page.getByText('Créer ma famille', { exact: true }).click();
  await page.waitForTimeout(7000);
  log('famille-cree', { texte: await snapText(700), url: page.url() });

  // --- Onglet Famille
  await clickText('Famille');
  await page.waitForTimeout(4000);
  log('ecran-famille', { texte: await snapText(800), url: page.url() });

  // --- Onglet Calendrier
  await clickText('Calendrier');
  await page.waitForTimeout(4000);
  log('ecran-calendrier', { texte: await snapText(600), url: page.url() });

  // --- Retour Planning
  await clickText('Planning');
  await page.waitForTimeout(3000);
  log('retour-planning', { texte: await snapText(400) });

  return result;
}

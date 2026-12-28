// Version robuste : attentes explicites sur les éléments, jamais de timeout prématuré.
export default async function run(page, ui) {
  const result = { steps: [] };
  const log = (step, data) => result.steps.push({ step, ...data });
  const bodyText = () => page.evaluate(() => document.body.innerText);
  const snapText = (n = 600) => bodyText().then(t => t.slice(0, n));
  const clickText = async (txt, i = 0, timeout = 15000) => {
    const loc = page.getByText(txt, { exact: true }).nth(i);
    try { await loc.waitFor({ state: 'visible', timeout }); } catch { log('introuvable', { texte: txt }); return false; }
    try { await loc.click(); return true; } catch (e) { log('clic-échec', { txt, err: String(e).slice(0, 150) }); return false; }
  };
  const fillField = async (placeholder, value) => {
    const loc = page.getByPlaceholder(placeholder);
    try { await loc.waitFor({ state: 'visible', timeout: 20000 }); } catch { log('champ-introuvable', { placeholder }); return false; }
    await loc.fill(value); return true;
  };

  await page.waitForTimeout(2000);

  // --- Connexion
  if (!(await fillField('exemple@email.com', process.env.QA_EMAIL))) return result;
  await fillField('Ton mot de passe', process.env.QA_PASSWORD);
  await clickText('Se connecter', 1);
  await page.waitForTimeout(10000);
  log('connecte', { texte: await snapText(300), url: page.url() });

  // --- Planning
  log('planning', { texte: await snapText(900), url: page.url() });

  // --- Préférences
  await clickText('Mes préférences alimentaires');
  await page.waitForTimeout(4000);
  log('preferences', { texte: await snapText(600), url: page.url() });
  await clickText('‹ Retour'); await page.waitForTimeout(2500);

  // --- Liste de courses
  await clickText('Liste de courses');
  await page.waitForTimeout(4000);
  log('liste-courses', { texte: await snapText(600), url: page.url() });
  await clickText('‹ Retour'); await page.waitForTimeout(2500);

  // --- Recettes
  await clickText('Carnet de recettes');
  await page.waitForTimeout(4000);
  log('recettes', { texte: await snapText(600), url: page.url() });
  await clickText('‹ Retour'); await page.waitForTimeout(2500);

  // --- Famille
  await clickText('Famille');
  await page.waitForTimeout(5000);
  log('ecran-famille', { texte: await snapText(900), url: page.url() });

  // --- Profil
  await clickText('Mon profil');
  await page.waitForTimeout(4000);
  log('profil', { texte: await snapText(500), url: page.url() });
  await clickText('‹ Retour'); await page.waitForTimeout(3000);

  // --- Invitations
  await clickText('Invitations familiales');
  await page.waitForTimeout(4000);
  log('invitations', { texte: await snapText(800), url: page.url() });
  await clickText('‹ Retour'); await page.waitForTimeout(3000);

  // --- Déconnexion
  await clickText('Se déconnecter');
  await page.waitForTimeout(5000);
  log('deconnexion', { texte: await snapText(400), url: page.url() });

  // --- Reconnexion
  if (await fillField('exemple@email.com', process.env.QA_EMAIL)) {
    await fillField('Ton mot de passe', process.env.QA_PASSWORD);
    await clickText('Se connecter', 1);
    await page.waitForTimeout(10000);
    log('reconnexion', { texte: await snapText(300), url: page.url() });
  }

  return result;
}

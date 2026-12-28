// Vérifie la navigation connectée : onglet Sondage visible et écran de sondage affiché.
export default async function run(page, ui) {
  const result = {};
  await page.waitForTimeout(3000);
  await page.getByPlaceholder('exemple@email.com').fill(process.env.QA_EMAIL);
  await page.getByPlaceholder('Ton mot de passe').fill(process.env.QA_PASSWORD);
  await page.getByText('Se connecter', { exact: true }).nth(1).click();
  await page.waitForTimeout(10000);
  result.url = page.url();
  result.text = await page.evaluate(() => document.body.innerText.slice(0, 400));
  // Chercher l'onglet Sondage dans la navigation
  const sondage = page.getByText('Sondage', { exact: true });
  result.sondageCount = await sondage.count();
  if (result.sondageCount > 0) {
    result.sondageVisible = await sondage.first().isVisible();
  }
  // Cliquer dessus et vérifier qu'on reste sur le sondage (pas de boucle)
  if (result.sondageCount > 0) {
    await sondage.first().click().catch(e => { result.clickErr = String(e).slice(0, 120); });
    await page.waitForTimeout(4000);
    result.afterClickUrl = page.url();
    result.afterClickText = await page.evaluate(() => document.body.innerText.slice(0, 250));
  }
  await page.screenshot({ path: 'qa/capture-nav-connectee.png' });
  return result;
}

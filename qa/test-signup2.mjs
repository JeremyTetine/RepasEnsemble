// Connexion avec le compte de test créé (mode password direct —
// le compte est peut-être en attente de confirmation e-mail).
export default async function run(page, ui) {
  const result = {};
  const env = await page.evaluate(() => ({}));
  const email = process.env.QA_EMAIL;
  const password = process.env.QA_PASSWORD;
  if (!email || !password) return { error: 'QA_EMAIL/QA_PASSWORD absents' };

  await page.getByPlaceholder('exemple@email.com').fill(email);
  await page.getByPlaceholder('Ton mot de passe').fill(password);
  await page.getByText('Se connecter', { exact: true }).first().click();
  await page.waitForTimeout(5000);

  result.full = await ui.snapshot({ full: true });
  result.url = page.url();
  // Récupérer l'éventuelle alerte RN (renders as dialog text)
  result.dialogs = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[role="alert"], [aria-live]')).map(e => e.textContent)
  );
  return result;
}

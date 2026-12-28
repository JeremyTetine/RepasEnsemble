// Capture des requêtes Supabase (réponses HTTP réelles) pendant signup + login.
const stamp = Date.now();
const EMAIL = `qa.journey.${stamp}@example.com`;
const PASSWORD = `TestQa${stamp}!a`;
const NAME = 'QaTester';

export default async function run(page, ui) {
  const result = { email: EMAIL, calls: [] };
  page.on('response', async r => {
    const url = r.url();
    if (url.includes('supabase')) {
      let body = '';
      try { body = (await r.text()).slice(0, 300); } catch { /* noop */ }
      result.calls.push({ url: url.slice(0, 120), status: r.status(), body });
    }
  });
  const bodyText = () => page.evaluate(() => document.body.innerText);

  await page.waitForTimeout(3000);
  await page.getByText('Pas encore de compte ? Inscris-toi').click();
  await page.waitForTimeout(1000);
  await page.getByPlaceholder('Ton prénom').fill(NAME);
  await page.getByPlaceholder('exemple@email.com').fill(EMAIL);
  await page.getByPlaceholder('Ton mot de passe').fill(PASSWORD);
  await page.getByText('Créer mon compte', { exact: true }).click();
  await page.waitForTimeout(8000);
  result.afterSignup = (await bodyText()).slice(0, 400);

  await page.getByPlaceholder('exemple@email.com').fill(EMAIL);
  await page.getByPlaceholder('Ton mot de passe').fill(PASSWORD);
  await page.getByText('Se connecter', { exact: true }).first().click();
  await page.waitForTimeout(8000);
  result.afterLogin = (await bodyText()).slice(0, 500);
  return result;
}

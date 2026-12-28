// Connexion avec capture des requêtes/réponses auth réelles.
// E-mail/mot de passe passés via process.env.QA_EMAIL / QA_PASSWORD.
export default async function run(page, ui) {
  const result = { calls: [] };
  page.on('response', async r => {
    const url = r.url();
    if (url.includes('supabase')) {
      let body = '';
      try { body = (await r.text()).slice(0, 400); } catch { /* noop */ }
      result.calls.push({ url: url.slice(0, 120), status: r.status(), body });
    }
  });
  page.on('dialog', d => { result.dialog = d.message(); d.dismiss(); });
  const bodyText = () => page.evaluate(() => document.body.innerText);

  await page.waitForTimeout(3000);
  const email = process.env.QA_EMAIL;
  const password = process.env.QA_PASSWORD;
  if (!email || !password) { result.error = 'QA_EMAIL/QA_PASSWORD absents'; return result; }

  await page.getByPlaceholder('exemple@email.com').fill(email);
  await page.getByPlaceholder('Ton mot de passe').fill(password);
  await page.getByText('Se connecter', { exact: true }).first().click();
  await page.waitForTimeout(9000);
  result.afterLogin = (await bodyText()).slice(0, 700);
  result.url = page.url();
  return result;
}

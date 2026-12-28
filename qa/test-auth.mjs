// Capture la réponse 400 du endpoint auth /token pour connaître l'erreur exacte.
export default async function run(page, ui) {
  const result = { calls: [] };
  page.on('response', async r => {
    const url = r.url();
    if (url.includes('supabase')) {
      let body = '';
      try { body = (await r.text()).slice(0, 500); } catch { /* noop */ }
      result.calls.push({ url: url.slice(0, 120), status: r.status(), body });
    }
  });
  const bodyText = () => page.evaluate(() => document.body.innerText);

  await page.waitForTimeout(3000);
  await page.getByPlaceholder('exemple@email.com').fill(process.env.QA_EMAIL || 'x@y.z');
  await page.getByPlaceholder('Ton mot de passe').fill(process.env.QA_PASSWORD || 'abc');
  await page.getByText('Se connecter', { exact: true }).nth(1).click();
  await page.waitForTimeout(9000);
  result.finalText = (await bodyText()).slice(0, 600);
  return result;
}

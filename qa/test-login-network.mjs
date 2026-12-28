// Diagnose login: capture supabase requests before page settles, log visible alerts.
export default async function run(page, ui) {
  const log = [];
  page.on('response', r => {
    if (r.url().includes('supabase.co')) {
      log.push({ url: r.url().slice(0, 120), status: r.status() });
    }
  });
  page.on('dialog', d => { log.push({ dialog: d.message() }); d.dismiss(); });

  await page.getByPlaceholder('exemple@email.com').fill('test.1796018932787@example.com');
  await page.getByPlaceholder('Ton mot de passe').fill('Test1796018932787!a');
  await page.getByText('Se connecter', { exact: true }).first().click();
  await page.waitForTimeout(8000);

  // RN-web Alert renders in a div; look for any visible text change
  const body = await page.evaluate(() => document.body.innerText.slice(0, 600));
  return { requests: log, body, url: page.url() };
}

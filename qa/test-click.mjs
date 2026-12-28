// Diagnostique le clic sur « Se connecter » : validation vide, état du bouton.
export default async function run(page, ui) {
  const result = {};
  const bodyText = () => page.evaluate(() => document.body.innerText);

  await page.waitForTimeout(3000);

  // 1. Clic sans rien remplir -> doit afficher une alerte de validation.
  await page.getByText('Se connecter', { exact: true }).first().click();
  await page.waitForTimeout(3000);
  result.afterEmptyClick = (await bodyText()).slice(0, 400);
  page.on('dialog', d => { result.emptyDialog = d.message(); d.dismiss(); });

  // 2. Remplir puis observer pendant 12 s s'il y a une requête ou un spinner.
  const requests = [];
  page.on('request', r => { if (r.url().includes('supabase')) requests.push(r.url().slice(0, 110)); });
  await page.getByPlaceholder('exemple@email.com').fill('nimporte.quoi@example.com');
  await page.getByPlaceholder('Ton mot de passe').fill('MotDePasse123!');
  const btn = page.getByText('Se connecter', { exact: true }).first();
  result.btnCount = await btn.count();
  result.btnVisible = await btn.isVisible().catch(e => String(e));
  await btn.click();
  await page.waitForTimeout(12000);
  result.supabaseRequests = requests;
  result.finalText = (await bodyText()).slice(0, 400);
  return result;
}

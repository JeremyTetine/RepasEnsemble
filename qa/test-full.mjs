// Test complet : login, puis capture du corps de page et des appels Supabase.
export default async function run(page, ui) {
  const requests = [];
  page.on('response', r => {
    if (r.url().includes('supabase.co')) {
      requests.push({ url: r.url().slice(0, 100), status: r.status() });
    }
  });

  const email = 'test.1796018932787@example.com';
  const password = 'Test1796018932787!a';

  await page.getByPlaceholder('exemple@email.com').fill(email);
  await page.getByPlaceholder('Ton mot de passe').fill(password);

  // Le bouton principal « Se connecter » est celui du formulaire (div cliquable
  // avec le style du bouton vert). On cible via le premier élément du texte.
  const btns = page.getByText('Se connecter', { exact: true });
  await btns.first().click();

  // Attendre un changement d'état : soit navigation, soit alerte visible.
  await page.waitForLoadState('networkidle').catch(() => { });
  await page.waitForTimeout(4000);

  const bodyText = await page.evaluate(() => document.body.innerText);
  return {
    requests,
    url: page.url(),
    bodySnippet: bodyText.slice(0, 500),
    bodyLength: bodyText.length,
  };
}

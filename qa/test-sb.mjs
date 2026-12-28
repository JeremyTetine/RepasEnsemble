// Capture toutes les requêtes au niveau Playwright (CDP) pendant un clic
// « Se connecter », et lit la réponse HTTP réelle du endpoint auth.
export default async function run(page, ui) {
  const calls = [];
  const listener = async response => {
    const url = response.url();
    if (url.includes('supabase')) {
      let body = '';
      try { body = (await response.text()).slice(0, 400); } catch { /* noop */ }
      calls.push({ url: url.slice(0, 140), status: response.status(), body });
    }
  };
  page.on('response', listener);

  await page.getByPlaceholder('exemple@email.com').fill('test.1796018932787@example.com');
  await page.getByPlaceholder('Ton mot de passe').fill('Test1796018932787!a');
  await page.getByText('Se connecter', { exact: true }).first().click();
  await page.waitForTimeout(9000);
  page.off('response', listener);

  const bodyText = await page.evaluate(() => document.body.innerText.slice(0, 350));
  return { calls, bodyText, url: page.url() };
}

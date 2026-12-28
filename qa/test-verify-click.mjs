// Vérifie ce que couvre le texte « Se connecter » et ce qui reçoit réellement le clic.
export default async function run(page, ui) {
  const result = {};
  await page.waitForTimeout(3000);

  result.matches = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('*')).filter(e =>
      e.childElementCount === 0 && e.textContent.trim() === 'Se connecter'
    );
    return els.map(e => ({
      tag: e.tagName,
      role: e.getAttribute('role'),
      tabIndex: e.tabIndex,
      clickable: e.getAttribute('role') === 'button',
      html: e.outerHTML.slice(0, 160),
      parentTag: e.parentElement?.tagName,
      parentRole: e.parentElement?.getAttribute('role'),
    }));
  });

  // Clic via coordinate du 2e « Se connecter » (le bouton du formulaire)
  const btns = page.getByText('Se connecter', { exact: true });
  const count = await btns.count();
  result.count = count;
  for (let i = 0; i < count; i++) {
    const b = btns.nth(i);
    result['box' + i] = await b.boundingBox();
  }
  // Clic sur le dernier (le vrai bouton d'action, pas le titre du formulaire)
  if (count > 1) {
    await btns.nth(count - 1).click();
    await page.waitForTimeout(2500);
    const reqs = [];
    page.on('request', r => reqs.push(r.url().slice(0, 110)));
    await page.getByPlaceholder('exemple@email.com').fill('a.b@c.fr');
    await page.getByPlaceholder('Ton mot de passe').fill('azerty');
    await btns.nth(count - 1).click();
    await page.waitForTimeout(4000);
    result.reqsAfterFill = reqs;
    result.textAfter = await page.evaluate(() => document.body.innerText.slice(0, 350));
  }
  return result;
}

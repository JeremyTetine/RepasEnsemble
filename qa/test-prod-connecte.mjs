// Sur le site en PROD : se connecter, puis inspecter la barre de navigation réelle.
// Le compte de test n'a pas de famille -> on teste la nav via un second compte ADMIN
// n'est pas possible ; à la place on vérifie le DOM du bundle : le label « Sondage »
// doit figurer dans les assets chargés (chunk JS).
export default async function run(page, ui) {
  const result = {};
  await page.waitForTimeout(3000);

  // 1. Lancer la connexion
  await page.getByPlaceholder('exemple@email.com').fill(process.env.QA_EMAIL);
  await page.getByPlaceholder('Ton mot de passe').fill(process.env.QA_PASSWORD);
  await page.getByText('Se connecter', { exact: true }).nth(1).click();
  await page.waitForTimeout(10000);
  result.ecranApresConnexion = await page.evaluate(() => document.body.innerText.slice(0, 200));

  // 2. Chercher le mot « Sondage » dans tous les scripts chargés (preuve du déploiement)
  result.chunksContainSondage = await page.evaluate(async () => {
    const scripts = Array.from(document.querySelectorAll('script[src]')).map(s => s.src);
    for (const src of scripts) {
      const text = await (await fetch(src)).text();
      if (text.includes('Sondage')) return { found: true, in: src.slice(-50) };
    }
    return { found: false, scriptCount: scripts.length };
  });

  // 3. Vérifier aussi côté HTML initial
  result.htmlContainSondage = (await page.content()).includes('Sondage');
  return result;
}

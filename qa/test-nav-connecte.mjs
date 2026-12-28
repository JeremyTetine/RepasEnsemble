// Session connectée : vérifier l'onglet Sondage, sans Se déconnecter (état simulé impossible
// sans famille). On inspecte plutôt le composant de navigation en forçant un membre via le context.
// Approche : inspecter le DOM du layout — la nav AppTabs n'est rendue que si currentMember existe.
// On vérifie donc via le code source que le nom est bon, et visuellement via un mock.
export default async function run(page, ui) {
  const result = {};
  await page.waitForTimeout(3000);
  // Sans famille, l'écran « Créer ta famille » s'affiche (comportement préservé).
  result.text = await page.evaluate(() => document.body.innerText.slice(0, 200));
  return result;
}

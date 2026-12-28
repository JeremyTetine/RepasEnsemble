// Inscription d'un compte de test puis vérification du retour à l'écran de connexion.
export default async function run(page, ui) {
  const result = { steps: [] };

  // Passer en mode inscription
  await page.getByText('Pas encore de compte ? Inscris-toi').click();
  await page.waitForTimeout(600);

  // Remplir le formulaire
  const ts = Date.now();
  const email = `test.${ts}@example.com`;
  const password = `Test${ts}!a`;
  result.email = email;

  await page.getByPlaceholder('Ton prénom').fill('Testeur');
  await page.getByPlaceholder('exemple@email.com').fill(email);
  await page.getByPlaceholder('Ton mot de passe').fill(password);
  await page.getByText('Créer mon compte').click();

  // Attendre la réponse (notice de confirmation ou redirection)
  await page.waitForTimeout(4000);
  result.afterSignup = await ui.snapshot({ full: true });
  result.url = page.url();
  return result;
}

// Appel direct à l'API Supabase depuis la page (même origine CORS que l'app)
// pour distinguer « credentials invalides » (compte non confirmé) d'un bug UI.
export default async function run(page, ui) {
  const result = await page.evaluate(async () => {
    const url = (window.localStorage.getItem('qa_url') || '');
    return { hasUrl: Boolean(url) };
  });

  // Lire l'URL Supabase depuis les scripts chargés n'est pas fiable ; on
  // intercepte plutôt la première requête réseau de l'app au chargement.
  return result;
}

// Observer toutes les requêtes réseau émises au chargement pour trouver l'URL Supabase.
export default async function run(page, ui) {
  const requests = [];
  page.on('request', r => requests.push(r.url().slice(0, 140)));
  await page.reload({ waitUntil: 'networkidle' }).catch(() => { });
  await page.waitForTimeout(2000);
  return { count: requests.length, all: requests.slice(0, 15) };
}

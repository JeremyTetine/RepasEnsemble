// Charge le chunk __common spécifique (hash identifié localement) et vérifie « Sondage ».
export default async function run(page, ui) {
  const result = {};
  await page.waitForTimeout(4000);
  result.check = await page.evaluate(async () => {
    const r = await fetch('/_expo/static/js/web/__common-68333d87678558f6937817303ae1a2d1.js');
    if (!r.ok) return { status: r.status };
    const text = await r.text();
    return { status: 200, containsSondage: text.includes('Sondage'), size: text.length };
  });
  return result;
}

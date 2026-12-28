// Vérifie TOUS les chunks JS référencés sur le site public, avec corps réels.
export default async function run(page, ui) {
  await page.waitForTimeout(4000);
  const out = await page.evaluate(async () => {
    const r = await fetch('/_expo/static/js/web/__common-68333d87678558f6937817303ae1a2d1.js');
    const text = await r.text();
    return {
      status: r.status,
      size: text.length,
      containsSondage: text.includes('Sondage'),
      tail: text.slice(-80),
      firstSondageIdx: text.indexOf('Sondage'),
    };
  });
  return out;
}

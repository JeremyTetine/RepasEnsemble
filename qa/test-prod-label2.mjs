// Vérifie tous les chunks référencés par le site public + tous ceux listés dans les modules Metro.
export default async function run(page, ui) {
  await page.waitForTimeout(4000);
  return page.evaluate(async () => {
    const r = await fetch('/_expo/static/js/web/__common-68333d87678558f6937817303ae1a2d1.js');
    const t = await r.text();
    // le label de tab est dans un module natif tabs ; chercher des variantes
    return {
      size: t.length,
      sondageMin: t.indexOf('sondage'),
      sondageMaj: t.indexOf('Sondage'),
      labelPlanning: t.indexOf('Planning'),
    };
  });
}

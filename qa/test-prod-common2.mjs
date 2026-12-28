// Recherche du label « Sondage » dans TOUT le bundle public (tous les chunks JS référencés).
export default async function run(page, ui) {
  const result = { files: [] };
  await page.waitForTimeout(4000);
  result.check = await page.evaluate(async () => {
    const html = await (await fetch('/')).text();
    const srcs = [...html.matchAll(/\/_expo\/static\/js\/web\/[^"'\\]+\.js/g)].map(m => m[0]);
    const uniq = [...new Set(srcs)];
    const out = [];
    for (const src of uniq) {
      const r = await fetch(src);
      if (!r.ok) { out.push({ src: src.slice(-45), status: r.status }); continue; }
      const text = await r.text();
      out.push({ src: src.slice(-45), containsSondage: text.includes('Sondage'), size: text.length });
    }
    return out;
  });
  return result;
}

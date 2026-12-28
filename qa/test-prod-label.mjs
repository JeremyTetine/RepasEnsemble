// Confirme que le bundle public contient le label « Sondage » (preuve du déploiement).
export default async function run(page, ui) {
  const result = {};
  await page.waitForTimeout(4000);
  result.chunksContainSondage = await page.evaluate(async () => {
    const scripts = Array.from(document.querySelectorAll('script[src]')).map(s => s.src);
    for (const src of scripts) {
      const text = await (await fetch(src)).text();
      if (text.includes('Sondage')) return { found: true, chunk: src.slice(-45) };
    }
    return { found: false, scriptCount: scripts.length };
  });
  return result;
}

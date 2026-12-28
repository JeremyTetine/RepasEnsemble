// Sondes lecture seule des Edge Functions (POST sans secret = 401 si déployée,
// 404/DNS si absente). Ne modifie rien.
export default async function run(page, ui) {
  const result = {};
  await page.waitForTimeout(3000);
  result.functions = await page.evaluate(async () => {
    const base = 'https://rjcspcpjeoimnmpkmgbf.supabase.co/functions/v1';
    const out = [];
    for (const fn of ['weekly-summary', 'send-family-invitation', 'delete-account']) {
      try {
        const r = await fetch(`${base}/${fn}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        });
        out.push({ fn, status: r.status, body: (await r.text()).slice(0, 120) });
      } catch (e) {
        out.push({ fn, error: String(e).slice(0, 120) });
      }
    }
    return out;
  });
  return result;
}

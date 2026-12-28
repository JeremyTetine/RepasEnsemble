// Audit lecture seule : RPC create_family/invitations, tables/colonnes, RLS visible.
export default async function run(page, ui) {
  const result = {};
  await page.waitForTimeout(4000);
  await page.getByPlaceholder('exemple@email.com').fill(process.env.QA_EMAIL);
  await page.getByPlaceholder('Ton mot de passe').fill(process.env.QA_PASSWORD);
  await page.getByText('Se connecter', { exact: true }).nth(1).click();
  await page.waitForTimeout(9000);

  result.audit = await page.evaluate(async () => {
    const KEY = Object.keys(localStorage).find(k => k.includes('sb-') && k.includes('auth-token'));
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    const token = s?.currentSession?.access_token || s?.access_token;
    const apikey = 'sb_publishable_6ssAOiuIbqSGLjAB6WVLjA_JPuLJ4z2';
    const base = 'https://rjcspcpjeoimnmpkmgbf.supabase.co/rest/v1';
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      apikey,
    };
    const out = { tables: [], rpc: [] };

    // 1. RPC create_family : on sonde avec un nom vide pour provoquer une erreur
    // métier (422/400) si la fonction existe, 404 PGRST202 si absente.
    const emptyName = await fetch(`${base}/rpc/create_family`, {
      method: 'POST', headers, body: JSON.stringify({ p_name: '' }),
    });
    out.rpc.push({ fn: 'create_family', probe: 'empty_name', status: emptyName.status, body: (await emptyName.text()).slice(0, 200) });

    // Signature sans argument (pour voir l'erreur de résolution de fonction)
    const noArgs = await fetch(`${base}/rpc/create_family`, {
      method: 'POST', headers, body: '{}',
    });
    out.rpc.push({ fn: 'create_family', probe: 'no_args', status: noArgs.status, body: (await noArgs.text()).slice(0, 220) });

    // 2. create_family_invitation (uuid, text)
    const inv = await fetch(`${base}/rpc/create_family_invitation`, {
      method: 'POST', headers,
      body: JSON.stringify({ p_family_id: '00000000-0000-0000-0000-000000000000', p_invited_email: 'probe@example.com' }),
    });
    out.rpc.push({ fn: 'create_family_invitation', probe: 'fake_family', status: inv.status, body: (await inv.text()).slice(0, 200) });

    // 3. accept_family_invitation
    const acc = await fetch(`${base}/rpc/accept_family_invitation`, {
      method: 'POST', headers, body: JSON.stringify({ p_token: '__probe__' }),
    });
    out.rpc.push({ fn: 'accept_family_invitation', probe: 'bad_token', status: acc.status, body: (await acc.text()).slice(0, 200) });

    // 4. Tables et colonnes : select avec colonnes attendues -> 400/42703 si absente
    const tables = [
      ['families', 'id,owner_user_id,name,created_at'],
      ['family_members', 'id,family_id,name,role,auth_user_id'],
      ['family_invitations', 'id,family_id,token,invited_email,created_by,created_at,expires_at,used_at,revoked_at,used_by'],
    ];
    for (const [t, cols] of tables) {
      const r = await fetch(`${base}/${t}?select=${encodeURIComponent(cols)}&limit=1`, { headers });
      out.tables.push({ table: t, probe: 'columns', status: r.status, body: (await r.text()).slice(0, 220) });
    }
    return out;
  });
  return result;
}

import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

// Génère un lien de connexion à usage unique pour Recettes Ensemble.
// L'appelant doit être authentifié : on vérifie sa session, puis on
// crée un magic link pour SON adresse e-mail via la service role.
// Le hashed_token est vérifié côté Recettes Ensemble par verifyOtp,
// ce qui ouvre une session normale sans jamais exposer le refresh token.
Deno.serve(async request => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return respond(405, { ok: false, message: 'Méthode non autorisée.' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const repasAppUrl = (
    Deno.env.get('REPAS_APP_URL') ?? 'https://repasensemble.expo.app'
  ).replace(/\/+$/, '');
  const recettesAppUrl = (
    Deno.env.get('RECETTES_APP_URL') ?? 'https://recettesensemble.expo.app'
  ).replace(/\/+$/, '');

  if (!supabaseUrl || !anonKey || !serviceKey) {
    return respond(503, {
      ok: false,
      message: 'Le service Supabase de cette fonction n’est pas configuré.',
    });
  }

  const authorization = request.headers.get('Authorization');
  if (!authorization) {
    return respond(401, {
      ok: false,
      message: 'Connecte-toi d’abord sur Repas Ensemble.',
    });
  }

  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user?.email) {
      return respond(401, {
        ok: false,
        message: 'Ta session a expiré. Reconnecte-toi puis réessaie.',
      });
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const input: unknown = await request.json().catch(() => null);
    const target =
      typeof input === 'object' &&
      input !== null &&
      'target' in input &&
      input.target === 'repas'
        ? 'repas'
        : 'recettes';
    const appUrl = target === 'repas' ? repasAppUrl : recettesAppUrl;

    const { data: linkData, error: linkError } =
      await admin.auth.admin.generateLink({
        type: 'magiclink',
        email: user.email,
      });

    const hashedToken = linkData?.properties?.hashed_token;
    if (linkError || typeof hashedToken !== 'string' || !hashedToken) {
      console.error('cross-login generateLink failed', linkError);
      return respond(500, {
        ok: false,
        message: 'Impossible de créer le lien de connexion.',
      });
    }

    const url =
      `${appUrl}/confirm-login` +
      `?token_hash=${encodeURIComponent(hashedToken)}` +
      `&type=magiclink`;

    return respond(200, { ok: true, url });
  } catch (error) {
    console.error('cross-login unexpected error', error);
    return respond(500, {
      ok: false,
      message: 'Une erreur est survenue. Réessaie dans un instant.',
    });
  }
});

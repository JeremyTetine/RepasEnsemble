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

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return respond(405, { ok: false, message: 'Méthode non autorisée.' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const brevoApiKey = Deno.env.get('BREVO_API_KEY');
  const emailFrom = Deno.env.get('EMAIL_FROM') ?? 'ensemblezolver@gmail.com';
  const emailFromName = 'Repas Ensemble';
  const appUrl = (
    Deno.env.get('PUBLIC_APP_URL') ?? 'https://repasensemble.expo.app'
  ).replace(/\/+$/, '');

  if (!supabaseUrl || !anonKey) {
    return respond(503, {
      ok: false,
      message: 'Le service Supabase de cette fonction n’est pas configuré.',
    });
  }
  if (!brevoApiKey) {
    return respond(503, {
      ok: false,
      message: 'La clé API Brevo n’est pas configurée dans Supabase.',
    });
  }

  const authorization = request.headers.get('Authorization');
  if (!authorization) {
    return respond(401, {
      ok: false,
      message: 'Connecte-toi avec un compte administrateur.',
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
    if (userError || !user) {
      return respond(401, {
        ok: false,
        message: 'Ta session a expiré. Reconnecte-toi puis réessaie.',
      });
    }

    const input: unknown = await request.json().catch(() => null);
    if (typeof input !== 'object' || input === null) {
      return respond(400, {
        ok: false,
        message: 'La demande d’invitation est invalide.',
      });
    }
    const familyId =
      'familyId' in input && typeof input.familyId === 'string'
        ? input.familyId
        : '';
    const email =
      'email' in input && typeof input.email === 'string'
        ? input.email.trim().toLowerCase()
        : '';
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        familyId
      ) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return respond(400, {
        ok: false,
        message: 'La famille ou l’adresse e-mail est invalide.',
      });
    }

    const { data: isAdmin, error: permissionError } = await supabase.rpc(
      'is_family_admin',
      { p_family_id: familyId }
    );
    if (permissionError) {
      return respond(403, {
        ok: false,
        message:
          'Les droits administrateur de cette famille n’ont pas pu être vérifiés.',
      });
    }
    if (isAdmin !== true) {
      return respond(403, {
        ok: false,
        message: 'Seul un administrateur de cette famille peut inviter.',
      });
    }

    const { data: invitationRows, error: invitationError } =
      await supabase.rpc('create_family_invitation', {
        p_family_id: familyId,
        p_invited_email: email,
      });
    if (invitationError) {
      return respond(400, { ok: false, message: invitationError.message });
    }
    const invitation = Array.isArray(invitationRows)
      ? invitationRows[0]
      : null;
    if (
      typeof invitation?.id !== 'string' ||
      typeof invitation.token !== 'string' ||
      !invitation.token
    ) {
      return respond(500, {
        ok: false,
        message: 'Supabase n’a pas confirmé la création de l’invitation.',
      });
    }

    const invitationUrl = `${appUrl}/invite?token=${encodeURIComponent(
      invitation.token
    )}`;
    let emailResponse: Response;
    try {
      emailResponse = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoApiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { email: emailFrom, name: emailFromName },
          to: [{ email }],
          subject: 'Invitation à rejoindre une famille sur Repas Ensemble',
          textContent: `Vous avez été invité à rejoindre une famille sur Repas Ensemble.\n\nOuvrez ce lien pour accepter l’invitation : ${invitationUrl}\n\nCe lien expire dans 7 jours et ne peut être accepté que par l’adresse e-mail invitée.`,
          htmlContent: `<p>Vous avez été invité à rejoindre une famille sur Repas Ensemble.</p><p><a href="${escapeHtml(invitationUrl)}">Accepter l’invitation</a></p><p>Ce lien expire dans 7 jours et ne peut être accepté que par l’adresse e-mail invitée.</p>`,
        }),
      });
    } catch {
      return respond(502, {
        ok: false,
        emailStatus: 'unknown',
        message:
          'Brevo n’a pas pu confirmer la demande. Vérifie l’invitation dans la liste avant de la renvoyer.',
      });
    }

    if (!emailResponse.ok) {
      const providerBody = await emailResponse.text().catch(() => '');
      return respond(502, {
        ok: false,
        emailStatus: 'failed',
        invitationMayRemainActive: true,
        providerStatus: emailResponse.status,
        providerMessage: providerBody.slice(0, 1000),
        message:
          'Brevo a refusé l’envoi. L’invitation peut rester active : vérifie-la dans la liste avant de la renvoyer.',
      });
    }

    const providerResult = await emailResponse.json().catch(() => null);
    const messageStatus = providerResult?.messageId;
    if (!messageStatus) {
      return respond(502, {
        ok: false,
        emailStatus: 'failed',
        invitationMayRemainActive: true,
        providerMessage: providerResult,
        message:
          'Brevo n’a pas confirmé l’envoi. Vérifie l’invitation dans la liste avant de la renvoyer.',
      });
    }

    return respond(200, {
      ok: true,
      expiresAt: invitation.expires_at,
    });
  } catch (error) {
    return respond(500, {
      ok: false,
      message: `Le traitement de l’invitation a échoué : ${
        error instanceof Error ? error.message : 'erreur inconnue.'
      }`,
    });
  }
});
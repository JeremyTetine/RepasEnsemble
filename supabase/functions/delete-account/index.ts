// Supprime le compte de l'utilisateur authentifié.
//
// Sécurité : l'identité provient UNIQUEMENT du jeton JWT de
// l'appelant (auth.getUser avec son Authorization) — le corps de la
// requête n'est jamais lu, aucun identifiant client n'est accepté.
// verify_jwt est activé côté plateforme (défaut) en plus de ce
// contrôle.
//
// Ordre des opérations :
//   1. refus si l'utilisateur est admin d'une famille (transfert ou
//      départ préalable requis — jamais de famille sans admin) ;
//   2. suppression de ses lignes family_members ;
//   3. suppression des familles devenues vides (cascade) ;
//   4. nettoyage du registre super_admins (pas de FK vers auth.users) ;
//   5. suppression du compte Auth (deleteUser).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import {
  findEmptyFamilyIds,
  hasBlockingAdminMembership,
  type MembershipRow,
} from '../_shared/account-deletion.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL');
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const anonKey = Deno.env.get('SUPABASE_ANON_KEY');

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

Deno.serve(async request => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return respond(405, { ok: false, error: 'Méthode non autorisée.' });
  }

  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return respond(503, {
      ok: false,
      error: 'Le service de suppression n’est pas configuré.',
    });
  }

  const authorization = request.headers.get('Authorization');
  if (!authorization) {
    return respond(401, {
      ok: false,
      error: 'Ta session a expiré. Reconnecte-toi puis réessaie.',
    });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser();

  if (userError || !user) {
    return respond(401, {
      ok: false,
      error: 'Ta session a expiré. Reconnecte-toi puis réessaie.',
    });
  }

  const { data: memberships, error: membershipsError } = await admin
    .from('family_members')
    .select('id, family_id, role')
    .eq('auth_user_id', user.id);

  if (membershipsError || !memberships) {
    return respond(500, {
      ok: false,
      error: 'Impossible de vérifier tes familles. Réessaie.',
    });
  }

  const rows = memberships as MembershipRow[];

  if (hasBlockingAdminMembership(rows)) {
    return respond(409, {
      ok: false,
      error:
        'Tu es administrateur d’une famille. Transfère l’administration ou quitte la famille avant de supprimer ton compte.',
    });
  }

  const familyIds = rows.map(row => row.family_id);

  if (familyIds.length > 0) {
    const { data: deletedMemberships, error: membershipDeleteError } =
      await admin
        .from('family_members')
        .delete()
        .eq('auth_user_id', user.id)
        .select('id');

    if (membershipDeleteError || !deletedMemberships) {
      return respond(500, {
        ok: false,
        error: 'Impossible de retirer tes familles. Réessaie.',
      });
    }

    if (deletedMemberships.length !== rows.length) {
      return respond(409, {
        ok: false,
        error:
          'Tes familles ont changé entre-temps. Réessaie la suppression.',
      });
    }
  }

  // Familles laissées sans aucun membre : suppression en cascade.
  if (familyIds.length > 0) {
    const { data: remaining, error: countError } = await admin
      .from('family_members')
      .select('family_id')
      .in('family_id', familyIds);

    if (!countError && remaining) {
      const remainingCounts = new Map<string, number>();
      for (const row of remaining as { family_id: string }[]) {
        remainingCounts.set(
          row.family_id,
          (remainingCounts.get(row.family_id) ?? 0) + 1
        );
      }
      const emptyIds = findEmptyFamilyIds(familyIds, remainingCounts);
      if (emptyIds.length > 0) {
        await admin.from('families').delete().in('id', emptyIds);
      }
    }
    // En cas d'erreur de comptage on conserve les familles : mieux
    // vaut une famille orpheline qu'une suppression abusive.
  }

  // Registre superadmin : pas de clé étrangère vers auth.users,
  // on nettoie la ligne pour ne pas laisser d'UUID mort.
  await admin.from('super_admins').delete().eq('user_id', user.id);

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    return respond(500, {
      ok: false,
      error:
        'Ton compte n’a pas pu être supprimé. Réessaie dans un instant.',
    });
  }

  return respond(200, { ok: true, deleted: true });
});

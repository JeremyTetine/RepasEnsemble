// Supprime le compte de l'utilisateur authentifié.
//
// Sécurité : l'identité provient UNIQUEMENT du jeton JWT de
// l'appelant (auth.getUser avec son Authorization) — le corps de la
// requête n'est jamais lu, aucun identifiant client n'est accepté.
// verify_jwt est activé côté plateforme (défaut) en plus de ce
// contrôle.
//
// Données familiales : les lignes family_members ne sont PAS
// supprimées dans une famille partagée — elles sont anonymisées
// (« Ancien membre », date de naissance effacée, préférences
// alimentaires supprimées) pour que l'historique et les menus
// restent lisibles. Une famille où l'utilisateur est le seul membre
// est supprimée en cascade, comme leave_family.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import {
  planAccountDeletion,
  type FamilyMemberLite,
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
    .select('id, family_id, auth_user_id, role')
    .eq('auth_user_id', user.id);

  if (membershipsError || !memberships) {
    return respond(500, {
      ok: false,
      error: 'Impossible de vérifier tes familles. Réessaie.',
    });
  }

  const rows = memberships as MembershipRow[];
  const familyIds = [...new Set(rows.map(row => row.family_id))];

  // Tous les membres des familles concernées + familles possédées.
  const [allMembersResult, ownedResult] = await Promise.all([
    familyIds.length > 0
      ? admin
          .from('family_members')
          .select('id, family_id, auth_user_id, role')
          .in('family_id', familyIds)
      : Promise.resolve({ data: [], error: null }),
    familyIds.length > 0
      ? admin
          .from('families')
          .select('id')
          .in('id', familyIds)
          .eq('owner_user_id', user.id)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (allMembersResult.error || ownedResult.error) {
    return respond(500, {
      ok: false,
      error: 'Impossible de vérifier tes familles. Réessaie.',
    });
  }

  const plan = planAccountDeletion(
    user.id,
    rows,
    (allMembersResult.data || []) as FamilyMemberLite[],
    ((ownedResult.data || []) as { id: string }[]).map(row => row.id)
  );

  if (plan.status === 'blocked') {
    return respond(409, {
      ok: false,
      error:
        plan.reason === 'admin'
          ? 'Tu es administrateur d’une famille. Transfère l’administration ou quitte la famille avant de supprimer ton compte.'
          : 'Tu es propriétaire d’une famille sans autre administrateur. Transfère l’administration avant de supprimer ton compte.',
    });
  }

  // Transfert de propriété avant toute suppression.
  for (const transfer of plan.transferOwner) {
    const { error: transferError } = await admin
      .from('families')
      .update({ owner_user_id: transfer.newOwnerId })
      .eq('id', transfer.familyId)
      .eq('owner_user_id', user.id);
    if (transferError) {
      return respond(500, {
        ok: false,
        error:
          'La propriété d’une famille n’a pas pu être transmise. Réessaie.',
      });
    }
  }

  // Familles où l'utilisateur est le seul membre : suppression
  // complète en cascade (équivalent leave_family « dernier membre »).
  if (plan.deleteFamilyIds.length > 0) {
    const { error: familyDeleteError } = await admin
      .from('families')
      .delete()
      .in('id', plan.deleteFamilyIds);
    if (familyDeleteError) {
      return respond(500, {
        ok: false,
        error: 'Une famille n’a pas pu être supprimée. Réessaie.',
      });
    }
  }

  // Familles partagées : anonymisation du membre (jamais de
  // suppression de la ligne, pour préserver l'historique) et
  // effacement de ses données personnelles (préférences).
  if (plan.anonymizeMemberIds.length > 0) {
    const { error: anonymizeError } = await admin
      .from('family_members')
      .update({ name: 'Ancien membre', birth_date: null })
      .in('id', plan.anonymizeMemberIds);
    if (anonymizeError) {
      return respond(500, {
        ok: false,
        error: 'Tes données de famille n’ont pas pu être anonymisées.',
      });
    }

    // Données personnelles rattachées à la ligne family_members
    // (conservée pour l'historique) : préférences alimentaires,
    // jetons push de l'appareil, souhaits de repas personnels.
    await admin
      .from('food_preferences')
      .delete()
      .in('member_id', plan.anonymizeMemberIds);
    await admin
      .from('push_tokens')
      .delete()
      .in('member_id', plan.anonymizeMemberIds);
    await admin
      .from('meal_responses')
      .update({ meal_wish: null })
      .in('member_id', plan.anonymizeMemberIds);
  }

  // Invitations : invited_email et used_by sont des données
  // personnelles (l'e-mail du compte y figure). On efface les
  // invitations liées au compte ; created_by (UUID sans FK)
  // reste une référence technique sans donnée personnelle.
  if (user.email) {
    await admin
      .from('family_invitations')
      .delete()
      .or(
        `used_by.eq.${user.id},invited_email.eq.${user.email.toLowerCase()}`
      );
  } else {
    await admin.from('family_invitations').delete().eq('used_by', user.id);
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

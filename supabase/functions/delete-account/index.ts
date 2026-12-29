// ⚠️ NON DÉPLOYÉ : cette fonction n'existe pas en production.
// Conservée comme brouillon — le parcours « supprimer mon compte »
// de l'appli ne l'appelle pas (à vérifier côté client).
import { createClient } from 'jsr:@supabase/supabase-js@2';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

Deno.serve(async request => {
  if (request.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const authorization = request.headers.get('Authorization');
  if (!authorization) {
    return new Response('Unauthorized', { status: 401 });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });
  const userClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
  });
  const { data: session } = await userClient.auth.getUser();
  const user = session?.user;

  if (!user) {
    return new Response('Unauthorized', { status: 401 });
  }

  const { data: memberships, error: membershipsError } = await admin
    .from('family_members')
    .select('id, family_id, role')
    .eq('auth_user_id', user.id);

  if (membershipsError) {
    return new Response(
      JSON.stringify({ error: 'could not verify family memberships' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }

  if (!memberships) {
    return new Response(
      JSON.stringify({ error: 'could not verify family memberships' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }

  if (memberships.some(membership => membership.role === 'admin')) {
    return new Response(
      JSON.stringify({ error: 'family administrator must transfer or delete family' }),
      { status: 409, headers: { 'Content-Type': 'application/json' } }
    );
  }

  if (memberships.length) {
    const { data: deletedMemberships, error: membershipDeleteError } =
      await admin
      .from('family_members')
      .delete()
      .eq('auth_user_id', user.id)
      .select('id');

    if (membershipDeleteError) {
      return new Response(
        JSON.stringify({ error: 'could not remove family memberships' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (!deletedMemberships || deletedMemberships.length !== memberships.length) {
      return new Response(
        JSON.stringify({ error: 'family memberships changed; account was not deleted' }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    return new Response(
      JSON.stringify({
        error: 'family memberships were removed, but the account could not be deleted; retry the request',
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }

  return new Response(
    JSON.stringify({ deleted: true }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
});

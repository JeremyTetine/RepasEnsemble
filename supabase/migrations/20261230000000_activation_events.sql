-- Mesure anonyme d'activation : aucun identifiant, aucun contenu,
-- uniquement le nom de l'événement et l'horodatage.
-- La table n'est pas lisible via l'API (pas de policy SELECT) :
-- seules les insertions anonymes sont acceptées, et le service role
-- (tableau de bord Supabase) permet de consulter les statistiques.

create table if not exists public.activation_events (
  id bigint generated always as identity primary key,
  event text not null check (
    event in (
      'signup',
      'family_created',
      'invitation_sent',
      'first_response'
    )
  ),
  created_at timestamptz not null default now()
);

alter table public.activation_events enable row level security;

drop policy if exists activation_events_insert on public.activation_events;
create policy activation_events_insert
  on public.activation_events
  for insert
  to anon, authenticated
  with check (true);

-- Volontairement aucune policy SELECT/UPDATE/DELETE : personne ne peut
-- lire ni modifier les événements via l'API publique.

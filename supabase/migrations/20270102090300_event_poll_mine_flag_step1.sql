-- =====================================================================
-- LOT 2-B — ÉTAPE 1 : get_event_poll ajoute `mine`, conserve respondent_id
-- PRÉPARATION UNIQUEMENT — NE PAS APPLIQUER sans validation spécifique
-- de l'utilisateur, objet par objet. Jamais `supabase db push`.
-- Projet cible : rjcspcpjeoimnmpkmgbf (production), à revérifier avant
-- chaque requête.
--
-- Base : définition du dépôt (20261225000000_event_polls.sql:128-173),
-- cohérente avec le dump prod du 2027-01-02 (même construction des
-- réponses). AVANT APPLICATION : redumper get_event_poll en prod
-- (pg_get_functiondef), diff avec ce fichier, adapter si divergence.
--
-- Effet : les réponses gagnent un champ `mine` (vrai pour l'appelant
-- identifié par p_respondent_id) ; respondent_id reste présent dans
-- la sortie pendant cette étape transitoire (anciens clients inchangés).
-- La nouvelle signature remplace l'ancienne (drop explicite ci-dessous,
-- sinon deux surcharges cohabiteraient et PostgREST hésiterait).
-- save/delete_event_poll_response inchangés.
-- =====================================================================

drop function if exists public.get_event_poll(text);

create function public.get_event_poll(p_token text, p_respondent_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'id', p.id,
    'title', p.title,
    'created_at', p.created_at,
    'slots', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'position', s.position,
          'label', s.label,
          'event_date', s.event_date
        ) order by s.position
      )
      from public.event_poll_slots s
      where s.poll_id = p.id
    ), '[]'::jsonb),
    'responses', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'slot_id', r.slot_id,
          'respondent_id', r.respondent_id,
          'mine', (p_respondent_id is not null and r.respondent_id = p_respondent_id),
          'name', r.name,
          'status', r.status,
          'guests', r.guests
        )
      )
      from public.event_poll_responses r
      where r.poll_id = p.id
    ), '[]'::jsonb)
  )
  into v_result
  from public.event_polls p
  where p.token = p_token;

  return v_result;
end;
$$;

revoke all on function public.get_event_poll(text, uuid) from public;
grant execute on function public.get_event_poll(text, uuid)
  to anon, authenticated, service_role;

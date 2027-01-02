-- =====================================================================
-- LOT 2-B — ÉTAPE 2 : get_event_poll ne renvoie plus respondent_id
-- PRÉPARATION UNIQUEMENT — NE PAS APPLIQUER sans validation spécifique
-- de l'utilisateur, objet par objet. Jamais `supabase db push`.
-- Projet cible : rjcspcpjeoimnmpkmgbf (production), à revérifier avant
-- chaque requête.
--
-- Conditions préalables (toutes requises) :
--  1. Étape 1 appliquée (signature (text, uuid), champ `mine` présent).
--  2. Client web Repas Ensemble déployé utilisant `mine` (plus aucune
--     comparaison sur respondent_id côté client).
--  3. Décision utilisateur actée sur les anciennes versions mobiles
--     du sondage (perte de la surbrillance « mes réponses » jusqu'à
--     reconstruction, stores en pause).
--  4. Re-dump prod de get_event_poll et diff avec ce fichier.
--
-- Effet : la sortie ne contient plus que slot_id, mine, name, status,
-- guests par réponse. save/delete inchangés : ils continuent d'exiger
-- le respondent_id, qui n'est désormais plus exposé aux autres
-- répondants. Les réponses anonymes fabriquées restent possibles pour
-- qui détient le lien (inhérent au sondage sans compte).
-- =====================================================================

create or replace function public.get_event_poll(p_token text, p_respondent_id uuid default null)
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

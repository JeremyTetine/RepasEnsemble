-- =====================================================================
-- LOT 2-A — PHASE 3 : suppression de la colonne token (après 14 jours)
-- PRÉPARATION UNIQUEMENT — NE PAS APPLIQUER sans validation spécifique
-- de l'utilisateur. Jamais `supabase db push`.
-- Projet cible : rjcspcpjeoimnmpkmgbf (production), à revérifier avant
-- chaque requête.
--
-- Conditions préalables (toutes requises) :
--  1. Phase 2 appliquée depuis au moins 14 jours (décision utilisateur).
--  2. Clients web Repas Ensemble ET Recettes Ensemble déployés : aucun
--     lecteur de la colonne `token` (vérifié par inventaire + traces).
--  3. Contrôles ci-dessous verts : plus aucun clair en base.
--  4. Aucun export de tokens conservé (décision utilisateur : pas de
--     filet) — le drop est donc sans retour arrière possible.
--
-- Effet : supprime la colonne `token` et, avec elle, l'index unique
-- family_invitations_token_key. token_hash et son index subsistent.
-- =====================================================================

-- 0. Contrôles préalables (lecture seule)
-- select count(*) total,
--        count(token) tokens_clairs_restants,
--        count(token_hash) tokens_hashes
-- from public.family_invitations;
-- (Attendu : tokens_clairs_restants = 0.)

-- 1. Suppression de la colonne clair (validation spécifique requise)
alter table public.family_invitations
  drop column token;

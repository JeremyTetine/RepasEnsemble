-- Ménage : supprimer l'ancienne surcharge leave_family() sans
-- paramètre.
--
-- Contexte : une version historique de leave_family() existait en
-- production avant l'introduction du paramètre p_family_id. Elle
-- n'est appelée NULLE PART par le site (le client passe toujours
-- p_family_id, et PostgREST résout par arguments nommés), mais sa
-- logique obsolète — sans les gardes multi-familles ni superadmin —
-- restait exposée en RPC à tout utilisateur authentifié.
--
-- Le drop est sans danger : la version leave_family(uuid) reste
-- la seule signature exposée.

drop function if exists public.leave_family();

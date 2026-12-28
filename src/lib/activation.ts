import { supabase } from '@/lib/supabase';

export type ActivationEvent =
  | 'signup'
  | 'family_created'
  | 'invitation_sent'
  | 'first_response';

const FIRED_KEY_PREFIX = 'repas_activation_';

function alreadyFired(key: string) {
  try {
    return globalThis.localStorage?.getItem(`${FIRED_KEY_PREFIX}${key}`) === '1';
  } catch {
    return false;
  }
}

function markFired(key: string) {
  try {
    globalThis.localStorage?.setItem(`${FIRED_KEY_PREFIX}${key}`, '1');
  } catch {
    // stockage indisponible : on ne bloque pas l'événement pour autant
  }
}

/**
 * Envoie un événement d'activation anonyme (aucune donnée personnelle).
 * Échec silencieux : la mesure ne doit jamais gêner l'utilisateur,
 * et la table peut ne pas encore être déployée.
 */
export function trackActivation(event: ActivationEvent, dedupeKey?: string) {
  if (dedupeKey) {
    if (alreadyFired(dedupeKey)) return;
    markFired(dedupeKey);
  }
  void supabase
    .from('activation_events')
    .insert({ event })
    .then(({ error }) => {
      if (error) {
        // Table pas encore migrée ou événement refusé : on ignore.
      }
    });
}

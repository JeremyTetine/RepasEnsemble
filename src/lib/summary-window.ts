// Fenêtre d'envoi du récapitulatif hebdomadaire, partagée entre
// l'Edge Function Deno (supabase/functions/weekly-summary) et les tests Vitest.
//
// Règle métier : le questionnaire ferme le vendredi 21:00 Europe/Paris
// (migration 20261129120000_friday_close_sunday_summary.sql). Le récapitulatif
// est envoyé le dimanche soir à partir de 17:00 Paris, avec de nouvelles
// tentatives jusqu'au lundi 02:00 Paris (cron pg_cron en UTC, plus large).

const PARIS_TIME_ZONE = 'Europe/Paris';

function getParisParts(now: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: PARIS_TIME_ZONE,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const value: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') value[part.type] = part.value;
  }
  return value;
}

// Résumé du contexte temporel d'un instant donné, en heure de Paris.
export type SummaryWindowParts = {
  weekday: 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';
  hour: number;
  minute: number;
};

export function getSummaryWindowParts(now: Date): SummaryWindowParts {
  const value = getParisParts(now);
  return {
    weekday: value.weekday as SummaryWindowParts['weekday'],
    hour: Number(value.hour),
    minute: Number(value.minute),
  };
}

export function isSummaryRetryWindow(now: Date): boolean {
  const { weekday, hour } = getSummaryWindowParts(now);
  return (
    (weekday === 'Sun' && hour >= 17) ||
    (weekday === 'Mon' && hour < 2)
  );
}

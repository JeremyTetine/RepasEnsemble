import { describe, expect, it } from 'vitest';
import {
  getSummaryWindowParts,
  isSummaryRetryWindow,
} from './summary-window';

// 2026-11-29 est un dimanche ; 2026-11-30 un lundi.
// Hiver : Paris = UTC+1 ; été : Paris = UTC+2 (changement le 29/03/2026).

describe('isSummaryRetryWindow — dimanche soir', () => {
  it('accepte dès 17:00 Paris (16:00 UTC en hiver)', () => {
    expect(isSummaryRetryWindow(new Date('2026-11-29T15:59:59Z'))).toBe(false);
    expect(isSummaryRetryWindow(new Date('2026-11-29T16:00:00Z'))).toBe(true);
  });

  it('accepte toute la soirée et la nuit du dimanche', () => {
    expect(isSummaryRetryWindow(new Date('2026-11-29T22:59:00Z'))).toBe(true);
  });

  it('refuse le dimanche avant 17:00 Paris', () => {
    expect(isSummaryRetryWindow(new Date('2026-11-29T15:00:00Z'))).toBe(false);
  });

  it('refuse le dimanche midi, peu importe la saison', () => {
    expect(isSummaryRetryWindow(new Date('2026-11-29T11:00:00Z'))).toBe(false);
  });
});

describe('isSummaryRetryWindow — lundi (retries)', () => {
  it('accepte jusqu\'à 01:59 Paris (00:59 UTC en hiver)', () => {
    expect(isSummaryRetryWindow(new Date('2026-11-30T00:59:59Z'))).toBe(true);
  });

  it('refuse à partir de 02:00 Paris', () => {
    // 01:00 UTC = 02:00 Paris en hiver : déjà hors fenêtre.
    expect(isSummaryRetryWindow(new Date('2026-11-30T01:00:00Z'))).toBe(false);
    expect(isSummaryRetryWindow(new Date('2026-11-30T02:00:00Z'))).toBe(false);
  });

  it('refuse lundi en journée', () => {
    expect(isSummaryRetryWindow(new Date('2026-11-30T09:00:00Z'))).toBe(false);
  });
});

describe('isSummaryRetryWindow — autres jours', () => {
  it('refuse vendredi, samedi, mardi', () => {
    expect(isSummaryRetryWindow(new Date('2026-11-27T20:00:00Z'))).toBe(false);
    expect(isSummaryRetryWindow(new Date('2026-11-28T20:00:00Z'))).toBe(false);
    expect(isSummaryRetryWindow(new Date('2026-12-01T20:00:00Z'))).toBe(false);
  });
});

describe('isSummaryRetryWindow — changements d\'heure été / hiver', () => {
  it('fenêtre en heure de Paris stable à travers le passage hiver -> été', () => {
  // Dimanche 25 octobre 2026 : le 29/03/2026 est déjà en été (UTC+2).
  // Dimanche soir en été : 17:00 Paris = 15:00 UTC.
  expect(isSummaryRetryWindow(new Date('2026-08-02T14:59:59Z'))).toBe(false);
  expect(isSummaryRetryWindow(new Date('2026-08-02T15:00:00Z'))).toBe(true);
  // En hiver : 17:00 Paris = 16:00 UTC (testé ci-dessus).
});
});

describe('getSummaryWindowParts', () => {
  it('expose l\'heure Paris correcte', () => {
    const parts = getSummaryWindowParts(new Date('2026-11-29T16:30:00Z'));
    expect(parts.weekday).toBe('Sun');
    expect(parts.hour).toBe(17);
    expect(parts.minute).toBe(30);
  });
});

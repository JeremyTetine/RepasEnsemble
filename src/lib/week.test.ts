import { describe, expect, it } from 'vitest';
import { getParisWeek, isResponsesClosed } from './week';

describe('getParisWeek', () => {
  it('starts the week on Monday in Europe/Paris', () => {
    const week = getParisWeek(new Date('2026-11-22T12:00:00Z'));
    expect(week.startKey).toBe('2026-11-16');
    expect(week.endKey).toBe('2026-11-22');
  });

  it('handles Sunday evening across the Paris month boundary', () => {
    const week = getParisWeek(new Date('2026-12-31T23:30:00Z'));
    expect(week.startKey).toBe('2026-12-28');
    expect(week.endKey).toBe('2027-01-03');
  });
});

describe('isResponsesClosed', () => {
  it('closes Thursday at 14:00 in Europe/Paris', () => {
    // Jeudi 13:59:59 Paris (12:59:59 UTC en hiver) : encore ouvert.
    expect(isResponsesClosed(new Date('2026-11-26T12:59:59Z'))).toBe(false);
    // Jeudi 14:00 Paris (13:00 UTC en hiver) : fermé.
    expect(isResponsesClosed(new Date('2026-11-26T13:00:00Z'))).toBe(true);
  });

  it('stays open Monday to Wednesday and closed Thursday after 14:00 through Sunday', () => {
    expect(isResponsesClosed(new Date('2026-11-23T20:00:00Z'))).toBe(false);
    expect(isResponsesClosed(new Date('2026-11-24T20:00:00Z'))).toBe(false);
    expect(isResponsesClosed(new Date('2026-11-25T12:00:00Z'))).toBe(false);
    expect(isResponsesClosed(new Date('2026-11-26T12:00:00Z'))).toBe(false);
    expect(isResponsesClosed(new Date('2026-11-27T12:00:00Z'))).toBe(true);
    expect(isResponsesClosed(new Date('2026-11-29T12:00:00Z'))).toBe(true);
  });

  it('mercredi reste ouvert toute la journée', () => {
    expect(isResponsesClosed(new Date('2026-11-25T00:00:00Z'))).toBe(false);
    expect(isResponsesClosed(new Date('2026-11-25T12:00:00Z'))).toBe(false);
    expect(isResponsesClosed(new Date('2026-11-25T23:59:59Z'))).toBe(false);
  });

  it('jeudi exactement à 14:00 Paris ferme, 13:59:59 reste ouvert', () => {
    // Hiver : 14:00 Paris = 13:00 UTC.
    expect(isResponsesClosed(new Date('2026-11-26T12:59:59Z'))).toBe(false);
    expect(isResponsesClosed(new Date('2026-11-26T13:00:00Z'))).toBe(true);
    expect(isResponsesClosed(new Date('2026-11-26T13:00:01Z'))).toBe(true);
  });

  it('vendredi est toujours fermé', () => {
    expect(isResponsesClosed(new Date('2026-11-27T00:00:00Z'))).toBe(true);
    expect(isResponsesClosed(new Date('2026-11-27T12:00:00Z'))).toBe(true);
    expect(isResponsesClosed(new Date('2026-11-27T23:59:59Z'))).toBe(true);
  });

  it('dimanche est toujours fermé', () => {
    // Dimanche 01:00 Paris (00:00 UTC en hiver) : fermé.
    expect(isResponsesClosed(new Date('2026-11-29T22:59:59Z'))).toBe(true);
    // Dimanche 23:59:59 Paris (22:59:59 UTC en hiver) : encore fermé.
    // À 23:59:59 UTC, on serait déjà lundi 00:59 à Paris, donc rouvert.
    expect(isResponsesClosed(new Date('2026-11-29T22:59:59Z'))).toBe(true);
  });

  it('uses the summer Paris offset (14:00 Paris = 12:00 UTC)', () => {
    // Jeudi 2 avril 2026, 13:59 Paris = 11:59 UTC : ouvert.
    expect(isResponsesClosed(new Date('2026-04-02T11:59:59Z'))).toBe(false);
    // Jeudi 2 avril 2026, 14:00 Paris = 12:00 UTC : fermé.
    expect(isResponsesClosed(new Date('2026-04-02T12:00:00Z'))).toBe(true);
  });
});

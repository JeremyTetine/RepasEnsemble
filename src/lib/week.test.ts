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
  it('closes Friday at 21:00 in Europe/Paris', () => {
    expect(isResponsesClosed(new Date('2026-11-27T19:59:59Z'))).toBe(false);
    expect(isResponsesClosed(new Date('2026-11-27T20:00:00Z'))).toBe(true);
  });

  it('keeps the week open until Friday 21:00 and closed through Sunday', () => {
    expect(isResponsesClosed(new Date('2026-11-23T20:00:00Z'))).toBe(false);
    expect(isResponsesClosed(new Date('2026-11-24T20:00:00Z'))).toBe(false);
    expect(isResponsesClosed(new Date('2026-11-26T12:00:00Z'))).toBe(false);
    expect(isResponsesClosed(new Date('2026-11-27T12:00:00Z'))).toBe(false);
    expect(isResponsesClosed(new Date('2026-11-28T12:00:00Z'))).toBe(true);
    expect(isResponsesClosed(new Date('2026-11-29T12:00:00Z'))).toBe(true);
  });

  it('uses the summer Paris offset', () => {
    expect(isResponsesClosed(new Date('2026-04-03T18:59:59Z'))).toBe(false);
    expect(isResponsesClosed(new Date('2026-04-03T19:00:00Z'))).toBe(true);
  });
});

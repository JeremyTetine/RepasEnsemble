import { describe, expect, it } from 'vitest';
import {
  didSurveyCloseToday,
  getParisWeek,
  isResponsesClosed,
  isSurveyPeriodClosed,
} from './week';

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
    expect(isResponsesClosed(new Date('2026-11-26T12:59:59Z'))).toBe(false);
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
    expect(isResponsesClosed(new Date('2026-11-29T00:00:00Z'))).toBe(true);
    // Dimanche 23:59:59 Paris = 22:59:59 UTC en hiver.
    expect(isResponsesClosed(new Date('2026-11-29T22:59:59Z'))).toBe(true);
  });

  it('uses the summer Paris offset (14:00 Paris = 12:00 UTC)', () => {
    expect(isResponsesClosed(new Date('2026-04-02T11:59:59Z'))).toBe(false);
    expect(isResponsesClosed(new Date('2026-04-02T12:00:00Z'))).toBe(true);
  });
});

describe('didSurveyCloseToday', () => {
  it('is only true on Thursday from 14:00 Paris', () => {
    expect(didSurveyCloseToday(new Date('2026-12-17T12:00:00Z'))).toBe(false);
    expect(didSurveyCloseToday(new Date('2026-12-17T13:00:00Z'))).toBe(true);
    expect(didSurveyCloseToday(new Date('2026-12-18T12:00:00Z'))).toBe(false);
  });
});

describe('isSurveyPeriodClosed', () => {
  it('closes past weeks, follows Thursday 14:00 for the current week, and keeps future weeks open', () => {
    const thursdayBeforeClose = new Date('2026-12-17T12:00:00Z');
    expect(isSurveyPeriodClosed('2026-12-07', thursdayBeforeClose)).toBe(true);
    expect(isSurveyPeriodClosed('2026-12-14', thursdayBeforeClose)).toBe(false);
    expect(isSurveyPeriodClosed('2026-12-21', thursdayBeforeClose)).toBe(false);

    const thursdayAtClose = new Date('2026-12-17T13:00:00Z');
    expect(isSurveyPeriodClosed('2026-12-14', thursdayAtClose)).toBe(true);

    const friday = new Date('2026-12-18T12:00:00Z');
    expect(isSurveyPeriodClosed('2026-12-14', friday)).toBe(true);
    expect(isSurveyPeriodClosed('2026-12-21', friday)).toBe(false);
  });
});
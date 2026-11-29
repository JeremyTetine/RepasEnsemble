import { describe, expect, it } from 'vitest';
import {
  addCalendarMonths,
  formatDateKey,
  getParisDateKey,
  getParisTimeKey,
  getMonthGrid,
  getWeekDays,
  isValidCalendarDate,
  isValidCalendarTime,
} from './calendar';

describe('calendar date helpers', () => {
  it('builds Monday-first weeks across month boundaries', () => {
    const week = getWeekDays(new Date(2026, 10, 1));

    expect(week.map(formatDateKey)).toEqual([
      '2026-10-26',
      '2026-10-27',
      '2026-10-28',
      '2026-10-29',
      '2026-10-30',
      '2026-10-31',
      '2026-11-01',
    ]);
  });

  it('builds a complete Monday-first month grid including leap day', () => {
    const grid = getMonthGrid(new Date(2024, 1, 15));

    expect(grid).toHaveLength(42);
    expect(formatDateKey(grid[0])).toBe('2024-01-29');
    expect(grid.some(date => formatDateKey(date) === '2024-02-29')).toBe(true);
    expect(grid[0].getDay()).toBe(1);
  });

  it('navigates months without overflowing end-of-month dates', () => {
    expect(formatDateKey(addCalendarMonths(new Date(2026, 0, 31), 1))).toBe(
      '2026-02-01'
    );
  });

  it('validates date and 24-hour time input', () => {
    expect(isValidCalendarDate('2026-02-28')).toBe(true);
    expect(isValidCalendarDate('2026-02-29')).toBe(false);
    expect(isValidCalendarTime('23:45')).toBe(true);
    expect(isValidCalendarTime('24:00')).toBe(false);
  });

  it('uses the Paris date and time across UTC day and daylight-saving boundaries', () => {
    const afterParisMidnight = new Date('2026-01-01T23:30:00.000Z');
    expect(getParisDateKey(afterParisMidnight)).toBe('2026-01-02');
    expect(getParisTimeKey(afterParisMidnight)).toBe('00:30');
    expect(getParisTimeKey(new Date('2026-03-29T01:30:00.000Z'))).toBe(
      '03:30'
    );
  });
});

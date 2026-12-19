import { describe, expect, it } from 'vitest';
import {
  buildMealHistory,
  formatWeekRange,
  getHistoryDayLabel,
  getWeekEndKey,
} from './history';

describe('buildMealHistory', () => {
  it('groups past weeks newest first and excludes the current week', () => {
    const weeks = buildMealHistory(
      [
        {
          week_start: '2026-11-16',
          day_index: 0,
          meal_id: 'dinner',
          status: 'present',
          guests: 1,
        },
        {
          week_start: '2026-11-23',
          day_index: 1,
          meal_id: 'lunch',
          status: 'present',
          guests: 0,
        },
      ],
      [
        {
          week_start: '2026-11-16',
          day_index: 0,
          meal_id: 'dinner',
          dish: 'Gratin',
        },
      ],
      '2026-11-23'
    );

    expect(weeks.map(week => week.weekStart)).toEqual(['2026-11-16']);
    expect(weeks[0].meals).toEqual([
      { dayIndex: 0, mealId: 'dinner', dish: 'Gratin', people: 2 },
    ]);
    expect(weeks[0].plannedMeals).toBe(1);
    expect(weeks[0].totalPeople).toBe(2);
  });

  it('counts only present members and their guests', () => {
    const weeks = buildMealHistory(
      [
        {
          week_start: '2026-11-09',
          day_index: 2,
          meal_id: 'dinner',
          status: 'present',
          guests: 2,
        },
        {
          week_start: '2026-11-09',
          day_index: 2,
          meal_id: 'dinner',
          status: 'absent',
          guests: 3,
        },
        {
          week_start: '2026-11-09',
          day_index: 2,
          meal_id: 'dinner',
          status: 'uncertain',
          guests: 1,
        },
      ],
      [],
      '2026-11-23'
    );

    expect(weeks[0].meals).toEqual([
      { dayIndex: 2, mealId: 'dinner', dish: '', people: 3 },
    ]);
  });

  it('drops weeks without any dish or attendance', () => {
    const weeks = buildMealHistory(
      [
        {
          week_start: '2026-11-02',
          day_index: 0,
          meal_id: 'lunch',
          status: 'absent',
          guests: 0,
        },
      ],
      [],
      '2026-11-23'
    );

    expect(weeks).toEqual([]);
  });
});

describe('formatWeekRange', () => {
  it('formats a range inside one month', () => {
    expect(formatWeekRange('2026-11-16', '2026-11-22')).toBe(
      'du 16 au 22 novembre 2026'
    );
  });

  it('formats a range across two months', () => {
    expect(formatWeekRange('2026-12-28', '2027-01-03')).toBe(
      'du 28 décembre 2026 au 3 janvier 2027'
    );
  });
});

describe('week-day history labels', () => {
  it('keeps Monday-based historical weeks and labels Thursday-cycle slots correctly', () => {
    expect(getHistoryDayLabel('2026-11-23', 0)).toBe('Lundi 23 novembre');
    expect(getHistoryDayLabel('2026-12-10', 0)).toBe('Jeudi 10 décembre');
    expect(getHistoryDayLabel('2026-12-10', 7)).toBe('Jeudi 17 décembre');
    expect(getWeekEndKey('2026-11-23')).toBe('2026-11-29');
    expect(getWeekEndKey('2026-12-10')).toBe('2026-12-17');
  });

  it('preserves historical breakfast rows', () => {
    const weeks = buildMealHistory(
      [
        {
          week_start: '2026-11-23',
          day_index: 0,
          meal_id: 'breakfast',
          status: 'present',
          guests: 0,
        },
      ],
      [],
      '2026-12-10'
    );

    expect(weeks[0].meals).toEqual([
      { dayIndex: 0, mealId: 'breakfast', dish: '', people: 1 },
    ]);
  });
});

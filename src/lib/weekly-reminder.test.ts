import { describe, expect, it } from 'vitest';
import { getSurveySlots } from './survey-slots';
import {
  getIncompleteReminderMemberIds,
  getWeeklyReminderIdempotencyKey,
  type ReminderResponse,
} from './weekly-reminder';

describe('weekly reminder recipients', () => {
  it('reminds once per member when any survey response row is missing', () => {
    const completeResponses = getSurveySlots().map(slot => ({
      member_id: 'complete',
      day_index: slot.dayIndex,
      meal_id: slot.mealId,
    }));

    expect(
      getIncompleteReminderMemberIds(
        [{ id: 'complete' }, { id: 'incomplete' }, { id: 'incomplete' }],
        [...completeResponses, completeResponses[0]]
      )
    ).toEqual(['incomplete']);
  });

  it('treats a saved uncertain response as answered and ignores breakfast', () => {
    const responses: ReminderResponse[] = getSurveySlots()
      .filter(slot => !(slot.dayIndex === 4 && slot.mealId === 'dinner'))
      .map(slot => ({
        member_id: 'm1',
        day_index: slot.dayIndex,
        meal_id: slot.mealId,
      }));
    responses.push({
      member_id: 'm1',
      day_index: 4,
      meal_id: 'breakfast',
    });

    expect(getIncompleteReminderMemberIds([{ id: 'm1' }], responses)).toEqual([
      'm1',
    ]);
  });

  it('uses a stable, member- and period-specific delivery key', () => {
    const first = getWeeklyReminderIdempotencyKey(
      'family-1',
      '2026-12-10',
      'member-1'
    );
    expect(first).toBe('weekly-reminder/family-1/2026-12-10/member-1');
    expect(
      getWeeklyReminderIdempotencyKey(
        'family-1',
        '2026-12-10',
        'member-2'
      )
    ).not.toBe(first);
    expect(
      getWeeklyReminderIdempotencyKey(
        'family-1',
        '2026-12-17',
        'member-1'
      )
    ).not.toBe(first);
  });
});

import { describe, expect, it } from 'vitest';
import { buildWeeklySummary } from './weekly-summary';

describe('buildWeeklySummary', () => {
  it('includes member status, guest totals, proposed dishes, and menu', () => {
    const summary = buildWeeklySummary({
      family: 'Famille',
      weekStart: '2026-11-23',
      members: [
        { id: 'm1', name: 'Alice' },
        { id: 'm2', name: 'Bob' },
      ],
      responses: [
        {
          member_id: 'm1',
          day_index: 2,
          meal_id: 'dinner',
          status: 'present',
          guests: 2,
          meal_wish: 'Lasagnes',
        },
        {
          member_id: 'm2',
          day_index: 2,
          meal_id: 'dinner',
          status: 'absent',
          guests: 5,
          meal_wish: null,
        },
        {
          member_id: 'm1',
          day_index: 2,
          meal_id: 'breakfast',
          status: 'present',
          guests: 0,
          meal_wish: 'Porridge',
        },
      ],
      menus: [
        { day_index: 2, meal_id: 'dinner', dish: 'Lasagnes maison' },
        { day_index: 2, meal_id: 'breakfast', dish: 'Porridge aux fruits' },
      ],
      preferences: [
        {
          member_id: 'm1',
          preferences: ['Végétarien'],
          allergies: ['Noix'],
          dislikes: [],
          restrictions: [],
          notes: 'Sans noix',
        },
      ],
    });

    const dinner = summary.slots.find(
      slot => slot.dayIndex === 2 && slot.mealId === 'dinner'
    );

    expect(dinner?.totalPeople).toBe(3);
    expect(dinner?.plannedDish).toBe('Lasagnes maison');
    expect(dinner?.suggestions).toEqual(['Lasagnes']);
    expect(dinner?.responses.map(response => response.status)).toEqual([
      'present',
      'absent',
    ]);
    const breakfast = summary.slots.find(
      slot => slot.dayIndex === 2 && slot.mealId === 'breakfast'
    );
    expect(breakfast?.meal).toBe('Petit-déjeuner');
    expect(breakfast?.totalPeople).toBe(1);
    expect(breakfast?.plannedDish).toBe('Porridge aux fruits');
    expect(breakfast?.suggestions).toEqual(['Porridge']);
    expect(summary.preferences[0].allergies).toEqual(['Noix']);
  });

  it('counts missing answers across all twenty-one weekly meals', () => {
    const summary = buildWeeklySummary({
      family: 'Famille',
      weekStart: '2026-11-23',
      members: [{ id: 'm1', name: 'Alice' }],
      responses: [],
      menus: [],
      preferences: [],
    });

    expect(summary.slots).toHaveLength(21);
    expect(summary.missingResponses).toBe(21);
  });
});

import { describe, expect, it } from 'vitest';
import { buildWeeklySummary } from './weekly-summary';

describe('buildWeeklySummary', () => {
  it('includes member status, guest totals, proposed dishes, and menu', () => {
    const summary = buildWeeklySummary({
      family: 'Famille',
      weekStart: '2026-12-10',
      members: [
        { id: 'm1', name: 'Alice' },
        { id: 'm2', name: 'Bob' },
      ],
      responses: [
        {
          member_id: 'm1',
          day_index: 1,
          meal_id: 'lunch',
          status: 'present',
          guests: 0,
          meal_wish: 'Salade',
        },
        {
          member_id: 'm1',
          day_index: 1,
          meal_id: 'dinner',
          status: 'present',
          guests: 2,
          meal_wish: 'Lasagnes',
        },
        {
          member_id: 'm2',
          day_index: 1,
          meal_id: 'dinner',
          status: 'absent',
          guests: 5,
          meal_wish: null,
        },
        {
          member_id: 'm1',
          day_index: 1,
          meal_id: 'breakfast',
          status: 'present',
          guests: 0,
          meal_wish: 'Porridge',
        },
      ],
      menus: [
        { day_index: 1, meal_id: 'dinner', dish: 'Lasagnes maison' },
        { day_index: 1, meal_id: 'breakfast', dish: 'Porridge aux fruits' },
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
      slot => slot.dayIndex === 1 && slot.mealId === 'dinner'
    );
    const lunch = summary.slots.find(
      slot => slot.dayIndex === 1 && slot.mealId === 'lunch'
    );

    expect(dinner?.totalPeople).toBe(3);
    expect(dinner?.plannedDish).toBe('Lasagnes maison');
    expect(dinner?.suggestions).toEqual(['Lasagnes']);
    expect(dinner?.responses.map(response => response.status)).toEqual([
      'present',
      'absent',
    ]);
    expect(lunch?.meal).toBe('Déjeuner');
    expect(lunch?.totalPeople).toBe(1);
    expect(lunch?.suggestions).toEqual(['Salade']);
    const breakfast = summary.slots.find(
      slot => slot.dayIndex === 1 && slot.mealId === 'breakfast'
    );
    expect(breakfast).toBeUndefined();
    expect(summary.slots).toHaveLength(14);
    expect(summary.preferences[0].allergies).toEqual(['Noix']);
  });

  it('includes the closing Thursday lunch but not its dinner', () => {
    const summary = buildWeeklySummary({
      family: 'Famille',
      weekStart: '2026-12-10',
      members: [{ id: 'm1', name: 'Alice' }],
      responses: [
        {
          member_id: 'm1',
          day_index: 7,
          meal_id: 'lunch',
          status: 'present',
          guests: 0,
        },
        {
          member_id: 'm1',
          day_index: 7,
          meal_id: 'dinner',
          status: 'present',
          guests: 0,
        },
      ],
      menus: [],
      preferences: [],
    });

    expect(summary.slots[summary.slots.length - 1]).toMatchObject({
      dayIndex: 7,
      day: 'Jeudi',
      mealId: 'lunch',
      meal: 'Déjeuner',
      totalPeople: 1,
    });
    expect(summary.slots.some(slot => slot.dayIndex === 7 && slot.mealId === 'dinner')).toBe(false);
  });

  it('counts missing answers across the fourteen weekly survey slots', () => {
    const summary = buildWeeklySummary({
      family: 'Famille',
      weekStart: '2026-12-10',
      members: [{ id: 'm1', name: 'Alice' }],
      responses: [],
      menus: [],
      preferences: [],
    });

    expect(summary.slots).toHaveLength(14);
    expect(summary.missingResponses).toBe(14);
  });
});

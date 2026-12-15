import { describe, expect, it } from 'vitest';
import {
  getSurveyMealsForDay,
  getSurveySlots,
  isSurveySlot,
  SURVEY_DAYS,
} from './survey-slots';

describe('survey slots', () => {
  it('covers lunch and dinner from Monday to Sunday', () => {
    const slots = getSurveySlots();

    expect(SURVEY_DAYS).toEqual([
      'Lundi',
      'Mardi',
      'Mercredi',
      'Jeudi',
      'Vendredi',
      'Samedi',
      'Dimanche',
    ]);
    expect(slots).toHaveLength(14);
    expect(slots[0]).toMatchObject({
      dayIndex: 0,
      day: 'Lundi',
      mealId: 'lunch',
      meal: 'Déjeuner',
    });
    expect(slots[13]).toMatchObject({
      dayIndex: 6,
      day: 'Dimanche',
      mealId: 'dinner',
      meal: 'Dîner',
    });
  });

  it('offers lunch and dinner every day, never breakfast', () => {
    expect(getSurveyMealsForDay(3).map(meal => meal.id)).toEqual([
      'lunch',
      'dinner',
    ]);
    expect(getSurveyMealsForDay(0).map(meal => meal.id)).toEqual([
      'lunch',
      'dinner',
    ]);
    expect(getSurveyMealsForDay(6).map(meal => meal.id)).toEqual([
      'lunch',
      'dinner',
    ]);
    expect(getSurveyMealsForDay(7)).toEqual([]);
    expect(isSurveySlot(3, 'breakfast')).toBe(false);
    expect(isSurveySlot(6, 'dinner')).toBe(true);
    expect(isSurveySlot(6, 'lunch')).toBe(true);
    expect(isSurveySlot(7, 'lunch')).toBe(false);
  });
});
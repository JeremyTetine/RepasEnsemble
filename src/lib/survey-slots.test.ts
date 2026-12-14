import { describe, expect, it } from 'vitest';
import {
  getSurveyMealsForDay,
  getSurveySlots,
  isSurveySlot,
  SURVEY_DAYS,
} from './survey-slots';

describe('survey slots', () => {
  it('covers dinner on the opening Thursday and lunch on the closing Thursday', () => {
    const slots = getSurveySlots();

    expect(SURVEY_DAYS).toEqual([
      'Jeudi',
      'Vendredi',
      'Samedi',
      'Dimanche',
      'Lundi',
      'Mardi',
      'Mercredi',
      'Jeudi',
    ]);
    expect(slots).toHaveLength(14);
    expect(slots[0]).toMatchObject({
      dayIndex: 0,
      day: 'Jeudi',
      mealId: 'dinner',
      meal: 'Dîner',
    });
    expect(slots[13]).toMatchObject({
      dayIndex: 7,
      day: 'Jeudi',
      mealId: 'lunch',
      meal: 'Déjeuner',
    });
  });

  it('offers lunch and dinner for intermediate days, never breakfast', () => {
    expect(getSurveyMealsForDay(3).map(meal => meal.id)).toEqual([
      'lunch',
      'dinner',
    ]);
    expect(getSurveyMealsForDay(0).map(meal => meal.id)).toEqual(['dinner']);
    expect(getSurveyMealsForDay(7).map(meal => meal.id)).toEqual(['lunch']);
    expect(getSurveyMealsForDay(8)).toEqual([]);
    expect(isSurveySlot(3, 'breakfast')).toBe(false);
    expect(isSurveySlot(7, 'dinner')).toBe(false);
    expect(isSurveySlot(7, 'lunch')).toBe(true);
  });
});

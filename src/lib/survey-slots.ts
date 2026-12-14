import { SURVEY_MEALS, type SurveyMealId } from './meals';

export const SURVEY_DAYS = [
  'Jeudi',
  'Vendredi',
  'Samedi',
  'Dimanche',
  'Lundi',
  'Mardi',
  'Mercredi',
  'Jeudi',
] as const;

const MEALS_BY_DAY: readonly (readonly SurveyMealId[])[] = [
  ['dinner'],
  ['lunch', 'dinner'],
  ['lunch', 'dinner'],
  ['lunch', 'dinner'],
  ['lunch', 'dinner'],
  ['lunch', 'dinner'],
  ['lunch', 'dinner'],
  ['lunch'],
];

export type SurveySlot = {
  dayIndex: number;
  day: string;
  mealId: SurveyMealId;
  meal: string;
};

export function getSurveyMealsForDay(dayIndex: number) {
  const allowedMealIds = MEALS_BY_DAY[dayIndex] || [];
  return SURVEY_MEALS.filter(meal => allowedMealIds.includes(meal.id));
}

export function isSurveySlot(dayIndex: number, mealId: string) {
  return MEALS_BY_DAY[dayIndex]?.some(id => id === mealId) || false;
}

export function getSurveySlots(): SurveySlot[] {
  return MEALS_BY_DAY.flatMap((mealIds, dayIndex) =>
    mealIds.map(mealId => {
      const meal = SURVEY_MEALS.find(item => item.id === mealId);
      if (!meal) throw new Error(`Unknown survey meal: ${mealId}`);

      return {
        dayIndex,
        day: SURVEY_DAYS[dayIndex],
        mealId,
        meal: meal.label,
      };
    })
  );
}

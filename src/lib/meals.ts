export const MEALS = [
  { id: 'breakfast', label: 'Petit-déjeuner' },
  { id: 'lunch', label: 'Déjeuner' },
  { id: 'dinner', label: 'Dîner' },
] as const;

export type MealId = (typeof MEALS)[number]['id'];

export const SURVEY_MEALS = [MEALS[1], MEALS[2]] as const;

export type SurveyMealId = (typeof SURVEY_MEALS)[number]['id'];

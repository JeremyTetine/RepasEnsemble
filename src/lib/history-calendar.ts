// Calendrier mensuel de l'historique : agrège les présences
// (meal_responses, status = 'present') par jour calendaire.
// Fonctions pures, sans accès réseau — testables unitairement.

export type CalendarResponseRow = {
  member_id: string;
  week_start: string;
  day_index: number;
  meal_id: string;
  status: string;
  guests: number | null;
};

export type CalendarMeal = {
  mealId: string;
  people: number;
  names: string[];
};

export type CalendarDay = {
  dateKey: string; // 'YYYY-MM-DD'
  people: number; // total convives sur la journée (tous repas)
  meals: CalendarMeal[];
};

export type MonthGridCell = {
  dateKey: string | null; // null = case vide hors mois
  day: CalendarDay | null;
};

// Repas affichés dans l'ordre (petit-déjeuner, déjeuner, dîner).
const MEAL_ORDER = ['breakfast', 'lunch', 'dinner'];

// Seuils d'intensité : <4 = peu, 4-6 = moyen, >=7 = beaucoup.
const INTENSITY_MEDIUM = 4;
const INTENSITY_HIGH = 7;

export function mealDateKey(weekStart: string, dayIndex: number) {
  const date = new Date(`${weekStart}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + dayIndex);
  return date.toISOString().slice(0, 10);
}

/** Plage de dates du mois (année, mois 1-12) au format 'YYYY-MM-DD'. */
export function monthDateRange(year: number, month: number) {
  const startKey = `${year}-${String(month).padStart(2, '0')}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const endKey = `${year}-${String(month).padStart(2, '0')}-${String(
    lastDay
  ).padStart(2, '0')}`;
  return { startKey, endKey };
}

/** Grille du mois : 6 semaines × 7 jours, du lundi au dimanche. */
export function buildMonthGrid(
  year: number,
  month: number,
  days: Map<string, CalendarDay>
): MonthGridCell[][] {
  const { startKey, endKey } = monthDateRange(year, month);
  const first = new Date(`${startKey}T12:00:00Z`);
  // getUTCDay : 0 = dimanche → décalage pour commencer le lundi.
  const offset = (first.getUTCDay() + 6) % 7;
  const totalCells = offset + new Date(`${endKey}T12:00:00Z`).getUTCDate();
  const rows = Math.ceil(totalCells / 7);

  const cells: MonthGridCell[] = [];
  const cursor = new Date(first);
  cursor.setUTCDate(cursor.getUTCDate() - offset);
  for (let index = 0; index < rows * 7; index += 1) {
    const dateKey = cursor.toISOString().slice(0, 10);
    const inMonth = dateKey >= startKey && dateKey <= endKey;
    cells.push({
      dateKey: inMonth ? dateKey : null,
      day: inMonth ? days.get(dateKey) ?? null : null,
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  const grid: MonthGridCell[][] = [];
  for (let row = 0; row < rows; row += 1) {
    grid.push(cells.slice(row * 7, row * 7 + 7));
  }
  return grid;
}

/**
 * Agrège les réponses « present » du mois en jours calendaires.
 * `memberNames` associe member_id → prénom/nom affiché.
 */
export function buildMonthDays(
  responses: CalendarResponseRow[],
  memberNames: Map<string, string>,
  year: number,
  month: number
): Map<string, CalendarDay> {
  const { startKey, endKey } = monthDateRange(year, month);
  const byDate = new Map<string, Map<string, CalendarMeal>>();

  for (const response of responses) {
    if (response.status !== 'present') continue;
    const dateKey = mealDateKey(response.week_start, response.day_index);
    if (dateKey < startKey || dateKey > endKey) continue;

    const guests = Math.max(0, Math.trunc(response.guests || 0));
    let meals = byDate.get(dateKey);
    if (!meals) {
      meals = new Map();
      byDate.set(dateKey, meals);
    }

    let meal = meals.get(response.meal_id);
    if (!meal) {
      meal = { mealId: response.meal_id, people: 0, names: [] };
      meals.set(response.meal_id, meal);
    }
    meal.people += 1 + guests;
    const name = memberNames.get(response.member_id) || 'Membre';
    meal.names.push(guests > 0 ? `${name} +${guests}` : name);
  }

  const days = new Map<string, CalendarDay>();
  for (const [dateKey, meals] of byDate) {
    const sorted = [...meals.values()].sort(
      (left, right) =>
        mealSortIndex(left.mealId) - mealSortIndex(right.mealId) ||
        left.mealId.localeCompare(right.mealId)
    );
    days.set(dateKey, {
      dateKey,
      people: sorted.reduce((total, meal) => total + meal.people, 0),
      meals: sorted,
    });
  }
  return days;
}

function mealSortIndex(mealId: string) {
  const index = MEAL_ORDER.indexOf(mealId);
  return index === -1 ? MEAL_ORDER.length : index;
}

/** Niveau d'intensité 0-3 selon le nombre de convives du jour. */
export function dayIntensityLevel(people: number) {
  if (people <= 0) return 0;
  if (people >= INTENSITY_HIGH) return 3;
  if (people >= INTENSITY_MEDIUM) return 2;
  return 1;
}

/** Chiffres du mois : nombre de repas et moyenne de convives/repas. */
export function monthStats(days: Map<string, CalendarDay>) {
  let mealCount = 0;
  let peopleTotal = 0;
  for (const day of days.values()) {
    for (const meal of day.meals) {
      mealCount += 1;
      peopleTotal += meal.people;
    }
  }
  return {
    mealCount,
    averagePeople:
      mealCount > 0 ? Math.round((peopleTotal / mealCount) * 10) / 10 : 0,
  };
}

/** « Lundi 14 décembre » à partir d'une clé 'YYYY-MM-DD'. */
export function formatDayTitle(dateKey: string) {
  const date = new Date(`${dateKey}T12:00:00Z`);
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(date);
}

/** « Décembre 2026 » pour un mois (année, mois 1-12). */
export function formatMonthTitle(year: number, month: number) {
  const date = new Date(Date.UTC(year, month - 1, 1));
  return new Intl.DateTimeFormat('fr-FR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

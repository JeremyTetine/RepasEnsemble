export type HistoryResponseRow = {
  week_start: string;
  day_index: number;
  meal_id: string;
  status: string;
  guests: number | null;
};

export type HistoryMenuRow = {
  week_start: string;
  day_index: number;
  meal_id: string;
  dish: string | null;
};

export type HistoryMeal = {
  dayIndex: number;
  mealId: string;
  dish: string;
  people: number;
};

export type HistoryWeek = {
  weekStart: string;
  meals: HistoryMeal[];
  plannedMeals: number;
  totalPeople: number;
};

function countPeople(responses: HistoryResponseRow[]) {
  return responses.reduce(
    (total, response) =>
      total +
      (response.status === 'present'
        ? 1 + Math.max(0, Math.trunc(response.guests || 0))
        : 0),
    0
  );
}

export function buildMealHistory(
  responses: HistoryResponseRow[],
  menus: HistoryMenuRow[],
  currentWeekStart: string
): HistoryWeek[] {
  const weekKeys = new Set<string>();

  for (const response of responses) {
    if (response.week_start < currentWeekStart) {
      weekKeys.add(response.week_start);
    }
  }
  for (const menu of menus) {
    if (menu.week_start < currentWeekStart) {
      weekKeys.add(menu.week_start);
    }
  }

  return [...weekKeys]
    .sort((left, right) => right.localeCompare(left))
    .map(weekStart => {
      const weekResponses = responses.filter(
        response => response.week_start === weekStart
      );
      const weekMenus = menus.filter(menu => menu.week_start === weekStart);

      const mealKeys = new Set<string>();
      for (const response of weekResponses) {
        mealKeys.add(`${response.day_index}-${response.meal_id}`);
      }
      for (const menu of weekMenus) {
        mealKeys.add(`${menu.day_index}-${menu.meal_id}`);
      }

      const meals: HistoryMeal[] = [...mealKeys]
        .map(key => {
          const [dayIndex, mealId] = key.split('-');
          const dish =
            weekMenus.find(
              menu =>
                menu.day_index === Number(dayIndex) && menu.meal_id === mealId
            )?.dish?.trim() || '';
          const people = countPeople(
            weekResponses.filter(
              response =>
                response.day_index === Number(dayIndex) &&
                response.meal_id === mealId
            )
          );

          return {
            dayIndex: Number(dayIndex),
            mealId,
            dish,
            people,
          };
        })
        .filter(meal => meal.dish.length > 0 || meal.people > 0)
        .sort(
          (left, right) =>
            left.dayIndex - right.dayIndex ||
            left.mealId.localeCompare(right.mealId)
        );

      return {
        weekStart,
        meals,
        plannedMeals: meals.filter(meal => meal.dish.length > 0).length,
        totalPeople: meals.reduce((total, meal) => total + meal.people, 0),
      };
    })
    .filter(week => week.meals.length > 0);
}

export function formatWeekRange(startKey: string, endKey: string) {
  const start = new Date(`${startKey}T12:00:00Z`);
  const end = new Date(`${endKey}T12:00:00Z`);
  const day = (date: Date) =>
    new Intl.DateTimeFormat('fr-FR', {
      day: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  const monthYear = (date: Date) =>
    new Intl.DateTimeFormat('fr-FR', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);

  if (startKey.slice(0, 7) === endKey.slice(0, 7)) {
    return `du ${day(start)} au ${day(end)} ${monthYear(end)}`;
  }

  return `du ${day(start)} ${monthYear(start)} au ${day(end)} ${monthYear(end)}`;
}

export function getWeekEndKey(weekStart: string) {
  const start = new Date(`${weekStart}T12:00:00Z`);
  const daysInPeriod = start.getUTCDay() === 4 ? 7 : 6;
  start.setUTCDate(start.getUTCDate() + daysInPeriod);
  return start.toISOString().slice(0, 10);
}

export function getHistoryDayLabel(weekStart: string, dayIndex: number) {
  const date = new Date(`${weekStart}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + dayIndex);
  const labels = [
    'Dimanche',
    'Lundi',
    'Mardi',
    'Mercredi',
    'Jeudi',
    'Vendredi',
    'Samedi',
  ];
  const dayName = labels[date.getUTCDay()] || 'Jour';
  const months = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  return dayName + ' ' + date.getUTCDate() + ' ' + months[date.getUTCMonth()];
}

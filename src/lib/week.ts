const PARIS_TIME_ZONE = 'Europe/Paris';

export type ParisWeek = {
  startKey: string;
  endKey: string;
  startDate: Date;
  endDate: Date;
};

function getParisDateParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: PARIS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const values: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') values[part.type] = part.value;
  }

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
  };
}

function formatDateKey(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getParisWeek(now = new Date()): ParisWeek {
  const { year, month, day } = getParisDateParts(now);
  const parisDate = new Date(Date.UTC(year, month - 1, day));
  const weekday = parisDate.getUTCDay();
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday;

  const monday = new Date(parisDate);
  monday.setUTCDate(monday.getUTCDate() + mondayOffset);

  const sunday = new Date(monday);
  sunday.setUTCDate(sunday.getUTCDate() + 6);

  return {
    startKey: formatDateKey(
      monday.getUTCFullYear(),
      monday.getUTCMonth() + 1,
      monday.getUTCDate()
    ),
    endKey: formatDateKey(
      sunday.getUTCFullYear(),
      sunday.getUTCMonth() + 1,
      sunday.getUTCDate()
    ),
    startDate: monday,
    endDate: sunday,
  };
}

function getParisWeekdayAndTime(now: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: PARIS_TIME_ZONE,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);

  const values: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') values[part.type] = part.value;
  }

  return {
    weekday: values.weekday,
    hour: Number(values.hour),
    minute: Number(values.minute),
  };
}

export function isResponsesClosed(now = new Date()) {
  // Exception demandée par Jérémy le 2026-12-17 : le sondage de ce
  // week-end reste ouvert jusqu'au vendredi 2026-12-18 à 10 h
  // (heure de Paris), au lieu de la clôture du jeudi 14 h.
  const paris = getParisDateParts(now);
  const { weekday, hour } = getParisWeekdayAndTime(now);
  if (paris.year === 2026 && paris.month === 12 && paris.day === 18) {
    return hour >= 10;
  }
  if (paris.year === 2026 && paris.month === 12 && paris.day === 17) {
    return false;
  }

  const isThursday = weekday === 'Thu';
  const isFridayOrLater =
    weekday === 'Fri' || weekday === 'Sat' || weekday === 'Sun';

  if (isFridayOrLater) return true;

  // Clôture jeudi 14:00 Europe/Paris (règle métier définitive).
  if (isThursday) {
    return hour >= 14;
  }

  return false;
}

// Vrai le jeudi à partir de 14 h (heure de Paris) : le sondage de la
// semaine en cours vient de se clôturer aujourd'hui.
export function didSurveyCloseToday(now = new Date()) {
  const { weekday, hour } = getParisWeekdayAndTime(now);
  return weekday === 'Thu' && hour >= 14;
}

// Une période de sondage est fermée si la semaine affichée est passée,
// ou si c'est la semaine en cours et que la clôture du jeudi 14 h
// (heure de Paris) est dépassée. Une semaine future reste ouverte.
export function isSurveyPeriodClosed(weekStartKey: string, now = new Date()) {
  const currentWeekKey = getParisWeek(now).startKey;

  if (weekStartKey < currentWeekKey) return true;
  if (weekStartKey > currentWeekKey) return false;

  return isResponsesClosed(now);
}

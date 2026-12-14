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

export function isResponsesClosed(now = new Date()) {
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

  const hour = Number(values.hour);
  const minute = Number(values.minute);
  const isThursday = values.weekday === 'Thu';
  const isFridayOrLater =
    values.weekday === 'Fri' ||
    values.weekday === 'Sat' ||
    values.weekday === 'Sun';

  if (isFridayOrLater) return true;

  // Clôture jeudi 14:00 Europe/Paris (règle métier définitive).
  if (isThursday) {
    return hour > 14 || (hour === 14 && minute >= 0);
  }

  return false;
}

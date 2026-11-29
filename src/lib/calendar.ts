export function formatDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getParisDateTimeParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const getPart = (type: string) => {
    const part = parts.find(item => item.type === type);
    if (!part) throw new Error(`Missing ${type} in Paris date formatting.`);
    return part.value;
  };

  return {
    dateKey: `${getPart('year')}-${getPart('month')}-${getPart('day')}`,
    timeKey: `${getPart('hour')}:${getPart('minute')}`,
  };
}

export function getParisDateKey(date: Date) {
  return getParisDateTimeParts(date).dateKey;
}

export function getParisTimeKey(date: Date) {
  return getParisDateTimeParts(date).timeKey;
}

export function parseCalendarDateTime(dateKey: string, time = '12:00') {
  const [year, month, day] = dateKey.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hour, minute);
}

export function isValidCalendarDate(dateKey: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const date = parseCalendarDateTime(dateKey);
  return formatDateKey(date) === dateKey;
}

export function isValidCalendarTime(time: string) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}

export function getWeekDays(date: Date) {
  const mondayOffset = (date.getDay() + 6) % 7;
  const monday = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() - mondayOffset
  );
  return Array.from(
    { length: 7 },
    (_, index) =>
      new Date(
        monday.getFullYear(),
        monday.getMonth(),
        monday.getDate() + index
      )
  );
}

export function getMonthGrid(date: Date) {
  const firstDay = new Date(date.getFullYear(), date.getMonth(), 1);
  const mondayOffset = (firstDay.getDay() + 6) % 7;
  const gridStart = new Date(
    firstDay.getFullYear(),
    firstDay.getMonth(),
    1 - mondayOffset
  );
  return Array.from(
    { length: 42 },
    (_, index) =>
      new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + index
      )
  );
}

export function addCalendarMonths(date: Date, amount: number) {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

export function addMinutesToTime(time: string, amount: number) {
  const [hour, minute] = time.split(':').map(Number);
  const totalMinutes = Math.min(23 * 60 + 59, hour * 60 + minute + amount);
  return `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(
    totalMinutes % 60
  ).padStart(2, '0')}`;
}

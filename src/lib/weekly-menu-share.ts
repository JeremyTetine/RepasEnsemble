export type WeeklyMenuEntry = {
  dayLabel: string;
  dateLabel: string;
  mealLabel: string;
  emoji: string;
  dish: string;
};

export function buildWeeklyMenuMessage(
  entries: WeeklyMenuEntry[],
  weekLabel: string
): string {
  const planned = entries.filter(entry => entry.dish.trim().length > 0);
  if (planned.length === 0) return '';

  const lines = [
    '🍽️ Menu de la semaine',
    weekLabel,
    'Organisé avec Repas Ensemble',
    '',
  ];

  let currentDay = '';
  for (const entry of planned) {
    const dayHeader = `${entry.dayLabel} ${entry.dateLabel}`;
    if (dayHeader !== currentDay) {
      currentDay = dayHeader;
      lines.push(dayHeader);
    }
    lines.push(`• ${entry.emoji} ${entry.mealLabel} : ${entry.dish.trim()}`);
  }

  lines.push('', 'Bon appétit ! 🍽️');
  return lines.join('\n');
}

export function buildWhatsAppMenuUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function buildSmsMenuUrl(message: string): string {
  return `sms:?&body=${encodeURIComponent(message)}`;
}

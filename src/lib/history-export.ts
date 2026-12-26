import {
  formatWeekRange,
  getHistoryDayLabel,
  getWeekEndKey,
  type HistoryWeek,
} from './history';

const MEAL_LABELS: Record<string, string> = {
  breakfast: 'Petit-déjeuner',
  lunch: 'Déjeuner',
  dinner: 'Dîner',
};

function csvCell(value: string | number): string {
  const text = String(value);
  return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function mealLabel(mealId: string) {
  return MEAL_LABELS[mealId] || mealId;
}

/** CSV de l'historique : une ligne par repas servi. */
export function buildHistoryCsv(weeks: HistoryWeek[]): string {
  const rows = [
    ['Semaine', 'Jour', 'Date', 'Repas', 'Plat', 'Personnes'].join(';'),

  ];

  for (const week of weeks) {
    const range = formatWeekRange(week.weekStart, getWeekEndKey(week.weekStart));
    for (const meal of week.meals) {
      const date = new Date(`${week.weekStart}T12:00:00Z`);
      date.setUTCDate(date.getUTCDate() + meal.dayIndex);
      rows.push(
        [
          csvCell(range),
          csvCell(getHistoryDayLabel(week.weekStart, meal.dayIndex)),
          csvCell(date.toISOString().slice(0, 10)),
          csvCell(mealLabel(meal.mealId)),
          csvCell(meal.dish || 'Plat à définir'),
          csvCell(meal.people),
        ].join(';')
      );
    }
  }

  // BOM UTF-8 pour qu'Excel ouvre les accents correctement.
  return '﻿' + rows.join('\n');
}

/** Document HTML imprimable (→ PDF via « Enregistrer en PDF » du navigateur). */
export function buildHistoryPrintHtml(weeks: HistoryWeek[]): string {
  const sections = weeks
    .map(week => {
      const rows = week.meals
        .map(meal => {
          const day = getHistoryDayLabel(week.weekStart, meal.dayIndex);
          return `<tr>
            <td>${escapeHtml(day)}</td>
            <td>${escapeHtml(mealLabel(meal.mealId))}</td>
            <td>${escapeHtml(meal.dish || 'Plat à définir')}</td>
            <td style="text-align:right">${meal.people}</td>
          </tr>`;
        })
        .join('');
      return `
        <section>
          <h2>${escapeHtml(
            formatWeekRange(week.weekStart, getWeekEndKey(week.weekStart))
          )}</h2>
          <table>
            <thead>
              <tr><th>Jour</th><th>Repas</th><th>Plat</th><th>Personnes</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </section>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Historique des repas — Repas Ensemble</title>
<style>
  body { font-family: Arial, sans-serif; color: #263D32; margin: 32px; }
  h1 { font-size: 22px; }
  h2 { font-size: 16px; margin-top: 28px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #D8D2C4; padding: 6px 10px; font-size: 13px; text-align: left; }
  th { background: #F3EAD3; }
  @media print { body { margin: 12mm; } }
</style>
</head>
<body>
  <h1>Historique des repas</h1>
  <p>Repas Ensemble — export du ${new Date().toLocaleDateString('fr-FR')}</p>
  ${sections || '<p>Aucun repas dans l’historique.</p>'}
</body>
</html>`;
}

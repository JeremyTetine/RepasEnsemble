export type WeekPrintRow = {
  day: string;
  date: string;
  meal: string;
  dish: string;
  people: number;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Document HTML imprimable de la semaine (menu + présences → PDF). */
export function buildWeekPrintHtml(
  rows: WeekPrintRow[],
  rangeLabel: string,
  familyName?: string
): string {
  const body =
    rows.length === 0
      ? '<p>Aucun repas planifié cette semaine.</p>'
      : `<table>
          <thead>
            <tr><th>Jour</th><th>Date</th><th>Repas</th><th>Plat</th><th>Personnes</th></tr>
          </thead>
          <tbody>${rows
            .map(
              row => `<tr>
            <td>${escapeHtml(row.day)}</td>
            <td>${escapeHtml(row.date)}</td>
            <td>${escapeHtml(row.meal)}</td>
            <td>${escapeHtml(row.dish || 'Plat à définir')}</td>
            <td style="text-align:right">${row.people}</td>
          </tr>`
            )
            .join('')}</tbody>
        </table>`;

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Semaine du ${escapeHtml(rangeLabel)} — Repas Ensemble</title>
<style>
  body { font-family: Arial, sans-serif; color: #263D32; margin: 32px; }
  h1 { font-size: 22px; }
  h2 { font-size: 15px; color: #64748B; font-weight: normal; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; }
  th, td { border: 1px solid #D8D2C4; padding: 6px 10px; font-size: 13px; text-align: left; }
  th { background: #F3EAD3; }
  @media print { body { margin: 12mm; } }
</style>
</head>
<body>
  <h1>Planning de la semaine</h1>
  <h2>${escapeHtml(rangeLabel)}${familyName ? ` — ${escapeHtml(familyName)}` : ''}</h2>
  <p>Repas Ensemble — imprimé le ${new Date().toLocaleDateString('fr-FR')}</p>
  ${body}
</body>
</html>`;
}

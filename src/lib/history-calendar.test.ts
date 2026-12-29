import { describe, expect, it } from 'vitest';
import {
  buildMonthDays,
  buildMonthGrid,
  dayIntensityLevel,
  formatDayTitle,
  formatMonthTitle,
  mealDateKey,
  monthDateRange,
  monthStats,
  type CalendarResponseRow,
} from './history-calendar';

function response(
  overrides: Partial<CalendarResponseRow>
): CalendarResponseRow {
  return {
    member_id: 'm1',
    week_start: '2026-12-07', // lundi
    day_index: 0,
    meal_id: 'lunch',
    status: 'present',
    guests: 0,
    ...overrides,
  };
}

describe('mealDateKey', () => {
  it('ajoute day_index jours à week_start', () => {
    expect(mealDateKey('2026-12-07', 0)).toBe('2026-12-07');
    expect(mealDateKey('2026-12-07', 6)).toBe('2026-12-13');
  });
});

describe('monthDateRange', () => {
  it('retourne le 1er et le dernier jour du mois', () => {
    expect(monthDateRange(2026, 12)).toEqual({
      startKey: '2026-12-01',
      endKey: '2026-12-31',
    });
    expect(monthDateRange(2026, 2)).toEqual({
      startKey: '2026-02-01',
      endKey: '2026-02-28',
    });
  });
});

describe('buildMonthGrid', () => {
  it('produit une grille lundi-dimanche commençant par des cases vides', () => {
    // Décembre 2026 : le 1er est un mardi → 1 case vide (lundi 30 nov.).
    const grid = buildMonthGrid(2026, 12, new Map());
    expect(grid[0]).toHaveLength(7);
    expect(grid[0][0].dateKey).toBeNull();
    expect(grid[0][1].dateKey).toBe('2026-12-01');
    expect(grid[0][6].dateKey).toBe('2026-12-06');
  });

  it('couvre tout le mois sans date hors limites', () => {
    const grid = buildMonthGrid(2026, 12, new Map());
    const keys = grid.flat().map(cell => cell.dateKey).filter(Boolean);
    expect(keys).toContain('2026-12-01');
    expect(keys).toContain('2026-12-31');
    for (const key of keys) {
      expect(key! >= '2026-12-01' && key! <= '2026-12-31').toBe(true);
    }
  });
});

describe('buildMonthDays', () => {
  const names = new Map([['m1', 'Alice'], ['m2', 'Bob']]);

  it('agrège présents et invités par jour et par repas', () => {
    const days = buildMonthDays(
      [
        response({ member_id: 'm1', guests: 2 }), // lunch : 3 pers.
        response({ member_id: 'm2', guests: 0 }), // lunch : +1 → 4
        response({
          member_id: 'm1',
          day_index: 1,
          meal_id: 'dinner',
          guests: 1,
        }), // mardi dinner : 2
      ],
      names,
      2026,
      12
    );

    const monday = days.get('2026-12-07');
    expect(monday?.people).toBe(4);
    expect(monday?.meals).toHaveLength(1);
    expect(monday?.meals[0].people).toBe(4);
    expect(monday?.meals[0].names).toEqual(['Alice +2', 'Bob']);

    const tuesday = days.get('2026-12-08');
    expect(tuesday?.people).toBe(2);
    expect(tuesday?.meals[0].mealId).toBe('dinner');
  });

  it('ignore les statuts non présents et les dates hors mois', () => {
    const days = buildMonthDays(
      [
        response({ status: 'absent' }),
        response({ week_start: '2026-11-30', day_index: 6 }), // 6 déc. → ok
        response({ week_start: '2026-11-30', day_index: 0 }), // 30 nov. → hors mois
        response({ week_start: '2027-01-04', day_index: 3 }), // 7 janv. → hors mois
      ],
      names,
      2026,
      12
    );
    expect(days.has('2026-12-06')).toBe(true);
    expect(days.size).toBe(1);
  });

  it('retombe sur « Membre » si le nom est inconnu', () => {
    const days = buildMonthDays([response({ member_id: 'inconnu' })], names, 2026, 12);
    expect(days.get('2026-12-07')?.meals[0].names).toEqual(['Membre']);
  });
});

describe('dayIntensityLevel', () => {
  it('renvoie 0 sans convive, quel que soit le nombre de membres', () => {
    expect(dayIntensityLevel(0, 4)).toBe(0);
    expect(dayIntensityLevel(0, 7)).toBe(0);
  });

  it('famille de 2 : 1 personne = peu, 2 = table complète', () => {
    expect(dayIntensityLevel(1, 2)).toBe(1); // 50 %
    expect(dayIntensityLevel(2, 2)).toBe(3); // 100 %
    expect(dayIntensityLevel(3, 2)).toBe(3); // +1 invité
  });

  it('famille de 4 : paliers relatifs à 4 membres', () => {
    expect(dayIntensityLevel(2, 4)).toBe(1); // 50 %
    expect(dayIntensityLevel(3, 4)).toBe(2); // 75 %
    expect(dayIntensityLevel(4, 4)).toBe(3); // 100 %
    expect(dayIntensityLevel(6, 4)).toBe(3); // complète + invités
  });

  it('famille de 7 : les invités font basculer au niveau max', () => {
    expect(dayIntensityLevel(4, 7)).toBe(1); // ~57 %
    expect(dayIntensityLevel(5, 7)).toBe(2); // ~71 %
    expect(dayIntensityLevel(6, 7)).toBe(2); // ~86 %
    expect(dayIntensityLevel(7, 7)).toBe(3); // 100 %
    expect(dayIntensityLevel(8, 7)).toBe(3); // +1 invité
  });

  it('tolère une taille de famille nulle ou négative', () => {
    expect(dayIntensityLevel(1, 0)).toBe(3); // retombe sur taille 1
    expect(dayIntensityLevel(0, 0)).toBe(0);
  });
});

describe('monthStats', () => {
  it('compte les repas et la moyenne de convives', () => {
    const days = buildMonthDays(
      [
        response({ guests: 3 }), // lunch lundi : 4 pers.
        response({ day_index: 1, meal_id: 'dinner', guests: 0 }), // dinner mardi : 1
      ],
      new Map([['m1', 'Alice']]),
      2026,
      12
    );
    const stats = monthStats(days);
    expect(stats.mealCount).toBe(2);
    expect(stats.averagePeople).toBe(2.5);
  });
});

describe('formats', () => {
  it('formate le titre du jour et du mois en français', () => {
    expect(formatDayTitle('2026-12-14')).toContain('14 décembre');
    expect(formatDayTitle('2026-12-14').toLowerCase()).toContain('lundi');
    expect(formatMonthTitle(2026, 12)).toBe('décembre 2026');
  });
});

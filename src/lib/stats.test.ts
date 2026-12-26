import { describe, expect, it } from 'vitest';
import { buildDishStats, buildMemberStats } from './stats';

const menus = [
  { week_start: '2026-01-05', day_index: 0, meal_id: 'lunch', dish: 'Ratatouille' },
  { week_start: '2026-01-05', day_index: 1, meal_id: 'dinner', dish: 'Ratatouille' },
  { week_start: '2026-01-12', day_index: 0, meal_id: 'lunch', dish: 'Curry' },
  { week_start: '2026-01-12', day_index: 2, meal_id: 'lunch', dish: null },
];

const responses = [
  // Ratatouille repas 1 : 2 présents (1 avec +1 invité) → 3 personnes
  { member_id: 'm1', week_start: '2026-01-05', day_index: 0, meal_id: 'lunch', status: 'present', guests: 0 },
  { member_id: 'm2', week_start: '2026-01-05', day_index: 0, meal_id: 'lunch', status: 'present', guests: 1 },
  { member_id: 'm3', week_start: '2026-01-05', day_index: 0, meal_id: 'lunch', status: 'absent', guests: 0 },
  // Ratatouille repas 2 : 1 présent → 1 personne
  { member_id: 'm1', week_start: '2026-01-05', day_index: 1, meal_id: 'dinner', status: 'present', guests: 0 },
  // Curry : 1 présent +2 invités → 3 personnes
  { member_id: 'm2', week_start: '2026-01-12', day_index: 0, meal_id: 'lunch', status: 'present', guests: 2 },
];

const members = [
  { id: 'm1', name: 'Alice' },
  { id: 'm2', name: 'Bob' },
  { id: 'm3', name: 'Carole' },
];

describe('buildDishStats', () => {
  it('compte les services et les personnes par plat', () => {
    const stats = buildDishStats(menus, responses);
    const ratatouille = stats.find(stat => stat.dish === 'Ratatouille');
    expect(ratatouille?.timesServed).toBe(2);
    expect(ratatouille?.totalPeople).toBe(4);
    expect(ratatouille?.averagePeople).toBe(2);

    const curry = stats.find(stat => stat.dish === 'Curry');
    expect(curry?.timesServed).toBe(1);
    expect(curry?.totalPeople).toBe(3);
  });

  it('ignore les menus sans nom de plat et trie par fréquence', () => {
    const stats = buildDishStats(menus, responses);
    expect(stats.find(stat => stat.dish === '')).toBeUndefined();
    expect(stats[0].dish).toBe('Ratatouille');
  });
});

describe('buildMemberStats', () => {
  it('calcule présence, invités et taux de réponse', () => {
    const stats = buildMemberStats(members, responses);
    const alice = stats.find(stat => stat.memberId === 'm1');
    expect(alice?.present).toBe(2);
    expect(alice?.absent).toBe(0);
    // 2 semaines × 14 créneaux = 28 créneaux possibles.
    expect(alice?.responseRate).toBe(Math.round((2 / 28) * 100));

    const bob = stats.find(stat => stat.memberId === 'm2');
    expect(bob?.guestsTotal).toBe(3);
    expect(bob?.present).toBe(2);

    const carole = stats.find(stat => stat.memberId === 'm3');
    expect(carole?.absent).toBe(1);
  });
});

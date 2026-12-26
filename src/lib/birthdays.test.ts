import { describe, expect, it } from 'vitest';
import {
  birthdayGuestSuggestion,
  birthdayMembersOn,
} from './birthdays';

const members = [
  { id: 'm1', name: 'Alice', birth_date: '1990-03-14' },
  { id: 'm2', name: 'Bob', birth_date: '1985-03-14' },
  { id: 'm3', name: 'Carole', birth_date: '1978-07-02' },
  { id: 'm4', name: 'Dan', birth_date: null },
];

describe('birthdayMembersOn', () => {
  it('retient les anniversaires du jour, année ignorée', () => {
    const found = birthdayMembersOn(members, '2026-03-14');
    expect(found.map(member => member.name)).toEqual(['Alice', 'Bob']);
  });

  it('exclut le membre courant', () => {
    const found = birthdayMembersOn(members, '2026-03-14', 'm1');
    expect(found.map(member => member.name)).toEqual(['Bob']);
  });

  it('renvoie vide hors anniversaire', () => {
    expect(birthdayMembersOn(members, '2026-03-15')).toEqual([]);
    expect(birthdayMembersOn(members, '2026-07-02')).toHaveLength(1);
  });
});

describe('birthdayGuestSuggestion', () => {
  it('suggère un invité par anniversaire', () => {
    expect(birthdayGuestSuggestion(members, '2026-03-14')).toBe(2);
    expect(birthdayGuestSuggestion(members, '2026-03-14', 'm1')).toBe(1);
    expect(birthdayGuestSuggestion(members, '2026-03-15')).toBe(0);
  });
});

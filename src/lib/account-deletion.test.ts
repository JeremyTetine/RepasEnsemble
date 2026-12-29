import { describe, expect, it } from 'vitest';
import {
  findEmptyFamilyIds,
  hasBlockingAdminMembership,
} from '../../supabase/functions/_shared/account-deletion';

describe('hasBlockingAdminMembership', () => {
  it('bloque un admin de famille', () => {
    expect(
      hasBlockingAdminMembership([
        { id: 'm1', family_id: 'f1', role: 'admin' },
      ])
    ).toBe(true);
  });

  it('autorise un membre ordinaire et le superadmin (role member)', () => {
    expect(
      hasBlockingAdminMembership([
        { id: 'm1', family_id: 'f1', role: 'member' },
        { id: 'm2', family_id: 'f2', role: 'member' },
      ])
    ).toBe(false);
    expect(hasBlockingAdminMembership([])).toBe(false);
  });
});

describe('findEmptyFamilyIds', () => {
  it('ne retourne que les familles sans membre restant', () => {
    const counts = new Map([
      ['f1', 0],
      ['f2', 3],
    ]);
    expect(findEmptyFamilyIds(['f1', 'f2'], counts)).toEqual(['f1']);
  });

  it('déduplique les family_id et traite les absents du comptage', () => {
    const counts = new Map([['f1', 2]]);
    expect(findEmptyFamilyIds(['f1', 'f1', 'f3'], counts)).toEqual(['f3']);
  });

  it('retourne vide si tout le monde reste', () => {
    const counts = new Map([['f1', 1]]);
    expect(findEmptyFamilyIds(['f1'], counts)).toEqual([]);
  });
});

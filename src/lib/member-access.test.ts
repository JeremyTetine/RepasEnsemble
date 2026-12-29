import { describe, expect, it } from 'vitest';
import { isFamilyAdmin, isReadOnlyMember } from './member-access';

describe('isFamilyAdmin', () => {
  it('reconnaît l’administrateur familial classique', () => {
    expect(isFamilyAdmin({ role: 'admin' })).toBe(true);
  });

  it('reconnaît le superadministrateur global', () => {
    expect(isFamilyAdmin({ role: 'member', isSuperAdmin: true })).toBe(true);
  });

  it('refuse un membre ordinaire', () => {
    expect(isFamilyAdmin({ role: 'member' })).toBe(false);
    expect(isFamilyAdmin({ role: 'member', isSuperAdmin: false })).toBe(
      false
    );
  });

  it('gère l’absence de membre', () => {
    expect(isFamilyAdmin(null)).toBe(false);
    expect(isFamilyAdmin(undefined)).toBe(false);
  });
});

describe('isReadOnlyMember', () => {
  it('un invité est en lecture seule', () => {
    expect(isReadOnlyMember({ accessRole: 'invite' })).toBe(true);
  });

  it('un membre complet et un superadmin ne le sont pas', () => {
    expect(isReadOnlyMember({ accessRole: 'membre' })).toBe(false);
    expect(isReadOnlyMember(null)).toBe(false);
  });
});

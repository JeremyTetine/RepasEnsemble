import { describe, expect, it, vi } from 'vitest';
import {
  createFamilyForAuthenticatedUser,
  familyCreationErrorMessage,
  verifyCreatedFamilyOwner,
} from './family-setup';

describe('createFamilyForAuthenticatedUser', () => {
  it('trims the name and parses the RPC row', async () => {
    const createFamily = vi
      .fn()
      .mockResolvedValue([{ family_id: 'family-1', member_id: 'member-1' }]);

    await expect(
      createFamilyForAuthenticatedUser(createFamily, '  Famille Martin  ')
    ).resolves.toEqual({
      family_id: 'family-1',
      member_id: 'member-1',
    });
    expect(createFamily).toHaveBeenCalledWith('Famille Martin');
  });

  it('rejects empty names, missing RPC results, and RPC failures', async () => {
    const createFamily = vi.fn();

    await expect(
      createFamilyForAuthenticatedUser(createFamily, '  ')
    ).rejects.toThrow('Entre le nom de ta famille.');
    expect(createFamily).not.toHaveBeenCalled();

    await expect(
      createFamilyForAuthenticatedUser(vi.fn().mockResolvedValue([]), 'Famille')
    ).rejects.toThrow('Le service n’a pas confirmé');

    const rpcError = new Error('permission denied');
    await expect(
      createFamilyForAuthenticatedUser(
        vi.fn().mockRejectedValue(rpcError),
        'Famille'
      )
    ).rejects.toBe(rpcError);
  });
});

describe('verifyCreatedFamilyOwner', () => {
  const family = { family_id: 'family-1', member_id: 'member-1' };
  const owner = {
    id: 'member-1',
    family_id: 'family-1',
    auth_user_id: 'user-1',
    name: 'Jeremy',
    role: 'admin',
  };

  it('accepts only the authenticated creator with the admin role', () => {
    expect(verifyCreatedFamilyOwner(owner, family, 'user-1')).toBe(owner);
  });

  it('rejects a different user, family, member, or non-admin role', () => {
    expect(() =>
      verifyCreatedFamilyOwner({ ...owner, auth_user_id: 'user-2' }, family, 'user-1')
    ).toThrow('ne correspond pas');
    expect(() =>
      verifyCreatedFamilyOwner({ ...owner, role: 'member' }, family, 'user-1')
    ).toThrow('rôle administrateur');
    expect(() =>
      verifyCreatedFamilyOwner(null, family, 'user-1')
    ).toThrow('pas été retrouvé');
  });
});

describe('familyCreationErrorMessage', () => {
  it('explains when the family RPC is missing remotely', () => {
    expect(
      familyCreationErrorMessage({
        code: 'PGRST202',
        message: 'function missing from schema cache',
      })
    ).toContain('n’est pas installé sur Supabase');
  });
});

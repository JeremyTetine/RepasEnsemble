import { describe, expect, it } from 'vitest';
import {
  hasBlockingAdminMembership,
  planAccountDeletion,
  type FamilyMemberLite,
  type MembershipRow,
} from '../../supabase/functions/_shared/account-deletion';

const USER = 'user-1';

function membership(
  overrides: Partial<MembershipRow> = {}
): MembershipRow {
  return {
    id: 'm1',
    family_id: 'f1',
    auth_user_id: USER,
    role: 'member',
    ...overrides,
  };
}

function member(
  overrides: Partial<FamilyMemberLite> = {}
): FamilyMemberLite {
  return {
    id: 'm1',
    family_id: 'f1',
    auth_user_id: USER,
    role: 'member',
    ...overrides,
  };
}

describe('hasBlockingAdminMembership', () => {
  it('bloque un admin de famille', () => {
    expect(
      hasBlockingAdminMembership([membership({ role: 'admin' })])
    ).toBe(true);
  });

  it('autorise un membre ordinaire et le superadmin (role member)', () => {
    expect(
      hasBlockingAdminMembership([
        membership({ id: 'm1', family_id: 'f1' }),
        membership({ id: 'm2', family_id: 'f2' }),
      ])
    ).toBe(false);
    expect(hasBlockingAdminMembership([])).toBe(false);
  });
});

describe('planAccountDeletion', () => {
  it('refuse un compte administrateur de famille', () => {
    const plan = planAccountDeletion(
      USER,
      [membership({ role: 'admin' })],
      [member({ role: 'admin' })],
      ['f1']
    );
    expect(plan).toEqual({ status: 'blocked', reason: 'admin' });
  });

  it('supprime la famille où l’utilisateur est le seul membre', () => {
    const plan = planAccountDeletion(
      USER,
      [membership()],
      [member()],
      ['f1']
    );
    expect(plan).toEqual({
      status: 'ok',
      deleteFamilyIds: ['f1'],
      anonymizeMemberIds: [],
      transferOwner: [],
    });
  });

  it('anonymise le membre dans une famille partagée', () => {
    const plan = planAccountDeletion(
      USER,
      [membership()],
      [
        member(),
        member({ id: 'm2', auth_user_id: 'user-2', role: 'admin' }),
      ],
      []
    );
    expect(plan).toEqual({
      status: 'ok',
      deleteFamilyIds: [],
      anonymizeMemberIds: ['m1'],
      transferOwner: [],
    });
  });

  it('transmet la propriété à un autre admin de la famille', () => {
    const plan = planAccountDeletion(
      USER,
      [membership()],
      [
        member(),
        member({ id: 'm2', auth_user_id: 'admin-2', role: 'admin' }),
      ],
      ['f1']
    );
    expect(plan.status).toBe('ok');
    if (plan.status === 'ok') {
      expect(plan.transferOwner).toEqual([
        { familyId: 'f1', newOwnerId: 'admin-2' },
      ]);
      expect(plan.anonymizeMemberIds).toEqual(['m1']);
    }
  });

  it('refuse un propriétaire sans autre admin dans une famille peuplée', () => {
    const plan = planAccountDeletion(
      USER,
      [membership()],
      [
        member(),
        member({ id: 'm2', auth_user_id: 'user-2', role: 'member' }),
      ],
      ['f1']
    );
    expect(plan).toEqual({
      status: 'blocked',
      reason: 'owner_without_admin',
    });
  });

  it('ne bloque pas le propriétaire si sa famille est supprimée (seul membre)', () => {
    const plan = planAccountDeletion(
      USER,
      [membership()],
      [member()],
      ['f1']
    );
    expect(plan.status).toBe('ok');
    if (plan.status === 'ok') {
      expect(plan.deleteFamilyIds).toEqual(['f1']);
      expect(plan.transferOwner).toEqual([]);
    }
  });

  it('retourne les ids family_members dont les données personnelles sont purgées', () => {
    // anonymizeMemberIds alimente chez l'appelant : anonymisation de la
    // ligne family_members ET suppression des food_preferences /
    // push_tokens / meal_wish (member_id → family_members.id).
    const plan = planAccountDeletion(
      USER,
      [membership({ id: 'membre-uuid-1' })],
      [
        member({ id: 'membre-uuid-1' }),
        member({ id: 'm2', auth_user_id: 'user-2', role: 'admin' }),
      ],
      []
    );
    expect(plan.status).toBe('ok');
    if (plan.status === 'ok') {
      expect(plan.anonymizeMemberIds).toEqual(['membre-uuid-1']);
    }
  });

  it('ignore les membres fantômes (auth_user_id null) pour la propriété', () => {
    const plan = planAccountDeletion(
      USER,
      [membership()],
      [
        member(),
        member({ id: 'ghost', auth_user_id: null, role: 'admin' }),
        member({ id: 'm3', auth_user_id: 'user-3', role: 'member' }),
      ],
      ['f1']
    );
    // L'admin fantôme sans compte ne peut pas reprendre la propriété.
    expect(plan).toEqual({
      status: 'blocked',
      reason: 'owner_without_admin',
    });
  });
});

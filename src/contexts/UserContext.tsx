import { createContext, useContext } from 'react';

export type FamilyMember = {
  id: string;
  name: string;
  role: 'admin' | 'member';
  familyId: string;
  accessRole?: string;
  isSuperAdmin?: boolean;
};

export type FamilyMembership = {
  member: FamilyMember;
  familyName: string;
};

type UserContextType = {
  currentMember: FamilyMember | null;
  setCurrentMember: (member: FamilyMember | null) => void;
  authUserId: string | null;
  memberships: FamilyMembership[];
  selectFamily: (familyId: string) => void;
  refreshMemberships: (preferredFamilyId?: string) => void;
};

export const UserContext = createContext<UserContextType>({
  currentMember: null,
  setCurrentMember: () => {},
  authUserId: null,
  memberships: [],
  selectFamily: () => {},
  refreshMemberships: () => {},
});

export function useCurrentMember() {
  return useContext(UserContext);
}

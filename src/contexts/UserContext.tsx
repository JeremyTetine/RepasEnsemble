
import { createContext, useContext } from 'react';

export type FamilyMember = {
  id: string;
  name: string;
  role: 'admin' | 'member';
  familyId: string;
  accessRole?: string;
};

type UserContextType = {
  currentMember: FamilyMember | null;
  setCurrentMember: (member: FamilyMember | null) => void;
  authUserId: string | null;
};

export const UserContext = createContext<UserContextType>({
  currentMember: null,
  setCurrentMember: () => {},
  authUserId: null,
});

export function useCurrentMember() {
  return useContext(UserContext);
}

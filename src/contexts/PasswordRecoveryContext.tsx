import { createContext, useContext } from 'react';

export type PasswordRecoveryState =
  | { status: 'checking' }
  | { status: 'idle' }
  | { status: 'ready' }
  | { status: 'error'; message: string }
  | { status: 'success'; message: string };

type PasswordRecoveryContextValue = {
  state: PasswordRecoveryState;
  setState: (state: PasswordRecoveryState) => void;
};

export const PasswordRecoveryContext =
  createContext<PasswordRecoveryContextValue>({
    state: { status: 'idle' },
    setState: () => {},
  });

export function usePasswordRecovery() {
  return useContext(PasswordRecoveryContext);
}

import { createContext, useContext } from 'react';
export const account_context = createContext<() => void>(() => undefined);
export function useOpenAccount() { return useContext(account_context); }

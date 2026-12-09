'use client';
import { createContext, useContext, type ReactNode } from 'react';
import { ROLES, can as canFn, type Perm, type RoleId } from '@/lib/roles';

const Ctx = createContext<RoleId>('owner');

export function RoleProvider({ role, children }: { role: RoleId; children: ReactNode }) {
  return <Ctx.Provider value={role}>{children}</Ctx.Provider>;
}

export function useRole() {
  const role = useContext(Ctx);
  const def = ROLES[role];
  return { role, def, can: (p: Perm) => canFn(role, p), inScope: (pid: string) => def.scope.includes(pid) };
}

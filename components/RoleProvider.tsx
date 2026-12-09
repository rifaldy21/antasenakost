'use client';
import { createContext, useContext, type ReactNode } from 'react';
import { canDo, resolveDef, type Perm, type RoleId } from '@/lib/roles';

const Ctx = createContext<{ role: RoleId; uid?: string }>({ role: 'owner' });

export function RoleProvider({ role, uid, children }: { role: RoleId; uid?: string; children: ReactNode }) {
  return <Ctx.Provider value={{ role, uid }}>{children}</Ctx.Provider>;
}

/** can(perm) = punya izin di salah satu properti; can(perm, propertyId) = izin di properti tertentu. */
export function useRole() {
  const { role, uid } = useContext(Ctx);
  const def = resolveDef(role, uid);
  return { role, def, can: (p: Perm, pid?: string) => canDo(def, p, pid), inScope: (pid: string) => def.scope.includes(pid) };
}

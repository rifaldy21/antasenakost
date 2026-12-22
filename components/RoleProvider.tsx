'use client';
import { createContext, useContext, type ReactNode } from 'react';
import { canDo, inScope, type Perm, type RoleDef } from '@/lib/roles';

const Ctx = createContext<RoleDef | null>(null);

/** Definisi peran dibangun di server dari sesi (lib/session.ts), lalu dibagikan ke komponen client. */
export function RoleProvider({ def, children }: { def: RoleDef; children: ReactNode }) {
  return <Ctx.Provider value={def}>{children}</Ctx.Provider>;
}

/** can(perm) = punya izin di salah satu properti; can(perm, propertyId) = izin di properti tertentu. */
export function useRole() {
  const def = useContext(Ctx);
  if (!def) throw new Error('useRole dipakai di luar RoleProvider');
  return { role: def.id, def, can: (p: Perm, pid?: string) => canDo(def, p, pid), inScope: (pid: string) => inScope(def, pid) };
}

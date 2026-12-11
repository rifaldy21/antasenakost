import { cookies } from 'next/headers';
import { ACCESS_COOKIE, TENANT_DEMO_COOKIE, readAccessToken, tenantDemoDef } from './auth-session';
import { defFromSession, type RoleDef, type RoleId } from './roles';

/** Definisi peran pengguna yang login. Middleware sudah menolak request tanpa sesi valid. */
export function getRoleDef(): RoleDef {
  const jar = cookies();
  const session = readAccessToken(jar.get(ACCESS_COOKIE)?.value);
  if (session) return defFromSession(session);
  if (jar.get(TENANT_DEMO_COOKIE)?.value === 'tenant') return tenantDemoDef();
  // Seharusnya tidak terjadi (middleware mengarahkan ke /login); fallback aman tanpa izin apa pun.
  return defFromSession({ role: 'staff', name: 'Tamu', assign: [] });
}

export const getRole = (): RoleId => getRoleDef().id;

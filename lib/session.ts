import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACCESS_COOKIE, SESSION_FLAG_COOKIE, verifyAccessToken } from './auth-session';
import { defFromSession, type RoleDef, type RoleId } from './roles';

/**
 * Definisi peran pengguna yang login. Token diverifikasi ulang (tanda tangan & masa berlaku),
 * tidak hanya mengandalkan middleware: bila middleware terlewati, token palsu tidak bisa
 * menampilkan menu peran lain.
 */
export async function getRoleDef(): Promise<RoleDef> {
  const jar = cookies();
  const session = await verifyAccessToken(jar.get(ACCESS_COOKIE)?.value);
  if (session) return defFromSession(session);
  redirect(jar.has(SESSION_FLAG_COOKIE) ? '/refresh' : '/login');
}

export const getRole = async (): Promise<RoleId> => (await getRoleDef()).id;

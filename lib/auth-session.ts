// Membaca sesi dari cookie yang dikirim backend (S1-01). Aman dipakai di middleware (edge) dan server component.
import { decodeJwt, jwtVerify, type JWTPayload } from 'jose';
import { ROLE_OF, defFromSession, type ApiRole, type Perm, type RoleDef, type SessionInfo } from './roles';

export const ACCESS_COOKIE = 'at';
export const SESSION_FLAG_COOKIE = 'sid';
/** Portal penghuni masih memakai login demo sampai OTP WhatsApp dibangun (S7). */
export const TENANT_DEMO_COOKIE = 'role';

interface AccessClaims extends JWTPayload {
  sub: string;
  typ: 'user';
  role: ApiRole;
  name: string;
  props: { c: string; p: string[] }[];
}

const toSession = (c: AccessClaims): SessionInfo => ({
  uid: c.sub,
  role: ROLE_OF[c.role],
  name: c.name,
  assign: c.props.map((x) => ({ propertyId: x.c, perms: x.p as Perm[] })),
});

const isClaims = (p: JWTPayload): p is AccessClaims =>
  p.typ === 'user' && typeof p.sub === 'string' && typeof p.role === 'string' && p.role in ROLE_OF && Array.isArray(p.props);

/** Verifikasi tanda tangan & masa berlaku token akses. Dipakai middleware. */
export async function verifyAccessToken(token: string | undefined): Promise<SessionInfo | null> {
  const secret = process.env.JWT_SECRET;
  if (!token || !secret) return null;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { issuer: 'antasena-api', algorithms: ['HS256'] });
    return isClaims(payload) ? toSession(payload) : null;
  } catch {
    return null;
  }
}

/**
 * Baca klaim tanpa verifikasi. Hanya untuk server component: request yang sama sudah lolos
 * verifikasi di middleware. Data tetap diotorisasi ulang oleh API di setiap panggilan.
 */
export function readAccessToken(token: string | undefined): SessionInfo | null {
  if (!token) return null;
  try {
    const payload = decodeJwt(token);
    return isClaims(payload) ? toSession(payload) : null;
  } catch {
    return null;
  }
}

export const tenantDemoDef = (): RoleDef => defFromSession({ role: 'tenant', name: 'John', assign: [] });

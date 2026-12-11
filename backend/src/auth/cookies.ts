import type { CookieOptions, Response } from 'express';

export const ACCESS_COOKIE = 'at';
export const REFRESH_COOKIE = 'rt';
/** Penanda ada sesi (tanpa rahasia), agar middleware frontend tahu harus mencoba refresh. */
export const SESSION_FLAG_COOKIE = 'sid';
export const REFRESH_PATH = '/api/v1/auth';

export interface CookieConfig {
  domain?: string;
  secure: boolean;
  accessTtlMs: number;
  sessionTtlMs: number;
}

const base = (c: CookieConfig): CookieOptions => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: c.secure,
  domain: c.domain || undefined,
});

export function setSessionCookies(
  res: Response,
  c: CookieConfig,
  accessToken: string,
  refreshToken: string,
) {
  res.cookie(ACCESS_COOKIE, accessToken, {
    ...base(c),
    path: '/',
    maxAge: c.accessTtlMs,
  });
  res.cookie(REFRESH_COOKIE, refreshToken, {
    ...base(c),
    path: REFRESH_PATH,
    maxAge: c.sessionTtlMs,
  });
  res.cookie(SESSION_FLAG_COOKIE, '1', {
    ...base(c),
    path: '/',
    maxAge: c.sessionTtlMs,
  });
}

export function clearSessionCookies(res: Response, c: CookieConfig) {
  res.clearCookie(ACCESS_COOKIE, { ...base(c), path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...base(c), path: REFRESH_PATH });
  res.clearCookie(SESSION_FLAG_COOKIE, { ...base(c), path: '/' });
}

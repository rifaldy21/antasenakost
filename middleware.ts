import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, SESSION_FLAG_COOKIE, TENANT_DEMO_COOKIE, tenantDemoDef, verifyAccessToken } from '@/lib/auth-session';
import { allowed, defFromSession } from '@/lib/roles';

const PUBLIC = ['/login', '/logout', '/offline', '/set-password', '/refresh'];

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PUBLIC.includes(pathname)) return NextResponse.next();

  const session = await verifyAccessToken(req.cookies.get(ACCESS_COOKIE)?.value);
  const def = session ? defFromSession(session) : req.cookies.get(TENANT_DEMO_COOKIE)?.value === 'tenant' ? tenantDemoDef() : null;

  if (!def) {
    // Token akses habis tapi sesi masih ada → perbarui dulu, lalu kembali ke halaman yang sama.
    const url = new URL(req.cookies.has(SESSION_FLAG_COOKIE) ? '/refresh' : '/login', req.url);
    if (pathname !== '/') url.searchParams.set('next', pathname + search);
    return NextResponse.redirect(url);
  }
  if (pathname === '/') return NextResponse.redirect(new URL(def.home, req.url));
  if (!allowed(def, pathname)) {
    const url = new URL(def.home, req.url);
    url.searchParams.set('ditolak', pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/((?!_next/|icons/|sw\\.js|manifest\\.webmanifest|emblem\\.png|logo\\.jpg|favicon\\.ico).*)'] };

import { NextResponse, type NextRequest } from 'next/server';
import { ROLES, allowed, isRoleId } from '@/lib/roles';

const PUBLIC = ['/login', '/logout', '/offline', '/kost', '/lupa-password'];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.includes(pathname)) return NextResponse.next();
  const role = req.cookies.get('role')?.value;
  if (!role || !isRoleId(role)) return NextResponse.redirect(new URL('/login', req.url));
  if (pathname === '/') return NextResponse.redirect(new URL(ROLES[role].home, req.url));
  if (!allowed(role, pathname)) {
    const url = new URL(ROLES[role].home, req.url);
    url.searchParams.set('ditolak', pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/((?!_next/|icons/|sw\\.js|manifest\\.webmanifest|emblem\\.png|qris-dummy\\.png|logo\\.jpg|favicon\\.ico).*)'] };

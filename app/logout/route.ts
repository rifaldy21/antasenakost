import { NextResponse } from 'next/server';

export function GET(req: Request) {
  const res = NextResponse.redirect(new URL('/login', req.url));
  res.cookies.set('role', '', { path: '/', maxAge: 0 });
  res.cookies.set('uid', '', { path: '/', maxAge: 0 });
  return res;
}

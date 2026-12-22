/** @type {import('next').NextConfig} */

// Security header untuk semua halaman frontend. Dibaca saat build: set env di bawah sebelum `next build`.
const isDev = process.env.NODE_ENV !== 'production';
const originOf = (url) => {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
};
const apiOrigin = originOf(process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1');
// Object storage (presigned URL untuk unggah & tampil foto). Lokal: SeaweedFS di :8333.
const storageOrigin = originOf(process.env.STORAGE_ORIGIN ?? (isDev ? 'http://localhost:8333' : ''));
const join = (...xs) => xs.filter(Boolean).join(' ');

const csp = [
  "default-src 'self'",
  // Next 14 menyisipkan skrip inline untuk hidrasi; dev server memakai eval untuk HMR.
  join("script-src 'self' 'unsafe-inline'", isDev && "'unsafe-eval'"),
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  join("img-src 'self' data: blob:", storageOrigin, apiOrigin),
  join("media-src 'self' blob:", storageOrigin),
  join("connect-src 'self'", apiOrigin, storageOrigin, isDev && 'ws:'),
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  !isDev && 'upgrade-insecure-requests',
]
  .filter(Boolean)
  .join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  ...(isDev ? [] : [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]),
];

const nextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  eslint: { ignoreDuringBuilds: true },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }, { key: 'Service-Worker-Allowed', value: '/' }] },
    ];
  },
};
export default nextConfig;

import type { ReactNode } from 'react';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import QueryProvider from '@/components/QueryProvider';

export const metadata: Metadata = {
  title: { default: 'Antasena Tropical — Smart Kost', template: '%s · Antasena Tropical' },
  description: 'Sistem pengelolaan kost Antasena Tropical: properti, kamar, tenant, booking, check-in/out, tagihan, dashboard, dan laporan.',
  manifest: '/manifest.webmanifest',
  applicationName: 'Antasena',
  appleWebApp: { capable: true, title: 'Antasena', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icons/icon-192.png', apple: '/icons/apple-touch-icon.png' },
};

export const viewport: Viewport = { themeColor: '#2E1D12', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body>
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}

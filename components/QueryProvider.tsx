'use client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { ApiError, setUnauthorizedHandler } from '@/lib/api/client';

/** Cache data API di sisi klien (S0-06.3). Dipasang sekali di app/layout.tsx. */
export default function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(() => {
    setUnauthorizedHandler(() => {
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
      }
    });
    return new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 30_000,
          refetchOnWindowFocus: true,
          // Jangan ulangi error yang pasti sama hasilnya (izin, validasi, tidak ditemukan).
          retry: (count, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && count < 2,
        },
        mutations: { retry: false },
      },
    });
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

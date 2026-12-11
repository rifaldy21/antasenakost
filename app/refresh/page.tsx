'use client';
import { Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { refreshSession } from '@/lib/api/client';
import { safeNext } from '@/lib/roles';

/** Middleware mengarahkan ke sini saat token akses habis tapi sesi (refresh token) masih ada. */
function Refresh() {
  const params = useSearchParams();
  useEffect(() => {
    const next = safeNext(params.get('next'));
    void refreshSession().then((ok) => {
      window.location.replace(ok ? next : `/login?next=${encodeURIComponent(next)}`);
    });
  }, [params]);
  return <p className="muted" style={{ padding: 32, textAlign: 'center' }} role="status">Memperbarui sesi…</p>;
}

export default function RefreshPage() {
  return (
    <Suspense>
      <Refresh />
    </Suspense>
  );
}

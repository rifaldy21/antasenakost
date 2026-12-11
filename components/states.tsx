'use client';
import type { ReactNode } from 'react';
import { errorMessage } from '@/lib/api/client';

/** Komponen state standar untuk data dari API (S0-06.3). */

export function Loading({ label = 'Memuat data…', rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div className="stack" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton" style={{ width: `${90 - i * 12}%` }} />
      ))}
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '24px 12px', gap: 8 }}>
      <b>{title}</b>
      {hint && <p className="small muted" style={{ margin: 0 }}>{hint}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="alert red row between" role="alert">
      <span>{errorMessage(error)}</span>
      {onRetry && (
        <button className="btn sm" onClick={onRetry}>
          Coba lagi
        </button>
      )}
    </div>
  );
}

/** Pembungkus umum: tampilkan loading/error/kosong, atau isi bila data ada. */
export function QueryState<T>({
  query,
  empty,
  children,
}: {
  query: { data: T | undefined; isPending: boolean; error: unknown; refetch: () => unknown };
  empty?: { when: (d: T) => boolean; title: string; hint?: string; action?: ReactNode };
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) return <Loading />;
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data === undefined) return null;
  if (empty?.when(query.data)) return <EmptyState title={empty.title} hint={empty.hint} action={empty.action} />;
  return <>{children(query.data)}</>;
}

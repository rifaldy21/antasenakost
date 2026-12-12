'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { errorMessage } from '@/lib/api/client';
import { timeAgo, useMarkRead, useNotifications, useUnreadCount, type NotificationItem } from '@/lib/api/notification';
import { disablePush, enablePush, pushState, type PushState } from '@/lib/push';
import { Icon, icons } from './ui';

const PUSH_TEXT: Record<PushState, string> = {
  unsupported: 'Browser ini belum mendukung notifikasi push. Pasang aplikasi Antasena di layar utama (Android/desktop, iOS 16.4+).',
  disabled: 'Notifikasi push belum diaktifkan di server.',
  denied: 'Notifikasi diblokir di browser. Izinkan dari pengaturan situs, lalu muat ulang halaman.',
  off: 'Push mati di perangkat ini.',
  on: 'Push aktif di perangkat ini.',
};

/** Pengaturan push untuk perangkat yang sedang dipakai (S7-06). */
function PushToggle() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void pushState().then(setState).catch(() => setState('unsupported'));
  }, []);
  if (!state) return null;
  const toggle = async () => {
    setBusy(true);
    setError('');
    try {
      setState(state === 'on' ? await disablePush() : await enablePush());
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack" style={{ gap: 6, borderTop: '1px solid var(--row)', paddingTop: 10 }}>
      <div className="row between" style={{ gap: 8 }}>
        <span className="small muted" role="status">{PUSH_TEXT[state]}</span>
        {(state === 'on' || state === 'off') && (
          <button type="button" className="btn sm" disabled={busy} onClick={() => void toggle()}>
            {busy ? '…' : state === 'on' ? 'Matikan' : 'Aktifkan'}
          </button>
        )}
      </div>
      {error && <div className="alert red small" role="alert">{error}</div>}
    </div>
  );
}

/** Lonceng di topbar: jumlah belum dibaca, daftar terbaru, tandai dibaca, dan pengaturan push. */
export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const unread = useUnreadCount();
  const list = useNotifications(open);
  const mark = useMarkRead();
  const count = unread.data?.count ?? 0;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  const go = (n: NotificationItem) => {
    if (!n.readAt) mark.mutate(n.id);
    setOpen(false);
    if (n.link) router.push(n.link);
  };

  return (
    <div ref={wrap} style={{ position: 'relative' }}>
      <button
        type="button"
        className="btn"
        aria-label={count ? `Notifikasi, ${count} belum dibaca` : 'Notifikasi'}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        style={{ position: 'relative', width: 44, padding: 0 }}
      >
        <Icon d={icons.bell} />
        {count > 0 && (
          <span aria-hidden style={{ position: 'absolute', top: -6, right: -6, minWidth: 20, height: 20, borderRadius: 10, background: 'var(--red)', color: '#fff', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>
      {open && (
        <div
          id={panelId}
          role="region"
          aria-label="Notifikasi"
          className="card stack"
          style={{ position: 'absolute', right: 0, top: 'calc(100% + 8px)', width: 'min(380px, calc(100vw - 32px))', maxHeight: '70vh', overflow: 'auto', zIndex: 40, gap: 10, boxShadow: '0 12px 32px rgba(0,0,0,.18)' }}
        >
          <div className="row between">
            <h2 style={{ fontSize: 16, margin: 0 }}>Notifikasi</h2>
            {count > 0 && (
              <button type="button" className="btn sm" disabled={mark.isPending} onClick={() => mark.mutate('all')}>Tandai semua dibaca</button>
            )}
          </div>
          {list.isLoading && <p className="small muted" role="status">Memuat…</p>}
          {list.isError && <div className="alert red small" role="alert">{errorMessage(list.error)}</div>}
          {list.data && list.data.items.length === 0 && <p className="small muted">Belum ada notifikasi.</p>}
          {list.data && list.data.items.length > 0 && (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {list.data.items.map((n) => (
                <li key={n.id} style={{ borderBottom: '1px solid var(--row)' }}>
                  <button
                    type="button"
                    onClick={() => go(n)}
                    style={{ all: 'unset', cursor: 'pointer', display: 'flex', gap: 10, padding: '10px 4px', width: '100%', boxSizing: 'border-box' }}
                  >
                    <span aria-hidden style={{ width: 8, height: 8, marginTop: 6, borderRadius: 4, flex: '0 0 8px', background: n.readAt ? 'transparent' : 'var(--red)' }} />
                    <span className="stack" style={{ gap: 2, minWidth: 0 }}>
                      <b className="small" style={{ fontWeight: n.readAt ? 500 : 700 }}>{n.title}{!n.readAt && <span className="sr-only"> (belum dibaca)</span>}</b>
                      <span className="small" style={{ color: 'var(--ink-2)' }}>{n.body}</span>
                      <span className="small muted">{timeAgo(n.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <PushToggle />
        </div>
      )}
    </div>
  );
}

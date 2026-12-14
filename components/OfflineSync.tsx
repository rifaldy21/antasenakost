'use client';
import { useState } from 'react';
import { removeJob, retryJob, syncAll, useAutoSync, useOfflineJobs, useOnline } from '@/lib/offline-queue';

/**
 * Indikator "menunggu sinkron" (S8-05.1) di semua halaman pengelola. Juga memasang pemicu
 * sinkron otomatis (online, tiap menit, Background Sync dari service worker).
 */
export default function OfflineSync() {
  useAutoSync();
  const jobs = useOfflineJobs();
  const online = useOnline();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!jobs.length && online) return null;
  const failed = jobs.filter((j) => j.status === 'failed');
  const waiting = jobs.length - failed.length;
  const syncNow = async () => {
    setBusy(true);
    await syncAll().catch(() => undefined);
    setBusy(false);
  };
  return (
    <div className="offline-sync no-print" role="status" aria-live="polite">
      <div className="row between" style={{ gap: 8 }}>
        <span className="small">
          {!online && <b>Offline. </b>}
          {waiting > 0 && <>{waiting} data check-in/out menunggu sinkron. </>}
          {failed.length > 0 && <b style={{ color: 'var(--red)' }}>{failed.length} gagal tersimpan. </b>}
          {!jobs.length && 'Data baru disimpan di perangkat dan dikirim saat online.'}
        </span>
        {jobs.length > 0 && (
          <span className="row" style={{ gap: 6 }}>
            {online && waiting > 0 && <button className="btn sm" disabled={busy} onClick={() => void syncNow()}>{busy ? 'Mengirim…' : 'Sinkronkan'}</button>}
            <button className="btn sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Tutup' : 'Detail'}</button>
          </span>
        )}
      </div>
      {open && (
        <ul className="stack" style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, gap: 6 }}>
          {jobs.map((j) => (
            <li key={j.id} className="small row between" style={{ gap: 8, borderTop: '1px solid var(--line)', paddingTop: 6 }}>
              <span>
                <b>{j.label}</b> · {j.photos.length} foto
                <span className="muted" style={{ display: 'block' }}>
                  {j.status === 'syncing' ? j.progress ?? 'Mengirim…' : j.status === 'failed' ? `Ditolak server: ${j.error}` : j.error ?? `Menunggu sinyal${j.attempts ? ` · dicoba ${j.attempts}×` : ''}`}
                </span>
              </span>
              {j.status !== 'syncing' && (
                <span className="row" style={{ gap: 6 }}>
                  {online && <button className="btn sm" onClick={() => void retryJob(j.id)}>Kirim ulang</button>}
                  {j.status === 'failed' && <button className="btn sm danger" onClick={() => { if (confirm(`Hapus "${j.label}" dari perangkat? Data checklist dan foto ini tidak akan dikirim.`)) void removeJob(j.id); }}>Hapus</button>}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

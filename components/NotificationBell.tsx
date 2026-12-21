'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { RoleId } from '@/lib/roles';
import { useRole } from './RoleProvider';
import { Icon, icons } from './ui';

interface Notif { id: string; title: string; body: string; ago: string; link?: string; read?: boolean }

/** Notifikasi contoh per peran. Di sistem nyata data berasal dari API notifikasi (in-app, push, WhatsApp). */
const STAFF: Notif[] = [
  { id: 's1', title: 'Pembayaran Anda diteruskan ke Owner', body: 'Tingkat 1 disetujui · Fajar Nugroho · INV-BGR-2612-210', ago: '5 menit lalu', link: '/tagihan' },
  { id: 's2', title: 'Check-in hari ini pukul 09.00', body: 'Nadia Putri · Kamar 302 Bogor', ago: '1 jam lalu', link: '/checkin' },
  { id: 's3', title: 'Keluhan baru: AC tidak dingin', body: 'Kamar 205 Bogor · prioritas tinggi · SLA 24 jam', ago: '2 jam lalu', link: '/keluhan' },
  { id: 's4', title: 'Invoice lewat jatuh tempo', body: 'Dimas Pratama · Kamar 205 · terlambat 9 hari', ago: '3 jam lalu', link: '/tagihan' },
  { id: 's5', title: 'Kontrak berakhir ≤ 30 hari', body: 'Bayu Santoso · Kamar 203 · 28-12-2026', ago: 'kemarin', link: '/booking' },
  { id: 's6', title: 'Meter listrik Desember tercatat', body: 'Lantai 1–3 Bogor sudah lengkap', ago: '2 hari lalu', link: '/tagihan', read: true },
];
const OWNER: Notif[] = [
  { id: 'o0', title: 'Pembayaran menunggu persetujuan Anda', body: 'Tingkat 2/2 · Fajar Nugroho · INV-BGR-2612-210 · disetujui Budi', ago: '3 menit lalu', link: '/tagihan' },
  { id: 'o1', title: 'Persetujuan diskon diminta', body: 'Booking Nadia Putri · diskon Rp 150.000 · oleh Budi', ago: '10 menit lalu', link: '/persetujuan' },
  { id: 'o2', title: 'Persetujuan perubahan harga', body: 'Kamar 305 Bogor · Rp 1.600.000 → Rp 1.800.000', ago: '1 jam lalu', link: '/persetujuan' },
  { id: 'o3', title: 'Pengajuan blacklist', body: 'Hendra K. · tunggakan & kerusakan fasilitas', ago: '2 jam lalu', link: '/persetujuan' },
  { id: 'o4', title: 'Refund deposit menunggu', body: 'Ayu Lestari · Kamar 104 Ciledug · Rp 750.000', ago: '3 jam lalu', link: '/persetujuan' },
  { id: 'o5', title: 'Tunggakan naik', body: '4 invoice lewat jatuh tempo · total Rp 6,7 jt', ago: '5 jam lalu', link: '/laporan' },
  { id: 'o6', title: 'Okupansi Bogor 93%', body: 'Tertinggi dalam 6 bulan terakhir', ago: 'kemarin', link: '/dashboard' },
  { id: 'o7', title: 'Laporan pendapatan November siap', body: 'Rp 60,6 jt · naik 0,5% dari Oktober', ago: '2 hari lalu', link: '/laporan' },
  { id: 'o8', title: 'Pendapatan Oktober tercatat', body: 'Rp 60,3 jt', ago: '1 bulan lalu', link: '/laporan', read: true },
];
const TENANT: Notif[] = [
  { id: 't1', title: 'Tagihan Januari terbit', body: 'INV-BGR-2701-101 · Rp 1.640.000 · jatuh tempo 01-01-2027', ago: '1 jam lalu', link: '/portal/tagihan' },
  { id: 't2', title: 'Laporan kerusakan diproses', body: 'Keran kamar mandi bocor · teknisi datang besok 10.00', ago: 'kemarin', link: '/portal/laporan' },
  { id: 't3', title: 'Pembayaran Desember diterima', body: 'Kuitansi KWT-BGR-2612-101 siap diunduh', ago: '2 minggu lalu', link: '/portal/tagihan', read: true },
];
const FINANCE: Notif[] = [
  { id: 'f1', title: 'Bukti transfer menunggu verifikasi', body: 'Tingkat 1/2 · Gilang R. · INV-CLD-2612-109 · Rp 1.390.000', ago: '8 menit lalu', link: '/tagihan' },
  { id: 'f2', title: 'Tunggakan naik', body: '4 invoice lewat jatuh tempo · total Rp 6,7 jt', ago: '5 jam lalu', link: '/laporan' },
  { id: 'f3', title: 'Laporan pendapatan November siap', body: 'Rp 60,6 jt · naik 0,5% dari Oktober', ago: '2 hari lalu', link: '/laporan', read: true },
];
const BY_ROLE: Record<RoleId, Notif[]> = { superadmin: OWNER, owner: OWNER, staff: STAFF, finance: FINANCE, tenant: TENANT };

/** Lonceng di topbar: jumlah belum dibaca, daftar terbaru, tandai dibaca, buka halaman terkait. */
export default function NotificationBell() {
  const { def } = useRole();
  const [items, setItems] = useState(() => BY_ROLE[def.id]);
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const count = items.filter((n) => !n.read).length;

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

  const markRead = (id: string | 'all') => setItems((l) => l.map((n) => (id === 'all' || n.id === id ? { ...n, read: true } : n)));
  const go = (n: Notif) => {
    markRead(n.id);
    setOpen(false);
    if (n.link) router.push(n.link);
  };

  return (
    <div ref={wrap} className="notif-wrap">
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
        {count > 0 && <span aria-hidden className="notif-count">{count > 99 ? '99+' : count}</span>}
      </button>
      {open && (
        <div id={panelId} role="region" aria-label="Notifikasi" className="card stack notif-panel">
          <div className="row between">
            <h2 style={{ fontSize: 16, margin: 0 }}>Notifikasi</h2>
            {count > 0 && <button type="button" className="btn sm" onClick={() => markRead('all')}>Tandai semua dibaca</button>}
          </div>
          {items.length === 0 ? (
            <p className="small muted">Belum ada notifikasi.</p>
          ) : (
            <ul className="notif-list">
              {items.map((n) => (
                <li key={n.id}>
                  <button type="button" className={'notif-item' + (n.read ? '' : ' unread')} onClick={() => go(n)}>
                    <span aria-hidden className="notif-dot" />
                    <span className="stack" style={{ gap: 2, minWidth: 0 }}>
                      <b className="small">{n.title}{!n.read && <span className="sr-only"> (belum dibaca)</span>}</b>
                      <span className="small" style={{ color: 'var(--ink-2)' }}>{n.body}</span>
                      <span className="small muted">{n.ago}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="small muted" style={{ margin: 0, borderTop: '1px solid var(--row)', paddingTop: 10 }}>
            Mockup: notifikasi contoh. Sistem nyata juga mengirim push ke HP dan pesan WhatsApp.
          </p>
        </div>
      )}
    </div>
  );
}

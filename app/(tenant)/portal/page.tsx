'use client';
import Link from 'next/link';
import { Badge } from '@/components/ui';
import { QueryState } from '@/components/states';
import { dmy } from '@/lib/api/tenant';
import { timeAgo } from '@/lib/api/notification';
import { usePortalMe, type PortalInvoice } from '@/lib/api/portal';
import { rupiah } from '@/lib/format';

const cap = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
/** wa.me memakai format 62…; nomor properti disimpan 08… */
const waLink = (phone: string) => `https://wa.me/${phone.replace(/\D/g, '').replace(/^0/, '62')}`;

function InvoiceSummary({ inv }: { inv: PortalInvoice }) {
  return (
    <>
      <div className="row between"><span className="small muted">{inv.number} · {inv.periodLabel}</span><Badge s={cap(inv.status)} label={inv.statusLabel} /></div>
      <div className="kpi-value">{rupiah(inv.total)}</div>
      <div className="small muted">Jatuh tempo {dmy(inv.dueDate)}{inv.lateDays > 0 && inv.status !== 'PAID' ? ` · terlambat ${inv.lateDays} hari` : ''}</div>
    </>
  );
}

/** S7-03: beranda portal penghuni (FR-M13-01). */
export default function Portal() {
  const q = usePortalMe();
  return (
    <QueryState query={q}>
      {(me) => {
        const c = me.contract;
        const b = me.billing;
        const headline =
          b.overdueCount > 0
            ? `Ada ${b.overdueCount} tagihan lewat jatuh tempo. Denda bertambah setiap hari sampai lunas.`
            : b.openCount > 0
              ? `Ada ${b.openCount} tagihan yang belum dibayar.`
              : b.pendingCount > 0
                ? 'Bukti transfer Anda sedang diverifikasi pengelola (maksimal 1×24 jam).'
                : 'Semua tagihan sudah lunas. Terima kasih!';
        return (
          <>
            <section className="hero">
              <div style={{ flex: '1 1 360px' }}>
                {c && <div className="small" style={{ letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--champ-soft)' }}>Kamar {c.room.number} · {c.property.name}</div>}
                <h1 style={{ marginTop: 6 }}>Halo, {me.tenant.name}</h1>
                <p style={{ color: '#e4d5be', lineHeight: 1.6, maxWidth: 520 }}>{headline}</p>
              </div>
              <div>
                {b.openCount > 0 ? (
                  <>
                    <div className="small" style={{ color: 'var(--champ-soft)' }}>Total belum dibayar</div>
                    <div style={{ fontSize: 26, fontWeight: 700, color: '#fff' }}>{rupiah(b.openTotal)}</div>
                    <Link href="/portal/tagihan" className="btn primary" style={{ marginTop: 8 }}>Bayar sekarang</Link>
                  </>
                ) : b.estimate ? (
                  <>
                    <div className="small" style={{ color: 'var(--champ-soft)' }}>Tagihan bulanan (estimasi)</div>
                    <div style={{ fontSize: 26, fontWeight: 700, color: '#fff' }}>{rupiah(b.estimate.rent)}</div>
                    <div className="small" style={{ color: '#e4d5be' }}>
                      {b.estimate.meterType === 'POSTPAID'
                        ? `+ listrik sesuai meter${b.estimate.waterFlatFee ? ` + air ${rupiah(b.estimate.waterFlatFee)}` : ''}`
                        : b.estimate.meterType === 'TOKEN' ? 'Listrik token (beli sendiri)' : 'Termasuk listrik & air'}
                    </div>
                  </>
                ) : null}
              </div>
            </section>
            <section className="grid g3" style={{ alignItems: 'start' }}>
              <div className="card stack">
                <h2>{b.next ? 'Tagihan berikutnya' : 'Tagihan terakhir'}</h2>
                {b.next ? <InvoiceSummary inv={b.next} /> : b.last ? <InvoiceSummary inv={b.last} /> : <p className="small muted">Belum ada tagihan.</p>}
                <Link href={b.next ? `/portal/tagihan?i=${b.next.id}` : '/portal/tagihan'} className="btn primary">Lihat & bayar tagihan</Link>
              </div>
              <div className="card stack">
                <h2>Kontrak</h2>
                {c ? (
                  <>
                    <dl className="dl">
                      <dt>Kamar</dt><dd>{c.room.number} · {c.room.type}</dd>
                      <dt>Berakhir</dt><dd>{dmy(c.endDate)}{c.daysLeft >= 0 && c.daysLeft <= 30 ? ` (${c.daysLeft} hari lagi)` : ''}</dd>
                      <dt>Deposit</dt><dd>{rupiah(c.deposit)}</dd>
                    </dl>
                    {c.renewal && <div className="alert small">Perpanjangan {c.renewal.number}: {dmy(c.renewal.startDate)} – {dmy(c.renewal.endDate)} ({c.renewal.statusLabel}).</div>}
                    {!c.renewal && c.renewalRequest && <div className="alert small" role="status">Pengajuan perpanjangan {c.renewalRequest.months} bulan sedang diproses pengelola.</div>}
                    <Link href="/portal/kontrak" className="btn">Detail & tata tertib</Link>
                  </>
                ) : <p className="small muted">Tidak ada kontrak aktif.</p>}
              </div>
              <div className="card stack">
                <h2>Pemberitahuan{me.notifications.unread ? ` (${me.notifications.unread} baru)` : ''}</h2>
                {me.notifications.items.length === 0 && <p className="small muted">Belum ada pemberitahuan.</p>}
                {me.notifications.items.map((n) => (
                  <div key={n.id} className="small" style={{ borderBottom: '1px solid var(--row)', paddingBottom: 8 }}>
                    <b>{n.title}</b> <span className="muted">· {timeAgo(n.createdAt)}</span>
                    <div>{n.body}</div>
                  </div>
                ))}
              </div>
            </section>
            {c && (
              <section className="card row between" style={{ flexWrap: 'wrap', gap: 12 }}>
                <div><b>Ada yang rusak di kamar?</b><div className="small muted">Laporkan air mati, AC tidak dingin, lampu, atau WiFi. Laporan langsung masuk ke staff {c.property.name}.</div></div>
                <div className="row" style={{ flexWrap: 'wrap' }}>
                  <Link href="/portal/laporan" className="btn primary">Lapor kerusakan</Link>
                  {c.property.phone && <a className="btn" href={waLink(c.property.phone)} target="_blank" rel="noreferrer">Chat WhatsApp pengelola</a>}
                </div>
              </section>
            )}
            <a href="/logout" className="btn" style={{ alignSelf: 'flex-start' }}>Keluar dari akun</a>
          </>
        );
      }}
    </QueryState>
  );
}

import Link from 'next/link';
import { invoices, invoiceTotal, properties, tenants } from '@/lib/data';
import { rupiah } from '@/lib/format';
import { Badge } from '@/components/ui';

export const metadata = { title: 'Portal Penghuni' };

const me = tenants.find((t) => t.id === 'T001')!;
const notifications = [
  { t: '09-12-2026', text: 'Pembayaran Desember Rp 1.640.000 sudah diverifikasi. Terima kasih.' },
  { t: '05-12-2026', text: 'Pemeliharaan pompa air lantai 1 pada Sabtu, 12 Desember 09.00–11.00.' },
  { t: '25-11-2026', text: 'Invoice Januari terbit 25 Desember, jatuh tempo 1 Januari 2027.' },
];

export default function Portal() {
  const mine = invoices.filter((i) => i.tenant === me.name && i.propertyId === me.propertyId);
  const last = mine[0];
  const prop = properties.find((p) => p.id === me.propertyId)!;
  return (
    <>
      <section className="hero">
        <div style={{ flex: '1 1 360px' }}>
          <div className="small" style={{ letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--champ-soft)' }}>Kamar {me.room} · {prop.name}</div>
          <h1 style={{ marginTop: 6 }}>Halo, {me.name}</h1>
          <p style={{ color: '#e4d5be', lineHeight: 1.6, maxWidth: 520 }}>Tagihan bulan ini sudah lunas. Tagihan berikutnya terbit 25 Desember dan jatuh tempo 1 Januari 2027.</p>
        </div>
        <div>
          <div className="small" style={{ color: 'var(--champ-soft)' }}>Tagihan berikutnya (estimasi)</div>
          <div style={{ fontSize: 26, fontWeight: 700, color: '#fff' }}>{rupiah(1_500_000)}</div>
          <div className="small" style={{ color: '#e4d5be' }}>+ listrik & air sesuai meter</div>
        </div>
      </section>
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card stack">
          <h2>Tagihan terakhir</h2>
          {last && <>
            <div className="row between"><span className="small muted">{last.no}</span><Badge s={last.status} /></div>
            <div className="kpi-value">{rupiah(invoiceTotal(last))}</div>
            <div className="small muted">Jatuh tempo {last.due} · {last.method}</div>
          </>}
          <Link href="/portal/tagihan" className="btn primary">Lihat & bayar tagihan</Link>
        </div>
        <div className="card stack">
          <h2>Kontrak</h2>
          <dl className="dl"><dt>Kamar</dt><dd>{me.room} · Standard</dd><dt>Berakhir</dt><dd>{me.contractEnd}</dd><dt>Deposit</dt><dd>{rupiah(1_000_000)}</dd></dl>
          <Link href="/portal/kontrak" className="btn">Detail & tata tertib</Link>
        </div>
        <div className="card stack">
          <h2>Pemberitahuan</h2>
          {notifications.map((n) => <div key={n.t} className="small" style={{ borderBottom: '1px solid var(--row)', paddingBottom: 8 }}><b>{n.t}</b><div>{n.text}</div></div>)}
        </div>
      </section>
      <section className="card row between">
        <div><b>Ada yang rusak di kamar?</b><div className="small muted">Laporkan air mati, AC tidak dingin, lampu, atau WiFi. Laporan langsung masuk ke staff {prop.name}.</div></div>
        <div className="row">
          <Link href="/portal/laporan" className="btn primary">Lapor kerusakan</Link>
          <a className="btn" href="https://wa.me/620000000000" target="_blank" rel="noreferrer">Chat WhatsApp pengelola</a>
        </div>
      </section>
      <a href="/logout" className="btn" style={{ alignSelf: 'flex-start' }}>Keluar dari akun</a>
    </>
  );
}

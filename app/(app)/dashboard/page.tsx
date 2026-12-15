import Link from 'next/link';
import { agenda, approvals, invoices, invoiceTotal, properties, revenueFor, revenueTarget, rooms } from '@/lib/data';
import { juta, pct, rupiah } from '@/lib/format';
import { Badge } from '@/components/ui';
import { getRoleDef } from '@/lib/session';
import { canDo } from '@/lib/roles';
import PropertyFilter from '@/components/PropertyFilter';
import TicketSummary from '@/components/TicketSummary';

export const metadata = { title: 'Dashboard' };

export default function Dashboard({ searchParams }: { searchParams: { ditolak?: string; p?: string } }) {
  const def = getRoleDef();
  const sel = searchParams.p && def.scope.includes(searchParams.p) ? searchParams.p : 'all';
  const ids = sel === 'all' ? def.scope : [sel];
  const scopeName = sel === 'all' ? (def.scope.length > 1 ? `${def.scope.length} properti` : properties.find((p) => p.id === def.scope[0])?.name) : properties.find((p) => p.id === sel)?.name;
  const revenue = revenueFor(ids);
  const myRooms = rooms.filter((r) => ids.includes(r.propertyId));
  const myInv = invoices.filter((i) => ids.includes(i.propertyId));
  const occupied = myRooms.filter((r) => r.status === 'Occupied').length;
  const occ = (occupied / myRooms.length) * 100;
  const overdue = myInv.filter((i) => i.status === 'Overdue');
  const arrears = overdue.reduce((s, i) => s + invoiceTotal(i), 0);
  const pending = myInv.filter((i) => i.status === 'Pending' && canDo(def, 'payment.verify', i.propertyId));
  const myApprovals = approvals.filter((a) => ids.includes(a.propertyId));
  const byStatus = (s: string) => myRooms.filter((r) => r.status === s).length;
  const thisMonth = revenue[revenue.length - 1].v;
  const target = ids.reduce((s, id) => s + (revenueTarget[id] ?? 0), 0);
  const max = Math.max(...revenue.map((r) => r.v));
  const isStaff = def.id === 'staff';
  const myAgenda = agenda.filter((a) => ids.includes(a.propertyId));

  return (
    <>
      <div className="row between"><span className="small muted">Menampilkan: <b style={{ color: 'var(--ink)' }}>{scopeName}</b></span><PropertyFilter options={properties.filter((p) => def.scope.includes(p.id)).map((p) => ({ id: p.id, name: p.name }))} value={sel} /></div>
      {searchParams.ditolak && <div className="alert red" role="alert">Halaman {searchParams.ditolak} tidak tersedia untuk peran {def.label}.</div>}
      <section className="hero">
        <div style={{ flex: '1 1 360px' }}>
          <div className="small" style={{ letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--champ-soft)' }}>{isStaff ? `Tugas hari ini · ${scopeName}` : `Ringkasan hari ini · ${scopeName}`}</div>
          <h1 style={{ marginTop: 6 }}>Selamat pagi, {def.user.split(' ')[0]}</h1>
          <p style={{ color: '#e4d5be', lineHeight: 1.6, maxWidth: 560 }}>
            {isStaff
              ? `Ada ${myAgenda.length} agenda, ${pending.length} bukti bayar menunggu verifikasi, dan ${byStatus('Available')} kamar siap dipasarkan.`
              : `Okupansi ${pct(occ)} di ${scopeName}. ${myApprovals.length} permintaan menunggu persetujuan dan ${overdue.length} invoice overdue.`}
          </p>
        </div>
        {!isStaff && (
          <div className="row" style={{ gap: 18 }}>
            <div className="ring" role="img" aria-label={`Target pendapatan tercapai ${Math.round((thisMonth / target) * 100)} persen`} style={{ background: `conic-gradient(var(--champ) 0 ${(thisMonth / target) * 100}%, var(--walnut-line) 0)` }}>
              <div><b style={{ fontSize: 24, color: '#fff' }}>{Math.round((thisMonth / target) * 100)}%</b><span style={{ fontSize: 11, color: 'var(--champ-soft)' }}>dari target</span></div>
            </div>
            <div>
              <div className="small" style={{ color: 'var(--champ-soft)' }}>Pendapatan Desember</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: '#fff' }}>Rp {thisMonth.toLocaleString('id-ID')} jt</div>
              <div className="small" style={{ color: '#e4d5be' }}>Target Rp {target} jt</div>
            </div>
          </div>
        )}
      </section>

      <section className="grid g4 kpi-grid" aria-label="Ringkasan">
        <div className="card"><div className="kpi-label">Okupansi</div><div className="kpi-value">{pct(occ)}</div><div className="small muted">{occupied} dari {myRooms.length} kamar terisi</div></div>
        <div className="card"><div className="kpi-label">{isStaff ? 'Menunggu verifikasi' : 'Menunggu persetujuan'}</div><div className="kpi-value">{isStaff ? pending.length : myApprovals.length}</div><div className="small muted">{isStaff ? 'bukti transfer' : 'diskon, denda, harga, blacklist'}</div></div>
        <div className="card"><div className="kpi-label">Tunggakan</div><div className="kpi-value" style={{ color: 'var(--red)' }}>{isStaff ? overdue.length + ' invoice' : juta(arrears)}</div><div className="small muted">{isStaff ? 'perlu ditagih hari ini' : `${overdue.length} invoice overdue`}</div></div>
        <div className="card"><div className="kpi-label">Kamar per status</div><div className="small" style={{ marginTop: 8, lineHeight: 1.9 }}>Available <b>{byStatus('Available')}</b> · Reserved <b>{byStatus('Reserved')}</b><br />Maintenance <b>{byStatus('Maintenance')}</b> · Cleaning <b>{byStatus('Cleaning')}</b></div></div>
      </section>

      <section className="grid g3" style={{ alignItems: 'start' }}>
        {isStaff ? (
          <div className="card span2 stack">
            <h2>Daftar kerja</h2>
            {myAgenda.map((a) => (
              <Link key={a.t + a.what} href={a.href} className="row between" style={{ textDecoration: 'none', color: 'var(--ink)', borderBottom: '1px solid var(--row)', paddingBottom: 10 }}>
                <span className="row"><b style={{ color: 'var(--wood)', width: 52 }}>{a.t}</b><span>{a.what}<span className="small muted" style={{ display: 'block' }}>{a.where}</span></span></span>
                <span className="btn sm">Kerjakan</span>
              </Link>
            ))}
            {pending.map((i) => (
              <Link key={i.no} href="/tagihan" className="row between" style={{ textDecoration: 'none', color: 'var(--ink)', borderBottom: '1px solid var(--row)', paddingBottom: 10 }}>
                <span>Verifikasi bukti transfer · {i.tenant}<span className="small muted" style={{ display: 'block' }}>{i.no} · {rupiah(invoiceTotal(i))}</span></span>
                <span className="btn sm">Verifikasi</span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="card span2 stack">
            <div className="row between"><h2>Pendapatan 6 bulan terakhir</h2><span className="small muted">Rp juta</span></div>
            <div className="bars" role="img" aria-label="Pendapatan naik dari Juli sampai Desember">
              {revenue.map((r, i) => (
                <div className="col" key={r.m}>
                  <span className="small" style={{ fontWeight: 600 }}>{r.v.toLocaleString('id-ID')}</span>
                  <div className="bar" style={{ height: `${(r.v / max) * 150}px`, background: i === revenue.length - 1 ? 'var(--wood)' : 'var(--champ)' }} />
                </div>
              ))}
            </div>
            <div className="row" style={{ gap: 18, padding: '0 8px', flexWrap: 'nowrap' }}>{revenue.map((r) => <span key={r.m} className="small muted" style={{ flex: 1, textAlign: 'center' }}>{r.m}</span>)}</div>
          </div>
        )}
        <div className="card stack">
          {isStaff ? (
            <>
              <h2>Kamar perlu perhatian</h2>
              {myRooms.filter((r) => r.status !== 'Occupied').map((r) => (
                <Link key={r.no} href="/kamar" className="row between small" style={{ textDecoration: 'none', color: 'var(--ink)' }}><span>Kamar {r.no} · lantai {r.floor}</span><Badge s={r.status} /></Link>
              ))}
            </>
          ) : (
            <>
              <div className="row between"><h2>Menunggu persetujuan</h2><Link href="/persetujuan" className="small">Buka</Link></div>
              {myApprovals.length === 0 && <p className="small muted" style={{ margin: 0 }}>Tidak ada permintaan.</p>}
              {myApprovals.map((a) => (
                <Link key={a.id} href="/persetujuan" style={{ textDecoration: 'none', color: 'var(--ink)', borderBottom: '1px solid var(--row)', paddingBottom: 8 }}>
                  <b className="small">{a.type}{a.amount ? ` · ${rupiah(a.amount)}` : ''}</b><span className="small muted" style={{ display: 'block' }}>{a.subject}</span>
                </Link>
              ))}
              <h2 style={{ marginTop: 8 }}>Okupansi per properti</h2>
              {properties.filter((p) => ids.includes(p.id)).map((p) => {
                const rs = rooms.filter((r) => r.propertyId === p.id);
                const o = rs.filter((r) => r.status === 'Occupied').length;
                return (
                  <div key={p.id}>
                    <div className="row between small"><span>{p.name}</span><b>{o}/{rs.length}</b></div>
                    <div style={{ height: 10, background: 'var(--line)', borderRadius: 5, marginTop: 6 }}><div style={{ width: `${(o / rs.length) * 100}%`, height: 10, background: 'var(--wood)', borderRadius: 5 }} /></div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </section>

      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card span2">
        <div className="row between" style={{ marginBottom: 6 }}><h2>Tunggakan</h2><Link href="/tagihan" className="small">Lihat semua tagihan</Link></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Tenant</th><th>Kamar</th><th>Jatuh tempo</th><th>Jumlah</th><th>Status</th></tr></thead>
            <tbody>
              {overdue.length === 0 && <tr><td colSpan={5} className="muted">Tidak ada tunggakan.</td></tr>}
              {overdue.map((i) => <tr key={i.no}><td style={{ fontWeight: 600 }}>{i.tenant}</td><td>{i.room}</td><td>{i.due}</td><td style={{ fontWeight: 600 }}>{rupiah(invoiceTotal(i))}</td><td><Badge s={i.status} /></td></tr>)}
            </tbody>
          </table>
        </div>
      </div>
        <TicketSummary scope={ids} />
      </section>
    </>
  );
}

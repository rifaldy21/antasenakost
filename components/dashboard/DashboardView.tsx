'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { INVOICE_BADGE } from '@/lib/api/billing';
import { useProperties } from '@/lib/api/property';
import { useAgenda, useDashboard, type Dashboard } from '@/lib/api/report';
import { dmy } from '@/lib/api/tenant';
import { juta, pct, rupiah } from '@/lib/format';
import { Badge } from '@/components/ui';
import { ErrorState, Loading } from '@/components/states';
import PropertyFilter from '@/components/PropertyFilter';
import TicketSummary from '@/components/TicketSummary';
import TicketKpi from '@/components/TicketKpi';
import { useRole } from '@/components/RoleProvider';

const short = (name: string) => name.replace('Kost Living ', '');
const greeting = () => {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
  return h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 19 ? 'Selamat sore' : 'Selamat malam';
};
const STATUS_BADGE = { CLEANING: 'Cleaning', MAINTENANCE: 'Maintenance' } as const;

/**
 * Grafik pendapatan 6 bulan (satu seri, satu warna): batang tipis berujung bulat dari garis dasar,
 * bulan berjalan lebih gelap, nilai muncul saat diarahkan/difokuskan; angka lengkap ada di Laporan.
 */
function RevenueBars({ months }: { months: NonNullable<Dashboard['revenue']>['months'] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...months.map((m) => m.total));
  const last = months.length - 1;
  const shown = hover ?? last;
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="small" aria-live="polite" style={{ minHeight: 20 }}>
        <b>{months[shown].label}</b> · {rupiah(months[shown].total)}
      </div>
      <div className="bars" role="list" aria-label="Pendapatan per bulan" style={{ gap: 2, padding: 0, height: 170 }} onMouseLeave={() => setHover(null)}>
        {months.map((m, i) => (
          <div
            key={m.month}
            role="listitem"
            className="col"
            tabIndex={0}
            aria-label={`${m.label}: ${rupiah(m.total)}`}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
            style={{ height: '100%', justifyContent: 'flex-end', cursor: 'default', outline: 'none' }}
          >
            <div
              className="bar"
              style={{
                height: `${Math.max(m.total > 0 ? 2 : 0, (m.total / max) * 150)}px`,
                maxWidth: 36,
                borderRadius: '4px 4px 0 0',
                background: i === last ? 'var(--wood)' : 'var(--champ)',
                opacity: hover === null || hover === i ? 1 : 0.55,
                transition: 'opacity .15s',
              }}
            />
          </div>
        ))}
      </div>
      <div className="row" style={{ gap: 2, flexWrap: 'nowrap' }}>
        {months.map((m, i) => (
          <span key={m.month} className="small muted" style={{ flex: 1, textAlign: 'center', fontWeight: i === shown ? 600 : undefined }}>{m.label}</span>
        ))}
      </div>
    </div>
  );
}

function Ring({ value, label }: { value: number; label: string }) {
  const p = Math.min(100, Math.max(0, value));
  return (
    <div className="ring" role="img" aria-label={label} style={{ background: `conic-gradient(var(--champ) 0 ${p}%, var(--walnut-line) 0)` }}>
      <div>
        <b style={{ fontSize: 24, color: '#fff' }}>{Math.round(value)}%</b>
        <span style={{ fontSize: 11, color: 'var(--champ-soft)' }}>dari target</span>
      </div>
    </div>
  );
}

function ArrearsTable({ arrears: a, multi }: { arrears: NonNullable<Dashboard['arrears']>; multi: boolean }) {
  return (
    <div className="card span2">
      <div className="row between" style={{ marginBottom: 6 }}>
        <h2>Tunggakan</h2>
        <Link href="/laporan?r=aging" className="small">Laporan aging</Link>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Tenant</th><th>Kamar</th><th>Jatuh tempo</th><th>Terlambat</th><th>Jumlah</th><th>Status</th></tr></thead>
          <tbody>
            {a.items.length === 0 && <tr><td colSpan={6} className="muted">Tidak ada tunggakan.</td></tr>}
            {a.items.map((i) => (
              <tr key={i.id}>
                <td style={{ fontWeight: 600 }}><Link href={`/tagihan?i=${i.id}`} style={{ color: 'inherit' }}>{i.tenant.fullName}</Link></td>
                <td>{i.room.number}{multi ? <span className="small muted"> · {short(i.property.name)}</span> : null}</td>
                <td>{dmy(i.dueDate)}</td>
                <td style={{ color: 'var(--red)' }}>{i.daysLate} hari</td>
                <td style={{ fontWeight: 600 }}>{rupiah(i.total)}</td>
                <td><Badge s={INVOICE_BADGE[i.status]} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {a.overdueCount > a.items.length && <p className="small muted" style={{ margin: '8px 0 0' }}>Menampilkan {a.items.length} terlama dari {a.overdueCount} invoice terlambat.</p>}
    </div>
  );
}

export default function DashboardView({ denied }: { denied?: string }) {
  const { def, can } = useRole();
  const params = useSearchParams();
  const props = useProperties();
  // Bagian dashboard mengikuti izin: teknisi (keluhan saja) tidak melihat kamar, tagihan, atau tenant.
  const monitor = def.id === 'superadmin' || def.id === 'owner';
  const seeTickets = monitor || can('ticket.handle');
  const seeWork = can('checkin') || can('payment.verify') || can('booking.create') || can('approve');
  const code = params.get('p') ?? 'all';
  const sel = code !== 'all' && def.scope.includes(code) ? code : 'all';
  const propertyId = sel === 'all' ? undefined : props.data?.find((p) => p.code === sel)?.id;
  const ready = sel === 'all' || !!propertyId;
  const isStaff = def.id === 'staff';
  const dash = useDashboard(propertyId, ready);
  const agenda = useAgenda(propertyId, ready && isStaff);
  const options = (props.data ?? []).filter((p) => def.scope.includes(p.code)).map((p) => ({ id: p.code, name: p.name }));

  const head = (
    <>
      <div className="row between">
        <span className="small muted">Menampilkan: <b style={{ color: 'var(--ink)' }}>{dash.data ? (dash.data.properties.length > 1 ? `${dash.data.properties.length} properti` : dash.data.properties[0]?.name ?? '—') : '…'}</b></span>
        {options.length > 0 && <PropertyFilter options={options} value={sel} />}
      </div>
      {denied && <div className="alert red" role="alert">Halaman {denied} tidak tersedia untuk peran {def.label}.</div>}
    </>
  );
  if (dash.isPending || (isStaff && agenda.isPending)) return <>{head}<Loading rows={5} /></>;
  if (dash.error) return <>{head}<ErrorState error={dash.error} onRetry={() => void dash.refetch()} /></>;
  if (isStaff && agenda.error) return <>{head}<ErrorState error={agenda.error} onRetry={() => void agenda.refetch()} /></>;
  const d = dash.data;
  const a = agenda.data;
  const occ = d.occupancy;
  const arrears = d.arrears;
  const scopeName = d.properties.length > 1 ? `${d.properties.length} properti` : d.properties[0]?.name ?? '—';

  return (
    <>
      {head}
      <section className="hero">
        <div style={{ flex: '1 1 360px' }}>
          <div className="small" style={{ letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--champ-soft)' }}>{isStaff ? `Tugas hari ini · ${scopeName}` : `Ringkasan hari ini · ${scopeName}`}</div>
          <h1 style={{ marginTop: 6 }}>{greeting()}, {def.user.split(' ')[0]}</h1>
          <p style={{ color: '#e4d5be', lineHeight: 1.6, maxWidth: 560 }}>
            {isStaff && a && seeWork
              ? `Ada ${a.counts.inspections} check-in/out, ${a.counts.payments} bukti bayar menunggu verifikasi, ${a.counts.bookings} booking berjalan, dan ${a.counts.available} kamar siap dipasarkan.`
              : occ || arrears || d.approvals
                ? [occ && `Okupansi ${pct(occ.pct)} di ${scopeName}.`, d.approvals && `${d.approvals.count} permintaan menunggu persetujuan.`, arrears && `${arrears.overdueCount} invoice terlambat.`].filter(Boolean).join(' ')
                : seeTickets ? 'Pantau dan tangani keluhan penghuni yang ditugaskan kepada Anda.' : 'Gunakan menu untuk membuka pekerjaan Anda.'}
          </p>
        </div>
        {d.revenue && (
          <div className="row" style={{ gap: 18 }}>
            {d.revenue.targetPct !== null && <Ring value={d.revenue.targetPct} label={`Target pendapatan tercapai ${Math.round(d.revenue.targetPct)} persen`} />}
            <div>
              <div className="small" style={{ color: 'var(--champ-soft)' }}>Pendapatan {d.revenue.months.at(-1)?.label}</div>
              <div style={{ fontSize: 26, fontWeight: 700, color: '#fff' }}>{juta(d.revenue.thisMonth)}</div>
              <div className="small" style={{ color: '#e4d5be' }}>{d.revenue.target ? `Target ${juta(d.revenue.target)}` : 'Target belum diatur'}</div>
            </div>
          </div>
        )}
      </section>

      {(occ || arrears || d.approvals || d.pendingPayments !== null) && <section className="grid g4 kpi-grid" aria-label="Ringkasan">
        {occ && <div className="card"><div className="kpi-label">Okupansi</div><div className="kpi-value">{pct(occ.pct)}</div><div className="small muted">{occ.occupied} dari {occ.total} kamar terisi</div></div>}
        {isStaff || !d.approvals ? (
          d.pendingPayments !== null && <div className="card"><div className="kpi-label">Menunggu verifikasi</div><div className="kpi-value">{d.pendingPayments}</div><div className="small muted">bukti transfer</div></div>
        ) : (
          <Link href="/persetujuan" className="card" style={{ textDecoration: 'none', color: 'inherit' }}><div className="kpi-label">Menunggu persetujuan</div><div className="kpi-value">{d.approvals.count}</div><div className="small muted">diskon, denda, refund, harga, blacklist</div></Link>
        )}
        {arrears && <div className="card"><div className="kpi-label">Tunggakan</div><div className="kpi-value" style={{ color: 'var(--red)' }}>{isStaff ? `${arrears.overdueCount} invoice` : juta(arrears.overdueAmount)}</div><div className="small muted">{isStaff ? `${rupiah(arrears.overdueAmount)} perlu ditagih` : `${arrears.overdueCount} invoice lewat jatuh tempo`}</div></div>}
        {occ && <div className="card"><div className="kpi-label">Kamar per status</div><div className="small" style={{ marginTop: 8, lineHeight: 1.9 }}>Available <b>{occ.available}</b> · Reserved <b>{occ.reserved}</b><br />Maintenance <b>{occ.maintenance}</b> · Cleaning <b>{occ.cleaning}</b></div></div>}
      </section>}

      <section className="grid g3" style={{ alignItems: 'start' }}>
        {isStaff && a ? (seeWork &&
          <div className="card span2 stack">
            <h2>Daftar kerja</h2>
            {a.inspections.length + a.payments.length + a.bookings.length === 0 && <p className="small muted" style={{ margin: 0 }}>Tidak ada tugas yang menunggu. </p>}
            {a.inspections.map((s) => (
              <Link key={s.kind + s.contractId} href={`/checkin?c=${s.contractId}&k=${s.kind === 'CHECKIN' ? 'in' : 'out'}`} className="row between" style={{ textDecoration: 'none', color: 'var(--ink)', borderBottom: '1px solid var(--row)', paddingBottom: 10 }}>
                <span>{s.kind === 'CHECKIN' ? 'Check-in' : 'Check-out'} · {s.tenant.fullName}<span className="small muted" style={{ display: 'block' }}>Kamar {s.room.number} · {s.when === 'overdue' ? `terlewat (${dmy(s.date)})` : 'hari ini'}</span></span>
                <span className="btn sm">Kerjakan</span>
              </Link>
            ))}
            {a.payments.map((p) => (
              <Link key={p.id} href={`/tagihan?i=${p.invoice.id}`} className="row between" style={{ textDecoration: 'none', color: 'var(--ink)', borderBottom: '1px solid var(--row)', paddingBottom: 10 }}>
                <span>Verifikasi bukti transfer · {p.tenant}<span className="small muted" style={{ display: 'block' }}>{p.invoice.number} · Kamar {p.room} · {rupiah(p.amount)}</span></span>
                <span className="btn sm">Verifikasi</span>
              </Link>
            ))}
            {a.bookings.map((b) => (
              <Link key={b.id} href={`/booking?k=${b.id}`} className="row between" style={{ textDecoration: 'none', color: 'var(--ink)', borderBottom: '1px solid var(--row)', paddingBottom: 10 }}>
                <span>Lanjutkan booking · {b.tenant}<span className="small muted" style={{ display: 'block' }}>{b.number} · Kamar {b.room}{b.status === 'AWAITING_SIGNATURE' ? ' · menunggu tanda tangan' : b.status === 'PENDING_APPROVAL' ? ' · menunggu approval' : ''}</span></span>
                <span className="btn sm">Buka</span>
              </Link>
            ))}
          </div>
        ) : ((d.revenue || occ) &&
          <div className="card span2 stack">
            {d.revenue ? (
              <>
                <div className="row between"><h2>Pendapatan 6 bulan terakhir</h2><Link href="/laporan?r=revenue" className="small">Rincian per komponen</Link></div>
                <RevenueBars months={d.revenue.months} />
              </>
            ) : (
              <>
                <h2>Okupansi per properti</h2>
                <OccupancyBars d={d} />
              </>
            )}
          </div>
        )}
        {(isStaff && a ? !!occ : !!(d.approvals || (d.revenue && occ))) && <div className="card stack">
          {isStaff && a ? (
            <>
              <h2>Kamar perlu perhatian</h2>
              {a.rooms.length === 0 && <p className="small muted" style={{ margin: 0 }}>Semua kamar siap.</p>}
              {a.rooms.map((r) => (
                <Link key={r.id} href={`/kamar?p=${r.property.code}&r=${r.id}`} className="row between small" style={{ textDecoration: 'none', color: 'var(--ink)' }}>
                  <span>Kamar {r.number} · lantai {r.floor}</span>
                  <Badge s={STATUS_BADGE[r.status]} />
                </Link>
              ))}
              <p className="small muted" style={{ margin: 0 }}>{a.counts.available} kamar Available siap dipasarkan.</p>
            </>
          ) : (
            <>
              {d.approvals && (
                <>
                  <div className="row between"><h2>Menunggu persetujuan</h2><Link href="/persetujuan" className="small">Buka</Link></div>
                  {d.approvals.items.length === 0 && <p className="small muted" style={{ margin: 0 }}>Tidak ada permintaan.</p>}
                  {d.approvals.items.map((ap) => (
                    <Link key={ap.id} href="/persetujuan" style={{ textDecoration: 'none', color: 'var(--ink)', borderBottom: '1px solid var(--row)', paddingBottom: 8 }}>
                      <b className="small">{ap.typeLabel}{ap.amount ? ` · ${rupiah(ap.amount)}` : ''}</b>
                      <span className="small muted" style={{ display: 'block' }}>{ap.subjectLabel}</span>
                    </Link>
                  ))}
                </>
              )}
              {d.revenue && occ && (
                <>
                  <h2 style={{ marginTop: 8 }}>Okupansi per properti</h2>
                  <OccupancyBars d={d} />
                </>
              )}
            </>
          )}
        </div>}
      </section>

      <section className="grid g3" style={{ alignItems: 'start' }}>
        {arrears && <ArrearsTable arrears={arrears} multi={d.properties.length > 1} />}
        {seeTickets && <TicketSummary propertyId={propertyId} enabled={ready} />}
      </section>

      {seeTickets && <TicketKpi propertyId={propertyId} enabled={ready} compact />}
    </>
  );
}

function OccupancyBars({ d }: { d: Dashboard }) {
  return (
    <>
      {d.occupancyByProperty.map((p) => (
        <div key={p.property.id}>
          <div className="row between small"><span>{p.property.name}</span><b>{p.occupied}/{p.total} · {pct(p.pct)}</b></div>
          <div style={{ height: 8, background: 'var(--line)', borderRadius: 4, marginTop: 6 }} role="img" aria-label={`${p.property.name}: okupansi ${pct(p.pct)}`}>
            <div style={{ width: `${p.pct}%`, height: 8, background: 'var(--wood)', borderRadius: 4 }} />
          </div>
        </div>
      ))}
    </>
  );
}

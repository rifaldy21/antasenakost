'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { downloadFile, errorMessage } from '@/lib/api/client';
import { INVOICE_BADGE } from '@/lib/api/billing';
import { useProperties } from '@/lib/api/property';
import {
  REVENUE_COLUMNS,
  useAgingReport,
  useOccupancyReport,
  useRevenueReport,
  type ReportKind,
} from '@/lib/api/report';
import { dmy, todayWib } from '@/lib/api/tenant';
import { pct, rupiah } from '@/lib/format';
import { Badge, PageHead } from '@/components/ui';
import { EmptyState, ErrorState, Loading } from '@/components/states';
import PropertyFilter from '@/components/PropertyFilter';
import { useRole } from '@/components/RoleProvider';
import { inScope } from '@/lib/roles';

const KINDS: { id: ReportKind; label: string; sub: string }[] = [
  { id: 'revenue', label: 'Pendapatan', sub: 'per komponen per bulan' },
  { id: 'occupancy', label: 'Okupansi', sub: 'historis per bulan & per properti' },
  { id: 'aging', label: 'Tunggakan', sub: 'umur 1–7, 8–30, 31–60, > 60 hari' },
];
const addMonth = (m: string, n: number) => {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const PRESETS = [
  { label: '3 bulan', n: 3 },
  { label: '6 bulan', n: 6 },
  { label: '12 bulan', n: 12 },
];

function TableWrap({ children }: { children: React.ReactNode }) {
  return <div className="table-wrap">{children}</div>;
}

function RevenueView({ q, enabled }: { q: { property?: string; from: string; to: string }; enabled: boolean }) {
  const r = useRevenueReport(q, enabled);
  if (r.isPending) return <Loading />;
  if (r.error) return <ErrorState error={r.error} onRetry={() => void r.refetch()} />;
  const d = r.data;
  return (
    <div className="stack">
      <TableWrap>
        <table>
          <thead><tr><th>Bulan</th>{REVENUE_COLUMNS.map((c) => <th key={c.key} style={{ textAlign: 'right' }}>{c.label}</th>)}<th style={{ textAlign: 'right' }}>Total</th></tr></thead>
          <tbody>
            {d.months.map((m) => (
              <tr key={m.month}>
                <td>{m.label}</td>
                {REVENUE_COLUMNS.map((c) => <td key={c.key} style={{ textAlign: 'right' }}>{rupiah(m[c.key])}</td>)}
                <td style={{ textAlign: 'right', fontWeight: 700 }}>{rupiah(m.total)}</td>
              </tr>
            ))}
            <tr>
              <td style={{ fontWeight: 700 }}>Total</td>
              {REVENUE_COLUMNS.map((c) => <td key={c.key} style={{ textAlign: 'right', fontWeight: 700 }}>{rupiah(d.total[c.key])}</td>)}
              <td style={{ textAlign: 'right', fontWeight: 700 }}>{rupiah(d.total.total)}</td>
            </tr>
          </tbody>
        </table>
      </TableWrap>
      {d.byProperty.length > 1 && (
        <>
          <h3 style={{ margin: 0, fontSize: 15 }}>Per properti</h3>
          <TableWrap>
            <table>
              <thead><tr><th>Properti</th>{REVENUE_COLUMNS.map((c) => <th key={c.key} style={{ textAlign: 'right' }}>{c.label}</th>)}<th style={{ textAlign: 'right' }}>Total</th></tr></thead>
              <tbody>
                {d.byProperty.map((p) => (
                  <tr key={p.property.id}>
                    <td style={{ fontWeight: 600 }}>{p.property.name}</td>
                    {REVENUE_COLUMNS.map((c) => <td key={c.key} style={{ textAlign: 'right' }}>{rupiah(p[c.key])}</td>)}
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{rupiah(p.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </>
      )}
      <p className="small muted" style={{ margin: 0 }}>Pendapatan diakui saat invoice lunas. Deposit tidak dihitung (titipan); booking fee diakui saat dibayar; potongan kerusakan dari deposit masuk Lain-lain.</p>
    </div>
  );
}

function OccupancyView({ q, enabled }: { q: { property?: string; from: string; to: string }; enabled: boolean }) {
  const r = useOccupancyReport(q, enabled);
  if (r.isPending) return <Loading />;
  if (r.error) return <ErrorState error={r.error} onRetry={() => void r.refetch()} />;
  const d = r.data;
  const cols = ['occupied', 'reserved', 'available', 'maintenance', 'cleaning'] as const;
  const head = ['Occupied', 'Reserved', 'Available', 'Maintenance', 'Cleaning'];
  return (
    <div className="stack">
      <TableWrap>
        <table>
          <thead><tr><th>Bulan</th><th>Kamar</th>{head.map((h) => <th key={h}>{h}</th>)}<th>Okupansi</th></tr></thead>
          <tbody>
            {d.months.map((m) => (
              <tr key={m.month}>
                <td>{m.label}{m.source === 'live' && <span className="small muted"> · saat ini</span>}</td>
                {m.source ? (
                  <>
                    <td>{m.total}</td>
                    {cols.map((c) => <td key={c}>{m[c]}</td>)}
                    <td style={{ fontWeight: 700 }}>{pct(m.pct ?? 0)}</td>
                  </>
                ) : (
                  <td colSpan={7} className="muted small">Tidak ada data (snapshot harian dimulai sejak sistem dipakai)</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      <h3 style={{ margin: 0, fontSize: 15 }}>Per properti · {dmy(d.date)}</h3>
      <TableWrap>
        <table>
          <thead><tr><th>Properti</th><th>Kamar</th>{head.map((h) => <th key={h}>{h}</th>)}<th>Okupansi</th></tr></thead>
          <tbody>
            {d.byProperty.map((p) => (
              <tr key={p.property.id}>
                <td style={{ fontWeight: 600 }}>{p.property.name}</td>
                <td>{p.total}</td>
                {cols.map((c) => <td key={c}>{p[c]}</td>)}
                <td style={{ fontWeight: 700 }}>{pct(p.pct)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      <p className="small muted" style={{ margin: 0 }}>Okupansi = kamar Occupied dibagi semua kamar. Bulan lalu memakai posisi akhir bulan dari snapshot harian 23.55 WIB.</p>
    </div>
  );
}

function AgingView({ property, enabled }: { property?: string; enabled: boolean }) {
  const r = useAgingReport({ property }, enabled);
  if (r.isPending) return <Loading />;
  if (r.error) return <ErrorState error={r.error} onRetry={() => void r.refetch()} />;
  const d = r.data;
  return (
    <div className="stack">
      <div className="grid g4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
        {d.buckets.map((b) => (
          <div key={b.bucket} className="card" style={{ padding: 12 }}>
            <div className="kpi-label">{b.label}</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: b.bucket === 'current' ? undefined : 'var(--red)' }}>{rupiah(b.amount)}</div>
            <div className="small muted">{b.count} invoice</div>
          </div>
        ))}
      </div>
      {d.items.length === 0 ? (
        <EmptyState title="Tidak ada invoice terbuka." />
      ) : (
        <TableWrap>
          <table>
            <thead><tr><th>Invoice</th><th>Tenant</th><th>Kamar</th><th>Jatuh tempo</th><th>Terlambat</th><th>Total</th><th>Status</th></tr></thead>
            <tbody>
              {d.items.map((i) => (
                <tr key={i.id}>
                  <td className="small"><Link href={`/tagihan?i=${i.id}`}>{i.number}</Link></td>
                  <td style={{ fontWeight: 600 }}>{i.tenant.fullName}</td>
                  <td>{i.room.number}{d.properties.length > 1 ? <span className="small muted"> · {i.property.code}</span> : null}</td>
                  <td>{dmy(i.dueDate)}</td>
                  <td style={{ color: i.daysLate ? 'var(--red)' : undefined }}>{i.daysLate ? `${i.daysLate} hari` : '—'}</td>
                  <td style={{ fontWeight: 600 }}>{rupiah(i.total)}</td>
                  <td><Badge s={INVOICE_BADGE[i.status]} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
      <p className="small muted" style={{ margin: 0 }}>Per {dmy(d.date)} · {d.total.count} invoice terbuka senilai {rupiah(d.total.amount)}, {d.total.overdueCount} lewat jatuh tempo ({rupiah(d.total.overdueAmount)}).</p>
    </div>
  );
}

/** Nama file unduhan, sama dengan nama yang diberikan server. */
const FILE_BASE: Record<ReportKind, string> = { revenue: 'laporan-pendapatan', occupancy: 'laporan-okupansi', aging: 'laporan-tunggakan' };

export default function Laporan() {
  const { def, can } = useRole();
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const props = useProperties();
  const code = params.get('p') ?? 'all';
  const sel = code !== 'all' && inScope(def, code) ? code : 'all';
  const propertyId = sel === 'all' ? undefined : props.data?.find((p) => p.code === sel)?.id;
  const ready = sel === 'all' || !!propertyId;
  const kinds = KINDS.filter((k) => k.id !== 'revenue' || can('report.revenue'));
  const wanted = params.get('r') as ReportKind | null;
  const kind = kinds.find((k) => k.id === wanted)?.id ?? kinds[0].id;
  const thisMonth = todayWib().slice(0, 7);
  const [to, setTo] = useState(thisMonth);
  const [from, setFrom] = useState(addMonth(thisMonth, -5));
  const [error, setError] = useState('');
  useEffect(() => setError(''), [kind]);

  const setKind = (k: ReportKind) => {
    const next = new URLSearchParams(params.toString());
    next.set('r', k);
    router.replace(`${path}?${next.toString()}`, { scroll: false });
  };
  const q = { property: propertyId, from, to };
  const dl = useMutation({
    mutationFn: (format: 'xlsx' | 'pdf') =>
      downloadFile(`/reports/${kind}/export`, `${FILE_BASE[kind]}${kind === 'aging' ? '' : `-${from}_${to}`}${sel !== 'all' ? `-${sel}` : ''}.${format}`, { format, property: propertyId, ...(kind === 'aging' ? {} : { from, to }) }),
    onSuccess: () => setError(''),
    onError: (e) => setError(errorMessage(e)),
  });
  const options = (props.data ?? []).filter((p) => inScope(def, p.code)).map((p) => ({ id: p.code, name: p.name }));

  return (
    <>
      <PageHead title={can('report.revenue') ? 'Laporan' : 'Laporan operasional'} sub={can('report.revenue') ? 'Pilih laporan dan periode, lalu ekspor ke Excel (.xlsx) atau PDF berkop' : 'Okupansi dan tunggakan properti Anda. Laporan pendapatan hanya untuk Owner dan Super Admin.'}>
        {options.length > 0 && <PropertyFilter options={options} value={sel} />}
        <button className="btn" disabled={dl.isPending} onClick={() => dl.mutate('pdf')}>{dl.isPending && dl.variables === 'pdf' ? 'Membuat PDF…' : 'Cetak / PDF'}</button>
        <button className="btn primary" disabled={dl.isPending} onClick={() => dl.mutate('xlsx')}>{dl.isPending && dl.variables === 'xlsx' ? 'Mengekspor…' : 'Ekspor Excel'}</button>
      </PageHead>
      {error && <div className="alert red small" role="alert">{error}</div>}
      <div className="grid g3">
        {kinds.map((k) => (
          <button key={k.id} className="card" aria-pressed={kind === k.id} onClick={() => setKind(k.id)} style={{ textAlign: 'left', cursor: 'pointer', borderColor: kind === k.id ? 'var(--wood)' : undefined, borderWidth: kind === k.id ? 2 : 1, background: kind === k.id ? 'var(--cream-2)' : '#fff' }}>
            <b>{k.label}</b><div className="small muted">{k.sub}</div>
          </button>
        ))}
      </div>
      <section className="card stack">
        <div className="row between" style={{ flexWrap: 'wrap', gap: 12 }}>
          <h2 style={{ margin: 0 }}>{KINDS.find((k) => k.id === kind)!.label}</h2>
          {kind !== 'aging' && (
            <div className="row small" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
              {PRESETS.map((p) => (
                <button key={p.n} className="btn sm" aria-pressed={to === thisMonth && from === addMonth(thisMonth, -(p.n - 1))} onClick={() => { setTo(thisMonth); setFrom(addMonth(thisMonth, -(p.n - 1))); }}>{p.label}</button>
              ))}
              <label className="field" style={{ margin: 0 }}>Dari<input type="month" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
              <label className="field" style={{ margin: 0 }}>Sampai<input type="month" value={to} min={from} max={thisMonth} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
            </div>
          )}
        </div>
        {kind === 'revenue' && <RevenueView q={q} enabled={ready} />}
        {kind === 'occupancy' && <OccupancyView q={q} enabled={ready} />}
        {kind === 'aging' && <AgingView property={propertyId} enabled={ready} />}
      </section>
    </>
  );
}

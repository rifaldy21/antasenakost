'use client';
import { useState } from 'react';
import { invoices, invoiceTotal, propName, properties, revenueReport, rooms } from '@/lib/data';
import { rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { useRole } from '@/components/RoleProvider';
import { saveBlob, tableXlsx, type ReportTable } from '@/lib/report-xlsx';

type Kind = 'pendapatan' | 'okupansi' | 'aging';
const kinds: { id: Kind; label: string; sub: string }[] = [
  { id: 'pendapatan', label: 'Pendapatan', sub: 'per komponen' },
  { id: 'okupansi', label: 'Okupansi', sub: 'per properti' },
  { id: 'aging', label: 'Tunggakan', sub: 'aging & status' },
];

const JT = 1_000_000;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const printedAt = () => new Date().toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' }) + ' WIB';

export default function Laporan() {
  const { def, can } = useRole();
  const myKinds = kinds.filter((k) => k.id !== 'pendapatan' || can('report.revenue'));
  const [kind, setKind] = useState<Kind>(myKinds[0].id);
  const rev = revenueReport.map((r) => ({ ...r, total: +(r.rent + r.electricity + r.water + r.lateFee + r.other).toFixed(1) }));
  const occ = properties.filter((p) => def.scope.includes(p.id)).map((p) => { const rs = rooms.filter((r) => r.propertyId === p.id); const o = rs.filter((r) => r.status === 'Occupied').length; return { name: p.name, total: rs.length, o, pct: Math.round((o / rs.length) * 1000) / 10 }; });
  const aging = invoices.filter((i) => def.scope.includes(i.propertyId) && (i.status === 'Overdue' || i.status === 'Unpaid'));

  const [busy, setBusy] = useState(false);
  const scopeLine = `Properti: ${properties.filter((p) => def.scope.includes(p.id)).map((p) => p.name).join(', ')}`;
  const table = (): ReportTable => {
    if (kind === 'pendapatan') {
      const rows = rev.map((r) => [r.month, r.rent * JT, r.electricity * JT, r.water * JT, r.lateFee * JT, r.other * JT, r.total * JT]);
      return { title: 'Laporan Pendapatan', fileBase: 'laporan-pendapatan-2026-10_2026-12', meta: [scopeLine, 'Periode: Oktober – Desember 2026'], head: ['Bulan', 'Sewa', 'Listrik', 'Air', 'Denda', 'Lain-lain', 'Total'], money: [1, 2, 3, 4, 5, 6], rows, footer: ['Total', ...[1, 2, 3, 4, 5, 6].map((i) => sum(rows.map((r) => r[i] as number)))] };
    }
    if (kind === 'okupansi') {
      const total = sum(occ.map((o) => o.total)), filled = sum(occ.map((o) => o.o));
      return { title: 'Laporan Okupansi', fileBase: 'laporan-okupansi-2026-12', meta: [scopeLine, 'Posisi: saat ini'], head: ['Properti', 'Kamar', 'Terisi', 'Kosong', 'Okupansi %'], money: [], rows: occ.map((o) => [o.name, o.total, o.o, o.total - o.o, o.pct]), footer: ['Total', total, filled, total - filled, Math.round((filled / total) * 1000) / 10] };
    }
    return { title: 'Laporan Tunggakan', fileBase: 'laporan-tunggakan-2026-12', meta: [scopeLine, 'Invoice Unpaid & Overdue'], head: ['Invoice', 'Tenant', 'Kamar', 'Properti', 'Jatuh tempo', 'Denda', 'Total', 'Status'], money: [5, 6], rows: aging.map((i) => [i.no, i.tenant, i.room, propName(i.propertyId), i.due, i.lateFee, invoiceTotal(i), i.status]), footer: ['Total', `${aging.length} invoice`, null, null, null, sum(aging.map((i) => i.lateFee)), sum(aging.map(invoiceTotal)), null] };
  };
  const exportXlsx = async () => {
    setBusy(true);
    try {
      const t = table();
      saveBlob(await tableXlsx(t, printedAt()), `${t.fileBase}.xlsx`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead title={can('report.revenue') ? 'Laporan' : 'Laporan operasional'} sub={can('report.revenue') ? 'Pilih laporan, lalu ekspor ke Excel (.xlsx berformat) atau cetak ke PDF' : 'Okupansi dan tunggakan properti Anda. Laporan pendapatan hanya untuk Owner dan Super Admin.'}>
        <button className="btn" onClick={() => window.print()}>Cetak / PDF</button>
        <button className="btn primary" onClick={exportXlsx} disabled={busy}>{busy ? 'Menyiapkan…' : 'Ekspor Excel (.xlsx)'}</button>
      </PageHead>
      <div className="grid g3">
        {myKinds.map((k) => (
          <button key={k.id} className="card" aria-pressed={kind === k.id} onClick={() => setKind(k.id)} style={{ textAlign: 'left', cursor: 'pointer', borderColor: kind === k.id ? 'var(--wood)' : undefined, borderWidth: kind === k.id ? 2 : 1, background: kind === k.id ? 'var(--cream-2)' : '#fff' }}>
            <b>{k.label}</b><div className="small muted">{k.sub}</div>
          </button>
        ))}
      </div>
      <section className="card">
        {kind === 'pendapatan' && (<>
          <h2 style={{ marginBottom: 8 }}>Pendapatan Okt – Des 2026 (Rp juta)</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Bulan</th><th>Sewa</th><th>Listrik</th><th>Air</th><th>Denda</th><th>Lain</th><th>Total</th></tr></thead>
            <tbody>{rev.map((r) => <tr key={r.month}><td>{r.month}</td><td>{r.rent}</td><td>{r.electricity}</td><td>{r.water}</td><td>{r.lateFee}</td><td>{r.other}</td><td style={{ fontWeight: 700 }}>{r.total}</td></tr>)}</tbody>
          </table></div>
        </>)}
        {kind === 'okupansi' && (<>
          <h2 style={{ marginBottom: 8 }}>Okupansi per properti (saat ini)</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Properti</th><th>Kamar</th><th>Terisi</th><th>Okupansi</th></tr></thead>
            <tbody>{occ.map((o) => <tr key={o.name}><td style={{ fontWeight: 600 }}>{o.name}</td><td>{o.total}</td><td>{o.o}</td><td>{o.pct}%</td></tr>)}</tbody>
          </table></div>
        </>)}
        {kind === 'aging' && (<>
          <h2 style={{ marginBottom: 8 }}>Tunggakan & invoice belum dibayar</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Invoice</th><th>Tenant</th><th>Kamar</th><th>Jatuh tempo</th><th>Total</th><th>Status</th></tr></thead>
            <tbody>{aging.map((i) => <tr key={i.no}><td className="small">{i.no}</td><td style={{ fontWeight: 600 }}>{i.tenant}</td><td>{i.room}</td><td>{i.due}</td><td>{rupiah(invoiceTotal(i))}</td><td>{i.status}</td></tr>)}</tbody>
          </table></div>
        </>)}
      </section>
    </>
  );
}

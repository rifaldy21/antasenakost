'use client';
import { useState } from 'react';
import { invoices, invoiceTotal, properties, revenueReport, rooms } from '@/lib/data';
import { rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { useRole } from '@/components/RoleProvider';

type Kind = 'pendapatan' | 'okupansi' | 'aging';
const kinds: { id: Kind; label: string; sub: string }[] = [
  { id: 'pendapatan', label: 'Pendapatan', sub: 'per komponen' },
  { id: 'okupansi', label: 'Okupansi', sub: 'per properti' },
  { id: 'aging', label: 'Tunggakan', sub: 'aging & status' },
];

function download(name: string, rows: (string | number)[][]) {
  const csv = '﻿' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}

export default function Laporan() {
  const { def, can } = useRole();
  const myKinds = kinds.filter((k) => k.id !== 'pendapatan' || can('report.revenue'));
  const [kind, setKind] = useState<Kind>(myKinds[0].id);
  const rev = revenueReport.map((r) => ({ ...r, total: +(r.rent + r.electricity + r.water + r.lateFee + r.other).toFixed(1) }));
  const occ = properties.filter((p) => def.scope.includes(p.id)).map((p) => { const rs = rooms.filter((r) => r.propertyId === p.id); const o = rs.filter((r) => r.status === 'Occupied').length; return { name: p.name, total: rs.length, o, pct: Math.round((o / rs.length) * 1000) / 10 }; });
  const aging = invoices.filter((i) => def.scope.includes(i.propertyId) && (i.status === 'Overdue' || i.status === 'Unpaid'));

  const exportCsv = () => {
    if (kind === 'pendapatan') download('laporan-pendapatan.csv', [['Bulan', 'Sewa (jt)', 'Listrik (jt)', 'Air (jt)', 'Denda (jt)', 'Lain (jt)', 'Total (jt)'], ...rev.map((r) => [r.month, r.rent, r.electricity, r.water, r.lateFee, r.other, r.total])]);
    if (kind === 'okupansi') download('laporan-okupansi.csv', [['Properti', 'Kamar', 'Terisi', 'Okupansi (%)'], ...occ.map((o) => [o.name, o.total, o.o, o.pct])]);
    if (kind === 'aging') download('laporan-tunggakan.csv', [['Invoice', 'Tenant', 'Kamar', 'Jatuh tempo', 'Total', 'Status'], ...aging.map((i) => [i.no, i.tenant, i.room, i.due, invoiceTotal(i), i.status])]);
  };

  return (
    <>
      <PageHead title={can('report.revenue') ? 'Laporan' : 'Laporan operasional'} sub={can('report.revenue') ? 'Pilih laporan, lalu ekspor ke Excel (CSV) atau cetak ke PDF' : 'Okupansi dan tunggakan properti Anda. Laporan pendapatan hanya untuk Owner dan Super Admin.'}>
        <button className="btn" onClick={() => window.print()}>Cetak / PDF</button>
        <button className="btn primary" onClick={exportCsv}>Ekspor Excel</button>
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

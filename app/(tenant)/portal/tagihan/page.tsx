'use client';
import { useState } from 'react';
import { invoices, invoiceTotal, type Invoice } from '@/lib/data';
import { rupiah } from '@/lib/format';
import { Badge, PageHead } from '@/components/ui';

const upcoming: Invoice = { no: 'INV-BGR-2701-101', tenant: 'John', room: '101', propertyId: 'BGR', due: '01-01-2027', rent: 1_500_000, electricity: 115_000, water: 30_000, lateFee: 0, discount: 0, method: '—', status: 'Unpaid' };

export default function TagihanSaya() {
  const [list, setList] = useState<Invoice[]>(() => [upcoming, ...invoices.filter((i) => i.tenant === 'John' && i.propertyId === 'BGR')]);
  const [sel, setSel] = useState(upcoming.no);
  const [file, setFile] = useState('');
  const inv = list.find((i) => i.no === sel) ?? list[0];
  const send = () => { if (!file) return; setList((l) => l.map((i) => (i.no === inv.no ? { ...i, status: 'Pending', method: 'Transfer' } : i))); setFile(''); };
  return (
    <>
      <PageHead title="Tagihan saya" sub="Kamar 101 · Kost Living Bogor" />
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card span2 table-wrap">
          <table>
            <thead><tr><th>Invoice</th><th>Jatuh tempo</th><th>Jumlah</th><th>Status</th></tr></thead>
            <tbody>
              {list.map((i) => (
                <tr key={i.no} className={'click' + (i.no === sel ? ' sel' : '')} onClick={() => setSel(i.no)}>
                  <td style={{ fontWeight: 600 }}>{i.no}</td><td>{i.due}</td><td>{rupiah(invoiceTotal(i))}</td><td><Badge s={i.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card stack">
          <div className="row between"><h2>{inv.no}</h2><Badge s={inv.status} /></div>
          <dl className="dl">
            <dt>Sewa</dt><dd>{rupiah(inv.rent)}</dd>
            <dt>Listrik</dt><dd>{rupiah(inv.electricity)}</dd>
            <dt>Air</dt><dd>{rupiah(inv.water)}</dd>
            {inv.lateFee > 0 && <><dt>Denda</dt><dd>{rupiah(inv.lateFee)}</dd></>}
          </dl>
          <div className="row between total"><b>Total</b><b>{rupiah(invoiceTotal(inv))}</b></div>
          {(inv.status === 'Unpaid' || inv.status === 'Overdue') && (
            <>
              <div className="alert small">Transfer ke BCA 000-000-0000 a.n. PT Antasena Tropical, lalu unggah bukti di bawah.</div>
              <label className="field">Bukti transfer (JPG/PNG/PDF)<input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0]?.name ?? '')} /></label>
              <button className="btn primary" disabled={!file} onClick={send}>Kirim bukti bayar</button>
            </>
          )}
          {inv.status === 'Pending' && <div className="alert small" role="status">Bukti terkirim. Pengelola akan memverifikasi maksimal 1×24 jam.</div>}
          {inv.status === 'Paid' && <button className="btn" onClick={() => window.print()}>Unduh kuitansi</button>}
        </div>
      </section>
    </>
  );
}

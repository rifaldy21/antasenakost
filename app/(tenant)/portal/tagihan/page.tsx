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
  const [method, setMethod] = useState<'Transfer' | 'QRIS'>('Transfer');
  const inv = list.find((i) => i.no === sel) ?? list[0];
  const send = () => { if (!file) return; setList((l) => l.map((i) => (i.no === inv.no ? { ...i, status: 'Pending', method } : i))); setFile(''); };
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
              <h3 style={{ margin: '4px 0 0' }}>Metode pembayaran</h3>
              <div className="pay-methods" role="radiogroup" aria-label="Metode pembayaran">
                <button type="button" role="radio" aria-checked={method === 'Transfer'} className={'pay-method' + (method === 'Transfer' ? ' on' : '')} onClick={() => setMethod('Transfer')}>
                  <b>Transfer Bank</b><span className="small muted">BCA · 000-000-0000</span>
                </button>
                <button type="button" role="radio" aria-checked={method === 'QRIS'} className={'pay-method' + (method === 'QRIS' ? ' on' : '')} onClick={() => setMethod('QRIS')}>
                  <b>QRIS</b><span className="small muted">Semua m-banking & e-wallet</span>
                </button>
              </div>
              {method === 'Transfer' ? (
                <div className="alert small"><span>Transfer <b>{rupiah(invoiceTotal(inv))}</b> ke <b>BCA 000-000-0000</b> a.n. <b>PT Antasena Tropical</b>, lalu unggah bukti di bawah.</span></div>
              ) : (
                <div className="stack" style={{ gap: 10 }}>
                  <div className="qris-box"><img src="/qris-dummy.png" alt="QRIS Kost Living Bogor (contoh)" /></div>
                  <a className="btn" href="/qris-dummy.png" download="QRIS-BGR.png">Unduh QRIS</a>
                  <ol className="small pay-steps">
                    <li>Buka aplikasi m-banking atau e-wallet, pilih <b>Scan QRIS</b> (atau unggah gambar QRIS yang sudah diunduh).</li>
                    <li>Masukkan nominal <b>{rupiah(invoiceTotal(inv))}</b> persis sesuai tagihan.</li>
                    <li>Simpan bukti pembayaran, lalu unggah di bawah.</li>
                  </ol>
                </div>
              )}
              <label className="field">{method === 'QRIS' ? 'Bukti pembayaran QRIS (foto atau PDF)' : 'Bukti transfer (foto atau PDF)'}<input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0]?.name ?? '')} /></label>
              <button className="btn primary" disabled={!file} onClick={send}>Kirim bukti bayar</button>
            </>
          )}
          {inv.status === 'Pending' && <div className="alert small" role="status">Bukti {inv.method === 'QRIS' ? 'QRIS' : 'transfer'} terkirim. Pengelola memverifikasi bertahap; tagihan Lunas setelah semua tingkat persetujuan selesai.</div>}
          {inv.status === 'Paid' && <><button className="btn" onClick={() => window.print()}>Unduh kuitansi</button><span className="small muted">Kuitansi PDF dilampiri bukti pembayaran Anda.</span></>}
        </div>
      </section>
    </>
  );
}

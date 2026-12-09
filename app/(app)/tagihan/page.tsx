'use client';
import { useState } from 'react';
import { invoices as seed, invoiceTotal, type Invoice, type InvoiceStatus } from '@/lib/data';
import { rupiah } from '@/lib/format';
import { Badge, PageHead } from '@/components/ui';
import { useRole } from '@/components/RoleProvider';
import Link from 'next/link';

const tabs: ('Semua' | InvoiceStatus)[] = ['Semua', 'Unpaid', 'Pending', 'Overdue', 'Paid', 'Cancelled'];

export default function Tagihan() {
  const { def, can } = useRole();
  const [list, setList] = useState<Invoice[]>(() => seed.filter((i) => def.scope.includes(i.propertyId)));
  const [tab, setTab] = useState<(typeof tabs)[number]>('Semua');
  const [sel, setSel] = useState('INV-BGR-2612-210');
  const [reason, setReason] = useState('');
  const [toast, setToast] = useState('');
  const shown = list.filter((i) => tab === 'Semua' || i.status === tab);
  const inv = list.find((i) => i.no === sel) ?? list[0];
  const verify = !!inv && can('payment.verify', inv.propertyId);
  const notify = (m: string) => { setToast(m); setTimeout(() => setToast(''), 3000); };
  const update = (status: InvoiceStatus, method?: string) => setList((l) => l.map((i) => (i.no === inv.no ? { ...i, status, method: method ?? i.method } : i)));

  return (
    <>
      <PageHead title="Tagihan & Pembayaran" sub="Invoice terbit otomatis H-7 jatuh tempo · denda dihitung per hari">
        <button className="btn" onClick={() => notify('Invoice periode Januari 2027 akan terbit otomatis pada 25-12-2026.')}>Jadwal invoice</button>
      </PageHead>
      <div className="tabs" role="tablist" aria-label="Status invoice">
        {tabs.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={'tab' + (tab === t ? ' on' : '')} onClick={() => setTab(t)}>
            {t} {t === 'Semua' ? list.length : list.filter((i) => i.status === t).length}
          </button>
        ))}
      </div>
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card span2 table-wrap" style={{ padding: 8 }}>
          <table>
            <thead><tr><th>No. invoice</th><th>Tenant</th><th>Kamar</th><th>Jatuh tempo</th><th>Total</th><th>Status</th></tr></thead>
            <tbody>
              {shown.map((i) => (
                <tr key={i.no} className={'click' + (i.no === sel ? ' sel' : '')} onClick={() => setSel(i.no)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(i.no)}>
                  <td className="small">{i.no}</td><td style={{ fontWeight: 600 }}>{i.tenant}</td><td>{i.room}</td><td>{i.due}</td><td style={{ fontWeight: 600 }}>{rupiah(invoiceTotal(i))}</td><td><Badge s={i.status} /></td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={6} className="muted">Tidak ada invoice.</td></tr>}
            </tbody>
          </table>
        </div>
        <aside className="card stack" aria-label="Detail invoice">
          <div className="row between"><h2>{inv.no}</h2><Badge s={inv.status} /></div>
          <div className="small muted">{inv.tenant} · Kamar {inv.room} · jatuh tempo {inv.due}</div>
          <div className="sum">
            <span className="muted">Sewa</span><span>{rupiah(inv.rent)}</span>
            {inv.electricity > 0 && (<><span className="muted">Listrik</span><span>{rupiah(inv.electricity)}</span></>)}
            {inv.water > 0 && (<><span className="muted">Air</span><span>{rupiah(inv.water)}</span></>)}
            {inv.lateFee > 0 && (<><span className="muted">Denda keterlambatan</span><span style={{ color: 'var(--red)' }}>{rupiah(inv.lateFee)}</span></>)}
            {inv.discount > 0 && (<><span className="muted">Diskon</span><span>− {rupiah(inv.discount)}</span></>)}
            <span className="total">Total</span><span className="total">{rupiah(invoiceTotal(inv))}</span>
          </div>
          {!verify && <div className="stack"><span className="readonly" style={{ alignSelf: 'flex-start' }}>Mode lihat · {def.label}</span><p className="small muted" style={{ margin: 0 }}>Diskon, hapus denda, dan pembatalan yang diajukan staff muncul di halaman Persetujuan.</p>{can('approve') && <Link href="/persetujuan" className="btn">Buka Persetujuan</Link>}</div>}
          {verify && inv.status === 'Pending' && (<>
            <div style={{ height: 120, borderRadius: 10, background: 'var(--line)', display: 'flex', alignItems: 'center', justifyContent: 'center' }} className="small muted">[Foto bukti transfer]</div>
            <label className="field">Alasan bila ditolak<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: nominal tidak sesuai" /></label>
            <div className="row">
              <button className="btn danger" onClick={() => { if (!reason) return notify('Isi alasan penolakan.'); update('Unpaid'); setReason(''); notify('Bukti ditolak. Invoice kembali Unpaid.'); }}>Tolak</button>
              <button className="btn primary" style={{ flex: 1 }} onClick={() => { update('Paid'); notify('Pembayaran diverifikasi. Kuitansi PDF dibuat.'); }}>Setujui → Paid</button>
            </div>
          </>)}
          {verify && (inv.status === 'Unpaid' || inv.status === 'Overdue') && (
            <div className="row">
              <button className="btn primary" style={{ flex: 1 }} onClick={() => { update('Paid', 'Tunai'); notify('Pembayaran tunai dicatat. Kuitansi dibuat.'); }}>Catat bayar tunai</button>
              <button className="btn" onClick={() => { update('Pending', 'Transfer'); notify('Bukti transfer diunggah, menunggu verifikasi.'); }}>Unggah bukti</button>
              {can('payment.cancel', inv.propertyId) && <button className="btn danger" onClick={() => { update('Cancelled'); notify('Invoice dibatalkan. Tercatat di audit log.'); }}>Batalkan</button>}
              {can('payment.cancel.request', inv.propertyId) && <button className="btn danger" onClick={() => notify('Pengajuan pembatalan dikirim ke Owner.')}>Ajukan batal</button>}
            </div>
          )}
          {verify && inv.status === 'Paid' && <div className="row"><button className="btn" onClick={() => window.print()}>Cetak kuitansi</button><button className="btn" onClick={() => notify('Credit note dibuat untuk koreksi. Invoice Paid tidak bisa diubah.')}>Buat credit note</button></div>}
        </aside>
      </section>
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

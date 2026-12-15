'use client';
import { useState } from 'react';
import { properties, tenants } from '@/lib/data';
import { useRoomStore } from '@/lib/room-store';
import Modal from '@/components/Modal';
import { FacilityList } from '@/components/room/facilities';
import { RoomCover } from '@/components/room/Gallery';
import RoomPreview from '@/components/room/RoomPreview';
import PropertyFilter from '@/components/PropertyFilter';
import { rupiah } from '@/lib/format';
import { Badge, PageHead } from '@/components/ui';
import { useRole } from '@/components/RoleProvider';

const steps = ['Pilih kamar', 'Data tenant', 'Detail kontrak', 'Tanda tangan'];
const expiring = [
  { name: 'Rizky Hidayat', room: '107', date: '20-12-2026', propertyId: 'CLD' },
  { name: 'Bayu Santoso', room: '203', date: '28-12-2026', propertyId: 'BGR' },
  { name: 'Citra Maharani', room: '115', date: '02-01-2027', propertyId: 'CLD' },
  { name: 'Yoga Firmansyah', room: '306', date: '05-01-2027', propertyId: 'BGR' },
];

export default function Booking({ searchParams }: { searchParams: { p?: string } }) {
  const { def, can } = useRole();
  const sel = searchParams.p && def.scope.includes(searchParams.p) ? searchParams.p : 'all';
  const ids = sel === 'all' ? def.scope : [sel];
  const options = properties.filter((p) => def.scope.includes(p.id)).map((p) => ({ id: p.id, name: p.name }));
  const filter = <PropertyFilter options={options} value={sel} />;
  const pname = (id: string) => (id === 'BGR' ? 'Bogor' : 'Ciledug');
  const myExpiring = expiring.filter((e) => ids.includes(e.propertyId));
  const bookable = ids.filter((id) => can('booking.create', id));
  const { rooms } = useRoomStore();
  const available = rooms.filter((r) => r.status === 'Available' && bookable.includes(r.propertyId));
  const [step, setStep] = useState(0);
  const [room, setRoom] = useState(available[0] ? available[0].propertyId + available[0].no : '');
  const [tenant, setTenant] = useState('Nadia Putri');
  const [months, setMonths] = useState(12);
  const [start, setStart] = useState('2027-01-01');
  const [deposit, setDeposit] = useState(1_500_000);
  const [fee, setFee] = useState(500_000);
  const [discount, setDiscount] = useState(0);
  const [done, setDone] = useState(false);
  const [previewKey, setPreviewKey] = useState<string>();
  const r = available.find((x) => x.propertyId + x.no === room) ?? available[0];
  const previewRoom = available.find((x) => x.propertyId + x.no === previewKey);
  const rent = r ? r.monthly : 0;
  const end = (() => { const d = new Date(start); d.setMonth(d.getMonth() + months); return d.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' }); })();
  const firstPay = rent - discount + deposit - fee;
  const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;

  if (!bookable.length) {
    const contracts = tenants.filter((t) => ids.includes(t.propertyId) && (t.status === 'Active' || t.status === 'Reserved'));
    return (
      <>
        <PageHead title="Kontrak" sub={sel === 'all' ? 'Kontrak sewa di seluruh properti' : `Kontrak sewa di ${options.find((o) => o.id === sel)?.name}`}>{filter}<span className="readonly">Mode lihat{can('booking.create') ? ' · tidak ada izin booking di properti ini' : ` · ${def.label}`}</span></PageHead>
        <section className="card table-wrap">
          <table>
            <thead><tr><th>Tenant</th><th>Kamar</th><th>Properti</th><th>Berakhir</th><th>Status</th></tr></thead>
            <tbody>{contracts.map((t) => <tr key={t.id}><td style={{ fontWeight: 600 }}>{t.name}</td><td>{t.room}</td><td>{pname(t.propertyId)}</td><td>{t.contractEnd}</td><td><Badge s={t.status === 'Reserved' ? 'Reserved' : 'Active'} /></td></tr>)}</tbody>
          </table>
        </section>
        <section className="card stack">
          <h2>Kontrak habis ≤ 30 hari</h2>
          {myExpiring.length === 0 && <p className="small muted" style={{ margin: 0 }}>Tidak ada.</p>}
          {myExpiring.map((e) => <div key={e.name} className="row between small" style={{ borderBottom: '1px solid var(--row)', paddingBottom: 8 }}><span><b>{e.name}</b> · Kamar {e.room} · {pname(e.propertyId)}</span><span className="muted">{e.date}</span></div>)}
        </section>
      </>
    );
  }

  return (
    <>
      <PageHead title="Booking & Kontrak" sub="Booking tanpa bentrok, hold otomatis 24 jam, kontrak PDF siap ditandatangani">{filter}</PageHead>
      {bookable.length < ids.length && <div className="alert small">Booking hanya bisa dibuat di {bookable.map(pname).join(', ')}. Properti lain dalam mode lihat.</div>}
      <ol className="steps" aria-label="Langkah">
        {steps.map((s, i) => <li key={s} className={i < step ? 'done' : i === step ? 'on' : ''} aria-current={i === step ? 'step' : undefined}>{i < step ? '✓ ' : ''}{i + 1}. {s}</li>)}
      </ol>
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card span2 stack">
          {step === 0 && (<>
            <h2>Pilih kamar yang tersedia{sel !== 'all' ? ` · ${pname(sel)}` : ''}</h2>
            {available.length === 0 && <p className="muted" style={{ margin: 0 }}>Tidak ada kamar Available di properti ini.</p>}
            <div className="room-pick-grid">
              {available.map((x) => {
                const k = x.propertyId + x.no;
                const on = r === x;
                return (
                  <article key={k} className={'room-pick' + (on ? ' on' : '')}>
                    <button type="button" className="room-pick-main" onClick={() => setRoom(k)} aria-pressed={on} aria-label={`Pilih kamar ${x.no}`}>
                      <RoomCover photo={x.photos[0]} alt={`Kamar ${x.no}`} />
                      {on && <span className="room-pick-check">✓ Dipilih</span>}
                      <span className="room-pick-body">
                        <span className="row between" style={{ alignItems: 'baseline' }}><b>Kamar {x.no}</b><span className="small muted">{x.type}</span></span>
                        <span className="small muted">{pname(x.propertyId)} · Lantai {x.floor} · {x.area} m²{x.photos.length ? ` · ${x.photos.length} foto` : ''}</span>
                        <span className="room-pick-price">{rupiah(x.monthly)}<span className="small muted">/bulan</span></span>
                      </span>
                    </button>
                    <div className="room-pick-foot">
                      <FacilityList items={x.facilities} limit={3} />
                      <button type="button" className="btn sm" onClick={() => setPreviewKey(k)}>Lihat detail</button>
                    </div>
                  </article>
                );
              })}
            </div>
            <Modal wide open={!!previewRoom} onClose={() => setPreviewKey(undefined)} title={previewRoom ? `Detail kamar ${previewRoom.no}` : 'Detail kamar'}
              footer={previewRoom && (
                <>
                  <button type="button" className="btn" onClick={() => setPreviewKey(undefined)}>Tutup</button>
                  <button type="button" className="btn primary" onClick={() => { setRoom(previewRoom.propertyId + previewRoom.no); setPreviewKey(undefined); }}>{r === previewRoom ? '✓ Kamar dipilih' : 'Pilih kamar ini'}</button>
                </>
              )}>
              {previewRoom && <RoomPreview room={previewRoom} property={pname(previewRoom.propertyId)} />}
            </Modal>
          </>)}
          {step === 1 && (<>
            <h2>Data tenant</h2>
            <div className="grid g2">
              <label className="field">Tenant<select value={tenant} onChange={(e) => setTenant(e.target.value)}><option>Nadia Putri</option><option>Tenant baru…</option></select></label>
              <label className="field">No. HP<input defaultValue="0812-xxxx-5507" /></label>
            </div>
            <div className="alert ok">NIK sudah diverifikasi dan tidak masuk blacklist.</div>
          </>)}
          {step === 2 && (<>
            <h2>Detail kontrak</h2>
            <div className="grid g2">
              <label className="field">Tanggal mulai<input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
              <label className="field">Durasi<select value={months} onChange={(e) => setMonths(Number(e.target.value))}>{[1, 3, 6, 12].map((m) => <option key={m} value={m}>{m} bulan</option>)}</select></label>
              <label className="field">Sewa bulanan<input value={rupiah(rent)} readOnly /></label>
              <label className="field">Deposit<input inputMode="numeric" value={deposit.toLocaleString('id-ID')} onChange={(e) => setDeposit(num(e.target.value))} /></label>
              <label className="field">Booking fee<input inputMode="numeric" value={fee.toLocaleString('id-ID')} onChange={(e) => setFee(num(e.target.value))} /></label>
              <label className="field">Diskon bulan pertama<input inputMode="numeric" value={discount.toLocaleString('id-ID')} onChange={(e) => setDiscount(num(e.target.value))} /></label>
              <label className="field">Jatuh tempo<select><option>Setiap tanggal 1</option><option>Setiap tanggal 10</option></select></label>
              <label className="field">Denda / hari<input defaultValue="Rp 50.000" /></label>
            </div>
            {discount > 100_000 && <div className="alert red">Diskon di atas Rp 100.000 memerlukan persetujuan Owner.</div>}
          </>)}
          {step === 3 && (<>
            <h2>Tanda tangan kontrak</h2>
            {!done ? (<>
              <p className="muted" style={{ margin: 0 }}>PDF kontrak dibuat dari template resmi Antasena. Cetak, minta tenant menandatangani, lalu unggah kembali.</p>
              <div className="row"><button className="btn" onClick={() => window.print()}>Cetak / unduh PDF</button><label className="btn">Unggah kontrak bertanda tangan<input type="file" accept="application/pdf,image/*" hidden onChange={() => setDone(true)} /></label></div>
            </>) : <div className="alert ok" role="status">Kontrak aktif. Kamar {r?.no} menjadi Reserved sampai check-in, dan invoice pertama dijadwalkan.</div>}
          </>)}
          <div className="row between" style={{ marginTop: 8 }}>
            <button className="btn" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>Kembali</button>
            {step < 3 && <button className="btn primary" onClick={() => setStep((s) => s + 1)}>Lanjut</button>}
          </div>
        </div>
        <div className="stack">
          <aside className="card stack" aria-label="Ringkasan kontrak">
            <h2>Ringkasan</h2>
            <div className="sum">
              <span className="muted">Kamar</span><span>{r ? `${r.no} · ${r.propertyId === 'BGR' ? 'Bogor' : 'Ciledug'}` : '—'}</span>
              <span className="muted">Tenant</span><span>{tenant}</span>
              <span className="muted">Periode</span><span>{months} bulan, s/d {end}</span>
              <span className="muted">Sewa bulan pertama</span><span>{rupiah(rent - discount)}</span>
              <span className="muted">Deposit</span><span>{rupiah(deposit)}</span>
              <span className="muted">Booking fee (dipotong)</span><span>− {rupiah(fee)}</span>
              <span className="total">Dibayar sebelum check-in</span><span className="total">{rupiah(firstPay)}</span>
            </div>
            <p className="small muted" style={{ margin: 0 }}>Nilai kontrak {months} bulan: {rupiah(rent * months - discount)}</p>
          </aside>
          <aside className="card stack" aria-label="Kontrak akan habis">
            <h2>Kontrak habis ≤ 30 hari</h2>
            {myExpiring.length === 0 && <p className="small muted" style={{ margin: 0 }}>Tidak ada.</p>}
            {myExpiring.map((e) => (
              <div key={e.name} className="row between small" style={{ borderBottom: '1px solid var(--row)', paddingBottom: 8 }}>
                <span><b>{e.name}</b><br /><span className="muted">Kamar {e.room} · {pname(e.propertyId)} · {e.date}</span></span>
                <button className="btn sm">Perpanjang</button>
              </div>
            ))}
          </aside>
        </div>
      </section>
    </>
  );
}

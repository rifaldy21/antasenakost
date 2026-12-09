'use client';
import { useState } from 'react';
import { rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';

const items = ['Kasur', 'AC', 'Meja', 'Lemari', 'Kamar mandi', 'Router WiFi'];
type Cond = 'Baik' | 'Rusak ringan' | 'Rusak berat';

export default function CheckInOut() {
  const [tab, setTab] = useState<'in' | 'out'>('in');
  const [cond, setCond] = useState<Record<string, Cond>>(Object.fromEntries(items.map((i) => [i, 'Baik'])) as Record<string, Cond>);
  const [photos, setPhotos] = useState(0);
  const [deposit] = useState(1_500_000);
  const [damage, setDamage] = useState<Record<string, number>>({ Lemari: 200_000 });
  const [arrears, setArrears] = useState(300_000);
  const [msg, setMsg] = useState('');
  const totalDamage = Object.values(damage).reduce((a, b) => a + b, 0);
  const refund = deposit - totalDamage - arrears;

  return (
    <>
      <PageHead title="Check-in / Check-out" sub="Hari ini: 2 check-in · 1 check-out" />
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'in'} className={'tab' + (tab === 'in' ? ' on' : '')} onClick={() => setTab('in')}>Check-in · Kamar 302</button>
        <button role="tab" aria-selected={tab === 'out'} className={'tab' + (tab === 'out' ? ' on' : '')} onClick={() => setTab('out')}>Check-out · Kamar 203</button>
      </div>
      {tab === 'in' ? (
        <section className="grid g2" style={{ alignItems: 'start' }}>
          <div className="card stack">
            <div className="row between"><h2>Checklist kondisi kamar</h2><span className="chip" style={{ background: '#dbeafe', color: '#1e40af' }}>Nadia Putri</span></div>
            {items.map((i) => (
              <div key={i} className="row between" style={{ borderBottom: '1px solid var(--row)', paddingBottom: 8 }}>
                <span>{i}</span>
                <select aria-label={`Kondisi ${i}`} value={cond[i]} onChange={(e) => setCond({ ...cond, [i]: e.target.value as Cond })} style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line-2)' }}>
                  <option>Baik</option><option>Rusak ringan</option><option>Rusak berat</option>
                </select>
              </div>
            ))}
            <label className="field">Foto kondisi awal (min. 3) — langsung dari kamera HP
              <input type="file" accept="image/*" capture="environment" multiple onChange={(e) => setPhotos(e.target.files?.length ?? 0)} />
            </label>
            <span className={'small ' + (photos >= 3 ? '' : 'muted')}>{photos} foto dipilih{photos < 3 ? ' — minimal 3' : ' ✓'}</span>
          </div>
          <div className="card stack">
            <h2>Syarat check-in</h2>
            <div className="small" style={{ lineHeight: 2, color: 'var(--green)' }}>✓ Kontrak Active (ditandatangani 05-12-2026)<br />✓ Deposit Rp 1.500.000 lunas<br />✓ Data tenant & KTP lengkap</div>
            <p className="small muted" style={{ margin: 0 }}>Saat sinyal hilang, checklist dan foto disimpan di perangkat dan terkirim otomatis ketika online.</p>
            <button className="btn primary" disabled={photos < 3} onClick={() => setMsg('Check-in selesai. Kamar 302 menjadi Occupied, berita acara PDF tersimpan.')}>Selesaikan check-in</button>
            {msg && <div className="alert ok" role="status">{msg}</div>}
          </div>
        </section>
      ) : (
        <section className="grid g2" style={{ alignItems: 'start' }}>
          <div className="card stack">
            <div className="row between"><h2>Inspeksi check-out</h2><span className="chip" style={{ background: 'var(--line)', color: 'var(--ink-2)' }}>Bayu Santoso</span></div>
            {items.map((i) => (
              <div key={i} className="row between" style={{ borderBottom: '1px solid var(--row)', paddingBottom: 8 }}>
                <span>{i} <span className="small muted">· awal: Baik</span></span>
                <label className="row small" style={{ gap: 6 }}>Biaya
                  <input inputMode="numeric" aria-label={`Biaya kerusakan ${i}`} value={(damage[i] ?? 0).toLocaleString('id-ID')} onChange={(e) => setDamage({ ...damage, [i]: Number(e.target.value.replace(/\D/g, '')) || 0 })} style={{ width: 110, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line-2)' }} />
                </label>
              </div>
            ))}
          </div>
          <div className="card stack">
            <h2>Perhitungan refund deposit</h2>
            <div className="sum">
              <span>Deposit diterima</span><span>{rupiah(deposit)}</span>
              <span className="muted">Biaya kerusakan</span><span>− {rupiah(totalDamage)}</span>
              <span className="muted">Tunggakan invoice</span>
              <span><input inputMode="numeric" aria-label="Tunggakan" value={arrears.toLocaleString('id-ID')} onChange={(e) => setArrears(Number(e.target.value.replace(/\D/g, '')) || 0)} style={{ width: 110, padding: '6px 8px', borderRadius: 8, border: '1px solid var(--line-2)', textAlign: 'right' }} /></span>
              <span className="total">{refund >= 0 ? 'Refund ke tenant' : 'Kekurangan (invoice baru)'}</span>
              <span className="total" style={{ color: refund >= 0 ? 'var(--wood)' : 'var(--red)' }}>{rupiah(Math.abs(refund))}</span>
            </div>
            {refund > 2_000_000 && <div className="alert red">Refund di atas Rp 2.000.000 memerlukan persetujuan Owner.</div>}
            <p className="small muted" style={{ margin: 0 }}>Setelah disimpan: tenant menjadi Checked_out dan kamar menjadi Cleaning.</p>
            <button className="btn primary" onClick={() => setMsg(refund >= 0 ? `Check-out selesai. Refund ${rupiah(refund)} dicatat.` : `Check-out selesai. Invoice kekurangan ${rupiah(-refund)} diterbitkan.`)}>Selesaikan check-out</button>
            {msg && <div className="alert ok" role="status">{msg}</div>}
          </div>
        </section>
      )}
    </>
  );
}

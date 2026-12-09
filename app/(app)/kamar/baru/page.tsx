'use client';
import Link from 'next/link';
import { useState } from 'react';
import { properties, rooms } from '@/lib/data';
import { rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { useRole } from '@/components/RoleProvider';

const TYPES: Record<string, { area: number; monthly: number; daily: number }> = {
  Standard: { area: 12, monthly: 1_500_000, daily: 150_000 },
  Deluxe: { area: 16, monthly: 1_900_000, daily: 190_000 },
  Suite: { area: 20, monthly: 2_400_000, daily: 240_000 },
};
const ROOM_FAC = ['AC', 'Kamar mandi dalam', 'Water heater', 'Kasur + bantal', 'Lemari', 'Meja & kursi', 'Jendela luar', 'Smart TV', 'Kulkas mini', 'Balkon'];
const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;

export default function TambahKamar({ searchParams }: { searchParams: { p?: string } }) {
  const { def, can } = useRole();
  const props = properties.filter((p) => def.scope.includes(p.id) && can('room.create', p.id));
  const [pid, setPid] = useState(props.find((p) => p.id === searchParams.p)?.id ?? props[0]?.id ?? '');
  const [mode, setMode] = useState<'single' | 'bulk'>('single');
  const [no, setNo] = useState('');
  const [floor, setFloor] = useState(1);
  const [start, setStart] = useState(1);
  const [count, setCount] = useState(5);
  const [type, setType] = useState('Standard');
  const [area, setArea] = useState(12);
  const [monthly, setMonthly] = useState(1_500_000);
  const [daily, setDaily] = useState(150_000);
  const [status, setStatus] = useState('Available');
  const [meter, setMeter] = useState('Token prabayar');
  const [meterNo, setMeterNo] = useState('');
  const [fac, setFac] = useState<string[]>(['AC', 'Kamar mandi dalam', 'Kasur + bantal', 'Lemari']);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<string[]>([]);

  if (!props.length) return <div className="alert red">Anda tidak punya izin menambah kamar di properti mana pun.</div>;

  const prop = properties.find((p) => p.id === pid)!;
  const existing = new Set(rooms.filter((r) => r.propertyId === pid).map((r) => r.no).concat(saved));
  const numbers = mode === 'single' ? (no ? [no] : []) : Array.from({ length: count }, (_, i) => `${floor}${String(start + i).padStart(2, '0')}`);
  const dupes = numbers.filter((n) => existing.has(n));
  const priceChanged = monthly !== TYPES[type].monthly || daily !== TYPES[type].daily;
  const needApproval = priceChanged && !can('room.price', pid);

  const pickType = (t: string) => { setType(t); setArea(TYPES[t].area); setMonthly(TYPES[t].monthly); setDaily(TYPES[t].daily); };
  const submit = () => {
    if (!numbers.length) return setError('Isi nomor kamar.');
    if (mode === 'single' && !/^\d{3,4}[A-Z]?$/.test(no)) return setError('Nomor kamar 3–4 digit, boleh diakhiri huruf (mis. 118 atau 118A).');
    if (floor < 1 || floor > prop.floors) return setError(`${prop.name} hanya punya ${prop.floors} lantai.`);
    if (dupes.length) return setError(`Nomor ${dupes.join(', ')} sudah ada di ${prop.name}.`);
    if (monthly < 100_000) return setError('Harga bulanan tidak wajar.');
    setError(''); setSaved((s) => [...s, ...numbers]); setNo('');
  };

  return (
    <>
      <PageHead title="Tambah kamar" sub="Satu kamar atau beberapa sekaligus dalam satu lantai">
        <Link href="/kamar" className="btn">Kembali ke denah</Link>
      </PageHead>
      {saved.length > 0 && <div className="alert ok" role="status">Kamar {saved.join(', ')} tersimpan di {prop.name} dengan status {status}{needApproval ? '. Harga khusus menunggu persetujuan Owner; sementara memakai harga tipe.' : '.'}</div>}
      {error && <div className="alert red" role="alert">{error}</div>}
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="span2 stack">
          <div className="card stack">
            <div className="grid g2">
              <label className="field">Properti<select value={pid} onChange={(e) => { setPid(e.target.value); setSaved([]); }}>{props.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
              <div className="field">Cara input
                <div className="tabs" role="tablist">
                  <button role="tab" aria-selected={mode === 'single'} className={'tab' + (mode === 'single' ? ' on' : '')} onClick={() => setMode('single')}>Satu kamar</button>
                  <button role="tab" aria-selected={mode === 'bulk'} className={'tab' + (mode === 'bulk' ? ' on' : '')} onClick={() => setMode('bulk')}>Banyak sekaligus</button>
                </div>
              </div>
            </div>
            <div className="grid g3">
              <label className="field">Lantai<input type="number" min={1} max={prop.floors} value={floor} onChange={(e) => setFloor(Number(e.target.value))} /></label>
              {mode === 'single' ? (
                <label className="field">Nomor kamar *<input value={no} onChange={(e) => setNo(e.target.value.toUpperCase())} placeholder={`${floor}11`} /></label>
              ) : (<>
                <label className="field">Mulai dari urutan<input type="number" min={1} max={99} value={start} onChange={(e) => setStart(Number(e.target.value))} /></label>
                <label className="field">Jumlah kamar<input type="number" min={1} max={30} value={count} onChange={(e) => setCount(Math.min(30, Number(e.target.value)))} /></label>
              </>)}
            </div>
            {numbers.length > 0 && (
              <div className="row" style={{ gap: 6 }} aria-label="Pratinjau nomor kamar">
                {numbers.map((n) => <span key={n} className="chip" style={{ background: existing.has(n) ? '#FDE2E2' : 'var(--sand)', color: existing.has(n) ? 'var(--red)' : 'var(--wood-dark)' }}>{n}{existing.has(n) ? ' · sudah ada' : ''}</span>)}
              </div>
            )}
          </div>

          <div className="card stack">
            <h2>Tipe & harga</h2>
            <div className="grid g3">
              {Object.keys(TYPES).map((t) => (
                <button key={t} type="button" className={'role-card' + (type === t ? ' on' : '')} aria-pressed={type === t} onClick={() => pickType(t)}>
                  <span><b>{t}</b><span className="small muted" style={{ display: 'block' }}>{TYPES[t].area} m² · {rupiah(TYPES[t].monthly)}/bln</span></span>
                </button>
              ))}
            </div>
            <div className="grid g3">
              <label className="field">Luas (m²)<input type="number" min={6} value={area} onChange={(e) => setArea(Number(e.target.value))} /></label>
              <label className="field">Harga bulanan<input inputMode="numeric" value={monthly.toLocaleString('id-ID')} onChange={(e) => setMonthly(num(e.target.value))} /></label>
              <label className="field">Harga harian<input inputMode="numeric" value={daily.toLocaleString('id-ID')} onChange={(e) => setDaily(num(e.target.value))} /></label>
            </div>
            {needApproval && <div className="alert small">Harga berbeda dari harga tipe {type}. Kamar tetap dibuat, harga khusus diajukan ke Owner.</div>}
          </div>

          <div className="card stack">
            <h2>Fasilitas kamar</h2>
            <div className="row" style={{ gap: 8 }}>
              {ROOM_FAC.map((x) => (
                <button key={x} type="button" aria-pressed={fac.includes(x)} onClick={() => setFac((l) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]))} className="chip"
                  style={{ cursor: 'pointer', border: '1px solid var(--line-2)', background: fac.includes(x) ? 'var(--wood)' : '#fff', color: fac.includes(x) ? '#fff' : 'var(--ink)' }}>{fac.includes(x) ? '✓ ' : ''}{x}</button>
              ))}
            </div>
          </div>

          <div className="card stack">
            <h2>Listrik, status & foto</h2>
            <div className="grid g3">
              <label className="field">Jenis meter listrik<select value={meter} onChange={(e) => setMeter(e.target.value)}><option>Token prabayar</option><option>Pascabayar (dicatat bulanan)</option><option>Termasuk sewa</option></select></label>
              <label className="field">No. meter / ID pelanggan<input value={meterNo} inputMode="numeric" onChange={(e) => setMeterNo(e.target.value.replace(/\D/g, ''))} disabled={meter === 'Termasuk sewa'} /></label>
              <label className="field">Status awal<select value={status} onChange={(e) => setStatus(e.target.value)}><option>Available</option><option>Maintenance</option><option>Cleaning</option></select></label>
            </div>
            <label className="field">Foto kamar<input type="file" accept="image/*" multiple /></label>
          </div>
          <div className="row"><button className="btn primary" onClick={submit}>Simpan {numbers.length > 1 ? `${numbers.length} kamar` : 'kamar'}</button><Link href="/kamar" className="btn">Batal</Link></div>
        </div>

        <aside className="card stack" style={{ position: 'sticky', top: 16 }} aria-label="Ringkasan kamar">
          <h2>Ringkasan</h2>
          <div className="sum">
            <span className="muted">Properti</span><span>{prop.name.replace('Kost Living ', '')}</span>
            <span className="muted">Nomor</span><span>{numbers.length ? numbers.join(', ') : '—'}</span>
            <span className="muted">Tipe</span><span>{type} · {area} m²</span>
            <span className="muted">Bulanan</span><span>{rupiah(monthly)}</span>
            <span className="muted">Harian</span><span>{rupiah(daily)}</span>
            <span className="muted">Listrik</span><span>{meter}</span>
            <span className="muted">Fasilitas</span><span>{fac.length} item</span>
            <span className="muted">Status awal</span><span>{status}</span>
          </div>
          <p className="small muted" style={{ margin: 0 }}>Kamar yang ada sekarang: {rooms.filter((r) => r.propertyId === pid).length + saved.length} dari kapasitas {prop.rooms}.</p>
        </aside>
      </section>
    </>
  );
}

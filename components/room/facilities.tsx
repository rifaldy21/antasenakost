'use client';
import { useState } from 'react';

/** Katalog fasilitas kamar, dikelompokkan. Grup `single` hanya boleh satu pilihan (mis. ukuran kasur). */
export const ROOM_FACILITY_GROUPS: { name: string; single?: boolean; items: string[] }[] = [
  { name: 'Kenyamanan', items: ['AC', 'Kipas angin', 'WiFi', 'Smart TV', 'Kulkas mini'] },
  { name: 'Kamar mandi', items: ['Kamar mandi dalam', 'Water heater', 'Shower', 'Kloset duduk', 'Wastafel'] },
  { name: 'Tempat tidur', single: true, items: ['Kasur single', 'Kasur double', 'Kasur queen'] },
  { name: 'Perabot', items: ['Bantal & guling', 'Lemari', 'Meja kerja', 'Kursi', 'Rak / ambalan', 'Cermin', 'Gorden'] },
  { name: 'Ruang & lainnya', items: ['Jendela luar', 'Balkon', 'Pantry kecil', 'Akses kartu'] },
];
const CATALOG = ROOM_FACILITY_GROUPS.flatMap((g) => g.items);
export const MAX_FACILITIES = 30;

/** Urutkan mengikuti katalog; fasilitas tambahan (di luar katalog) di belakang. */
export const sortFacilities = (list: string[]) =>
  [...list].sort((a, b) => {
    const ia = CATALOG.indexOf(a), ib = CATALOG.indexOf(b);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });

function Check() {
  return <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L20 7" /></svg>;
}

/** Pemilih fasilitas per kelompok + fasilitas tambahan bebas. */
export function RoomFacilityPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [custom, setCustom] = useState('');
  const extra = value.filter((x) => !CATALOG.includes(x));
  const full = value.length >= MAX_FACILITIES;

  const toggle = (item: string, group?: { single?: boolean; items: string[] }) => {
    if (value.includes(item)) return onChange(value.filter((x) => x !== item));
    if (full) return;
    const base = group?.single ? value.filter((x) => !group.items.includes(x)) : value;
    onChange([...base, item]);
  };
  const add = () => {
    const v = custom.trim().replace(/\s+/g, ' ');
    if (v.length < 2 || v.length > 50 || full) return;
    if (!value.some((x) => x.toLowerCase() === v.toLowerCase())) onChange([...value, v]);
    setCustom('');
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      {ROOM_FACILITY_GROUPS.map((g) => (
        <fieldset key={g.name} className="fac-group">
          <legend>{g.name}{g.single && <span className="muted"> · pilih satu</span>}</legend>
          <div className="row" style={{ gap: 8 }}>
            {g.items.map((x) => {
              const on = value.includes(x);
              return (
                <button key={x} type="button" className={'fac-chip' + (on ? ' on' : '')} aria-pressed={on} disabled={!on && full && !g.single} onClick={() => toggle(x, g)}>
                  {on && <Check />}{x}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <fieldset className="fac-group">
        <legend>Fasilitas lain</legend>
        {extra.length > 0 && (
          <div className="row" style={{ gap: 8, marginBottom: 8 }}>
            {extra.map((x) => (
              <button key={x} type="button" className="fac-chip on" aria-label={`Hapus ${x}`} onClick={() => toggle(x)}><Check />{x} <span aria-hidden="true">×</span></button>
            ))}
          </div>
        )}
        <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
          <input className="fac-input" value={custom} maxLength={50} placeholder="mis. Meja rias, Dispenser" onChange={(e) => setCustom(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} aria-label="Fasilitas lain" />
          <button type="button" className="btn sm" disabled={custom.trim().length < 2 || full} onClick={add}>Tambah</button>
        </div>
      </fieldset>
      <span className="small muted">{value.length} fasilitas dipilih{full ? ` (maksimal ${MAX_FACILITIES})` : ''}</span>
    </div>
  );
}

/** Daftar fasilitas untuk dilihat (calon) penghuni. `limit` menampilkan ringkas + "+n lainnya". */
export function FacilityList({ items, limit }: { items: string[]; limit?: number }) {
  if (!items.length) return <span className="small muted">Fasilitas belum diisi.</span>;
  const sorted = sortFacilities(items);
  const shown = limit ? sorted.slice(0, limit) : sorted;
  const rest = sorted.length - shown.length;
  return (
    <ul className="fac-list" aria-label="Fasilitas kamar">
      {shown.map((x) => <li key={x} className="fac-pill"><Check />{x}</li>)}
      {rest > 0 && <li className="fac-pill more">+{rest} lainnya</li>}
    </ul>
  );
}

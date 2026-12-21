'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { properties } from '@/lib/data';
import { rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';
import RoomNumberEditor, { roomNumberProblems } from '@/components/room/RoomNumberEditor';

type Numbering = 'floor' | 'seq';
const MAX_PER_FLOOR = 50;
const seqNo = (n: number) => String(n).padStart(3, '0');
const floorNo = (floor: number, i: number) => `${floor}${String(i).padStart(2, '0')}`;
/** Nomor berurutan untuk semua lantai dengan jumlah kamar per lantai `counts`. */
const generate = (counts: number[], numbering: Numbering) => {
  let seq = 0;
  return counts.map((c, k) => Array.from({ length: c }, (_, i) => (numbering === 'floor' ? floorNo(k + 1, i + 1) : seqNo(++seq))));
};
/** `count` nomor baru untuk lantai `floor` yang belum dipakai di mana pun. */
const nextNumbers = (layout: string[][], floor: number, count: number, numbering: Numbering) => {
  const used = new Set(layout.flat());
  const out: string[] = [];
  let i = numbering === 'floor' ? 1 : Math.max(0, ...layout.flat().map((n) => (/^\d+$/.test(n) ? Number(n) : 0))) + 1;
  while (out.length < count && i < 10_000) {
    const n = numbering === 'floor' ? floorNo(floor, i) : seqNo(i);
    if (!used.has(n)) { out.push(n); used.add(n); }
    i++;
  }
  return out;
};

const FACILITIES = ['WiFi', 'Parkir motor', 'Parkir mobil', 'Dapur bersama', 'Laundry', 'CCTV 24 jam', 'Akses kartu', 'Ruang tamu', 'Rooftop / jemuran', 'Musala'];
const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;

export default function TambahProperti() {
  const [f, setF] = useState({
    name: '', code: '', city: '', address: '', maps: '', pic: '', phone: '',
    floors: 3, perFloor: 10, prefix: 'floor', type: 'Standard', monthly: 1_500_000, daily: 150_000, autoRooms: true,
    checkIn: '14:00', checkOut: '12:00', hold: 24, dueDay: 1, invoiceBefore: 7, lateFee: 50_000, discountCap: 100_000, deposit: 1_000_000,
    bank: 'BCA', account: '', accountName: 'PT Antasena Tropical',
  });
  const [fac, setFac] = useState<string[]>(['WiFi', 'Parkir motor', 'CCTV 24 jam']);
  const [photos, setPhotos] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const set = (k: keyof typeof f, v: string | number | boolean) => { setSaved(false); setF((x) => ({ ...x, [k]: v })); };

  // Nomor kamar per lantai (indeks 0 = lantai 1). Jumlah & nomor bisa diubah per lantai.
  const [layout, setLayout] = useState<string[][]>(() => generate([10, 10, 10], 'floor'));
  const numbering = f.prefix as Numbering;
  const total = layout.reduce((n, l) => n + l.length, 0);
  // Masalah nomor dihitung lintas lantai (nomor ganda di lantai berbeda juga ditandai).
  const problems = useMemo(() => {
    const flat = roomNumberProblems(layout.flat());
    let offset = 0;
    return layout.map((l) => {
      const m = new Map<number, string>();
      l.forEach((_, i) => { const x = flat.get(offset + i); if (x) m.set(i, x); });
      offset += l.length;
      return m;
    });
  }, [layout]);
  const problemCount = problems.reduce((n, m) => n + m.size, 0);
  const fillAll = (floors: number, perFloor: number, nb: Numbering) => setLayout(generate(Array(Math.max(0, Math.min(20, floors))).fill(Math.max(0, Math.min(MAX_PER_FLOOR, perFloor))), nb));
  const setFloors = (floors: number) => {
    set('floors', floors);
    if (floors < 1 || floors > 20) return;
    setLayout((l) => {
      if (floors <= l.length) return l.slice(0, floors);
      const next = [...l];
      for (let k = l.length; k < floors; k++) next.push(nextNumbers(next, k + 1, f.perFloor, numbering));
      return next;
    });
  };
  const setFloorCount = (k: number, count: number) => setLayout((l) => {
    const c = Math.max(0, Math.min(MAX_PER_FLOOR, count || 0));
    const cur = l[k];
    const nums = c <= cur.length ? cur.slice(0, c) : [...cur, ...nextNumbers(l, k + 1, c - cur.length, numbering)];
    return l.map((x, i) => (i === k ? nums : x));
  });
  const setFloorNumbers = (k: number, nums: string[]) => { setSaved(false); setLayout((l) => l.map((x, i) => (i === k ? nums : x))); };

  const submit = () => {
    const e: Record<string, string> = {};
    if (!f.name.trim()) e.name = 'Nama properti wajib diisi.';
    if (!/^[A-Z]{3}$/.test(f.code)) e.code = 'Kode 3 huruf kapital, mis. DPK.';
    else if (properties.some((p) => p.id === f.code)) e.code = `Kode ${f.code} sudah dipakai.`;
    if (!f.city.trim()) e.city = 'Kota wajib diisi.';
    if (f.address.trim().length < 10) e.address = 'Tulis alamat lengkap.';
    if (!f.pic.trim()) e.pic = 'PIC wajib diisi.';
    if (f.floors < 1 || f.floors > 20) e.floors = 'Jumlah lantai 1–20.';
    if (f.autoRooms && total < 1) e.rooms = 'Isi minimal satu kamar.';
    else if (f.autoRooms && problemCount) e.rooms = `${problemCount} nomor kamar perlu diperbaiki (ditandai merah).`;
    if (!f.account) e.account = 'Nomor rekening wajib diisi untuk invoice.';
    setErrors(e);
    if (Object.keys(e).length === 0) { setSaved(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  };
  const err = (k: string) => errors[k] ? <span className="small" style={{ color: 'var(--red)' }} role="alert">{errors[k]}</span> : null;

  return (
    <>
      <PageHead title="Tambah properti" sub="Lokasi kost baru beserta aturan, rekening, dan kamar awal">
        <Link href="/properti" className="btn">Batal</Link>
      </PageHead>
      {saved && (
        <div className="alert ok row between" role="status">
          <span><b>{f.name}</b> ({f.code}) tersimpan{f.autoRooms ? ` dengan ${total} kamar ${f.type}` : ''}. Tercatat di audit log.</span>
          <span className="row"><Link href="/kamar/baru" className="btn sm">Tambah kamar</Link><Link href="/pengaturan" className="btn sm">Tugaskan staff</Link></span>
        </div>
      )}
      {Object.keys(errors).length > 0 && <div className="alert red" role="alert">Periksa {Object.keys(errors).length} isian yang ditandai.</div>}
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="span2 stack">
          <div className="card stack">
            <h2>1. Informasi dasar</h2>
            <div className="grid g2">
              <label className="field">Nama properti *<input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Kost Living Depok" />{err('name')}</label>
              <label className="field">Kode properti *<input value={f.code} maxLength={3} onChange={(e) => set('code', e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} placeholder="DPK" />{err('code')}<span className="small muted">Dipakai di nomor invoice, mis. INV-{f.code || 'DPK'}-2701-101</span></label>
              <label className="field">Kota *<input value={f.city} onChange={(e) => set('city', e.target.value)} placeholder="Depok" />{err('city')}</label>
              <label className="field">Tautan Google Maps<input value={f.maps} onChange={(e) => set('maps', e.target.value)} placeholder="https://maps.app.goo.gl/…" /></label>
              <label className="field span2">Alamat lengkap *<textarea rows={2} value={f.address} onChange={(e) => set('address', e.target.value)} placeholder="Jl. Margonda Raya No. 12, Kel. Pondok Cina, Kec. Beji" />{err('address')}</label>
              <label className="field">PIC / penanggung jawab *<input value={f.pic} onChange={(e) => set('pic', e.target.value)} placeholder="Nama PIC" />{err('pic')}</label>
              <label className="field">No. WhatsApp pengelola<input value={f.phone} inputMode="tel" onChange={(e) => set('phone', e.target.value)} placeholder="0812-…" /></label>
            </div>
          </div>

          <div className="card stack">
            <h2>2. Struktur bangunan & kamar awal</h2>
            <div className="grid g3">
              <label className="field">Jumlah lantai *<input type="number" min={1} max={20} value={f.floors} onChange={(e) => setFloors(Number(e.target.value))} />{err('floors')}</label>
              <label className="field">Kamar per lantai (isi semua)<input type="number" min={1} max={MAX_PER_FLOOR} value={f.perFloor} onChange={(e) => { const v = Number(e.target.value); set('perFloor', v); fillAll(f.floors, v, numbering); }} /><span className="small muted" style={{ fontWeight: 400 }}>Jumlah per lantai bisa diubah di bawah.</span></label>
              <label className="field">Format nomor kamar<select value={f.prefix} onChange={(e) => { const v = e.target.value as Numbering; set('prefix', v); setLayout((l) => generate(l.map((x) => x.length), v)); }}><option value="floor">Lantai + urut (101, 102…)</option><option value="seq">Urut (001, 002…)</option></select></label>
            </div>
            <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={f.autoRooms} onChange={(e) => set('autoRooms', e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--wood)' }} />Buat {total} kamar otomatis (bisa diubah satu per satu nanti)</label>
            {f.autoRooms && (
              <div className="grid g3">
                <label className="field">Tipe default<select value={f.type} onChange={(e) => set('type', e.target.value)}><option>Standard</option><option>Deluxe</option><option>Suite</option></select></label>
                <label className="field">Harga bulanan<input inputMode="numeric" value={f.monthly.toLocaleString('id-ID')} onChange={(e) => set('monthly', num(e.target.value))} /></label>
                <label className="field">Harga harian<input inputMode="numeric" value={f.daily.toLocaleString('id-ID')} onChange={(e) => set('daily', num(e.target.value))} /></label>
              </div>
            )}
            {f.autoRooms && (
              <div className="stack" style={{ gap: 10 }}>
                <div className="row between">
                  <span className="small" style={{ fontWeight: 600 }}>Kamar per lantai · {total} kamar</span>
                  <button type="button" className="btn sm" onClick={() => setLayout((l) => generate(l.map((x) => x.length), numbering))}>Isi ulang semua nomor</button>
                </div>
                <p className="small muted" style={{ margin: 0 }}>Atur jumlah kamar tiap lantai, lalu ubah nomornya bila perlu (1–5 karakter huruf/angka, mis. 118A atau A1).</p>
                {layout.map((nums, k) => (
                  <div key={k} className="floor-layout">
                    <label className="floor-layout-head">
                      <b>Lantai {k + 1}</b>
                      <input type="number" min={0} max={MAX_PER_FLOOR} value={nums.length} onChange={(e) => setFloorCount(k, Number(e.target.value))} aria-label={`Jumlah kamar lantai ${k + 1}`} />
                      <span className="small muted">kamar</span>
                    </label>
                    <RoomNumberEditor label={`Nomor kamar lantai ${k + 1}`} numbers={nums} problems={problems[k] ?? new Map()} onChange={(next) => setFloorNumbers(k, next)} />
                  </div>
                ))}
                {err('rooms')}
              </div>
            )}
          </div>

          <div className="card stack">
            <h2>3. Fasilitas umum</h2>
            <div className="row" style={{ gap: 8 }}>
              {FACILITIES.map((x) => (
                <button key={x} type="button" className={'chip' + (fac.includes(x) ? ' on' : '')} aria-pressed={fac.includes(x)} onClick={() => setFac((l) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]))}
                  style={{ cursor: 'pointer', border: '1px solid var(--line-2)', background: fac.includes(x) ? 'var(--wood)' : '#fff', color: fac.includes(x) ? '#fff' : 'var(--ink)' }}>{fac.includes(x) ? '✓ ' : ''}{x}</button>
              ))}
            </div>
          </div>

          <div className="card stack">
            <h2>4. Aturan sewa & tagihan</h2>
            <div className="grid g3">
              <label className="field">Jam check-in<input type="time" value={f.checkIn} onChange={(e) => set('checkIn', e.target.value)} /></label>
              <label className="field">Jam check-out<input type="time" value={f.checkOut} onChange={(e) => set('checkOut', e.target.value)} /></label>
              <label className="field">Masa hold booking (jam)<input type="number" min={1} value={f.hold} onChange={(e) => set('hold', Number(e.target.value))} /></label>
              <label className="field">Jatuh tempo setiap tanggal<input type="number" min={1} max={28} value={f.dueDay} onChange={(e) => set('dueDay', Number(e.target.value))} /></label>
              <label className="field">Invoice terbit (hari sebelum)<input type="number" min={1} max={14} value={f.invoiceBefore} onChange={(e) => set('invoiceBefore', Number(e.target.value))} /></label>
              <label className="field">Denda keterlambatan / hari<input inputMode="numeric" value={f.lateFee.toLocaleString('id-ID')} onChange={(e) => set('lateFee', num(e.target.value))} /></label>
              <label className="field">Deposit standar<input inputMode="numeric" value={f.deposit.toLocaleString('id-ID')} onChange={(e) => set('deposit', num(e.target.value))} /></label>
              <label className="field">Batas diskon tanpa approval Owner<input inputMode="numeric" value={f.discountCap.toLocaleString('id-ID')} onChange={(e) => set('discountCap', num(e.target.value))} /></label>
            </div>
          </div>

          <div className="card stack">
            <h2>5. Rekening pembayaran & foto</h2>
            <div className="grid g3">
              <label className="field">Bank<select value={f.bank} onChange={(e) => set('bank', e.target.value)}>{['BCA', 'Mandiri', 'BRI', 'BNI', 'BSI'].map((b) => <option key={b}>{b}</option>)}</select></label>
              <label className="field">No. rekening *<input inputMode="numeric" value={f.account} onChange={(e) => set('account', e.target.value.replace(/\D/g, ''))} />{err('account')}</label>
              <label className="field">Atas nama<input value={f.accountName} onChange={(e) => set('accountName', e.target.value)} /></label>
            </div>
            <label className="field">Foto properti (tampak depan, lorong, fasilitas)<input type="file" accept="image/*" multiple onChange={(e) => setPhotos(Array.from(e.target.files ?? [], (x: { name: string }) => x.name))} /></label>
            {photos.length > 0 && <div className="small muted">{photos.length} foto dipilih: {photos.join(', ')}</div>}
          </div>
          <div className="row"><button className="btn primary" onClick={submit}>Simpan properti</button><Link href="/properti" className="btn">Batal</Link></div>
        </div>

        <aside className="card stack" style={{ position: 'sticky', top: 16 }} aria-label="Ringkasan properti">
          <h2>Ringkasan</h2>
          <div className="sum">
            <span className="muted">Nama</span><span>{f.name || '—'}</span>
            <span className="muted">Kode</span><span>{f.code || '—'}</span>
            <span className="muted">Kota</span><span>{f.city || '—'}</span>
            <span className="muted">Kamar</span><span>{f.autoRooms ? `${f.floors} lantai · ${total} kamar` : `${f.floors} lantai`}</span>
            <span className="muted">Harga default</span><span>{f.autoRooms ? rupiah(f.monthly) + '/bln' : 'diatur per kamar'}</span>
            <span className="muted">Check-in / out</span><span>{f.checkIn} / {f.checkOut}</span>
            <span className="muted">Jatuh tempo</span><span>tgl {f.dueDay}, denda {rupiah(f.lateFee)}/hari</span>
            <span className="muted">Fasilitas</span><span>{fac.length} dipilih</span>
          </div>
          {f.autoRooms && <p className="small muted" style={{ margin: 0 }}>Potensi pendapatan sewa penuh: <b style={{ color: 'var(--ink)' }}>{rupiah(total * f.monthly)}</b>/bulan</p>}
          <p className="small muted" style={{ margin: 0 }}>Setelah disimpan, tugaskan staff ke properti ini di Pengguna & Akses.</p>
        </aside>
      </section>
    </>
  );
}

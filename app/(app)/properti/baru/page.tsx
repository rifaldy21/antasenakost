'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api/client';
import type { UserRow } from '@/lib/api/access';
import { useProperties, type PropertySettings } from '@/lib/api/property';
import { rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';
import FileUpload from '@/components/FileUpload';
import { DEFAULT_SETTINGS, FacilityPicker, MoneyInput, PROPERTY_FACILITIES, SettingsFields } from '@/components/property/fields';
import RoomNumberEditor, { roomNumberProblems } from '@/components/room/RoomNumberEditor';

type Numbering = 'FLOOR' | 'SEQ';
const MAX_PER_FLOOR = 50;
const seqNo = (n: number) => String(n).padStart(3, '0');
const floorNo = (floor: number, i: number) => `${floor}${String(i).padStart(2, '0')}`;
/** Nomor berurutan untuk semua lantai dengan jumlah kamar per lantai `counts`. */
const generate = (counts: number[], numbering: Numbering) => {
  let seq = 0;
  return counts.map((c, k) => Array.from({ length: c }, (_, i) => (numbering === 'FLOOR' ? floorNo(k + 1, i + 1) : seqNo(++seq))));
};
/** `count` nomor baru untuk lantai `floor` yang belum dipakai di mana pun. */
const nextNumbers = (layout: string[][], floor: number, count: number, numbering: Numbering) => {
  const used = new Set(layout.flat());
  const out: string[] = [];
  let i = numbering === 'FLOOR' ? 1 : Math.max(0, ...layout.flat().map((n) => (/^\d+$/.test(n) ? Number(n) : 0))) + 1;
  while (out.length < count && i < 10_000) {
    const n = numbering === 'FLOOR' ? floorNo(floor, i) : seqNo(i);
    if (!used.has(n)) { out.push(n); used.add(n); }
    i++;
  }
  return out;
};

const TYPES: Record<string, { monthly: number; daily: number }> = {
  Standard: { monthly: 1_500_000, daily: 150_000 },
  Deluxe: { monthly: 1_900_000, daily: 190_000 },
  Suite: { monthly: 2_400_000, daily: 240_000 },
};

export default function TambahProperti() {
  const qc = useQueryClient();
  const existing = useProperties();
  const users = useQuery({ queryKey: ['users'], queryFn: () => api<UserRow[]>('/users') });
  const [f, setF] = useState({
    name: '', code: '', city: '', address: '', mapsUrl: '', picUserId: '', phone: '',
    floors: 3, perFloor: 10, numbering: 'FLOOR' as 'FLOOR' | 'SEQ', roomType: 'Standard', monthly: 1_500_000, daily: 150_000, autoRooms: true, capacity: 30,
  });
  // Nomor kamar per lantai (indeks 0 = lantai 1). Jumlah & nomor bisa diubah per lantai.
  const [layout, setLayout] = useState<string[][]>(() => generate([10, 10, 10], 'FLOOR'));
  const [settings, setSettings] = useState<PropertySettings>(DEFAULT_SETTINGS);
  const [fac, setFac] = useState<string[]>(['WiFi', 'Parkir motor', 'CCTV 24 jam']);
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  const total = layout.reduce((n, l) => n + l.length, 0);
  // Masalah nomor dihitung lintas lantai (nomor ganda di lantai berbeda juga ditandai).
  const problems = useMemo(() => {
    const flat = roomNumberProblems(layout.flat());
    let offset = 0;
    return layout.map((l) => {
      const m = new Map<number, string>();
      l.forEach((_, i) => { const p = flat.get(offset + i); if (p) m.set(i, p); });
      offset += l.length;
      return m;
    });
  }, [layout]);
  const problemCount = problems.reduce((n, m) => n + m.size, 0);
  /** Isi ulang semua lantai dengan jumlah sama & format terpilih. */
  const fillAll = (floors: number, perFloor: number, numbering: Numbering) => setLayout(generate(Array(floors).fill(Math.max(0, Math.min(MAX_PER_FLOOR, perFloor))), numbering));
  const setFloors = (floors: number) => {
    set('floors', floors);
    if (floors < 1 || floors > 20) return;
    setLayout((l) => {
      if (floors <= l.length) return l.slice(0, floors);
      const next = [...l];
      for (let k = l.length; k < floors; k++) next.push(nextNumbers(next, k + 1, f.perFloor, f.numbering));
      return next;
    });
  };
  const setFloorCount = (k: number, count: number) => setLayout((l) => {
    const c = Math.max(0, Math.min(MAX_PER_FLOOR, count || 0));
    const cur = l[k];
    const nums = c <= cur.length ? cur.slice(0, c) : [...cur, ...nextNumbers(l, k + 1, c - cur.length, f.numbering)];
    return l.map((x, i) => (i === k ? nums : x));
  });
  const setFloorNumbers = (k: number, nums: string[]) => setLayout((l) => l.map((x, i) => (i === k ? nums : x)));

  const save = useMutation({
    mutationFn: () =>
      api<{ id: string; code: string; name: string; roomsCreated: number }>('/properties', {
        method: 'POST',
        body: {
          name: f.name, code: f.code, city: f.city, address: f.address, mapsUrl: f.mapsUrl || undefined, picUserId: f.picUserId, phone: f.phone || undefined,
          floors: f.floors, roomCapacity: f.autoRooms ? undefined : f.capacity, facilities: fac, photoIds, settings,
          rooms: f.autoRooms ? { layout: layout.map((numbers, i) => ({ floor: i + 1, numbers })).filter((x) => x.numbers.length), roomType: f.roomType, monthlyPrice: f.monthly, dailyPrice: f.daily } : undefined,
        },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['properties'] });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    onError: () => window.scrollTo({ top: 0, behavior: 'smooth' }),
  });

  const submit = () => {
    const e: Record<string, string> = {};
    if (f.name.trim().length < 3) e.name = 'Nama properti wajib diisi.';
    if (!/^[A-Z]{3}$/.test(f.code)) e.code = 'Kode 3 huruf kapital, mis. DPK.';
    else if (existing.data?.some((p) => p.code === f.code)) e.code = `Kode ${f.code} sudah dipakai.`;
    if (f.city.trim().length < 2) e.city = 'Kota wajib diisi.';
    if (f.address.trim().length < 10) e.address = 'Tulis alamat lengkap.';
    if (!f.picUserId) e.picUserId = 'Pilih PIC.';
    if (f.mapsUrl && !/^https?:\/\//.test(f.mapsUrl)) e.mapsUrl = 'Tautan harus diawali https://';
    if (f.phone && !/^0\d{8,13}$/.test(f.phone)) e.phone = 'Nomor diawali 0, 9–14 digit.';
    if (f.floors < 1 || f.floors > 20) e.floors = 'Jumlah lantai 1–20.';
    if (f.autoRooms && total < 1) e.rooms = 'Isi minimal satu kamar.';
    else if (f.autoRooms && problemCount) e.rooms = `${problemCount} nomor kamar perlu diperbaiki (ditandai merah).`;
    if (f.autoRooms && f.monthly < 100_000) e.monthly = 'Harga bulanan minimal Rp 100.000.';
    if (!f.autoRooms && f.capacity < 1) e.capacity = 'Isi kapasitas kamar.';
    if (!/^\d{6,20}$/.test(settings.accountNo ?? '')) e.accountNo = 'Nomor rekening 6–20 digit, wajib untuk invoice.';
    if ((settings.accountName ?? '').trim().length < 3) e.accountName = 'Atas nama rekening wajib diisi.';
    setErrors(e);
    if (Object.keys(e).length === 0) save.mutate();
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const err = (k: string) => (errors[k] ? <span className="small" style={{ color: 'var(--red)' }} role="alert">{errors[k]}</span> : null);
  const done = save.data;

  if (done)
    return (
      <>
        <PageHead title="Tambah properti" sub="Lokasi kost baru beserta aturan, rekening, dan kamar awal" />
        <div className="alert ok row between" role="status">
          <span><b>{done.name}</b> ({done.code}) tersimpan{done.roomsCreated ? ` dengan ${done.roomsCreated} kamar` : ''}. Tercatat di audit log.</span>
          <span className="row">
            <Link href={`/kamar/baru?p=${done.code}`} className="btn sm">Tambah kamar</Link>
            <Link href="/pengaturan" className="btn sm">Tugaskan staff</Link>
            <Link href="/properti" className="btn sm">Ke daftar properti</Link>
          </span>
        </div>
      </>
    );

  return (
    <>
      <PageHead title="Tambah properti" sub="Lokasi kost baru beserta aturan, rekening, dan kamar awal">
        <Link href="/properti" className="btn">Batal</Link>
      </PageHead>
      {Object.keys(errors).length > 0 && <div className="alert red" role="alert">Periksa {Object.keys(errors).length} isian yang ditandai.</div>}
      {save.error && <div className="alert red" role="alert">{errorMessage(save.error)}</div>}
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="span2 stack">
          <div className="card stack">
            <h2>1. Informasi dasar</h2>
            <div className="grid g2">
              <label className="field">Nama properti *<input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="Kost Living Depok" />{err('name')}</label>
              <label className="field">Kode properti *<input value={f.code} maxLength={3} onChange={(e) => set('code', e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))} placeholder="DPK" />{err('code')}<span className="small muted" style={{ fontWeight: 400 }}>Tidak bisa diubah setelah disimpan. Dipakai di nomor invoice, mis. INV-{f.code || 'DPK'}-2701-101</span></label>
              <label className="field">Kota *<input value={f.city} onChange={(e) => set('city', e.target.value)} placeholder="Depok" />{err('city')}</label>
              <label className="field">Tautan Google Maps<input value={f.mapsUrl} onChange={(e) => set('mapsUrl', e.target.value)} placeholder="https://maps.app.goo.gl/…" />{err('mapsUrl')}</label>
              <label className="field span2">Alamat lengkap *<textarea rows={2} value={f.address} onChange={(e) => set('address', e.target.value)} placeholder="Jl. Margonda Raya No. 12, Kel. Pondok Cina, Kec. Beji" />{err('address')}</label>
              <label className="field">PIC / penanggung jawab *
                <select value={f.picUserId} onChange={(e) => set('picUserId', e.target.value)}>
                  <option value="">{users.isPending ? 'Memuat…' : 'Pilih pengguna'}</option>
                  {users.data?.filter((u) => u.isActive).map((u) => <option key={u.id} value={u.id}>{u.name} · {u.role === 'STAFF' ? 'Staff' : u.role === 'OWNER' ? 'Owner' : 'Super Admin'}</option>)}
                </select>
                {err('picUserId')}
              </label>
              <label className="field">No. WhatsApp pengelola<input value={f.phone} inputMode="tel" onChange={(e) => set('phone', e.target.value.replace(/\D/g, ''))} placeholder="0812…" />{err('phone')}</label>
            </div>
          </div>

          <div className="card stack">
            <h2>2. Struktur bangunan & kamar awal</h2>
            <div className="grid g3">
              <label className="field">Jumlah lantai *<input type="number" min={1} max={20} value={f.floors} onChange={(e) => setFloors(Number(e.target.value))} />{err('floors')}</label>
              {f.autoRooms ? (
                <>
                  <label className="field">Kamar per lantai (isi semua)<input type="number" min={1} max={MAX_PER_FLOOR} value={f.perFloor} onChange={(e) => { const v = Number(e.target.value); set('perFloor', v); fillAll(f.floors, v, f.numbering); }} /><span className="small muted" style={{ fontWeight: 400 }}>Jumlah per lantai bisa diubah di bawah.</span></label>
                  <label className="field">Format nomor kamar<select value={f.numbering} onChange={(e) => { const v = e.target.value as Numbering; set('numbering', v); setLayout((l) => generate(l.map((x) => x.length), v)); }}><option value="FLOOR">Lantai + urut (101, 102…)</option><option value="SEQ">Urut (001, 002…)</option></select></label>
                </>
              ) : (
                <label className="field">Kapasitas kamar *<input type="number" min={1} value={f.capacity} onChange={(e) => set('capacity', Number(e.target.value))} />{err('capacity')}</label>
              )}
            </div>
            <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={f.autoRooms} onChange={(e) => set('autoRooms', e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--wood)' }} />Buat {total} kamar otomatis (bisa diubah satu per satu nanti)</label>
            {f.autoRooms && (
              <>
                <div className="grid g3">
                  <label className="field">Tipe default
                    <select value={f.roomType} onChange={(e) => setF((x) => ({ ...x, roomType: e.target.value, monthly: TYPES[e.target.value].monthly, daily: TYPES[e.target.value].daily }))}>
                      {Object.keys(TYPES).map((t) => <option key={t}>{t}</option>)}
                    </select>
                  </label>
                  <MoneyInput label="Harga bulanan" value={f.monthly} onChange={(v) => set('monthly', v ?? 0)} />
                  <MoneyInput label="Harga harian" value={f.daily} onChange={(v) => set('daily', v ?? 0)} />
                </div>
                {err('monthly')}
                <div className="stack" style={{ gap: 10 }}>
                  <div className="row between">
                    <span className="small" style={{ fontWeight: 600 }}>Kamar per lantai · {total} kamar</span>
                    <button type="button" className="btn sm" onClick={() => setLayout((l) => generate(l.map((x) => x.length), f.numbering))}>Isi ulang semua nomor</button>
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
              </>
            )}
          </div>

          <div className="card stack">
            <h2>3. Fasilitas umum</h2>
            <FacilityPicker options={PROPERTY_FACILITIES} value={fac} onChange={setFac} />
          </div>

          <div className="card stack">
            <h2>4. Aturan sewa, tagihan & rekening</h2>
            <SettingsFields value={settings} onChange={setSettings} errors={errors} />
          </div>

          <div className="card stack">
            <h2>5. Foto properti</h2>
            <FileUpload label="Foto tampak depan, lorong, fasilitas" purpose="property_photo" multiple onChange={setPhotoIds} />
          </div>
          <div className="row">
            <button className="btn primary" onClick={submit} disabled={save.isPending}>{save.isPending ? 'Menyimpan…' : 'Simpan properti'}</button>
            <Link href="/properti" className="btn">Batal</Link>
          </div>
        </div>

        <aside className="card stack" style={{ position: 'sticky', top: 16 }} aria-label="Ringkasan properti">
          <h2>Ringkasan</h2>
          <div className="sum">
            <span className="muted">Nama</span><span>{f.name || '—'}</span>
            <span className="muted">Kode</span><span>{f.code || '—'}</span>
            <span className="muted">Kota</span><span>{f.city || '—'}</span>
            <span className="muted">Kamar</span><span>{f.autoRooms ? `${f.floors} lantai · ${total} kamar` : `kapasitas ${f.capacity}`}</span>
            <span className="muted">Harga default</span><span>{f.autoRooms ? rupiah(f.monthly) + '/bln' : 'diatur per kamar'}</span>
            <span className="muted">Check-in / out</span><span>{settings.checkInTime} / {settings.checkOutTime}</span>
            <span className="muted">Jatuh tempo</span><span>tgl {settings.dueDay}, denda {rupiah(settings.lateFeePerDay)}/hari</span>
            <span className="muted">Fasilitas</span><span>{fac.length} dipilih</span>
            <span className="muted">Foto</span><span>{photoIds.length}</span>
          </div>
          {f.autoRooms && <p className="small muted" style={{ margin: 0 }}>Potensi pendapatan sewa penuh: <b style={{ color: 'var(--ink)' }}>{rupiah(total * f.monthly)}</b>/bulan</p>}
          <p className="small muted" style={{ margin: 0 }}>Setelah disimpan, tugaskan staff ke properti ini di Pengguna & Akses.</p>
        </aside>
      </section>
    </>
  );
}

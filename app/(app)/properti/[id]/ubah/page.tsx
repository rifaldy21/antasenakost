'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api/client';
import type { UserRow } from '@/lib/api/access';
import { fileUrl } from '@/lib/api/upload';
import { useProperty, type PropertyDetail, type PropertySettings, type RoomType } from '@/lib/api/property';
import { rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { QueryState } from '@/components/states';
import FileUpload from '@/components/FileUpload';
import { FacilityPicker, MoneyInput, PROPERTY_FACILITIES, SettingsFields } from '@/components/property/fields';

type Msg = { text: string; err?: boolean } | null;
const Note = ({ msg }: { msg: Msg }) => (msg ? <div className={'alert small ' + (msg.err ? 'red' : 'ok')} role="status">{msg.text}</div> : null);

function Photo({ id, onRemove }: { id: string; onRemove: () => void }) {
  const url = useQuery({ queryKey: ['file-url', id], queryFn: () => fileUrl(id), staleTime: 4 * 60_000 });
  return (
    <figure className="stack" style={{ margin: 0, gap: 4, width: 120 }}>
      {url.data ? <img src={url.data.url} alt="Foto properti" style={{ width: 120, height: 90, objectFit: 'cover', borderRadius: 8 }} /> : <div className="skeleton" style={{ width: 120, height: 90 }} />}
      <button type="button" className="btn sm" onClick={onRemove}>Hapus</button>
    </figure>
  );
}

/** S2-03: data dasar properti. Kode tidak bisa diubah (BR-24). */
function InfoCard({ p }: { p: PropertyDetail }) {
  const qc = useQueryClient();
  const users = useQuery({ queryKey: ['users'], queryFn: () => api<UserRow[]>('/users') });
  const [f, setF] = useState({ name: p.name, city: p.city, address: p.address, mapsUrl: p.mapsUrl ?? '', picUserId: p.pic?.id ?? '', phone: p.phone ?? '', floors: p.floors, roomCapacity: p.roomCapacity });
  const [fac, setFac] = useState(p.facilities);
  const [photos, setPhotos] = useState(p.photoIds);
  const [uploaded, setUploaded] = useState<string[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setMsg(null); setF((x) => ({ ...x, [k]: v })); };
  const save = useMutation({
    mutationFn: () =>
      api(`/properties/${p.id}`, {
        method: 'PATCH',
        body: { ...f, mapsUrl: f.mapsUrl || null, phone: f.phone || null, facilities: fac, photoIds: [...new Set([...photos, ...uploaded])] },
      }),
    onSuccess: () => {
      setPhotos((x) => [...new Set([...x, ...uploaded])]);
      void qc.invalidateQueries({ queryKey: ['properties'] });
      void qc.invalidateQueries({ queryKey: ['property', p.id] });
      setMsg({ text: 'Data properti tersimpan dan tercatat di audit log.' });
    },
    onError: (e) => setMsg({ text: errorMessage(e), err: true }),
  });
  const invalid = f.name.trim().length < 3 || f.address.trim().length < 10 || !f.picUserId || f.floors < 1 || f.floors > 20 || (!!f.phone && !/^0\d{8,13}$/.test(f.phone));

  return (
    <section className="card stack">
      <h2>Data properti</h2>
      <div className="grid g2">
        <label className="field">Nama properti *<input value={f.name} onChange={(e) => set('name', e.target.value)} /></label>
        <label className="field">Kode properti<input value={p.code} disabled /><span className="small muted" style={{ fontWeight: 400 }}>Kode tidak bisa diubah karena dipakai di nomor invoice.</span></label>
        <label className="field">Kota *<input value={f.city} onChange={(e) => set('city', e.target.value)} /></label>
        <label className="field">Tautan Google Maps<input value={f.mapsUrl} onChange={(e) => set('mapsUrl', e.target.value)} /></label>
        <label className="field span2">Alamat lengkap *<textarea rows={2} value={f.address} onChange={(e) => set('address', e.target.value)} /></label>
        <label className="field">PIC *
          <select value={f.picUserId} onChange={(e) => set('picUserId', e.target.value)}>
            <option value="">Pilih pengguna</option>
            {users.data?.filter((u) => u.isActive || u.id === f.picUserId).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
        <label className="field">No. WhatsApp pengelola<input value={f.phone} inputMode="tel" onChange={(e) => set('phone', e.target.value.replace(/\D/g, ''))} /></label>
        <label className="field">Jumlah lantai<input type="number" min={1} max={20} value={f.floors} onChange={(e) => set('floors', Number(e.target.value))} /></label>
        <label className="field">Kapasitas kamar<input type="number" min={1} value={f.roomCapacity} onChange={(e) => set('roomCapacity', Number(e.target.value))} /><span className="small muted" style={{ fontWeight: 400 }}>Saat ini {p.occupancy.total} kamar terdaftar.</span></label>
      </div>
      <div className="field">Fasilitas umum<FacilityPicker options={PROPERTY_FACILITIES} value={fac} onChange={setFac} /></div>
      <div className="field">Foto properti
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {photos.map((id) => <Photo key={id} id={id} onRemove={() => setPhotos((x) => x.filter((y) => y !== id))} />)}
          {!photos.length && <span className="small muted" style={{ fontWeight: 400 }}>Belum ada foto.</span>}
        </div>
      </div>
      <FileUpload label="Tambah foto" purpose="property_photo" multiple onChange={setUploaded} />
      <Note msg={msg} />
      <div className="row"><button className="btn primary" disabled={invalid || save.isPending} onClick={() => save.mutate()}>Simpan data properti</button></div>
    </section>
  );
}

/** S2-03: pengaturan per properti; perubahan finansial tercatat di audit (nilai lama & baru). */
function SettingsCard({ p }: { p: PropertyDetail }) {
  const qc = useQueryClient();
  const [s, setS] = useState<PropertySettings>(p.settings);
  const [msg, setMsg] = useState<Msg>(null);
  useEffect(() => {
    if (window.location.hash === '#pengaturan') document.getElementById('pengaturan')?.scrollIntoView();
  }, []);
  const save = useMutation({
    mutationFn: () => api<PropertySettings>(`/properties/${p.id}/settings`, { method: 'PUT', body: s }),
    onSuccess: (next) => {
      setS(next);
      void qc.invalidateQueries({ queryKey: ['property', p.id] });
      void qc.invalidateQueries({ queryKey: ['properties'] });
      setMsg({ text: 'Pengaturan tersimpan. Perubahan dicatat di audit log dengan nilai lama dan baru.' });
    },
    onError: (e) => setMsg({ text: errorMessage(e), err: true }),
  });
  const errors: Record<string, string> = {};
  if (s.dueDay < 1 || s.dueDay > 28) errors.dueDay = 'Tanggal 1–28.';
  if (s.invoiceLeadDays < 1 || s.invoiceLeadDays > 14) errors.invoiceLeadDays = '1–14 hari.';
  if (s.holdHours < 1 || s.holdHours > 168) errors.holdHours = '1–168 jam.';
  if (!/^\d{6,20}$/.test(s.accountNo ?? '')) errors.accountNo = 'Nomor rekening 6–20 digit.';
  return (
    <section className="card stack" id="pengaturan">
      <h2>Pengaturan properti</h2>
      <SettingsFields value={s} onChange={(v) => { setMsg(null); setS(v); }} errors={errors} />
      <Note msg={msg} />
      <div className="row"><button className="btn primary" disabled={Object.keys(errors).length > 0 || save.isPending} onClick={() => save.mutate()}>Simpan pengaturan</button></div>
    </section>
  );
}

function TypeRow({ t, onMsg }: { t: RoomType; onMsg: (m: Msg) => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState({ name: t.name, defaultArea: t.defaultArea, defaultMonthly: t.defaultMonthly, defaultDaily: t.defaultDaily });
  const dirty = JSON.stringify(v) !== JSON.stringify({ name: t.name, defaultArea: t.defaultArea, defaultMonthly: t.defaultMonthly, defaultDaily: t.defaultDaily });
  const done = (text: string) => {
    void qc.invalidateQueries({ queryKey: ['property', t.propertyId] });
    void qc.invalidateQueries({ queryKey: ['room-types', t.propertyId] });
    onMsg({ text });
  };
  const save = useMutation({ mutationFn: () => api(`/room-types/${t.id}`, { method: 'PATCH', body: v }), onSuccess: () => done(`Tipe ${v.name} tersimpan. Harga kamar yang sudah ada tidak berubah.`), onError: (e) => onMsg({ text: errorMessage(e), err: true }) });
  const del = useMutation({ mutationFn: () => api(`/room-types/${t.id}`, { method: 'DELETE' }), onSuccess: () => done(`Tipe ${t.name} dihapus.`), onError: (e) => onMsg({ text: errorMessage(e), err: true }) });
  return (
    <tr>
      <td><input aria-label="Nama tipe" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} style={{ width: 130 }} /></td>
      <td><input aria-label="Luas" type="number" min={4} value={v.defaultArea} onChange={(e) => setV({ ...v, defaultArea: Number(e.target.value) })} style={{ width: 70 }} /></td>
      <td><MoneyInput label={<span className="sr-only">Harga bulanan</span>} value={v.defaultMonthly} onChange={(x) => setV({ ...v, defaultMonthly: x ?? 0 })} /></td>
      <td><MoneyInput label={<span className="sr-only">Harga harian</span>} value={v.defaultDaily} onChange={(x) => setV({ ...v, defaultDaily: x ?? 0 })} /></td>
      <td>{t._count?.rooms ?? 0}</td>
      <td>
        <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
          <button className="btn sm primary" disabled={!dirty || v.defaultMonthly < 100_000 || save.isPending} onClick={() => save.mutate()}>Simpan</button>
          <button className="btn sm danger" disabled={!!t._count?.rooms || del.isPending} title={t._count?.rooms ? 'Masih dipakai kamar' : undefined} onClick={() => confirm(`Hapus tipe ${t.name}?`) && del.mutate()}>Hapus</button>
        </div>
      </td>
    </tr>
  );
}

/** S2-04: master tipe kamar per properti. */
function RoomTypesCard({ propertyId }: { propertyId: string }) {
  const qc = useQueryClient();
  const types = useQuery({ queryKey: ['room-types', propertyId], queryFn: () => api<RoomType[]>('/room-types', { query: { property: propertyId } }) });
  const [msg, setMsg] = useState<Msg>(null);
  const [n, setN] = useState({ name: '', defaultArea: 12, defaultMonthly: 1_500_000, defaultDaily: 150_000 });
  const add = useMutation({
    mutationFn: () => api('/room-types', { method: 'POST', body: { propertyId, ...n } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['room-types', propertyId] });
      setMsg({ text: `Tipe ${n.name} ditambahkan.` });
      setN({ ...n, name: '' });
    },
    onError: (e) => setMsg({ text: errorMessage(e), err: true }),
  });
  return (
    <section className="card stack">
      <h2>Tipe kamar</h2>
      <p className="small muted" style={{ margin: 0 }}>Luas dan harga default dipakai saat menambah kamar. Mengubahnya tidak mengubah harga kamar yang sudah ada; gunakan &ldquo;Ubah harga&rdquo; di halaman Kamar.</p>
      <QueryState query={types}>
        {(list) => (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Nama</th><th>Luas (m²)</th><th>Bulanan</th><th>Harian</th><th>Kamar</th><th><span className="sr-only">Aksi</span></th></tr></thead>
              <tbody>
                {list.map((t) => <TypeRow key={t.id + t.defaultMonthly + t.name} t={t} onMsg={setMsg} />)}
                <tr>
                  <td><input aria-label="Nama tipe baru" placeholder="Tipe baru" value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} style={{ width: 130 }} /></td>
                  <td><input aria-label="Luas tipe baru" type="number" min={4} value={n.defaultArea} onChange={(e) => setN({ ...n, defaultArea: Number(e.target.value) })} style={{ width: 70 }} /></td>
                  <td><MoneyInput label={<span className="sr-only">Harga bulanan tipe baru</span>} value={n.defaultMonthly} onChange={(x) => setN({ ...n, defaultMonthly: x ?? 0 })} /></td>
                  <td><MoneyInput label={<span className="sr-only">Harga harian tipe baru</span>} value={n.defaultDaily} onChange={(x) => setN({ ...n, defaultDaily: x ?? 0 })} /></td>
                  <td>—</td>
                  <td><button className="btn sm" disabled={n.name.trim().length < 2 || n.defaultMonthly < 100_000 || add.isPending} onClick={() => add.mutate()}>+ Tambah</button></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </QueryState>
      <Note msg={msg} />
      {types.data && <p className="small muted" style={{ margin: 0 }}>Termurah {rupiah(Math.min(...types.data.map((t) => t.defaultMonthly)))}/bulan.</p>}
    </section>
  );
}

export default function UbahProperti({ params }: { params: { id: string } }) {
  const property = useProperty(params.id);
  return (
    <>
      <PageHead title={property.data ? `Edit ${property.data.name}` : 'Edit properti'} sub="Perubahan data dan pengaturan tercatat di audit log">
        <Link href="/properti" className="btn">Kembali</Link>
      </PageHead>
      <QueryState query={property}>
        {(p) => (
          <>
            <InfoCard p={p} />
            <SettingsCard p={p} />
            <RoomTypesCard propertyId={p.id} />
          </>
        )}
      </QueryState>
    </>
  );
}

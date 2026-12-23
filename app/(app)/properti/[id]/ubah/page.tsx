'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api/client';
import type { UserRow } from '@/lib/api/access';
import { fileUrl } from '@/lib/api/upload';
import { settingsBody, useProperty, useRooms, type PropertyDetail, type PropertySettings, type RoomType } from '@/lib/api/property';
import { rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { QueryState } from '@/components/states';
import FileUpload from '@/components/FileUpload';
import Modal from '@/components/Modal';
import { useRole } from '@/components/RoleProvider';
import DeleteRoomsDialog from '@/components/room/DeleteRoomsDialog';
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
  // Mengurangi lantai: kamar di lantai yang ditiadakan harus dihapus dulu (backend menolak FLOORS_BELOW_ROOMS).
  const rooms = useRooms(p.id);
  const [deletingAbove, setDeletingAbove] = useState(false);
  const above = useMemo(
    () => (rooms.data ?? []).filter((r) => r.floor > f.floors).sort((a, b) => a.floor - b.floor || a.number.localeCompare(b.number)),
    [rooms.data, f.floors],
  );
  const aboveFloors = [...new Set(above.map((r) => r.floor))];
  const floorsLabel = aboveFloors.length > 1 ? `lantai ${aboveFloors[0]}–${aboveFloors.at(-1)}` : `lantai ${aboveFloors[0]}`;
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
  const invalid = f.name.trim().length < 3 || f.address.trim().length < 10 || !f.picUserId || f.floors < 1 || f.floors > 20 || (!!f.phone && !/^0\d{8,13}$/.test(f.phone)) || above.length > 0;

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
      {above.length > 0 && (
        <div className="alert red small" role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span>
            Jumlah lantai tidak bisa {f.floors} karena {floorsLabel} masih punya {above.length} kamar ({above.map((r) => r.number).join(', ')}).
            Hapus kamar tersebut dulu, atau kembalikan jumlah lantai.
          </span>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn sm danger" onClick={() => setDeletingAbove(true)}>Hapus {above.length} kamar di {floorsLabel}</button>
            <button type="button" className="btn sm" onClick={() => set('floors', Math.max(...above.map((r) => r.floor)))}>Batalkan pengurangan lantai</button>
          </div>
        </div>
      )}
      <DeleteRoomsDialog open={deletingAbove} propertyId={p.id} rooms={above} onClose={() => setDeletingAbove(false)}
        onDeleted={(numbers) => { setDeletingAbove(false); setMsg({ text: `${numbers.length} kamar (${numbers.join(', ')}) dihapus. Klik “Simpan data properti” untuk menyimpan jumlah lantai ${f.floors}.` }); }} />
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
  const [s, setS] = useState<PropertySettings>(() => settingsBody(p.settings));
  const [msg, setMsg] = useState<Msg>(null);
  useEffect(() => {
    if (window.location.hash === '#pengaturan') document.getElementById('pengaturan')?.scrollIntoView();
  }, []);
  const save = useMutation({
    mutationFn: () => api<PropertySettings>(`/properties/${p.id}/settings`, { method: 'PUT', body: settingsBody(s) }),
    onSuccess: (next) => {
      setS(settingsBody(next));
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

const TYPE_COLORS = ['#a9714a', '#d9b07a', '#6f4a2f', '#c98f5a', '#8c7a5b', '#e6c9a1', '#5b3a24'];
type TypeForm = { name: string; defaultArea: number; defaultMonthly: number; defaultDaily: number };
const typeError = (v: TypeForm) =>
  v.name.trim().length < 2 ? 'Nama tipe minimal 2 huruf.'
  : v.defaultArea < 4 || v.defaultArea > 200 ? 'Luas 4–200 m².'
  : v.defaultMonthly < 100_000 ? 'Harga bulanan minimal Rp 100.000.'
  : null;

/** Pilih kamar yang masuk ke tipe ini. Kamar dari tipe lain dipindahkan; harga kamar tidak berubah. */
function AssignRooms({ type, types, propertyId, onClose, onMsg }: { type: RoomType; types: RoomType[]; propertyId: string; onClose: () => void; onMsg: (m: Msg) => void }) {
  const qc = useQueryClient();
  const rooms = useRooms(propertyId);
  const list = useMemo(() => rooms.data ?? [], [rooms.data]);
  const own = useMemo(() => new Set(list.filter((r) => r.roomType.id === type.id).map((r) => r.id)), [list, type.id]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [applyArea, setApplyArea] = useState(false);
  const floors = [...new Set(list.map((r) => r.floor))].sort((a, b) => a - b);
  const added = list.filter((r) => picked.has(r.id) && !own.has(r.id));
  const from = Object.entries(added.reduce<Record<string, number>>((m, r) => ({ ...m, [r.roomType.name]: (m[r.roomType.name] ?? 0) + 1 }), {}));
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  /** Kamar di lantai `f` yang bisa dipindah ke tipe ini (bukan yang sudah bertipe ini). */
  const floorIds = (f: number) => list.filter((r) => r.floor === f && !own.has(r.id)).map((r) => r.id);
  const pickFloor = (f: number) => setPicked((s) => {
    const ids = floorIds(f);
    const all = ids.every((id) => s.has(id));
    const n = new Set(s);
    ids.forEach((id) => (all ? n.delete(id) : n.add(id)));
    return n;
  });
  /** Tombol per lantai: label sesuai aksi berikutnya; nonaktif bila semua kamar lantai itu sudah bertipe ini. */
  const floorButton = (f: number) => {
    const ids = floorIds(f);
    if (!ids.length) return { label: `Semua sudah ${type.name}`, disabled: true };
    if (ids.every((id) => picked.has(id))) return { label: 'Lepas pilihan lantai ini', disabled: false };
    return { label: `Pilih semua lantai ${f} (${ids.length})`, disabled: false };
  };

  const save = useMutation({
    mutationFn: () =>
      api<{ moved: number; resized: number }>(`/room-types/${type.id}/rooms`, {
        method: 'POST',
        body: { roomIds: applyArea ? [...own, ...added.map((r) => r.id)] : added.map((r) => r.id), applyArea },
      }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['room-types', propertyId] });
      void qc.invalidateQueries({ queryKey: ['rooms', propertyId] });
      void qc.invalidateQueries({ queryKey: ['property', propertyId] });
      onMsg({ text: `${r.moved} kamar dipindah ke tipe ${type.name}${r.resized ? `, luas ${r.resized} kamar disamakan ${type.defaultArea} m²` : ''}. Harga kamar tidak berubah.` });
      onClose();
    },
    onError: (e) => onMsg({ text: errorMessage(e), err: true }),
  });

  return (
    <Modal wide open onClose={onClose} title={`Atur kamar · tipe ${type.name}`}
      footer={
        <>
          <span className="small muted" style={{ marginRight: 'auto' }}>
            {added.length ? `${added.length} kamar akan dipindah dari ${from.map(([n, c]) => `${n} (${c})`).join(', ')}` : 'Klik kamar untuk memindahkannya ke tipe ini.'}
          </span>
          <button type="button" className="btn" onClick={onClose}>Batal</button>
          <button type="button" className="btn primary" disabled={(!added.length && !applyArea) || save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Menyimpan…' : 'Simpan'}</button>
        </>
      }>
      <QueryState query={rooms}>
        {() => (
          <div className="stack" style={{ gap: 16 }}>
            <div className="row" style={{ gap: 12 }}>
              {types.map((t, k) => (
                <span key={t.id} className="row small" style={{ gap: 6 }}>
                  <span className="type-dot" style={{ background: TYPE_COLORS[k % TYPE_COLORS.length] }} />{t.name}
                </span>
              ))}
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              Kamar bertanda emas sudah bertipe {type.name}. Untuk mengeluarkannya, buka &ldquo;Atur kamar&rdquo; pada tipe tujuannya.
            </p>
            {floors.map((f) => {
              const fb = floorButton(f);
              return (
              <div key={f} className="stack" style={{ gap: 8 }}>
                <div className="row between">
                  <span className="small" style={{ fontWeight: 600 }}>Lantai {f}</span>
                  <button type="button" className="btn sm" disabled={fb.disabled} title={fb.disabled ? `Semua kamar lantai ${f} sudah bertipe ${type.name}` : undefined} onClick={() => pickFloor(f)}>{fb.label}</button>
                </div>
                <div className="assign-grid">
                  {list.filter((r) => r.floor === f).map((r) => {
                    const mine = own.has(r.id);
                    const on = mine || picked.has(r.id);
                    const k = types.findIndex((t) => t.id === (on ? type.id : r.roomType.id));
                    return (
                      <button key={r.id} type="button" className={'assign-room' + (on ? ' on' : '') + (mine ? ' own' : '')} disabled={mine}
                        aria-pressed={on} title={mine ? `Sudah bertipe ${type.name}` : `Saat ini ${r.roomType.name}`} onClick={() => toggle(r.id)}>
                        <b>{r.number}</b>
                        <span><i className="type-dot" style={{ background: TYPE_COLORS[k % TYPE_COLORS.length] }} />{on ? type.name : r.roomType.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              );
            })}
            <label className="row small" style={{ gap: 8, cursor: 'pointer' }}>
              <input type="checkbox" checked={applyArea} onChange={(e) => setApplyArea(e.target.checked)} />
              Samakan luas semua kamar tipe {type.name} menjadi {type.defaultArea} m²
            </label>
            <div className="alert small">Harga kamar tidak ikut berubah. Gunakan &ldquo;Ubah harga kamar&rdquo; di halaman Kamar bila kamar yang dipindah perlu harga {type.name} ({rupiah(type.defaultMonthly)}/bulan).</div>
          </div>
        )}
      </QueryState>
    </Modal>
  );
}

/** Hasil penerapan harga tipe ke kamar (PATCH /room-types/:id dengan applyToRooms). */
type TypePriceResult = { applied: string[]; pending: string[]; skipped: string[]; approval: { number: string } | null };

const priceResultText = (name: string, r: TypePriceResult | null) => {
  if (!r) return `Tipe ${name} tersimpan. Harga kamar yang sudah ada tidak berubah.`;
  const parts = [`Tipe ${name} tersimpan.`];
  if (r.applied.length) parts.push(`Harga ${r.applied.length} kamar diperbarui.`);
  if (r.pending.length) parts.push(`${r.pending.length} kamar yang pernah disewa (${r.pending.join(', ')}) menunggu persetujuan Owner${r.approval ? ` (${r.approval.number})` : ''}.`);
  if (r.skipped.length) parts.push(`Dilewati karena masih ada perubahan harga yang belum berlaku: ${r.skipped.join(', ')}.`);
  if (!r.applied.length && !r.pending.length && !r.skipped.length) parts.push('Semua kamar tipe ini sudah memakai harga tersebut.');
  return parts.join(' ');
};

function TypeRow({ t, color, onMsg, onAssign }: { t: RoomType; color: string; onMsg: (m: Msg) => void; onAssign: () => void }) {
  const qc = useQueryClient();
  const { can } = useRole();
  const base: TypeForm = { name: t.name, defaultArea: t.defaultArea, defaultMonthly: t.defaultMonthly, defaultDaily: t.defaultDaily };
  const [v, setV] = useState(base);
  const [apply, setApply] = useState(true);
  const dirty = JSON.stringify(v) !== JSON.stringify(base);
  const err = dirty ? typeError(v) : null;
  const count = t._count?.rooms ?? 0;
  const priceDirty = v.defaultMonthly !== base.defaultMonthly || v.defaultDaily !== base.defaultDaily;
  const canApply = count > 0 && can('room.price');
  const done = (text: string) => {
    void qc.invalidateQueries({ queryKey: ['property', t.propertyId] });
    void qc.invalidateQueries({ queryKey: ['room-types', t.propertyId] });
    void qc.invalidateQueries({ queryKey: ['rooms'] });
    onMsg({ text });
  };
  const save = useMutation({
    mutationFn: () => api<{ rooms: TypePriceResult | null }>(`/room-types/${t.id}`, { method: 'PATCH', body: { ...v, name: v.name.trim(), ...(canApply && apply ? { applyToRooms: true } : {}) } }),
    onSuccess: (res) => done(priceResultText(v.name, res?.rooms ?? null)),
    onError: (e) => onMsg({ text: errorMessage(e), err: true }),
  });
  const del = useMutation({ mutationFn: () => api(`/room-types/${t.id}`, { method: 'DELETE' }), onSuccess: () => done(`Tipe ${t.name} dihapus.`), onError: (e) => onMsg({ text: errorMessage(e), err: true }) });
  return (
    <tr>
      <td>
        <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
          <span className="type-dot" style={{ background: color }} />
          <input className="cell-input" aria-label="Nama tipe" value={v.name} maxLength={40} onChange={(e) => setV({ ...v, name: e.target.value })} style={{ width: 150 }} />
        </div>
        {err && <div className="small" style={{ color: 'var(--red)', marginTop: 4 }}>{err}</div>}
      </td>
      <td><input className="cell-input" aria-label="Luas" type="number" min={4} max={200} value={v.defaultArea} onChange={(e) => setV({ ...v, defaultArea: Number(e.target.value) })} style={{ width: 80 }} /></td>
      <td>
        <MoneyInput label={<span className="sr-only">Harga bulanan</span>} value={v.defaultMonthly} onChange={(x) => setV({ ...v, defaultMonthly: x ?? 0 })} />
        {priceDirty && canApply && (
          <label className="small" style={{ display: 'flex', gap: 6, alignItems: 'flex-start', marginTop: 6, maxWidth: 220 }}>
            <input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} />
            <span>Terapkan juga ke {count} kamar tipe ini (kamar yang pernah disewa lewat persetujuan Owner)</span>
          </label>
        )}
      </td>
      <td><MoneyInput label={<span className="sr-only">Harga harian</span>} value={v.defaultDaily} onChange={(x) => setV({ ...v, defaultDaily: x ?? 0 })} /></td>
      <td>
        <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
          <b style={{ minWidth: 22, textAlign: 'right' }}>{count}</b>
          <button type="button" className="btn sm" onClick={onAssign}>Atur kamar</button>
        </div>
      </td>
      <td>
        <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
          <button type="button" className="btn sm primary" disabled={!dirty || !!err || save.isPending} onClick={() => save.mutate()}>Simpan</button>
          <button type="button" className="btn sm danger" disabled={!!count || del.isPending} title={count ? 'Masih dipakai kamar. Pindahkan kamarnya ke tipe lain dulu.' : undefined} onClick={() => confirm(`Hapus tipe ${t.name}?`) && del.mutate()}>Hapus</button>
        </div>
      </td>
    </tr>
  );
}

/** S2-04: master tipe kamar per properti + distribusi kamar per tipe. */
function RoomTypesCard({ propertyId, capacity }: { propertyId: string; capacity: number }) {
  const qc = useQueryClient();
  const types = useQuery({ queryKey: ['room-types', propertyId], queryFn: () => api<RoomType[]>('/room-types', { query: { property: propertyId } }) });
  const [msg, setMsg] = useState<Msg>(null);
  const [assign, setAssign] = useState<string>();
  const empty: TypeForm = { name: '', defaultArea: 16, defaultMonthly: 1_500_000, defaultDaily: 150_000 };
  const [n, setN] = useState(empty);
  const [tried, setTried] = useState(false);
  const nErr = typeError(n);
  const add = useMutation({
    mutationFn: () => api<RoomType>('/room-types', { method: 'POST', body: { propertyId, ...n, name: n.name.trim() } }),
    onSuccess: (t) => {
      void qc.invalidateQueries({ queryKey: ['room-types', propertyId] });
      void qc.invalidateQueries({ queryKey: ['property', propertyId] });
      setMsg({ text: `Tipe ${t.name} ditambahkan. Klik “Atur kamar” pada tipe ini untuk memindahkan kamar yang sudah ada.` });
      setN(empty);
      setTried(false);
    },
    onError: (e) => setMsg({ text: errorMessage(e), err: true }),
  });
  const submit = () => { setTried(true); setMsg(null); if (!nErr) add.mutate(); };

  return (
    <section className="card stack" id="tipe-kamar">
      <div>
        <h2>Tipe kamar</h2>
        <p className="small muted" style={{ margin: '4px 0 0' }}>Luas dan harga default dipakai saat menambah kamar. Mengubahnya tidak mengubah harga kamar yang sudah ada; gunakan &ldquo;Ubah harga&rdquo; di halaman Kamar.</p>
      </div>
      <QueryState query={types}>
        {(list) => {
          const total = list.reduce((a, t) => a + (t._count?.rooms ?? 0), 0);
          const current = list.find((t) => t.id === assign);
          return (
            <>
              {total > 0 && (
                <div className="stack" style={{ gap: 8 }}>
                  <div className="row between small"><b>Distribusi {total} kamar</b><span className="muted">Kapasitas {capacity} kamar</span></div>
                  <div className="type-bar" role="img" aria-label={list.map((t) => `${t.name} ${t._count?.rooms ?? 0} kamar`).join(', ')}>
                    {list.map((t, k) => (t._count?.rooms ? <span key={t.id} style={{ flexGrow: t._count.rooms, background: TYPE_COLORS[k % TYPE_COLORS.length] }} title={`${t.name}: ${t._count.rooms}`} /> : null))}
                  </div>
                  <div className="row small" style={{ gap: 14 }}>
                    {list.map((t, k) => <span key={t.id} className="row" style={{ gap: 6 }}><span className="type-dot" style={{ background: TYPE_COLORS[k % TYPE_COLORS.length] }} />{t.name} <b>{t._count?.rooms ?? 0}</b></span>)}
                  </div>
                </div>
              )}
              <div className="table-wrap">
                <table className="type-table">
                  <thead><tr><th>Nama</th><th>Luas (m²)</th><th>Bulanan</th><th>Harian</th><th>Jumlah kamar</th><th><span className="sr-only">Aksi</span></th></tr></thead>
                  <tbody>
                    {list.map((t, k) => <TypeRow key={t.id + t.defaultMonthly + t.name + t.defaultArea + t.defaultDaily} t={t} color={TYPE_COLORS[k % TYPE_COLORS.length]} onMsg={setMsg} onAssign={() => { setMsg(null); setAssign(t.id); }} />)}
                    {!list.length && <tr><td colSpan={6} className="muted">Belum ada tipe kamar. Tambahkan di bawah.</td></tr>}
                  </tbody>
                </table>
              </div>
              {current && <AssignRooms key={current.id} type={current} types={list} propertyId={propertyId} onClose={() => setAssign(undefined)} onMsg={setMsg} />}
            </>
          );
        }}
      </QueryState>
      <Note msg={msg} />
      <form className="type-add" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        <h3>Tambah tipe kamar</h3>
        <div className="grid g4">
          <label className="field">Nama tipe *<input value={n.name} maxLength={40} placeholder="mis. Deluxe Balkon" onChange={(e) => setN({ ...n, name: e.target.value })} /></label>
          <label className="field">Luas default (m²)<input type="number" min={4} max={200} value={n.defaultArea} onChange={(e) => setN({ ...n, defaultArea: Number(e.target.value) })} /></label>
          <MoneyInput label="Harga bulanan *" value={n.defaultMonthly} onChange={(x) => setN({ ...n, defaultMonthly: x ?? 0 })} />
          <MoneyInput label="Harga harian" value={n.defaultDaily} onChange={(x) => setN({ ...n, defaultDaily: x ?? 0 })} />
        </div>
        {tried && nErr && <div className="small" role="alert" style={{ color: 'var(--red)' }}>{nErr}</div>}
        <div className="row">
          <button type="submit" className="btn primary" disabled={add.isPending}>{add.isPending ? 'Menambahkan…' : '+ Tambah tipe'}</button>
          <span className="small muted">Setelah ditambah, pindahkan kamar yang sudah ada lewat &ldquo;Atur kamar&rdquo;.</span>
        </div>
      </form>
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
            <RoomTypesCard propertyId={p.id} capacity={p.roomCapacity} />
          </>
        )}
      </QueryState>
    </>
  );
}

'use client';
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { properties, type Property, type RoomType } from '@/lib/data';
import { rupiah } from '@/lib/format';
import { addRoomType, assignRoomType, deleteRoomType, isTypeNameTaken, roomKey, updateRoomType, useRoomStore } from '@/lib/room-store';
import { PageHead } from '@/components/ui';
import Modal from '@/components/Modal';
import { useRole } from '@/components/RoleProvider';
import DeleteRoomsDialog from '@/components/room/DeleteRoomsDialog';

type Msg = { text: string; err?: boolean } | null;
const Note = ({ msg }: { msg: Msg }) => (msg ? <div className={'alert small ' + (msg.err ? 'red' : 'ok')} role="status">{msg.text}</div> : null);

const TYPE_COLORS = ['#a9714a', '#d9b07a', '#6f4a2f', '#c98f5a', '#8c7a5b', '#e6c9a1', '#5b3a24'];
type TypeForm = { name: string; area: number; monthly: number; daily: number };
const typeError = (v: TypeForm) =>
  v.name.trim().length < 2 ? 'Nama tipe minimal 2 huruf.'
  : v.area < 4 || v.area > 200 ? 'Luas 4–200 m².'
  : v.monthly < 100_000 ? 'Harga bulanan minimal Rp 100.000.'
  : null;

function MoneyInput({ label, value, onChange, width }: { label: ReactNode; value: number; onChange: (v: number) => void; width?: number }) {
  return (
    <label className="field">{label}
      <input inputMode="numeric" value={value ? value.toLocaleString('id-ID') : ''} placeholder="0" style={width ? { width } : undefined}
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '')) || 0)} />
    </label>
  );
}

/** Pilih kamar yang masuk ke tipe ini. Kamar dari tipe lain dipindahkan; harga kamar tidak berubah. */
function AssignRooms({ type, types, onClose, onMsg }: { type: RoomType; types: RoomType[]; onClose: () => void; onMsg: (m: Msg) => void }) {
  const { rooms } = useRoomStore();
  const list = useMemo(() => rooms.filter((r) => r.propertyId === type.propertyId), [rooms, type.propertyId]);
  const own = useMemo(() => new Set(list.filter((r) => r.typeId === type.id).map(roomKey)), [list, type.id]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [applyArea, setApplyArea] = useState(false);
  const floors = [...new Set(list.map((r) => r.floor))].sort((a, b) => a - b);
  const added = list.filter((r) => picked.has(roomKey(r)) && !own.has(roomKey(r)));
  const from = Object.entries(added.reduce<Record<string, number>>((m, r) => ({ ...m, [r.type]: (m[r.type] ?? 0) + 1 }), {}));
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  /** Kamar di lantai `f` yang bisa dipindah ke tipe ini (bukan yang sudah bertipe ini). */
  const floorIds = (f: number) => list.filter((r) => r.floor === f && !own.has(roomKey(r))).map(roomKey);
  /** Tombol per lantai: label sesuai aksi berikutnya; nonaktif bila semua kamar lantai itu sudah bertipe ini. */
  const floorButton = (f: number) => {
    const ids = floorIds(f);
    if (!ids.length) return { label: `Semua sudah ${type.name}`, disabled: true };
    if (ids.every((id) => picked.has(id))) return { label: 'Lepas pilihan lantai ini', disabled: false };
    return { label: `Pilih semua lantai ${f} (${ids.length})`, disabled: false };
  };
  const pickFloor = (f: number) => setPicked((s) => {
    const ids = floorIds(f);
    const all = ids.every((id) => s.has(id));
    const n = new Set(s);
    ids.forEach((id) => (all ? n.delete(id) : n.add(id)));
    return n;
  });
  const save = () => {
    const r = assignRoomType(type.id, added.map(roomKey), applyArea);
    onMsg({ text: `${r.moved} kamar dipindah ke tipe ${type.name}${r.resized ? `, luas ${r.resized} kamar disamakan ${type.area} m²` : ''}. Harga kamar tidak berubah.` });
    onClose();
  };

  return (
    <Modal wide open onClose={onClose} title={`Atur kamar · tipe ${type.name}`}
      footer={
        <>
          <span className="small muted" style={{ marginRight: 'auto' }}>
            {added.length ? `${added.length} kamar akan dipindah dari ${from.map(([n, c]) => `${n} (${c})`).join(', ')}` : 'Klik kamar untuk memindahkannya ke tipe ini.'}
          </span>
          <button type="button" className="btn" onClick={onClose}>Batal</button>
          <button type="button" className="btn primary" disabled={!added.length && !applyArea} onClick={save}>Simpan</button>
        </>
      }>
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
        {floors.map((f) => { const fb = floorButton(f); return (
          <div key={f} className="stack" style={{ gap: 8 }}>
            <div className="row between">
              <span className="small" style={{ fontWeight: 600 }}>Lantai {f}</span>
              <button type="button" className="btn sm" disabled={fb.disabled} onClick={() => pickFloor(f)}>{fb.label}</button>
            </div>
            <div className="assign-grid">
              {list.filter((r) => r.floor === f).map((r) => {
                const id = roomKey(r);
                const mine = own.has(id);
                const on = mine || picked.has(id);
                const k = types.findIndex((t) => t.id === (on ? type.id : r.typeId));
                return (
                  <button key={id} type="button" className={'assign-room' + (on ? ' on' : '') + (mine ? ' own' : '')} disabled={mine}
                    aria-pressed={on} title={mine ? `Sudah bertipe ${type.name}` : `Saat ini ${r.type}`} onClick={() => toggle(id)}>
                    <b>{r.no}</b>
                    <span><i className="type-dot" style={{ background: TYPE_COLORS[k % TYPE_COLORS.length] }} />{on ? type.name : r.type}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ); })}
        <label className="row small" style={{ gap: 8, cursor: 'pointer' }}>
          <input type="checkbox" checked={applyArea} onChange={(e) => setApplyArea(e.target.checked)} />
          Samakan luas semua kamar tipe {type.name} menjadi {type.area} m²
        </label>
        <div className="alert small">Harga kamar tidak ikut berubah. Gunakan &ldquo;Ubah harga kamar&rdquo; di halaman Kamar bila kamar yang dipindah perlu harga {type.name} ({rupiah(type.monthly)}/bulan).</div>
      </div>
    </Modal>
  );
}

function TypeRow({ t, count, color, onMsg, onAssign }: { t: RoomType; count: number; color: string; onMsg: (m: Msg) => void; onAssign: () => void }) {
  const base: TypeForm = { name: t.name, area: t.area, monthly: t.monthly, daily: t.daily };
  const [v, setV] = useState(base);
  const dirty = JSON.stringify(v) !== JSON.stringify(base);
  const err = dirty ? typeError(v) ?? (isTypeNameTaken(t.propertyId, v.name, t.id) ? `Tipe "${v.name.trim()}" sudah ada.` : null) : null;
  const save = () => { updateRoomType(t.id, { ...v, name: v.name.trim() }); onMsg({ text: `Tipe ${v.name.trim()} tersimpan. Harga kamar yang sudah ada tidak berubah.` }); };
  const del = () => { if (confirm(`Hapus tipe ${t.name}?`)) { deleteRoomType(t.id); onMsg({ text: `Tipe ${t.name} dihapus.` }); } };
  return (
    <tr>
      <td>
        <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
          <span className="type-dot" style={{ background: color }} />
          <input className="cell-input" aria-label="Nama tipe" value={v.name} maxLength={40} onChange={(e) => setV({ ...v, name: e.target.value })} style={{ width: 150 }} />
        </div>
        {err && <div className="small" style={{ color: 'var(--red)', marginTop: 4 }}>{err}</div>}
      </td>
      <td><input className="cell-input" aria-label="Luas" type="number" min={4} max={200} value={v.area} onChange={(e) => setV({ ...v, area: Number(e.target.value) })} style={{ width: 80 }} /></td>
      <td><MoneyInput label={<span className="sr-only">Harga bulanan</span>} value={v.monthly} onChange={(x) => setV({ ...v, monthly: x })} /></td>
      <td><MoneyInput label={<span className="sr-only">Harga harian</span>} value={v.daily} onChange={(x) => setV({ ...v, daily: x })} /></td>
      <td>
        <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
          <b style={{ minWidth: 22, textAlign: 'right' }}>{count}</b>
          <button type="button" className="btn sm" onClick={onAssign}>Atur kamar</button>
        </div>
      </td>
      <td>
        <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
          <button type="button" className="btn sm primary" disabled={!dirty || !!err} onClick={save}>Simpan</button>
          <button type="button" className="btn sm danger" disabled={!!count} title={count ? 'Masih dipakai kamar. Pindahkan kamarnya ke tipe lain dulu.' : undefined} onClick={del}>Hapus</button>
        </div>
      </td>
    </tr>
  );
}

/** Master tipe kamar per properti + distribusi kamar per tipe. */
function RoomTypesCard({ propertyId, capacity }: { propertyId: string; capacity: number }) {
  const { rooms, types } = useRoomStore();
  const list = types.filter((t) => t.propertyId === propertyId);
  const countOf = (id: string) => rooms.filter((r) => r.typeId === id).length;
  const [msg, setMsg] = useState<Msg>(null);
  const [assign, setAssign] = useState<string>();
  const empty: TypeForm = { name: '', area: 16, monthly: 1_500_000, daily: 150_000 };
  const [n, setN] = useState(empty);
  const [tried, setTried] = useState(false);
  const nErr = typeError(n) ?? (isTypeNameTaken(propertyId, n.name) ? `Tipe "${n.name.trim()}" sudah ada di properti ini.` : null);
  const submit = () => {
    setTried(true);
    setMsg(null);
    if (nErr) return;
    addRoomType({ propertyId, ...n, name: n.name.trim() });
    setMsg({ text: `Tipe ${n.name.trim()} ditambahkan. Klik “Atur kamar” pada tipe ini untuk memindahkan kamar yang sudah ada.` });
    setN(empty);
    setTried(false);
  };
  const total = list.reduce((a, t) => a + countOf(t.id), 0);
  const current = list.find((t) => t.id === assign);

  return (
    <section className="card stack" id="tipe-kamar">
      <div>
        <h2>Tipe kamar</h2>
        <p className="small muted" style={{ margin: '4px 0 0' }}>Luas dan harga default dipakai saat menambah kamar. Mengubahnya tidak mengubah harga kamar yang sudah ada; gunakan &ldquo;Ubah harga&rdquo; di halaman Kamar.</p>
      </div>
      {total > 0 && (
        <div className="stack" style={{ gap: 8 }}>
          <div className="row between small"><b>Distribusi {total} kamar</b><span className="muted">Kapasitas {capacity} kamar</span></div>
          <div className="type-bar" role="img" aria-label={list.map((t) => `${t.name} ${countOf(t.id)} kamar`).join(', ')}>
            {list.map((t, k) => (countOf(t.id) ? <span key={t.id} style={{ flexGrow: countOf(t.id), background: TYPE_COLORS[k % TYPE_COLORS.length] }} title={`${t.name}: ${countOf(t.id)}`} /> : null))}
          </div>
          <div className="row small" style={{ gap: 14 }}>
            {list.map((t, k) => <span key={t.id} className="row" style={{ gap: 6 }}><span className="type-dot" style={{ background: TYPE_COLORS[k % TYPE_COLORS.length] }} />{t.name} <b>{countOf(t.id)}</b></span>)}
          </div>
        </div>
      )}
      <div className="table-wrap">
        <table className="type-table">
          <thead><tr><th>Nama</th><th>Luas (m²)</th><th>Bulanan</th><th>Harian</th><th>Jumlah kamar</th><th><span className="sr-only">Aksi</span></th></tr></thead>
          <tbody>
            {list.map((t, k) => <TypeRow key={t.id + t.monthly + t.name + t.area + t.daily} t={t} count={countOf(t.id)} color={TYPE_COLORS[k % TYPE_COLORS.length]} onMsg={setMsg} onAssign={() => { setMsg(null); setAssign(t.id); }} />)}
            {!list.length && <tr><td colSpan={6} className="muted">Belum ada tipe kamar. Tambahkan di bawah.</td></tr>}
          </tbody>
        </table>
      </div>
      {current && <AssignRooms key={current.id} type={current} types={list} onClose={() => setAssign(undefined)} onMsg={setMsg} />}
      <Note msg={msg} />
      <form className="type-add" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        <h3>Tambah tipe kamar</h3>
        <div className="grid g4">
          <label className="field">Nama tipe *<input value={n.name} maxLength={40} placeholder="mis. Deluxe Balkon" onChange={(e) => setN({ ...n, name: e.target.value })} /></label>
          <label className="field">Luas default (m²)<input type="number" min={4} max={200} value={n.area} onChange={(e) => setN({ ...n, area: Number(e.target.value) })} /></label>
          <MoneyInput label="Harga bulanan *" value={n.monthly} onChange={(x) => setN({ ...n, monthly: x })} />
          <MoneyInput label="Harga harian" value={n.daily} onChange={(x) => setN({ ...n, daily: x })} />
        </div>
        {tried && nErr && <div className="small" role="alert" style={{ color: 'var(--red)' }}>{nErr}</div>}
        <div className="row">
          <button type="submit" className="btn primary">+ Tambah tipe</button>
          <span className="small muted">Setelah ditambah, pindahkan kamar yang sudah ada lewat &ldquo;Atur kamar&rdquo;.</span>
        </div>
      </form>
    </section>
  );
}

/** Data properti. Mengurangi lantai: kamar di lantai yang ditiadakan harus dihapus dulu. */
function InfoCard({ p }: { p: Property }) {
  const { can } = useRole();
  const { rooms } = useRoomStore();
  const [floors, setFloors] = useState(p.floors);
  const [deleting, setDeleting] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const above = rooms.filter((r) => r.propertyId === p.id && r.floor > floors).sort((a, b) => a.floor - b.floor || a.no.localeCompare(b.no));
  const aboveFloors = [...new Set(above.map((r) => r.floor))];
  const floorsLabel = aboveFloors.length > 1 ? `lantai ${aboveFloors[0]}–${aboveFloors.at(-1)}` : `lantai ${aboveFloors[0]}`;
  return (
    <section className="card stack">
      <div className="row between">
        <h2>Data properti</h2>
        {can('room.create', p.id) && <Link href={`/kamar/atur?p=${p.id}`} className="btn sm">Pengaturan kamar</Link>}
      </div>
      <div className="grid g2">
        <label className="field">Nama properti<input defaultValue={p.name} /></label>
        <label className="field">Kode<input value={p.id} readOnly /></label>
        <label className="field">Alamat<input defaultValue={p.address} /></label>
        <label className="field">Kota<input defaultValue={p.city} /></label>
        <label className="field">Jumlah lantai<input type="number" min={1} max={20} value={floors} onChange={(e) => { setMsg(null); setFloors(Number(e.target.value)); }} /></label>
        <label className="field">Kapasitas kamar<input type="number" defaultValue={p.rooms} /></label>
      </div>
      {above.length > 0 && (
        <div className="alert red small" role="alert" style={{ flexDirection: 'column', gap: 8 }}>
          <span>Jumlah lantai tidak bisa {floors} karena {floorsLabel} masih punya {above.length} kamar ({above.map((r) => r.no).join(', ')}). Hapus kamar tersebut dulu, atau kembalikan jumlah lantai.</span>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="btn sm danger" onClick={() => setDeleting(true)}>Hapus {above.length} kamar di {floorsLabel}</button>
            <button type="button" className="btn sm" onClick={() => setFloors(Math.max(...above.map((r) => r.floor)))}>Batalkan pengurangan lantai</button>
          </div>
        </div>
      )}
      <Note msg={msg} />
      <div className="row"><button type="button" className="btn primary" disabled={above.length > 0 || floors < 1 || floors > 20} onClick={() => setMsg({ text: `Data ${p.name} tersimpan (${floors} lantai) dan tercatat di audit log.` })}>Simpan data properti</button></div>
      <DeleteRoomsDialog open={deleting} rooms={above} onClose={() => setDeleting(false)}
        onDeleted={(numbers) => { setDeleting(false); setMsg({ text: `${numbers.length} kamar (${numbers.join(', ')}) dihapus. Klik “Simpan data properti” untuk menyimpan jumlah lantai ${floors}.` }); }} />
    </section>
  );
}

export default function UbahProperti({ params }: { params: { id: string } }) {
  const { can } = useRole();
  const p = properties.find((x) => x.id === params.id);
  return (
    <>
      <PageHead title={p ? `Edit ${p.name}` : 'Edit properti'} sub="Perubahan data dan pengaturan tercatat di audit log">
        <Link href="/properti" className="btn">Kembali</Link>
      </PageHead>
      {!p ? (
        <div className="alert red" role="alert">Properti tidak ditemukan.</div>
      ) : !can('property.manage', p.id) ? (
        <div className="alert red" role="alert">Anda tidak punya izin mengubah {p.name}.</div>
      ) : (
        <>
          <InfoCard p={p} />
          <RoomTypesCard propertyId={p.id} capacity={p.rooms} />
        </>
      )}
    </>
  );
}

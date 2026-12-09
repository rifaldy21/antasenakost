'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { properties, rooms as seed, type Room, type RoomStatus } from '@/lib/data';
import { rupiah } from '@/lib/format';
import { Badge, PageHead, roomColors } from '@/components/ui';
import { useRole } from '@/components/RoleProvider';

const statuses: RoomStatus[] = ['Available', 'Reserved', 'Occupied', 'Maintenance', 'Cleaning'];

export default function Kamar() {
  const { def, can } = useRole();
  const myProps = properties.filter((p) => def.scope.includes(p.id));
  const [pid, setPid] = useState(myProps[0].id);
  const [price, setPrice] = useState('');
  const [rooms, setRooms] = useState<Room[]>(seed);
  const [sel, setSel] = useState<string>('101');
  const [reason, setReason] = useState('');
  const [next, setNext] = useState<RoomStatus>('Maintenance');
  const [toast, setToast] = useState('');

  const list = rooms.filter((r) => r.propertyId === pid);
  const floors = useMemo(() => Array.from(new Set(list.map((r) => r.floor))), [list]);
  const room = list.find((r) => r.no === sel) ?? list[0];
  const prop = properties.find((p) => p.id === pid)!;

  const changeStatus = () => {
    if (!reason.trim()) { setToast('Isi alasan perubahan status terlebih dahulu.'); return; }
    setRooms((rs) => rs.map((r) => (r.no === room.no && r.propertyId === pid ? { ...r, status: next } : r)));
    setToast(`Kamar ${room.no} diubah ke ${next}. Tercatat di audit log.`);
    setReason('');
    setTimeout(() => setToast(''), 3000);
  };

  return (
    <>
      <PageHead title="Kamar" sub="Denah status kamar per lantai. Status berubah otomatis dari booking, check-in, dan check-out.">
        {can('room.create', pid) ? <Link href={`/kamar/baru?p=${pid}`} className="btn primary">+ Tambah kamar</Link> : <span className="readonly">{can('room.status', pid) ? 'Tambah kamar: tidak diizinkan di properti ini' : `Mode lihat · ${def.label}`}</span>}
      </PageHead>
      <div className="tabs" role="tablist" aria-label="Properti">
        {myProps.map((p) => (
          <button key={p.id} role="tab" aria-selected={pid === p.id} className={'tab' + (pid === p.id ? ' on' : '')} onClick={() => { setPid(p.id); setSel(seed.find((r) => r.propertyId === p.id)!.no); }}>{p.name}</button>
        ))}
      </div>
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card span2 stack">
          <div className="row between">
            <h2>Denah — {prop.name}</h2>
            <div className="row small" style={{ gap: 12 }}>
              {statuses.map((s) => (
                <span key={s} className="row" style={{ gap: 6 }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: roomColors[s].bg, border: `1px solid ${roomColors[s].bd}` }} />{s} {list.filter((r) => r.status === s).length}</span>
              ))}
            </div>
          </div>
          {floors.map((f) => (
            <div key={f} className="stack" style={{ gap: 8 }}>
              <div className="small muted" style={{ fontWeight: 600 }}>Lantai {f}</div>
              <div className="room-grid">
                {list.filter((r) => r.floor === f).map((r) => (
                  <button key={r.no} className={'room' + (r.no === room.no ? ' sel' : '')} aria-pressed={r.no === room.no} aria-label={`Kamar ${r.no}, ${r.status}`}
                    style={{ background: roomColors[r.status].bg, borderColor: roomColors[r.status].bd }} onClick={() => setSel(r.no)}>
                    <b>{r.no}</b><span>{r.status === 'Maintenance' ? 'Maint.' : r.status}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <aside className="card stack" aria-label="Detail kamar">
          <div className="row between"><h2 style={{ fontSize: 20 }}>Kamar {room.no}</h2><Badge s={room.status} /></div>
          <dl className="dl">
            <dt>Tipe</dt><dd>{room.type} · {room.area} m²</dd>
            <dt>Lantai</dt><dd>{room.floor}</dd>
            <dt>Harga bulanan</dt><dd style={{ fontWeight: 700 }}>{rupiah(room.monthly)}</dd>
            <dt>Harga harian</dt><dd>{rupiah(room.daily)}</dd>
            <dt>Fasilitas</dt><dd>AC, kamar mandi dalam, kasur, meja, lemari, WiFi</dd>
            <dt>Penghuni</dt><dd>{room.tenant ?? '—'}</dd>
          </dl>
          {can('room.status', room.propertyId) && <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
            <h2>Ubah status manual</h2>
            <label className="field">Status baru
              <select value={next} onChange={(e) => setNext(e.target.value as RoomStatus)}>{statuses.map((s) => <option key={s}>{s}</option>)}</select>
            </label>
            <label className="field">Alasan (wajib)<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: AC rusak, menunggu teknisi" /></label>
            <button className="btn primary" onClick={changeStatus}>Simpan perubahan</button>
          </div>}
          {can('room.price', room.propertyId) && <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
            <h2>{def.id === 'owner' ? 'Ubah harga kamar' : 'Ajukan perubahan harga'}</h2>
            <label className="field">Harga bulanan baru (berlaku untuk kontrak baru)<input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} placeholder={String(room.monthly)} /></label>
            <button className="btn" onClick={() => { if (!price) return; setToast(def.id === 'owner' ? `Harga kamar ${room.no} menjadi ${rupiah(Number(price))} untuk kontrak baru.` : `Perubahan harga kamar ${room.no} diajukan ke Owner.`); setPrice(''); setTimeout(() => setToast(''), 3000); }}>{def.id === 'owner' ? 'Simpan harga' : 'Ajukan ke Owner'}</button>
          </div>}
        </aside>
      </section>
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

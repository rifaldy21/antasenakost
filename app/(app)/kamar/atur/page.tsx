'use client';
import Link from 'next/link';
import { useState } from 'react';
import { properties, type Room } from '@/lib/data';
import { roomKey, useRoomStore } from '@/lib/room-store';
import { Badge, PageHead } from '@/components/ui';
import { useRole } from '@/components/RoleProvider';
import { FacilityList } from '@/components/room/facilities';
import { RoomCover } from '@/components/room/Gallery';

/** Kamar dianggap lengkap bila punya foto dan minimal 3 fasilitas. */
const MIN_FACILITIES = 3;
const incomplete = (r: Pick<Room, 'photos' | 'facilities'>) => !r.photos.length || r.facilities.length < MIN_FACILITIES;

export default function PengaturanKamar({ searchParams }: { searchParams: { p?: string } }) {
  const { can } = useRole();
  const list = properties.filter((p) => can('room.create', p.id));
  const [pid, setPid] = useState(list.find((p) => p.id === searchParams.p)?.id ?? list[0]?.id);
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);
  const { rooms } = useRoomStore();
  const property = list.find((p) => p.id === pid);
  const all = rooms.filter((r) => r.propertyId === pid);
  const todo = all.filter(incomplete).length;
  const shown = onlyIncomplete ? all.filter(incomplete) : all;

  return (
    <>
      <PageHead title="Pengaturan kamar" sub="Foto dan fasilitas setiap kamar, ditampilkan ke calon penghuni saat memilih kamar untuk booking.">
        {property && <Link href={`/kamar?p=${property.id}`} className="btn">Lihat denah</Link>}
      </PageHead>
      {!property ? (
        <div className="alert red" role="alert">Anda tidak punya izin mengatur kamar di properti mana pun.</div>
      ) : (
        <>
          {list.length > 1 && (
            <div className="tabs" role="tablist" aria-label="Properti">
              {list.map((p) => (
                <button key={p.id} role="tab" aria-selected={pid === p.id} className={'tab' + (pid === p.id ? ' on' : '')} onClick={() => setPid(p.id)}>{p.name}</button>
              ))}
            </div>
          )}
          <section className="card stack">
            <div className="row between">
              <div>
                <h2>Detail kamar · {property.name}</h2>
                <p className="small muted" style={{ margin: '4px 0 0' }}>
                  {todo ? `${todo} dari ${all.length} kamar belum lengkap (tanpa foto atau kurang dari ${MIN_FACILITIES} fasilitas).` : `Semua ${all.length} kamar sudah punya foto dan fasilitas.`}
                </p>
              </div>
              <label className="row small" style={{ gap: 8, cursor: 'pointer' }}>
                <input type="checkbox" checked={onlyIncomplete} onChange={(e) => setOnlyIncomplete(e.target.checked)} /> Hanya yang belum lengkap
              </label>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Kamar</th><th>Tipe · luas</th><th>Foto</th><th>Fasilitas</th><th>Status</th><th aria-label="Aksi" /></tr></thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={roomKey(r)}>
                      <td>
                        <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
                          <div style={{ width: 64, flex: 'none' }}><RoomCover photo={r.photos[0]} alt={`Kamar ${r.no}`} /></div>
                          <div><b>{r.no}</b><div className="small muted">Lantai {r.floor}</div></div>
                        </div>
                      </td>
                      <td>{r.type} · {r.area} m²</td>
                      <td>{r.photos.length ? `${r.photos.length} foto` : <span style={{ color: 'var(--red)' }}>Belum ada</span>}</td>
                      <td style={{ minWidth: 220 }}><FacilityList items={r.facilities} limit={4} /></td>
                      <td><Badge s={r.status} /></td>
                      <td><Link className={'btn sm' + (incomplete(r) ? ' primary' : '')} href={`/kamar/${roomKey(r)}/ubah`}>{incomplete(r) ? 'Lengkapi' : 'Atur'}</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}

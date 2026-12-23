'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { STATUS_UI, useProperties, useRooms, type PropertySummary } from '@/lib/api/property';
import { Badge, PageHead } from '@/components/ui';
import { QueryState } from '@/components/states';
import { useRole } from '@/components/RoleProvider';
import { FacilityList } from '@/components/room/facilities';
import { RoomCover } from '@/components/room/Gallery';

/** Kamar dianggap lengkap bila punya foto dan minimal 3 fasilitas. */
const MIN_FACILITIES = 3;
const incomplete = (r: { photoIds: string[]; facilities: string[] }) => !r.photoIds.length || r.facilities.length < MIN_FACILITIES;

function RoomTable({ property }: { property: PropertySummary }) {
  const rooms = useRooms(property.id);
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);
  const list = useMemo(() => rooms.data ?? [], [rooms.data]);
  const todo = list.filter(incomplete).length;
  const shown = onlyIncomplete ? list.filter(incomplete) : list;

  return (
    <QueryState query={rooms} empty={{ when: (d) => d.length === 0, title: 'Belum ada kamar di properti ini', action: <Link className="btn primary" href={`/kamar/baru?p=${property.code}`}>+ Tambah kamar</Link> }}>
      {() => (
        <section className="card stack">
          <div className="row between">
            <div>
              <h2>Detail kamar · {property.name}</h2>
              <p className="small muted" style={{ margin: '4px 0 0' }}>
                {todo ? `${todo} dari ${list.length} kamar belum lengkap (tanpa foto atau kurang dari ${MIN_FACILITIES} fasilitas).` : `Semua ${list.length} kamar sudah punya foto dan fasilitas.`}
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
                  <tr key={r.id}>
                    <td>
                      <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
                        <div style={{ width: 64, flex: 'none' }}><RoomCover id={r.photoIds[0]} alt={`Kamar ${r.number}`} /></div>
                        <div><b>{r.number}</b><div className="small muted">Lantai {r.floor}</div></div>
                      </div>
                    </td>
                    <td>{r.roomType.name} · {r.area} m²</td>
                    <td>{r.photoIds.length ? `${r.photoIds.length} foto` : <span style={{ color: 'var(--red)' }}>Belum ada</span>}</td>
                    <td style={{ minWidth: 220 }}><FacilityList items={r.facilities} limit={4} /></td>
                    <td><Badge s={STATUS_UI[r.status]} /></td>
                    <td><Link className={'btn sm' + (incomplete(r) ? ' primary' : '')} href={`/kamar/${r.id}/ubah`}>{incomplete(r) ? 'Lengkapi' : 'Atur'}</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </QueryState>
  );
}

export default function PengaturanKamar() {
  const { can } = useRole();
  const params = useSearchParams();
  const router = useRouter();
  const props = useProperties();
  const list = (props.data ?? []).filter((p) => can('room.create', p.code));
  const property = list.find((p) => p.code === params.get('p')) ?? list[0];

  return (
    <>
      <PageHead title="Pengaturan kamar" sub="Foto dan fasilitas setiap kamar, ditampilkan ke calon penghuni saat memilih kamar untuk booking.">
        {property && <Link href={`/kamar?p=${property.code}`} className="btn">Lihat denah</Link>}
      </PageHead>
      <QueryState query={props} empty={{ when: () => list.length === 0, title: 'Anda tidak punya izin mengatur kamar di properti mana pun' }}>
        {() => (
          <>
            {params.get('disimpan') && <div className="alert ok small" role="status" style={{ marginBottom: 12 }}>Detail kamar {params.get('disimpan')} tersimpan dan tercatat di audit log.</div>}
            {list.length > 1 && (
              <div className="tabs" role="tablist" aria-label="Properti">
                {list.map((p) => (
                  <button key={p.id} role="tab" aria-selected={property?.id === p.id} className={'tab' + (property?.id === p.id ? ' on' : '')} onClick={() => router.replace(`/kamar/atur?p=${p.code}`)}>{p.name}</button>
                ))}
              </div>
            )}
            {property && <RoomTable key={property.id} property={property} />}
          </>
        )}
      </QueryState>
    </>
  );
}

'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { METER_LABEL, properties, type MeterType, type Room } from '@/lib/data';
import { roomKey, updateRoom, useRoomStore } from '@/lib/room-store';
import { PageHead } from '@/components/ui';
import { useRole } from '@/components/RoleProvider';
import { RoomFacilityPicker } from '@/components/room/facilities';
import { photoSrc } from '@/components/room/photos';
import RoomPreview from '@/components/room/RoomPreview';
import DeleteRoomsDialog from '@/components/room/DeleteRoomsDialog';

const MAX_PHOTOS = 20;
type Msg = { text: string; err?: boolean } | null;

function PhotoTile({ photo, index, count, onMove, onCover, onRemove }: { photo: string; index: number; count: number; onMove: (d: -1 | 1) => void; onCover: () => void; onRemove: () => void }) {
  return (
    <figure className="photo-tile">
      <div className="photo-tile-img">
        <img src={photoSrc(photo)} alt={`Foto kamar ${index + 1}`} />
        {index === 0 && <span className="photo-tile-badge">Sampul</span>}
      </div>
      <figcaption className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
        <button type="button" className="btn sm" aria-label="Geser ke kiri" disabled={index === 0} onClick={() => onMove(-1)}>←</button>
        <button type="button" className="btn sm" aria-label="Geser ke kanan" disabled={index === count - 1} onClick={() => onMove(1)}>→</button>
        {index > 0 && <button type="button" className="btn sm" onClick={onCover}>Sampul</button>}
        <button type="button" className="btn sm danger" style={{ marginLeft: 'auto' }} aria-label={`Hapus foto ${index + 1}`} onClick={onRemove}>Hapus</button>
      </figcaption>
    </figure>
  );
}

function RoomForm({ room, propertyName, canDelete }: { room: Room; propertyName: string; canDelete: boolean }) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const { types } = useRoomStore();
  const myTypes = types.filter((t) => t.propertyId === room.propertyId);
  const [typeId, setTypeId] = useState(room.typeId);
  const [area, setArea] = useState(room.area);
  const [meter, setMeter] = useState<MeterType>(room.meter);
  const [meterNo, setMeterNo] = useState(room.meter === 'INCLUDED' ? '' : `32${room.propertyId === 'BGR' ? '01' : '74'}0045${room.no}`);
  const [fac, setFac] = useState(room.facilities);
  const [photos, setPhotos] = useState(room.photos);
  const [msg, setMsg] = useState<Msg>(null);

  const touch = <T,>(fn: (v: T) => void) => (v: T) => { setMsg(null); fn(v); };
  const move = (i: number, d: -1 | 1) => {
    setMsg(null);
    setPhotos((x) => { const y = [...x]; [y[i], y[i + d]] = [y[i + d], y[i]]; return y; });
  };
  /** Mockup: foto dibaca langsung di browser (tidak diunggah ke server). */
  const addFiles = (files: FileList | null) => {
    if (!files?.length) return;
    setMsg(null);
    const urls = Array.from(files).filter((f) => f.type.startsWith('image/')).map((f) => URL.createObjectURL(f));
    setPhotos((x) => [...x, ...urls].slice(0, MAX_PHOTOS));
  };

  const submit = () => {
    if (area < 4 || area > 200) return setMsg({ text: 'Luas kamar 4–200 m².', err: true });
    if (meter !== 'INCLUDED' && meterNo && !/^\d{6,20}$/.test(meterNo)) return setMsg({ text: 'No. meter 6–20 digit angka.', err: true });
    updateRoom(roomKey(room), { typeId, area, meter, facilities: fac, photos });
    setMsg({ text: `Detail kamar ${room.no} tersimpan dan tercatat di audit log.` });
  };

  const type = myTypes.find((t) => t.id === typeId);
  const preview = { ...room, area, meter, facilities: fac, photos, type: type?.name ?? room.type };

  return (
    <section className="grid g3" style={{ alignItems: 'start' }}>
      <div className="span2 stack">
        {msg && <div className={'alert small ' + (msg.err ? 'red' : 'ok')} role="status">{msg.text}</div>}
        <div className="card stack">
          <h2>Foto kamar</h2>
          <p className="small muted" style={{ margin: 0 }}>Foto pertama menjadi sampul di pilihan kamar saat booking. Tampilkan ruangan, kasur, kamar mandi, dan pemandangan jendela.</p>
          {photos.length > 0 ? (
            <div className="photo-grid">
              {photos.map((p, i) => (
                <PhotoTile key={p + i} photo={p} index={i} count={photos.length} onMove={(d) => move(i, d)}
                  onCover={() => touch(setPhotos)([p, ...photos.filter((_, j) => j !== i)])}
                  onRemove={() => touch(setPhotos)(photos.filter((_, j) => j !== i))} />
              ))}
            </div>
          ) : <div className="small muted">Belum ada foto tersimpan.</div>}
          <label className={'btn' + (photos.length >= MAX_PHOTOS ? ' disabled' : '')} style={{ alignSelf: 'flex-start' }}>
            + Tambah foto ({photos.length}/{MAX_PHOTOS})
            <input type="file" accept="image/*" multiple hidden disabled={photos.length >= MAX_PHOTOS} onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
          </label>
        </div>

        <div className="card stack">
          <h2>Fasilitas kamar</h2>
          <RoomFacilityPicker value={fac} onChange={touch(setFac)} />
        </div>

        <div className="card stack">
          <h2>Tipe, luas & listrik</h2>
          <div className="grid g2">
            <label className="field">Tipe kamar
              <select value={typeId} onChange={(e) => touch(setTypeId)(e.target.value)}>
                {myTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <span className="small muted" style={{ fontWeight: 400 }}>Mengganti tipe tidak mengubah harga kamar. Harga diubah lewat “Ubah harga kamar” di denah.</span>
            </label>
            <label className="field">Luas (m²)<input type="number" min={4} max={200} value={area} onChange={(e) => touch(setArea)(Number(e.target.value))} /></label>
            <label className="field">Jenis meter listrik
              <select value={meter} onChange={(e) => touch(setMeter)(e.target.value as MeterType)}>
                {(Object.keys(METER_LABEL) as MeterType[]).map((m) => <option key={m} value={m}>{METER_LABEL[m]}</option>)}
              </select>
            </label>
            <label className="field">No. meter / ID pelanggan<input value={meter === 'INCLUDED' ? '' : meterNo} inputMode="numeric" disabled={meter === 'INCLUDED'} onChange={(e) => touch(setMeterNo)(e.target.value.replace(/\D/g, ''))} /></label>
          </div>
        </div>

        <div className="row">
          <button type="button" className="btn primary" onClick={submit}>Simpan detail kamar</button>
          <Link href={`/kamar?p=${room.propertyId}&r=${room.no}`} className="btn">Kembali ke denah</Link>
        </div>

        {canDelete && (
          <div className="card stack" style={{ borderColor: '#f3c7c7' }}>
            <h2>Hapus kamar</h2>
            <p className="small muted" style={{ margin: 0 }}>Untuk kamar yang salah dibuat atau lantai yang ditiadakan. Hanya kamar yang belum pernah dipakai (tanpa kontrak, catatan meter, atau keluhan) yang bisa dihapus.</p>
            <div className="row"><button type="button" className="btn danger" onClick={() => setDeleting(true)}>Hapus kamar {room.no}</button></div>
            <DeleteRoomsDialog open={deleting} rooms={[room]} onClose={() => setDeleting(false)} onDeleted={() => router.push(`/kamar?p=${room.propertyId}&dihapus=${room.no}`)} />
          </div>
        )}
      </div>

      <aside className="card stack" style={{ position: 'sticky', top: 16 }} aria-label="Pratinjau kamar">
        <div>
          <h2>Pratinjau</h2>
          <p className="small muted" style={{ margin: '4px 0 0' }}>Tampilan untuk calon penghuni saat memilih kamar.</p>
        </div>
        <RoomPreview room={preview} property={propertyName.replace('Kost Living ', '')} />
      </aside>
    </section>
  );
}

export default function UbahKamar({ params }: { params: { id: string } }) {
  const { can } = useRole();
  const { rooms } = useRoomStore();
  const room = rooms.find((r) => roomKey(r) === decodeURIComponent(params.id));
  const prop = properties.find((p) => p.id === room?.propertyId);

  return (
    <>
      <PageHead title={room ? `Pengaturan kamar ${room.no}` : 'Pengaturan kamar'} sub={prop && room ? `${prop.name} · lantai ${room.floor}` : 'Foto, fasilitas, dan data teknis kamar'}>
        {prop && <Link href={`/kamar/atur?p=${prop.id}`} className="btn">Semua kamar</Link>}
      </PageHead>
      {!room || !prop ? (
        <div className="alert red" role="alert">Kamar tidak ditemukan. <Link href="/kamar/atur">Kembali ke daftar kamar</Link></div>
      ) : !can('room.create', prop.id) ? (
        <div className="alert red" role="alert">Anda tidak punya izin mengatur kamar di {prop.name}.</div>
      ) : (
        <RoomForm key={roomKey(room)} room={room} propertyName={prop.name} canDelete={can('property.manage', prop.id)} />
      )}
    </>
  );
}

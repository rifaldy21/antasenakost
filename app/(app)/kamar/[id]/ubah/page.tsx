'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api/client';
import { METER_LABEL, useProperties, useRoom, useRoomTypes, type MeterType, type RoomDetail } from '@/lib/api/property';
import { PageHead } from '@/components/ui';
import { QueryState } from '@/components/states';
import FileUpload from '@/components/FileUpload';
import { useRole } from '@/components/RoleProvider';
import { RoomFacilityPicker } from '@/components/room/facilities';
import { usePhotoUrl } from '@/components/room/Gallery';
import RoomPreview from '@/components/room/RoomPreview';
import DeleteRoomsDialog from '@/components/room/DeleteRoomsDialog';

const MAX_PHOTOS = 20;
type Msg = { text: string; err?: boolean } | null;

function PhotoTile({ id, index, count, onMove, onCover, onRemove }: { id: string; index: number; count: number; onMove: (d: -1 | 1) => void; onCover: () => void; onRemove: () => void }) {
  const url = usePhotoUrl(id);
  return (
    <figure className="photo-tile">
      <div className="photo-tile-img">
        {url ? <img src={url} alt={`Foto kamar ${index + 1}`} /> : <div className="skeleton" style={{ height: '100%', borderRadius: 0 }} />}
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

function RoomForm({ room, propertyName, code, canDelete }: { room: RoomDetail; propertyName: string; code: string; canDelete: boolean }) {
  const qc = useQueryClient();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const types = useRoomTypes(room.propertyId);
  const [typeId, setTypeId] = useState(room.roomType.id);
  const [area, setArea] = useState(room.area);
  const [meter, setMeter] = useState<MeterType>(room.meterType);
  const [meterNo, setMeterNo] = useState(room.meterNo ?? '');
  const [fac, setFac] = useState(room.facilities);
  const [photos, setPhotos] = useState(room.photoIds);
  const [uploaded, setUploaded] = useState<string[]>([]);
  const [uploadKey, setUploadKey] = useState(0);
  const [msg, setMsg] = useState<Msg>(null);

  const allPhotos = [...new Set([...photos, ...uploaded])];
  const touch = <T,>(fn: (v: T) => void) => (v: T) => { setMsg(null); fn(v); };
  const move = (i: number, d: -1 | 1) => {
    setMsg(null);
    setPhotos((x) => { const y = [...x]; [y[i], y[i + d]] = [y[i + d], y[i]]; return y; });
  };

  const save = useMutation({
    mutationFn: () =>
      api<RoomDetail>(`/rooms/${room.id}`, {
        method: 'PATCH',
        body: { roomTypeId: typeId, area, meterType: meter, meterNo: meter === 'INCLUDED' || !meterNo ? null : meterNo, facilities: fac, photoIds: allPhotos },
      }),
    onSuccess: () => {
      setPhotos(allPhotos);
      setUploaded([]);
      setUploadKey((k) => k + 1);
      void qc.invalidateQueries({ queryKey: ['rooms', room.propertyId] });
      void qc.invalidateQueries({ queryKey: ['room', room.id] });
      setMsg({ text: `Detail kamar ${room.number} tersimpan dan tercatat di audit log.` });
    },
    onError: (e) => setMsg({ text: errorMessage(e), err: true }),
  });

  const submit = () => {
    if (area < 4 || area > 200) return setMsg({ text: 'Luas kamar 4–200 m².', err: true });
    if (meter !== 'INCLUDED' && meterNo && !/^\d{6,20}$/.test(meterNo)) return setMsg({ text: 'No. meter 6–20 digit angka.', err: true });
    if (allPhotos.length > MAX_PHOTOS) return setMsg({ text: `Maksimal ${MAX_PHOTOS} foto per kamar.`, err: true });
    save.mutate();
  };

  const type = types.data?.find((t) => t.id === typeId);
  const preview = { ...room, area, meterType: meter, facilities: fac, photoIds: allPhotos, roomType: { name: type?.name ?? room.roomType.name } };

  return (
    <section className="grid g3" style={{ alignItems: 'start' }}>
      <div className="span2 stack">
        {msg && <div className={'alert small ' + (msg.err ? 'red' : 'ok')} role="status">{msg.text}</div>}
        <div className="card stack">
          <h2>Foto kamar</h2>
          <p className="small muted" style={{ margin: 0 }}>Foto pertama menjadi sampul di pilihan kamar saat booking. Tampilkan ruangan, kasur, kamar mandi, dan pemandangan jendela.</p>
          {photos.length > 0 ? (
            <div className="photo-grid">
              {photos.map((id, i) => (
                <PhotoTile key={id} id={id} index={i} count={photos.length} onMove={(d) => move(i, d)}
                  onCover={() => touch(setPhotos)([id, ...photos.filter((x) => x !== id)])}
                  onRemove={() => touch(setPhotos)(photos.filter((x) => x !== id))} />
              ))}
            </div>
          ) : <div className="small muted">Belum ada foto tersimpan.</div>}
          <FileUpload key={uploadKey} label={`Tambah foto (${allPhotos.length}/${MAX_PHOTOS})`} purpose="room_photo" multiple onChange={touch(setUploaded)} />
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
                {(types.data ?? [room.roomType]).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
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
          <button type="button" className="btn primary" disabled={save.isPending} onClick={submit}>{save.isPending ? 'Menyimpan…' : 'Simpan detail kamar'}</button>
          <Link href={`/kamar?p=${code}&r=${room.id}`} className="btn">Kembali ke denah</Link>
        </div>

        {canDelete && (
          <div className="card stack" style={{ borderColor: '#f3c7c7' }}>
            <h2>Hapus kamar</h2>
            <p className="small muted" style={{ margin: 0 }}>
              Untuk kamar yang salah dibuat atau lantai yang ditiadakan. Hanya kamar yang belum pernah dipakai (tanpa kontrak, catatan meter, atau keluhan) yang bisa dihapus.
            </p>
            <div className="row"><button type="button" className="btn danger" onClick={() => setDeleting(true)}>Hapus kamar {room.number}</button></div>
            <DeleteRoomsDialog open={deleting} propertyId={room.propertyId} rooms={[room]} onClose={() => setDeleting(false)}
              onDeleted={() => router.push(`/kamar?p=${code}&dihapus=${room.number}`)} />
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
  const room = useRoom(params.id);
  const props = useProperties();
  const prop = props.data?.find((p) => p.id === room.data?.propertyId);

  return (
    <>
      <PageHead title={room.data ? `Pengaturan kamar ${room.data.number}` : 'Pengaturan kamar'} sub={prop ? `${prop.name} · lantai ${room.data?.floor}` : 'Foto, fasilitas, dan data teknis kamar'}>
        {prop && <Link href={`/kamar/atur?p=${prop.code}`} className="btn">Semua kamar</Link>}
      </PageHead>
      <QueryState query={room}>
        {(r) =>
          !prop ? null : !can('room.create', prop.code) ? (
            <div className="alert red" role="alert">Anda tidak punya izin mengatur kamar di {prop.name}.</div>
          ) : (
            <RoomForm key={r.id} room={r} propertyName={prop.name} code={prop.code} canDelete={can('property.manage', prop.code)} />
          )
        }
      </QueryState>
    </>
  );
}

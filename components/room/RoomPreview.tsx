'use client';
import { METER_LABEL, type Room } from '@/lib/data';
import { rupiah } from '@/lib/format';
import { FacilityList } from './facilities';
import { Gallery } from './Gallery';

export type PreviewRoom = Pick<Room, 'no' | 'floor' | 'area' | 'monthly' | 'daily' | 'facilities' | 'meter' | 'photos' | 'type'>;

/** Detail kamar seperti yang dilihat calon penghuni: foto, spesifikasi, fasilitas. */
export default function RoomPreview({ room, property }: { room: PreviewRoom; property?: string }) {
  const title = `Kamar ${room.no}`;
  return (
    <div className="room-preview">
      <Gallery photos={room.photos} alt={`${title}${property ? ` · ${property}` : ''}`} />
      <div className="stack" style={{ gap: 14 }}>
        <div>
          <div className="room-preview-kicker">{room.type}{property ? ` · ${property}` : ''}</div>
          <div className="row between" style={{ alignItems: 'baseline' }}>
            <h3 className="room-preview-title">{title}</h3>
            <span className="room-preview-price">{rupiah(room.monthly)}<span>/bulan</span></span>
          </div>
        </div>
        <div className="room-specs">
          <div><span>Luas</span><b>{room.area} m²</b></div>
          <div><span>Lantai</span><b>{room.floor}</b></div>
          <div><span>Listrik</span><b>{METER_LABEL[room.meter].replace(/ \(.*\)$/, '')}</b></div>
          {room.daily ? <div><span>Harian</span><b>{rupiah(room.daily)}</b></div> : null}
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <h4 className="room-preview-sub">Fasilitas kamar</h4>
          <FacilityList items={room.facilities} />
        </div>
      </div>
    </div>
  );
}

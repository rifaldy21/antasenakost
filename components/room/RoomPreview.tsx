'use client';
import { METER_LABEL, type MeterType } from '@/lib/api/property';
import { rupiah } from '@/lib/format';
import { FacilityList } from './facilities';
import { RoomPhotos } from './Gallery';

export interface PreviewRoom {
  number: string;
  floor: number;
  area: number;
  monthlyPrice: number;
  dailyPrice?: number;
  facilities: string[];
  meterType: MeterType;
  photoIds: string[];
  roomType: { name: string };
}

/** Detail kamar seperti yang dilihat calon penghuni: foto, spesifikasi, fasilitas. */
export default function RoomPreview({ room, property }: { room: PreviewRoom; property?: string }) {
  const title = `Kamar ${room.number}`;
  return (
    <div className="room-preview">
      <RoomPhotos ids={room.photoIds} alt={`${title}${property ? ` · ${property}` : ''}`} />
      <div className="stack" style={{ gap: 14 }}>
        <div>
          <div className="room-preview-kicker">{room.roomType.name}{property ? ` · ${property}` : ''}</div>
          <div className="row between" style={{ alignItems: 'baseline' }}>
            <h3 className="room-preview-title">{title}</h3>
            <span className="room-preview-price">{rupiah(room.monthlyPrice)}<span>/bulan</span></span>
          </div>
        </div>
        <div className="room-specs">
          <div><span>Luas</span><b>{room.area} m²</b></div>
          <div><span>Lantai</span><b>{room.floor}</b></div>
          <div><span>Listrik</span><b>{METER_LABEL[room.meterType].replace(/ \(.*\)$/, '')}</b></div>
          {room.dailyPrice ? <div><span>Harian</span><b>{rupiah(room.dailyPrice)}</b></div> : null}
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <h4 className="room-preview-sub">Fasilitas kamar</h4>
          <FacilityList items={room.facilities} />
        </div>
      </div>
    </div>
  );
}

import type { RoomStatus } from '@prisma/client';

/** Nomor lokal (08…) / internasional (+62…, 62…) → format wa.me (62…). Null bila tidak valid. */
export function toWhatsAppNumber(phone?: string | null): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (!digits) return null;
  const intl = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits.startsWith('62')
      ? digits
      : null;
  return intl && /^62\d{8,13}$/.test(intl) ? intl : null;
}

interface RoomInput {
  number: string;
  floor: number;
  area: number;
  status: RoomStatus;
  facilities: string[];
  roomTypeId: string;
}
/** Batas foto per tipe kamar di katalog publik. */
export const MAX_TYPE_PHOTOS = 12;

/**
 * Foto sebuah tipe kamar = gabungan foto kamar-kamar bertipe itu (urut lantai & nomor, tanpa duplikat).
 * Foto dari kamar lain tipe atau properti lain tidak pernah ikut.
 */
export function typePhotoIds(
  rooms: (Pick<RoomInput, 'roomTypeId' | 'floor' | 'number'> & {
    photoIds: string[];
  })[],
  roomTypeId: string,
  max = MAX_TYPE_PHOTOS,
): string[] {
  const ids = rooms
    .filter((r) => r.roomTypeId === roomTypeId)
    .sort((a, b) => a.floor - b.floor || a.number.localeCompare(b.number))
    .flatMap((r) => r.photoIds);
  return [...new Set(ids)].slice(0, max);
}

interface TypeInput {
  id: string;
  name: string;
}

/**
 * Ringkasan tipe kamar untuk katalog publik: tanpa harga, tanpa data penghuni.
 * Hanya kamar berstatus AVAILABLE yang dihitung "tersedia"; tipe tanpa kamar tidak ditampilkan.
 */
export function summarizeRoomTypes(types: TypeInput[], rooms: RoomInput[]) {
  return types
    .map((t) => {
      const list = rooms
        .filter((r) => r.roomTypeId === t.id)
        .sort((a, b) => a.floor - b.floor || a.number.localeCompare(b.number));
      const areas = list.map((r) => r.area);
      return {
        id: t.id,
        name: t.name,
        area: list.length
          ? { min: Math.min(...areas), max: Math.max(...areas) }
          : null,
        facilities: [...new Set(list.flatMap((r) => r.facilities))],
        floors: [...new Set(list.map((r) => r.floor))],
        total: list.length,
        available: list.filter((r) => r.status === 'AVAILABLE').length,
        rooms: list.map((r) => ({
          number: r.number,
          floor: r.floor,
          area: r.area,
          available: r.status === 'AVAILABLE',
        })),
      };
    })
    .filter((t) => t.total > 0);
}

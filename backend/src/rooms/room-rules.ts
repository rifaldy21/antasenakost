import type { RoomStatus } from '@prisma/client';

/** BR-23: 3–4 digit, boleh diakhiri satu huruf kapital (118, 118A, 0101). */
export const ROOM_NUMBER_RE = /^\d{3,4}[A-Z]?$/;
export const MIN_MONTHLY_PRICE = 100_000;
export const MAX_BULK_ROOMS = 30;

export type Numbering = 'FLOOR' | 'SEQ';

/**
 * FR-M2-04: nomor kamar otomatis.
 * - FLOOR: lantai + urut 2 digit (101, 102, …, 1250).
 * - SEQ: urut 3 digit lintas lantai (001, 002, …).
 */
export function generateRoomNumbers(
  floors: number,
  perFloor: number,
  numbering: Numbering,
) {
  const out: { number: string; floor: number }[] = [];
  for (let f = 1; f <= floors; f++) {
    for (let i = 1; i <= perFloor; i++) {
      const number =
        numbering === 'FLOOR'
          ? `${f}${String(i).padStart(2, '0')}`
          : String((f - 1) * perFloor + i).padStart(3, '0');
      out.push({ number, floor: f });
    }
  }
  return out;
}

/** Nomor untuk mode "banyak sekaligus" di satu lantai: 105, 106, … */
export const bulkNumbers = (floor: number, start: number, count: number) =>
  Array.from(
    { length: count },
    (_, i) => `${floor}${String(start + i).padStart(2, '0')}`,
  );

/**
 * Transisi status kamar yang boleh dilakukan **manual** (Analisis 7.1, T-15).
 * Reserved/Occupied dari Available, dan Cleaning dari Occupied, hanya terjadi otomatis
 * lewat booking, check-in, dan check-out.
 */
const MANUAL: Record<RoomStatus, RoomStatus[]> = {
  AVAILABLE: ['MAINTENANCE', 'CLEANING'],
  RESERVED: [],
  OCCUPIED: ['MAINTENANCE'],
  CLEANING: ['AVAILABLE', 'MAINTENANCE'],
  MAINTENANCE: ['AVAILABLE', 'OCCUPIED'],
};

/**
 * Status tujuan yang valid untuk perubahan manual.
 * `occupied` = kamar masih punya kontrak berjalan (sudah check-in): perbaikan selesai
 * harus kembali ke Occupied, bukan Available — dan sebaliknya.
 */
export function manualTargets(
  from: RoomStatus,
  occupied: boolean,
): RoomStatus[] {
  return MANUAL[from].filter((to) => {
    if (from === 'MAINTENANCE' && to === 'AVAILABLE') return !occupied;
    if (from === 'MAINTENANCE' && to === 'OCCUPIED') return occupied;
    return true;
  });
}

export const ROOM_STATUS_LABEL: Record<RoomStatus, string> = {
  AVAILABLE: 'Available',
  RESERVED: 'Reserved',
  OCCUPIED: 'Occupied',
  MAINTENANCE: 'Maintenance',
  CLEANING: 'Cleaning',
};

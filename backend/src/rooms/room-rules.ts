import type { RoomStatus } from '@prisma/client';

/** BR-23 (dilonggarkan): 1–5 karakter huruf kapital/angka (118, 118A, A1, B12). Batas 5 = kolom VarChar(5). */
export const ROOM_NUMBER_RE = /^[A-Z0-9]{1,5}$/;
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

/** Data yang menentukan apakah kamar boleh dihapus permanen. */
export interface RoomDeleteCheck {
  number: string;
  status: RoomStatus;
  contracts: number;
  meterReadings: number;
  tickets: number;
  pendingApprovals: number;
}

/**
 * Alasan kamar TIDAK boleh dihapus (kosong = boleh).
 * Kamar yang pernah dipakai (kontrak/booking, meter, keluhan) menjadi rujukan tagihan & laporan,
 * jadi tidak dihapus. Riwayat status dan perubahan harga ikut terhapus bersama kamar.
 */
export function roomDeleteBlockers(r: RoomDeleteCheck): string[] {
  const reasons: string[] = [];
  if (r.status === 'OCCUPIED' || r.status === 'RESERVED')
    reasons.push(r.status === 'OCCUPIED' ? 'sedang terisi' : 'sedang dipesan');
  if (r.contracts) reasons.push('punya riwayat kontrak/booking');
  if (r.meterReadings) reasons.push('punya catatan meter listrik');
  if (r.tickets) reasons.push('punya riwayat keluhan');
  if (r.pendingApprovals)
    reasons.push('ada pengajuan yang menunggu persetujuan');
  return reasons;
}

/** Batas kamar per lantai saat membuat properti (sama dengan input "kamar per lantai"). */
export const MAX_ROOMS_PER_FLOOR = 50;

/**
 * Susunan kamar per lantai yang diatur manual (jumlah & nomor bebas per lantai).
 * @returns daftar kamar urut lantai, atau pesan kesalahan bila ada yang tidak valid.
 */
export function layoutRooms(
  layout: { floor: number; numbers: string[] }[],
  floors: number,
): { rooms: { number: string; floor: number }[]; errors: string[] } {
  const errors: string[] = [];
  const seen = new Map<string, number>();
  const floorSeen = new Set<number>();
  const rooms: { number: string; floor: number }[] = [];
  for (const l of [...layout].sort((a, b) => a.floor - b.floor)) {
    if (l.floor < 1 || l.floor > floors)
      errors.push(`Lantai ${l.floor} di luar jumlah lantai (1–${floors}).`);
    if (floorSeen.has(l.floor))
      errors.push(`Lantai ${l.floor} tertulis dua kali.`);
    floorSeen.add(l.floor);
    if (l.numbers.length > MAX_ROOMS_PER_FLOOR)
      errors.push(`Lantai ${l.floor}: maksimal ${MAX_ROOMS_PER_FLOOR} kamar.`);
    for (const raw of l.numbers) {
      const number = raw.trim().toUpperCase();
      if (!ROOM_NUMBER_RE.test(number))
        errors.push(
          `Nomor "${raw}" di lantai ${l.floor} tidak valid (1–5 karakter, huruf atau angka saja).`,
        );
      else if (seen.has(number))
        errors.push(
          `Nomor ${number} dipakai dua kali (lantai ${seen.get(number)} dan ${l.floor}).`,
        );
      else seen.set(number, l.floor);
      rooms.push({ number, floor: l.floor });
    }
  }
  if (!rooms.length && !errors.length) errors.push('Isi minimal satu kamar.');
  return { rooms, errors };
}

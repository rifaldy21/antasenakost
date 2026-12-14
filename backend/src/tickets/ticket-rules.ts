import type {
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from '@prisma/client';

/** FR-M12-02: batas waktu respons per urgensi (jam). */
export const SLA_HOURS: Record<TicketPriority, number> = {
  EMERGENCY: 4,
  HIGH: 24,
  MEDIUM: 48,
  LOW: 72,
};

export const slaDueAt = (priority: TicketPriority, from = new Date()) =>
  new Date(from.getTime() + SLA_HOURS[priority] * 3_600_000);

/** Tiket yang masih perlu ditangani staff (SLA berjalan). */
export const ACTIVE_STATUSES: TicketStatus[] = [
  'NEW',
  'IN_PROGRESS',
  'WAITING_PARTS',
];

export const isActive = (s: TicketStatus) => ACTIVE_STATUSES.includes(s);

/** SLA terlewat: masih aktif dan batas waktunya sudah lewat (FR-M12-11). */
export const isSlaBreached = (
  t: { status: TicketStatus; slaDueAt: Date },
  now = new Date(),
) => isActive(t.status) && t.slaDueAt.getTime() < now.getTime();

/**
 * Status yang boleh dipilih staff (FR-M12-06). Baru hanya keluar lewat penugasan/aksi staff,
 * Ditutup hanya lewat rating penghuni atau tutup otomatis (BR-21).
 */
const STAFF_TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  NEW: ['IN_PROGRESS', 'WAITING_PARTS', 'RESOLVED'],
  IN_PROGRESS: ['WAITING_PARTS', 'RESOLVED'],
  WAITING_PARTS: ['IN_PROGRESS', 'RESOLVED'],
  RESOLVED: ['IN_PROGRESS'],
  CLOSED: [],
};

export const staffTargets = (from: TicketStatus) => STAFF_TRANSITIONS[from];

/** Tutup otomatis (BR-21, T-20): Selesai sejak lebih dari `days` hari tanpa respons penghuni. */
export const autoCloseBefore = (days: number, now = new Date()) =>
  new Date(now.getTime() - days * 86_400_000);

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  NEW: 'Baru',
  IN_PROGRESS: 'Diproses',
  WAITING_PARTS: 'Menunggu suku cadang',
  RESOLVED: 'Selesai',
  CLOSED: 'Ditutup',
};

export const TICKET_PRIORITY_LABEL: Record<TicketPriority, string> = {
  EMERGENCY: 'Darurat',
  HIGH: 'Tinggi',
  MEDIUM: 'Sedang',
  LOW: 'Rendah',
};

export const TICKET_CATEGORY_LABEL: Record<TicketCategory, string> = {
  WATER: 'Air',
  AC: 'AC',
  ELECTRICITY: 'Listrik',
  INTERNET: 'Internet',
  FURNITURE: 'Perabot',
  CLEANLINESS: 'Kebersihan',
  SECURITY: 'Keamanan',
  OTHER: 'Lainnya',
};

/** Urutan daftar (FR-M12-04): urgensi tertinggi dulu. */
export const PRIORITY_ORDER: TicketPriority[] = [
  'EMERGENCY',
  'HIGH',
  'MEDIUM',
  'LOW',
];

/** Lama (jam, 1 desimal) dari `from` ke `to`, untuk KPI kecepatan respons. */
export const hoursBetween = (from: Date, to: Date) =>
  Math.round(((to.getTime() - from.getTime()) / 3_600_000) * 10) / 10;

/** Nilai rata-rata 1 desimal; null bila belum ada nilai. */
export function averageRating(ratings: (number | null)[]): number | null {
  const r = ratings.filter((x): x is number => typeof x === 'number');
  if (!r.length) return null;
  return Math.round((r.reduce((s, x) => s + x, 0) / r.length) * 10) / 10;
}

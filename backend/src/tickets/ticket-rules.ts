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

// ─── KPI penyelesaian tugas per petugas ───

/** Rentang satu bulan WIB untuk periode "YYYY-MM": [awal, awal bulan berikutnya). */
export function monthRange(month: string): { from: Date; to: Date } {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const next =
    m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return {
    from: new Date(`${month}-01T00:00:00+07:00`),
    to: new Date(`${next}-01T00:00:00+07:00`),
  };
}

export interface KpiTicket {
  assignee: { id: string; name: string };
  status: TicketStatus;
  createdAt: Date;
  slaDueAt: Date;
  resolvedAt: Date | null;
  rating: number | null;
}

export interface KpiRow {
  assignee: { id: string; name: string };
  /** Keluhan masuk di periode yang ditugaskan ke petugas. */
  assigned: number;
  /** Diselesaikan (Selesai/Ditutup) di periode. */
  resolved: number;
  /** Masih aktif saat ini (tidak terikat periode). */
  open: number;
  /** Masih aktif dan sudah melewati batas SLA. */
  overdue: number;
  /** Persen selesai = selesai ÷ (selesai + masih aktif). */
  completionPct: number | null;
  /** Rata-rata jam dari laporan masuk sampai selesai. */
  avgResolveHours: number | null;
  /** Persen keluhan selesai sebelum batas SLA. */
  onTimePct: number | null;
  rating: number | null;
  ratingCount: number;
}

const pct = (n: number, d: number) =>
  d ? Math.round((n / d) * 1000) / 10 : null;

function kpiOf(
  assignee: KpiRow['assignee'],
  rows: KpiTicket[],
  range: { from: Date; to: Date },
  now: Date,
): KpiRow {
  const inRange = (d: Date | null) => !!d && d >= range.from && d < range.to;
  const done = rows.filter((t) => !isActive(t.status) && inRange(t.resolvedAt));
  const open = rows.filter((t) => isActive(t.status));
  const hours = done.map((t) => hoursBetween(t.createdAt, t.resolvedAt!));
  const rated = done.map((t) => t.rating).filter((r) => r !== null);
  return {
    assignee,
    assigned: rows.filter((t) => inRange(t.createdAt)).length,
    resolved: done.length,
    open: open.length,
    overdue: open.filter((t) => isSlaBreached(t, now)).length,
    completionPct: pct(done.length, done.length + open.length),
    avgResolveHours: hours.length
      ? Math.round((hours.reduce((s, h) => s + h, 0) / hours.length) * 10) / 10
      : null,
    onTimePct: pct(
      done.filter((t) => t.resolvedAt! <= t.slaDueAt).length,
      done.length,
    ),
    rating: averageRating(rated),
    ratingCount: rated.length,
  };
}

/** KPI per petugas (urut penyelesaian terbanyak) dan total semua petugas. */
export function ticketKpi(
  tickets: KpiTicket[],
  range: { from: Date; to: Date },
  now = new Date(),
): { rows: KpiRow[]; total: Omit<KpiRow, 'assignee'> } {
  const by = new Map<string, KpiTicket[]>();
  for (const t of tickets) {
    by.set(t.assignee.id, [...(by.get(t.assignee.id) ?? []), t]);
  }
  const rows = [...by.values()]
    .map((list) => kpiOf(list[0].assignee, list, range, now))
    .sort(
      (a, b) =>
        b.resolved - a.resolved ||
        a.assignee.name.localeCompare(b.assignee.name, 'id'),
    );
  const total: Partial<KpiRow> = kpiOf(
    { id: '', name: 'Semua petugas' },
    tickets,
    range,
    now,
  );
  delete total.assignee;
  return { rows, total: total as Omit<KpiRow, 'assignee'> };
}

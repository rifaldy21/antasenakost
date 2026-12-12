import type { InvoiceLineType, RoomStatus } from '@prisma/client';
import { daysBetween } from '../common/time/jakarta';
import { addMonths } from '../contracts/contract-rules';

/**
 * Aturan laporan & dashboard (S6-02, S6-04). Fungsi murni agar angka dashboard, laporan, dan ekspor
 * dihitung dengan cara yang sama.
 */

const BULAN = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

/** "2026-12" → "Desember 2026" */
export const monthLabel = (month: string) =>
  `${BULAN[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
/** "2026-12" → "Des 26" (label grafik). */
export const monthShort = (month: string) =>
  `${BULAN[Number(month.slice(5, 7)) - 1].slice(0, 3)} ${month.slice(2, 4)}`;

/** Daftar bulan "YYYY-MM" dari `from` sampai `to` (inklusif). */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (
    let m = from;
    m <= to && out.length < 120;
    m = addMonths(m + '-01', 1).slice(0, 7)
  )
    out.push(m);
  return out;
}

/** Rentang instant [awal bulan `from`, awal bulan setelah `to`) dalam WIB. */
export function monthBounds(from: string, to: string) {
  return {
    start: new Date(`${from}-01T00:00:00+07:00`),
    end: new Date(`${addMonths(to + '-01', 1)}T00:00:00+07:00`),
  };
}

/** N bulan terakhir sampai bulan `today` (inklusif). */
export function lastMonths(today: string, n: number) {
  const to = today.slice(0, 7);
  return { from: addMonths(to + '-01', -(n - 1)).slice(0, 7), to };
}

// ─── Pendapatan ───

export type RevenueComponent =
  'rent' | 'bookingFee' | 'electricity' | 'water' | 'lateFee' | 'other';

export const REVENUE_COMPONENTS: RevenueComponent[] = [
  'rent',
  'bookingFee',
  'electricity',
  'water',
  'lateFee',
  'other',
];

export const REVENUE_LABEL: Record<RevenueComponent, string> = {
  rent: 'Sewa',
  bookingFee: 'Booking fee',
  electricity: 'Listrik',
  water: 'Air',
  lateFee: 'Denda',
  other: 'Lain-lain',
};

/**
 * Komponen pendapatan per jenis baris invoice. Deposit bukan pendapatan (titipan), jadi tidak dihitung.
 * Diskon, credit note, dan potongan booking fee mengurangi sewa; booking fee sendiri diakui saat dibayar.
 */
export const LINE_COMPONENT: Record<InvoiceLineType, RevenueComponent | null> =
  {
    RENT: 'rent',
    DISCOUNT: 'rent',
    CREDIT_NOTE: 'rent',
    BOOKING_FEE_CREDIT: 'rent',
    ELECTRICITY: 'electricity',
    WATER: 'water',
    LATE_FEE: 'lateFee',
    LATE_FEE_WAIVER: 'lateFee',
    SHORTFALL: 'other',
    OTHER: 'other',
    DEPOSIT: null,
  };

export type RevenueRow = Record<RevenueComponent, number> & { total: number };

export const emptyRevenue = (): RevenueRow => ({
  rent: 0,
  bookingFee: 0,
  electricity: 0,
  water: 0,
  lateFee: 0,
  other: 0,
  total: 0,
});

export function addRevenue(
  row: RevenueRow,
  component: RevenueComponent | null,
  amount: number,
) {
  if (!component) return;
  row[component] += amount;
  row.total += amount;
}

// ─── Okupansi ───

export type StatusCounts = Record<Lowercase<RoomStatus>, number> & {
  total: number;
};

export const emptyCounts = (): StatusCounts => ({
  total: 0,
  available: 0,
  reserved: 0,
  occupied: 0,
  maintenance: 0,
  cleaning: 0,
});

export function addCounts(a: StatusCounts, b: StatusCounts): StatusCounts {
  const out = emptyCounts();
  for (const k of Object.keys(out) as (keyof StatusCounts)[])
    out[k] = a[k] + b[k];
  return out;
}

/** Okupansi = kamar Occupied / semua kamar, 1 desimal (Reserved belum dihitung terisi). */
export const occupancyPct = (c: { occupied: number; total: number }) =>
  c.total ? Math.round((c.occupied / c.total) * 1000) / 10 : 0;

// ─── Tunggakan (aging) ───

export type AgingBucket = 'current' | 'd1_7' | 'd8_30' | 'd31_60' | 'd60';
export const AGING_BUCKETS: AgingBucket[] = [
  'current',
  'd1_7',
  'd8_30',
  'd31_60',
  'd60',
];
export const AGING_LABEL: Record<AgingBucket, string> = {
  current: 'Belum jatuh tempo',
  d1_7: '1–7 hari',
  d8_30: '8–30 hari',
  d31_60: '31–60 hari',
  d60: '> 60 hari',
};

/** Hari lewat jatuh tempo per `today` (0 bila belum lewat). */
export const daysPastDue = (dueDate: string, today: string) =>
  Math.max(0, daysBetween(dueDate, today));

export function agingBucket(daysLate: number): AgingBucket {
  if (daysLate <= 0) return 'current';
  if (daysLate <= 7) return 'd1_7';
  if (daysLate <= 30) return 'd8_30';
  if (daysLate <= 60) return 'd31_60';
  return 'd60';
}

// ─── Ekspor ───

/**
 * CSV untuk Excel berbahasa Indonesia (NFR-14): BOM UTF-8, pemisah `;`, baris CRLF, semua sel dikutip.
 * Angka ditulis tanpa pemisah ribuan agar terbaca sebagai angka.
 */
export function toCsv(rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) =>
    `"${String(v ?? '').replace(/"/g, '""')}"`;
  return (
    '\uFEFF' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n'
  );
}

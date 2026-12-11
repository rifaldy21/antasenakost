import type { InvoiceLineType, InvoiceStatus } from '@prisma/client';
import { addMonths } from '../contracts/contract-rules';

/**
 * Aturan tagihan (FR-M7, BR-12/13). Fungsi murni tanpa database agar mudah diuji;
 * semua tanggal berupa "YYYY-MM-DD" kalender WIB.
 */

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  UNPAID: 'Belum dibayar',
  PENDING: 'Menunggu verifikasi',
  PAID: 'Lunas',
  OVERDUE: 'Terlambat',
  CANCELLED: 'Dibatalkan',
};

export const LINE_LABEL: Record<InvoiceLineType, string> = {
  RENT: 'Sewa',
  ELECTRICITY: 'Listrik',
  WATER: 'Air',
  LATE_FEE: 'Denda keterlambatan',
  LATE_FEE_WAIVER: 'Penghapusan denda',
  DISCOUNT: 'Diskon',
  DEPOSIT: 'Deposit',
  BOOKING_FEE_CREDIT: 'Potongan booking fee',
  SHORTFALL: 'Kekurangan deposit',
  CREDIT_NOTE: 'Credit note',
  OTHER: 'Lain-lain',
};

/** Invoice yang masih harus dibayar. */
export const OPEN_STATUSES: InvoiceStatus[] = ['UNPAID', 'OVERDUE'];

/**
 * Job harian tetap menerbitkan invoice yang terlewat bila server mati beberapa hari,
 * asalkan jatuh temponya belum lewat lebih dari batas ini. Batas mencegah job menerbitkan
 * tagihan lama untuk kontrak yang dimigrasikan tanpa riwayat invoice.
 */
export const CATCH_UP_DAYS = 7;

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

export const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** "2026-12-05" → "2612" */
export const periodOf = (iso: string) => iso.slice(2, 4) + iso.slice(5, 7);

/** "2612" → "Desember 2026" */
export const periodLabel = (period: string) =>
  `${BULAN[Number(period.slice(2, 4)) - 1]} 20${period.slice(0, 2)}`;

/** Periode YYMM digeser n bulan. */
export const shiftPeriod = (period: string, n: number) =>
  periodOf(addMonths(`20${period.slice(0, 2)}-${period.slice(2, 4)}-01`, n));

const daysInMonth = (iso: string) =>
  Number(addDays(addMonths(iso.slice(0, 8) + '01', 1), -1).slice(8, 10));

/** Tanggal ke-`day` di bulan `iso`, dipotong ke akhir bulan (jatuh tempo 31 di Februari = 28/29). */
export function dayInMonth(iso: string, day: number) {
  const d = Math.min(day, daysInMonth(iso));
  return `${iso.slice(0, 8)}${String(d).padStart(2, '0')}`;
}

export interface BillingContract {
  startDate: string;
  months: number;
  dueDay: number;
}

export interface Cycle {
  /** 0 = bulan pertama (dibayar sebelum check-in), 1.. = tagihan bulanan. */
  index: number;
  /** Awal dan akhir (eksklusif) masa sewa yang ditagih. */
  start: string;
  end: string;
  period: string;
  dueDate: string;
}

/**
 * Siklus tagihan kontrak. Masa sewa ke-k dimulai `addMonths(mulai, k)`. Bulan pertama jatuh tempo
 * pada tanggal mulai (BR-03); bulan berikutnya jatuh tempo tanggal `dueDay` di bulan masa sewa itu
 * dimulai, sehingga periode YYMM selalu unik per kontrak. Durasi kontrak selalu bulan penuh,
 * jadi kontrak yang berakhir di tengah bulan tidak menimbulkan tagihan prorata.
 */
export function cycles(c: BillingContract): Cycle[] {
  return Array.from({ length: c.months }, (_, k) => {
    const start = addMonths(c.startDate, k);
    return {
      index: k,
      start,
      end: addMonths(c.startDate, k + 1),
      period: periodOf(start),
      dueDate: k === 0 ? c.startDate : dayInMonth(start, c.dueDay),
    };
  });
}

/** Tanggal terbit invoice bulanan: H-`leadDays` sebelum jatuh tempo (BR-12). */
export const issueDateOf = (dueDate: string, leadDays: number) =>
  addDays(dueDate, -leadDays);

/**
 * Siklus bulanan yang seharusnya sudah terbit pada `today`: tanggal terbit sudah lewat dan
 * jatuh tempo belum lewat lebih dari {@link CATCH_UP_DAYS} hari. Siklus pertama tidak termasuk
 * karena terbit saat kontrak aktif.
 */
export function cyclesToIssue(
  c: BillingContract,
  today: string,
  leadDays: number,
): Cycle[] {
  return cycles(c).filter(
    (k) =>
      k.index > 0 &&
      issueDateOf(k.dueDate, leadDays) <= today &&
      today <= addDays(k.dueDate, CATCH_UP_DAYS),
  );
}

/** Siklus bulanan berikutnya yang belum terbit (untuk jadwal FR-M7-14). */
export function nextCycle(
  c: BillingContract,
  today: string,
  leadDays: number,
): Cycle | undefined {
  return cycles(c).find(
    (k) => k.index > 0 && issueDateOf(k.dueDate, leadDays) > today,
  );
}

/** Nomor invoice INV-{KODE}-{YYMM}-{KAMAR}, ditambah -2, -3, ... bila kamar sama dua kontrak sebulan. */
export function invoiceNumber(
  code: string,
  period: string,
  room: string,
  seq = 1,
) {
  const base = `INV-${code}-${period}-${room}`;
  return seq > 1 ? `${base}-${seq}` : base;
}

/** Nomor kuitansi mengikuti nomor invoice: INV-BGR-2612-101 → KWT-BGR-2612-101. */
export const receiptNumber = (invoiceNo: string) =>
  invoiceNo.replace(/^INV-/, 'KWT-');

// ─── Denda (S4-05, BR-13, Q-01) ───

/**
 * Rentang verifikasi bukti transfer. Hari `d` dibekukan bila from < d ≤ to (to = null: masih
 * menunggu). Denda dihitung di awal hari (job 00.05), jadi hari bukti diunggah tetap terhitung,
 * dan hari bukti ditolak tidak terhitung karena saat job berjalan bukti masih Pending.
 */
export interface Pause {
  from: string;
  to: string | null;
}

/** Jumlah hari terlambat sampai `asOf`: hari setelah jatuh tempo, dikurangi hari yang dibekukan. */
export function lateDays(dueDate: string, asOf: string, pauses: Pause[] = []) {
  let n = 0;
  for (let d = addDays(dueDate, 1); d <= asOf; d = addDays(d, 1))
    if (!pauses.some((p) => p.from < d && (p.to === null || d <= p.to))) n++;
  return n;
}

export interface LateFeeRule {
  perDay: number;
  /** Hari pertama keterlambatan yang tidak didenda. */
  graceDays: number;
  /** Denda maksimal per invoice; null = tanpa batas. */
  cap: number | null;
}

/**
 * Rumus denda sementara sampai Q-01 dijawab Owner: (hari terlambat − masa tenggang) × tarif per hari,
 * paling banyak `cap`. Dengan pengaturan bawaan (tenggang 0, tanpa batas) Dimas yang terlambat
 * 9 hari didenda 9 × Rp 50.000 = Rp 450.000 (temuan T-02).
 */
export function lateFee(days: number, rule: LateFeeRule) {
  const fee = Math.max(0, days - rule.graceDays) * rule.perDay;
  return rule.cap === null ? fee : Math.min(fee, rule.cap);
}

/** Aturan denda kontrak: tarif per hari dikunci di kontrak, tenggang & batas dari pengaturan properti. */
export const lateFeeRule = (
  perDay: number,
  s: { lateFeeGraceDays: number; lateFeeCap: number | null } | null,
): LateFeeRule => ({
  perDay,
  graceDays: s?.lateFeeGraceDays ?? 0,
  cap: s?.lateFeeCap ?? null,
});

/** T-16: bukti ditolak → status dihitung ulang dari tanggal, bukan selalu Unpaid. */
export const unpaidStatus = (dueDate: string, today: string): InvoiceStatus =>
  today > dueDate ? 'OVERDUE' : 'UNPAID';

// ─── Meter (S4-02) ───

export interface MeterCharge {
  usage: number;
  electricity: number;
}

/** Tagihan listrik = selisih kWh × tarif. Meter mundur ditolak (null). */
export function meterCharge(
  startKwh: number,
  endKwh: number,
  tariff: number,
): MeterCharge | null {
  if (endKwh < startKwh) return null;
  const usage = endKwh - startKwh;
  return { usage, electricity: usage * tariff };
}

export const sumLines = (lines: { amount: number }[]) =>
  lines.reduce((s, l) => s + l.amount, 0);

// ─── Baris invoice ───

export interface LineInput {
  type: InvoiceLineType;
  description: string;
  amount: number;
}

const dmy = (iso: string) =>
  `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;
const idr = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;

export const rentLine = (cycle: Cycle, rent: number): LineInput => ({
  type: 'RENT',
  description: `Sewa ${dmy(cycle.start)} s.d. ${dmy(addDays(cycle.end, -1))}`,
  amount: rent,
});

/** Invoice pertama saat kontrak aktif (S4-01, BR-03): sewa − diskon + deposit − booking fee. */
export function firstInvoiceLines(
  cycle: Cycle,
  c: {
    monthlyRent: number;
    firstMonthDiscount: number;
    deposit: number;
    bookingFee: number;
    bookingFeePaid: boolean;
    /** Perpanjangan: deposit dibawa dari kontrak sebelumnya. */
    depositCarried?: boolean;
  },
): LineInput[] {
  const lines = [rentLine(cycle, c.monthlyRent)];
  if (c.firstMonthDiscount > 0)
    lines.push({
      type: 'DISCOUNT',
      description: 'Diskon bulan pertama',
      amount: -c.firstMonthDiscount,
    });
  if (c.deposit > 0 && !c.depositCarried)
    lines.push({
      type: 'DEPOSIT',
      description: 'Deposit (dikembalikan saat check-out)',
      amount: c.deposit,
    });
  if (c.bookingFee > 0 && c.bookingFeePaid)
    lines.push({
      type: 'BOOKING_FEE_CREDIT',
      description: 'Booking fee yang sudah dibayar',
      amount: -c.bookingFee,
    });
  return lines;
}

export function meterLines(m: {
  startKwh: number;
  endKwh: number;
  tariff: number;
  amount: number;
  waterAmount: number;
}): LineInput[] {
  const lines: LineInput[] = [];
  if (m.amount > 0)
    lines.push({
      type: 'ELECTRICITY',
      description: `Listrik ${m.endKwh - m.startKwh} kWh × ${idr(m.tariff)} (${m.startKwh}–${m.endKwh})`,
      amount: m.amount,
    });
  if (m.waterAmount > 0)
    lines.push({ type: 'WATER', description: 'Air', amount: m.waterAmount });
  return lines;
}

export function lateFeeLines(
  days: number,
  fee: number,
  waived: number,
  rule: LateFeeRule,
): LineInput[] {
  if (fee <= 0) return [];
  const charged = Math.max(0, days - rule.graceDays);
  const lines: LineInput[] = [
    {
      type: 'LATE_FEE',
      description:
        `Denda ${charged} hari × ${idr(rule.perDay)}` +
        (rule.graceDays ? ` (tenggang ${rule.graceDays} hari)` : '') +
        (rule.cap !== null && fee === rule.cap ? ', batas maksimal' : ''),
      amount: fee,
    },
  ];
  const w = Math.min(waived, fee);
  if (w > 0)
    lines.push({
      type: 'LATE_FEE_WAIVER',
      description: 'Penghapusan denda (disetujui)',
      amount: -w,
    });
  return lines;
}

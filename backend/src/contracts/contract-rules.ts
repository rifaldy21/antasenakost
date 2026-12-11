import type { ContractStatus } from '@prisma/client';

/** FR-M5-05: pilihan durasi kontrak (bulan). */
export const CONTRACT_MONTHS = [1, 3, 6, 12] as const;

/**
 * Kontrak yang menempati periode kamar. Harus sama dengan klausa WHERE exclusion constraint
 * `contracts_no_overlap` (migrasi 20261211093747_contracts_booking).
 */
export const BLOCKING_STATUSES: ContractStatus[] = [
  'PENDING_APPROVAL',
  'HOLD',
  'AWAITING_SIGNATURE',
  'ACTIVE',
  'RUNNING',
];

/** Booking yang belum ditandatangani: masih bisa dibatalkan staff. */
export const CANCELLABLE_STATUSES: ContractStatus[] = [
  'PENDING_APPROVAL',
  'HOLD',
  'AWAITING_SIGNATURE',
];

export const CONTRACT_STATUS_LABEL: Record<ContractStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Menunggu Approval',
  HOLD: 'Hold',
  AWAITING_SIGNATURE: 'Menunggu Tanda Tangan',
  ACTIVE: 'Aktif (menunggu check-in)',
  RUNNING: 'Berjalan',
  COMPLETED: 'Selesai',
  CANCELLED: 'Batal',
};

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const daysInMonth = (y: number, m: number) =>
  [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m];

/**
 * Tambah bulan pada tanggal "YYYY-MM-DD". Tanggal dipotong ke akhir bulan bila tidak ada
 * (31-01 + 1 bulan = 28/29-02), bukan meluber ke bulan berikutnya.
 */
export function addMonths(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = total % 12;
  const nd = Math.min(d, daysInMonth(ny, nm));
  return `${ny}-${String(nm + 1).padStart(2, '0')}-${String(nd).padStart(2, '0')}`;
}

export interface ContractTerms {
  startDate: string;
  months: number;
  monthlyRent: number;
  deposit: number;
  bookingFee: number;
  discount: number;
  /** Perpanjangan (S5-06): deposit kontrak lama dibawa, tidak dibayar lagi. */
  depositCarried?: boolean;
}

export interface ContractSummary {
  startDate: string;
  /** Tanggal berakhir (eksklusif): hari check-out sekaligus hari paling awal kontrak berikutnya. */
  endDate: string;
  months: number;
  monthlyRent: number;
  /** Sewa bulan pertama setelah diskon. */
  firstMonthRent: number;
  deposit: number;
  bookingFee: number;
  discount: number;
  depositCarried: boolean;
  /** BR-03: (sewa bulan pertama − diskon) + deposit − booking fee. Deposit tidak dihitung bila dibawa. */
  payBeforeCheckIn: number;
  /** BR-04: sewa bulanan × durasi − diskon. */
  contractValue: number;
}

/** Ringkasan kontrak (FR-M5-06). Satu sumber perhitungan untuk API, layar, dan PDF. */
export function calculateContract(t: ContractTerms): ContractSummary {
  const firstMonthRent = t.monthlyRent - t.discount;
  return {
    startDate: t.startDate,
    endDate: addMonths(t.startDate, t.months),
    months: t.months,
    monthlyRent: t.monthlyRent,
    firstMonthRent,
    deposit: t.deposit,
    bookingFee: t.bookingFee,
    discount: t.discount,
    depositCarried: !!t.depositCarried,
    payBeforeCheckIn:
      firstMonthRent + (t.depositCarried ? 0 : t.deposit) - t.bookingFee,
    contractValue: t.monthlyRent * t.months - t.discount,
  };
}

/** Pelanggaran aturan nilai kontrak; kosong bila valid. */
export function contractProblems(t: ContractTerms): string[] {
  const out: string[] = [];
  if (!(CONTRACT_MONTHS as readonly number[]).includes(t.months))
    out.push('Durasi kontrak harus 1, 3, 6, atau 12 bulan.');
  if (t.discount > t.monthlyRent)
    out.push('Diskon tidak boleh melebihi sewa bulan pertama.');
  if (t.bookingFee > t.monthlyRent - t.discount + t.deposit)
    out.push('Booking fee tidak boleh melebihi pembayaran sebelum check-in.');
  return out;
}

/** BR-05: diskon di atas batas properti (P-07) perlu persetujuan Owner. */
export const discountNeedsApproval = (discount: number, cap: number) =>
  discount > cap;

/** Nomor kontrak KTR-{KODE}-{YYMM mulai}-{KAMAR}, ditambah -2, -3, ... bila sudah dipakai. */
export function contractNumber(
  code: string,
  startDate: string,
  room: string,
  seq = 1,
): string {
  const base = `KTR-${code}-${startDate.slice(2, 4)}${startDate.slice(5, 7)}-${room}`;
  return seq > 1 ? `${base}-${seq}` : base;
}

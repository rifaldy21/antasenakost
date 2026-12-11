import type { ItemCondition } from '@prisma/client';

/** Aturan check-in / check-out (FR-M6, BR-09–11). Fungsi murni tanpa database. */

export const CONDITION_LABEL: Record<ItemCondition, string> = {
  GOOD: 'Baik',
  MINOR_DAMAGE: 'Rusak ringan',
  MAJOR_DAMAGE: 'Rusak berat',
};

/** Item yang selalu diperiksa, di luar fasilitas kamar. */
export const BASE_ITEMS = [
  'Pintu & kunci',
  'Dinding & lantai',
  'Lampu & stop kontak',
];

export const MIN_CHECKIN_PHOTOS = 3;

/** T-11: checklist dari fasilitas kamar (ditambah item dasar), tanpa duplikat. */
export function checklistItems(facilities: string[]): string[] {
  const seen = new Set<string>();
  return [...BASE_ITEMS, ...facilities]
    .map((f) => f.trim())
    .filter((f) => {
      const k = f.toLowerCase();
      if (!f || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}

/** Nama item yang hilang dan yang tidak dikenal dibanding template. */
export function checklistMismatch(template: string[], names: string[]) {
  const norm = (s: string) => s.trim().toLowerCase();
  const given = names.map(norm);
  const tpl = template.map(norm);
  const missing = template.filter((t) => !given.includes(norm(t)));
  const unknown = names.filter((n) => !tpl.includes(norm(n)));
  const duplicate = names.filter((n, i) => given.indexOf(norm(n)) !== i);
  return { missing, unknown, duplicate };
}

export interface Requirement {
  key:
    | 'contract_signed'
    | 'first_invoice_paid'
    | 'tenant_documents'
    | 'room_ready';
  label: string;
  ok: boolean;
  detail: string;
}

export interface CheckinFacts {
  contractStatus: string;
  signedAt: string | null;
  firstInvoice: { number: string; status: string; total: number } | null;
  tenant: {
    hasKtp: boolean;
    hasSelfie: boolean;
    emergencyName: string | null;
    emergencyPhone: string | null;
  };
  roomStatus: string;
}

/** BR-09 / FR-M6-04: syarat check-in dicek server; tombol "Selesaikan" mengikuti hasil ini. */
export function checkinRequirements(f: CheckinFacts): Requirement[] {
  const docsMissing = [
    !f.tenant.hasKtp && 'foto KTP',
    !f.tenant.hasSelfie && 'foto diri',
    !(f.tenant.emergencyName && f.tenant.emergencyPhone) && 'kontak darurat',
  ].filter(Boolean) as string[];
  return [
    {
      key: 'contract_signed',
      label: 'Kontrak Active (sudah ditandatangani)',
      ok: f.contractStatus === 'ACTIVE',
      detail:
        f.contractStatus === 'ACTIVE'
          ? `Ditandatangani ${f.signedAt ?? ''}`.trim()
          : 'Kontrak belum aktif',
    },
    {
      key: 'first_invoice_paid',
      label: 'Invoice pertama (sewa + deposit) lunas',
      ok: f.firstInvoice?.status === 'PAID',
      detail: !f.firstInvoice
        ? 'Invoice pertama belum terbit'
        : f.firstInvoice.status === 'PAID'
          ? `${f.firstInvoice.number} lunas`
          : `${f.firstInvoice.number} belum lunas`,
    },
    {
      key: 'tenant_documents',
      label: 'Data tenant & KTP lengkap',
      ok: docsMissing.length === 0,
      detail: docsMissing.length
        ? `Belum ada ${docsMissing.join(', ')}`
        : 'KTP, foto diri, dan kontak darurat tersedia',
    },
    {
      key: 'room_ready',
      label: 'Kamar siap ditempati',
      ok: f.roomStatus === 'RESERVED' || f.roomStatus === 'AVAILABLE',
      detail:
        f.roomStatus === 'RESERVED' || f.roomStatus === 'AVAILABLE'
          ? 'Kamar siap'
          : `Kamar berstatus ${f.roomStatus}`,
    },
  ];
}

export interface RefundInput {
  deposit: number;
  damages: number[];
  arrears: number[];
  credits: number[];
}

export interface RefundResult {
  deposit: number;
  damageTotal: number;
  arrearsTotal: number;
  creditTotal: number;
  /** Positif = dikembalikan ke tenant; negatif = kekurangan (invoice baru). */
  refund: number;
}

const total = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

/** BR-10 / FR-M6-08: refund = deposit + credit note tersisa − kerusakan − tunggakan. */
export function calculateRefund(r: RefundInput): RefundResult {
  const damageTotal = total(r.damages);
  const arrearsTotal = total(r.arrears);
  const creditTotal = total(r.credits);
  return {
    deposit: r.deposit,
    damageTotal,
    arrearsTotal,
    creditTotal,
    refund: r.deposit + creditTotal - damageTotal - arrearsTotal,
  };
}

/**
 * BR-11 / T-04: refund di atas ambang perlu persetujuan Owner. Ambang = `refundApprovalCap`
 * di pengaturan properti; null (bawaan sampai Q-03 dijawab) berarti setiap refund perlu persetujuan.
 */
export const refundNeedsApproval = (refund: number, cap: number | null) =>
  refund > 0 && (cap === null || refund > cap);

export type ScheduleWhen = 'late' | 'today' | 'upcoming';

export const scheduleWhen = (date: string, today: string): ScheduleWhen =>
  date < today ? 'late' : date === today ? 'today' : 'upcoming';

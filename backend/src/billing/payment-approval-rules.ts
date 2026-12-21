/**
 * Persetujuan pembayaran bertingkat. Kebijakan berisi tingkat berurutan; tingkat berlaku bila
 * nominal pembayaran >= minAmount. Tahap disalin ke pembayaran saat dibuat, lalu diputus satu
 * per satu sesuai urutan. Fungsi di sini murni agar mudah diuji.
 */

export interface ApprovalLevel {
  name: string;
  roleIds: string[];
  /** Tingkat ini berlaku bila nominal >= minAmount (0 = selalu). */
  minAmount: number;
}

export interface StepState {
  step: number;
  roleIds: string[];
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  decidedById: string | null;
}

export const MAX_LEVELS = 5;

/** Tingkat yang berlaku untuk nominal tertentu, urut sesuai kebijakan. */
export function levelsFor(
  levels: readonly ApprovalLevel[],
  amount: number,
): ApprovalLevel[] {
  return levels.filter((l) => amount >= l.minAmount);
}

/** Tahap yang sedang menunggu: tahap PENDING terendah; null bila selesai atau ditolak. */
export function currentStep<T extends StepState>(
  steps: readonly T[],
): T | null {
  if (steps.some((s) => s.status === 'REJECTED')) return null;
  return (
    [...steps]
      .filter((s) => s.status === 'PENDING')
      .sort((a, b) => a.step - b.step)[0] ?? null
  );
}

export type DecideBlock =
  'NOT_YOUR_STEP' | 'SAME_APPROVER' | 'NO_PROPERTY_ACCESS';

/**
 * Boleh memutus tahap saat ini?
 * - peran pengguna tercantum di tahap tersebut;
 * - peran per properti juga harus punya izin `payment.verify` di properti invoice;
 * - bila `distinct`, satu orang tidak boleh memutus dua tahap pada pembayaran yang sama.
 */
export function decideBlock(
  user: { id: string; roleId: string; isGlobal: boolean },
  steps: readonly StepState[],
  opts: { distinct: boolean; verifyAtProperty: boolean },
): DecideBlock | null {
  const cur = currentStep(steps);
  if (!cur || !cur.roleIds.includes(user.roleId)) return 'NOT_YOUR_STEP';
  if (!user.isGlobal && !opts.verifyAtProperty) return 'NO_PROPERTY_ACCESS';
  if (
    opts.distinct &&
    steps.some((s) => s.status === 'APPROVED' && s.decidedById === user.id)
  )
    return 'SAME_APPROVER';
  return null;
}

/** Masalah pada kebijakan; kosong bila sah. */
export function policyProblems(levels: readonly ApprovalLevel[]): string[] {
  const out: string[] = [];
  if (!levels.length) out.push('Minimal satu tingkat persetujuan.');
  if (levels.length > MAX_LEVELS)
    out.push(`Paling banyak ${MAX_LEVELS} tingkat persetujuan.`);
  if (levels[0] && levels[0].minAmount !== 0)
    out.push(
      'Tingkat pertama harus berlaku untuk semua nominal (minimal Rp 0).',
    );
  levels.forEach((l, i) => {
    if (!l.roleIds.length)
      out.push(`Tingkat ${i + 1} (${l.name}) belum punya peran penyetuju.`);
    if (i > 0 && l.minAmount < levels[i - 1].minAmount)
      out.push(
        `Batas nominal tingkat ${i + 1} tidak boleh lebih kecil dari tingkat ${i}.`,
      );
  });
  const names = levels.map((l) => l.name.trim().toLowerCase());
  if (new Set(names).size !== names.length)
    out.push('Nama tingkat tidak boleh sama.');
  return out;
}

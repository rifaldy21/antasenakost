import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { can, scopeWhere, type AuthUser } from '../auth/auth-user';
import { AppException } from '../common/http/http-exception.filter';
import { PrismaService } from '../prisma/prisma.service';
import type { PaymentApprovalPolicyDto } from './billing.dto';
import {
  currentStep,
  decideBlock,
  levelsFor,
  policyProblems,
  type ApprovalLevel,
  type DecideBlock,
  type StepState,
} from './payment-approval-rules';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;

export interface Policy {
  levels: ApprovalLevel[];
  distinctApprovers: boolean;
}

/** Pembayaran yang dicek: tahapnya (kosong = pembayaran lama sebelum fitur bertingkat). */
export interface PaymentForDecision {
  steps: StepState[];
}

export const DECIDE_MESSAGE: Record<DecideBlock, string> = {
  NOT_YOUR_STEP: 'Pembayaran ini sedang menunggu tingkat persetujuan lain.',
  SAME_APPROVER:
    'Anda sudah menyetujui tingkat sebelumnya. Tingkat berikutnya harus diputus orang lain.',
  NO_PROPERTY_ACCESS:
    'Anda tidak memiliki izin verifikasi pembayaran di properti ini.',
};

const rp = (n: number) => `Rp ${n.toLocaleString('id-ID')}`;

/** Kebijakan & tahap persetujuan pembayaran bertingkat. */
@Injectable()
export class PaymentApprovalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async policy(db: Db = this.prisma): Promise<Policy> {
    const row = await db.paymentApprovalPolicy.findUnique({ where: { id: 1 } });
    if (row)
      return {
        levels: row.levels as unknown as ApprovalLevel[],
        distinctApprovers: row.distinctApprovers,
      };
    // Belum diatur: satu tingkat oleh Super Admin & Staff (perilaku awal).
    const roles = await db.role.findMany({
      where: { key: { in: ['SUPERADMIN', 'STAFF'] } },
      select: { id: true },
    });
    return {
      levels: [
        {
          name: 'Verifikasi bukti bayar',
          roleIds: roles.map((r) => r.id),
          minAmount: 0,
        },
      ],
      distinctApprovers: true,
    };
  }

  /** Kebijakan untuk layar pengaturan, dengan nama peran. */
  async presentPolicy() {
    const p = await this.policy();
    const names = await this.roleNames(
      this.prisma,
      p.levels.flatMap((l) => l.roleIds),
    );
    return {
      ...p,
      levels: p.levels.map((l) => ({
        ...l,
        roles: l.roleIds.map((id) => ({
          id,
          name: names.get(id) ?? '(dihapus)',
        })),
      })),
    };
  }

  async setPolicy(actor: AuthUser, dto: PaymentApprovalPolicyDto, ip?: string) {
    const levels: ApprovalLevel[] = dto.levels.map((l) => ({
      name: l.name,
      roleIds: l.roleIds,
      minAmount: l.minAmount,
    }));
    const problems = policyProblems(levels);
    if (problems.length)
      throw new AppException(422, 'POLICY_INVALID', problems[0], { problems });
    const ids = [...new Set(levels.flatMap((l) => l.roleIds))];
    const found = await this.prisma.role.count({ where: { id: { in: ids } } });
    if (found !== ids.length)
      throw new AppException(
        422,
        'ROLE_NOT_FOUND',
        'Ada peran yang tidak ditemukan.',
      );
    const before = await this.presentPolicy();
    await this.prisma.$transaction(async (tx) => {
      const data = {
        levels: levels as unknown as Prisma.InputJsonValue,
        distinctApprovers: dto.distinctApprovers,
      };
      await tx.paymentApprovalPolicy.upsert({
        where: { id: 1 },
        create: { id: 1, ...data },
        update: data,
      });
      const names = await this.roleNames(tx, ids);
      await this.audit.record(
        {
          actor,
          action: 'Ubah tingkat persetujuan pembayaran',
          entity: 'PaymentApprovalPolicy',
          summary: levels
            .map(
              (l, i) =>
                `${i + 1}. ${l.name} (${l.roleIds.map((id) => names.get(id)).join('/')}${l.minAmount ? ` · ≥ ${rp(l.minAmount)}` : ''})`,
            )
            .join(' → '),
          before,
          after: { levels, distinctApprovers: dto.distinctApprovers },
          ip,
        },
        tx,
      );
    });
    return this.presentPolicy();
  }

  /** Salin tingkat yang berlaku ke pembayaran baru. */
  async createSteps(tx: Tx, paymentId: string, amount: number) {
    const { levels } = await this.policy(tx);
    const applied = levelsFor(levels, amount);
    await tx.paymentApprovalStep.createMany({
      data: applied.map((l, i) => ({
        paymentId,
        step: i + 1,
        name: l.name,
        roleIds: l.roleIds,
      })),
    });
    return tx.paymentApprovalStep.findMany({
      where: { paymentId },
      orderBy: { step: 'asc' },
    });
  }

  /**
   * Alasan pengguna tidak boleh memutus tahap saat ini; null = boleh.
   * Pembayaran lama (tanpa tahap) memakai aturan lama: izin `payment.verify` di properti.
   */
  async blockFor(
    user: AuthUser,
    payment: PaymentForDecision,
    propertyId: string,
    db: Db = this.prisma,
  ): Promise<DecideBlock | null> {
    const verify = can(user, 'payment.verify', propertyId);
    if (!payment.steps.length) return verify ? null : 'NO_PROPERTY_ACCESS';
    const { distinctApprovers } = await this.policy(db);
    return decideBlock(user, payment.steps, {
      distinct: distinctApprovers,
      verifyAtProperty: verify,
    });
  }

  /** Pembayaran PENDING (di properti yang terlihat) yang bisa diputus pengguna sekarang. */
  async awaiting(user: AuthUser) {
    const rows = await this.prisma.payment.findMany({
      where: {
        status: 'PENDING',
        invoice: { contract: { room: scopeWhere(user) } },
      },
      select: {
        id: true,
        invoiceId: true,
        steps: {
          select: {
            step: true,
            roleIds: true,
            status: true,
            decidedById: true,
          },
        },
        invoice: {
          select: {
            contract: { select: { room: { select: { propertyId: true } } } },
          },
        },
      },
    });
    const { distinctApprovers } = await this.policy();
    return rows.filter((p) => {
      const propertyId = p.invoice.contract.room.propertyId;
      const verify = can(user, 'payment.verify', propertyId);
      if (!p.steps.length) return verify;
      return !decideBlock(user, p.steps, {
        distinct: distinctApprovers,
        verifyAtProperty: verify,
      });
    });
  }

  /** Pengguna aktif yang boleh memutus tahap ini di properti (untuk notifikasi). */
  async eligibleUsers(
    db: Db,
    roleIds: string[],
    propertyId: string,
    exceptIds: (string | null)[] = [],
  ) {
    const rows = await db.user.findMany({
      where: {
        isActive: true,
        roleId: { in: roleIds },
        id: { notIn: exceptIds.filter((x): x is string => !!x) },
        OR: [
          { role: { not: 'STAFF' } },
          {
            assignments: {
              some: { propertyId, permissions: { has: 'payment.verify' } },
            },
          },
        ],
      },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  async roleNames(db: Db, ids: string[]) {
    const rows = ids.length
      ? await db.role.findMany({
          where: { id: { in: [...new Set(ids)] } },
          select: { id: true, name: true },
        })
      : [];
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  /** Ringkasan tahap untuk tampilan: "Tingkat 2 dari 3 · Persetujuan Owner". */
  static progress(
    steps: { step: number; name: string; status: StepState['status'] }[],
  ) {
    if (!steps.length) return null;
    const cur = currentStep(
      steps.map((s) => ({ ...s, roleIds: [], decidedById: null })),
    );
    return cur
      ? {
          step: cur.step,
          total: steps.length,
          name: steps.find((s) => s.step === cur.step)!.name,
        }
      : null;
  }
}

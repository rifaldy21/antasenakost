import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  Prisma,
  type ApprovalRequest,
  type ApprovalType,
  type InvoiceLineType,
  type InvoiceStatus,
} from '@prisma/client';
import { ApprovalsService } from '../approvals/approvals.service';
import { AuditService } from '../audit/audit.service';
import {
  can,
  propertyScope,
  scopeWhere,
  type AuthUser,
} from '../auth/auth-user';
import { AppException } from '../common/http/http-exception.filter';
import { paginate, toSkipTake } from '../common/http/pagination';
import type { TenantPrincipal } from '../auth/decorators';
import { formatDmy, jakartaDate, JAKARTA_TZ } from '../common/time/jakarta';
import { rp } from '../contracts/contract-pdf';
import { FilesService } from '../files/files.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PdfService } from '../pdf/pdf.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  addDays,
  cycles,
  cyclesToIssue,
  firstInvoiceLines,
  INVOICE_STATUS_LABEL,
  invoiceNumber,
  issueDateOf,
  lateDays,
  lateFee,
  lateFeeLines,
  lateFeeRule,
  LINE_LABEL,
  meterLines,
  nextCycle,
  OPEN_STATUSES,
  periodLabel,
  periodOf,
  receiptNumber,
  rentLine,
  sumLines,
  unpaidStatus,
  type Cycle,
  type LineInput,
  type Pause,
} from './billing-rules';
import type {
  AmountReasonDto,
  CreatePaymentDto,
  InvoiceCountQueryDto,
  InvoiceQueryDto,
  ReasonDto,
} from './billing.dto';
import { receiptPdf, type ReceiptProof } from './receipt-pdf';
import {
  DECIDE_MESSAGE,
  PaymentApprovalService,
} from './payment-approval.service';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;
type Actor = AuthUser | null;
const SYSTEM = { id: null, label: 'Sistem' } as const;
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

/** Urutan tampil baris invoice. */
const LINE_ORDER: InvoiceLineType[] = [
  'RENT',
  'ELECTRICITY',
  'WATER',
  'DEPOSIT',
  'SHORTFALL',
  'OTHER',
  'LATE_FEE',
  'LATE_FEE_WAIVER',
  'DISCOUNT',
  'BOOKING_FEE_CREDIT',
  'CREDIT_NOTE',
];

const PROPERTY = { select: { id: true, code: true, name: true } } as const;
const LIST_SELECT = {
  id: true,
  number: true,
  period: true,
  issueDate: true,
  dueDate: true,
  total: true,
  status: true,
  paidAt: true,
  lateDays: true,
  receiptNo: true,
  contract: {
    select: {
      id: true,
      number: true,
      tenant: { select: { id: true, fullName: true } },
      room: { select: { id: true, number: true, property: PROPERTY } },
    },
  },
  payments: {
    where: { status: 'PENDING' },
    take: 1,
    select: { steps: { select: { step: true, name: true, status: true } } },
  },
} satisfies Prisma.InvoiceSelect;
type ListRow = Prisma.InvoiceGetPayload<{ select: typeof LIST_SELECT }>;

/** Isi invoice yang dibutuhkan untuk menghitung ulang denda dan total. */
const CALC_INCLUDE = {
  lines: true,
  payments: { select: { status: true, createdAt: true, verifiedAt: true } },
  contract: {
    select: {
      id: true,
      number: true,
      lateFeePerDay: true,
      tenant: { select: { id: true, fullName: true } },
      room: {
        select: {
          id: true,
          number: true,
          propertyId: true,
          property: { select: { code: true, setting: true } },
        },
      },
    },
  },
} satisfies Prisma.InvoiceInclude;
type CalcInvoice = Prisma.InvoiceGetPayload<{ include: typeof CALC_INCLUDE }>;

const CONTRACT_FOR_BILLING = {
  id: true,
  number: true,
  startDate: true,
  months: true,
  dueDay: true,
  monthlyRent: true,
  firstMonthDiscount: true,
  deposit: true,
  bookingFee: true,
  bookingFeePaidAt: true,
  renewedFromId: true,
  room: {
    select: {
      id: true,
      number: true,
      propertyId: true,
      property: { select: { code: true, setting: true } },
    },
  },
} satisfies Prisma.ContractSelect;
type BillingContractRow = Prisma.ContractGetPayload<{
  select: typeof CONTRACT_FOR_BILLING;
}>;

const ADJUSTMENT_TYPES: ApprovalType[] = [
  'INVOICE_CANCELLATION',
  'LATE_FEE_WAIVER',
  'DISCOUNT',
];

/**
 * Tagihan & pembayaran (FR-M7). Status invoice:
 *   UNPAID ──lewat jatuh tempo (job 00.05)──▶ OVERDUE
 *   UNPAID/OVERDUE ──bukti transfer──▶ PENDING ──disetujui──▶ PAID │ ──ditolak──▶ UNPAID/OVERDUE (T-16)
 *   UNPAID/OVERDUE ──tunai──▶ PAID          UNPAID/OVERDUE ──batal (SA / approval Owner)──▶ CANCELLED
 * Invoice PAID tidak berubah lagi; koreksi lewat credit note (BR-14).
 */
@Injectable()
export class InvoicesService implements OnModuleInit {
  private readonly logger = new Logger(InvoicesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalsService,
    private readonly files: FilesService,
    private readonly pdf: PdfService,
    private readonly notifications: NotificationsService,
    private readonly approval: PaymentApprovalService,
  ) {}

  onModuleInit() {
    // S4-07: pembatalan, hapus denda, dan diskon invoice yang diajukan staff (BR-16).
    for (const type of ADJUSTMENT_TYPES)
      this.approvals.register(type, {
        onApproved: (req, tx, actor) => this.onApproved(req, tx, actor),
      });
  }

  // ─── Penerbitan (S4-01) ───

  /** Invoice pertama saat kontrak aktif: dipanggil di transaksi aktivasi kontrak. */
  async issueFirstInvoice(tx: Tx, contractId: string, actor: Actor) {
    const c = await tx.contract.findUniqueOrThrow({
      where: { id: contractId },
      select: CONTRACT_FOR_BILLING,
    });
    const [first] = cycles(this.billingTerms(c));
    return this.createInvoice(
      tx,
      c,
      first,
      jakartaDate(),
      firstInvoiceLines(first, {
        ...c,
        bookingFeePaid: !!c.bookingFeePaidAt,
        depositCarried: !!c.renewedFromId,
      }),
      actor,
    );
  }

  /** S4-01.2 + S4-05.2: job harian 00.05 WIB. Idempoten: aman dijalankan ulang. */
  @Cron('5 0 * * *', { timeZone: JAKARTA_TZ, name: 'billing-daily' })
  async dailyJob() {
    const r = await this.runDaily();
    this.logger.log(
      `Job tagihan: ${r.issued} invoice terbit, ${r.refreshed} invoice terlambat dihitung ulang, ${r.reminded} pengingat H-1.`,
    );
  }

  async runDaily(today = jakartaDate()) {
    const issued = await this.issueDue(today);
    const refreshed = await this.refreshOverdue(today);
    const reminded = await this.remindDue(today);
    return { issued, refreshed, reminded };
  }

  /** S7-07: pengingat WA H-1 jatuh tempo untuk invoice yang belum dibayar (sekali per invoice). */
  async remindDue(today = jakartaDate()) {
    const due = await this.prisma.invoice.findMany({
      where: {
        status: 'UNPAID',
        dueDate: new Date(addDays(today, 1)),
      },
      select: { id: true },
    });
    for (const { id } of due) await this.notifyInvoice(this.prisma, id, 'due');
    return due.length;
  }

  /** Terbitkan invoice bulanan yang tanggal terbitnya sudah tiba (BR-12). */
  async issueDue(today = jakartaDate()) {
    const contracts = await this.prisma.contract.findMany({
      where: { status: { in: ['ACTIVE', 'RUNNING'] } },
      select: CONTRACT_FOR_BILLING,
    });
    let n = 0;
    for (const c of contracts) {
      const lead = c.room.property.setting?.invoiceLeadDays ?? 7;
      for (const cycle of cyclesToIssue(this.billingTerms(c), today, lead)) {
        const exists = await this.prisma.invoice.findUnique({
          where: {
            contractId_period_kind: {
              contractId: c.id,
              period: cycle.period,
              kind: 'REGULAR',
            },
          },
          select: { id: true },
        });
        if (exists) continue;
        try {
          const created = await this.prisma.$transaction(async (tx) => {
            const reading = await tx.meterReading.findUnique({
              where: {
                roomId_period: { roomId: c.room.id, period: cycle.period },
              },
            });
            return this.createInvoice(
              tx,
              c,
              cycle,
              issueDateOf(cycle.dueDate, lead) < today
                ? today
                : issueDateOf(cycle.dueDate, lead),
              [
                rentLine(cycle, c.monthlyRent),
                ...(reading ? meterLines(reading) : []),
              ],
              null,
            );
          });
          if (created) n++;
        } catch (e) {
          // Dua job bersamaan: unique (contract_id, period) menolak yang kedua.
          if (isUniqueError(e)) continue;
          throw e;
        }
      }
    }
    return n;
  }

  /** Tandai Overdue dan hitung ulang denda semua invoice terbuka yang lewat jatuh tempo (BR-13). */
  async refreshOverdue(today = jakartaDate()) {
    const due = await this.prisma.invoice.findMany({
      where: {
        status: { in: OPEN_STATUSES },
        dueDate: { lt: new Date(today) },
      },
      select: { id: true },
    });
    for (const { id } of due)
      await this.prisma.$transaction(async (tx) => {
        const inv = await this.lockInvoice(tx, id);
        await this.refresh(tx, inv, today);
      });
    return due.length;
  }

  // ─── Daftar, detail, jadwal (S4-03) ───

  async list(user: AuthUser, q: InvoiceQueryDto) {
    const awaiting =
      q.awaiting === 'me'
        ? (await this.approval.awaiting(user)).map((p) => p.invoiceId)
        : null;
    const where: Prisma.InvoiceWhereInput = {
      ...this.where(user, q),
      ...(awaiting ? { id: { in: awaiting } } : {}),
      ...(q.status?.length ? { status: { in: q.status } } : {}),
      ...(q.contract ? { contractId: q.contract } : {}),
      ...(q.tenant ? { contract: { tenantId: q.tenant } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.invoice.findMany({
        where,
        select: LIST_SELECT,
        orderBy: [{ dueDate: 'desc' }, { number: 'asc' }],
        ...toSkipTake(q),
      }),
      this.prisma.invoice.count({ where }),
    ]);
    return paginate(
      rows.map((r) => this.presentListItem(r)),
      total,
      q,
    );
  }

  /** Jumlah per tab status (FR-M7-04). */
  async counts(user: AuthUser, q: InvoiceCountQueryDto) {
    const grouped = await this.prisma.invoice.groupBy({
      by: ['status'],
      where: this.where(user, q),
      _count: { _all: true },
    });
    const counts: Record<InvoiceStatus | 'ALL', number> = {
      ALL: 0,
      UNPAID: 0,
      PENDING: 0,
      OVERDUE: 0,
      PAID: 0,
      CANCELLED: 0,
    };
    for (const g of grouped) {
      counts[g.status] = g._count._all;
      counts.ALL += g._count._all;
    }
    return counts;
  }

  /** FR-M7-14: jadwal terbit invoice bulanan berikutnya, dikelompokkan per tanggal terbit. */
  async schedule(user: AuthUser, property?: string) {
    const today = jakartaDate();
    const contracts = await this.prisma.contract.findMany({
      where: {
        status: { in: ['ACTIVE', 'RUNNING'] },
        room: scopeWhere(user, property),
      },
      select: CONTRACT_FOR_BILLING,
    });
    const groups = new Map<
      string,
      {
        issueDate: string;
        period: string;
        dueDates: Set<string>;
        count: number;
      }
    >();
    for (const c of contracts) {
      const lead = c.room.property.setting?.invoiceLeadDays ?? 7;
      const next = nextCycle(this.billingTerms(c), today, lead);
      if (!next) continue;
      const issueDate = issueDateOf(next.dueDate, lead);
      const key = `${issueDate}|${next.period}`;
      const g = groups.get(key) ?? {
        issueDate,
        period: next.period,
        dueDates: new Set<string>(),
        count: 0,
      };
      g.count++;
      g.dueDates.add(next.dueDate);
      groups.set(key, g);
    }
    return [...groups.values()]
      .sort((a, b) => a.issueDate.localeCompare(b.issueDate))
      .slice(0, 6)
      .map((g) => ({
        issueDate: g.issueDate,
        period: g.period,
        periodLabel: periodLabel(g.period),
        count: g.count,
        dueDates: [...g.dueDates].sort(),
      }));
  }

  async get(user: AuthUser, id: string) {
    await this.visibleInvoice(user, id);
    return this.detail(this.prisma, user, id);
  }

  // ─── Pembayaran (S4-04) ───

  async createPayment(
    actor: AuthUser,
    id: string,
    dto: CreatePaymentDto,
    ip?: string,
  ) {
    if (dto.method === 'TRANSFER' || dto.method === 'QRIS') {
      if (!dto.proofFileId)
        throw new AppException(
          422,
          'PROOF_REQUIRED',
          'Unggah bukti pembayaran terlebih dahulu.',
        );
      await this.files.assertAttachable([dto.proofFileId], 'payment_proof');
    }
    return this.prisma.$transaction(async (tx) => {
      let inv = await this.lockInvoice(tx, id);
      this.assertCan(actor, 'payment.verify', inv);
      this.assertOpen(inv, 'mencatat pembayaran');
      // Denda dihitung sampai hari ini dulu agar nominal pembayaran sesuai tagihan.
      inv = await this.refresh(tx, inv, jakartaDate());
      const cash = dto.method === 'CASH';
      const now = new Date();
      const payment = await tx.payment.create({
        data: {
          invoiceId: id,
          method: dto.method,
          amount: inv.total,
          proofFileId: cash ? null : dto.proofFileId,
          status: 'PENDING',
          createdById: actor.id,
        },
      });
      let steps = await this.approval.createSteps(tx, payment.id, inv.total);
      // Tunai diterima langsung oleh pencatat: bila perannya di tingkat pertama, tingkat itu
      // dianggap disetujui olehnya. Tingkat berikutnya (mis. Owner) tetap menunggu.
      let paid = false;
      if (
        cash &&
        !(await this.approval.blockFor(
          actor,
          { steps },
          inv.contract.room.propertyId,
          tx,
        ))
      ) {
        const r = await this.approveStep(
          tx,
          actor,
          inv,
          payment.id,
          steps,
          now,
        );
        paid = r.final;
        steps = r.steps;
      }
      if (!paid)
        await tx.invoice.update({
          where: { id },
          data: { status: 'PENDING' },
        });
      const waiting = PaymentApprovalService.progress(steps);
      await this.audit.record(
        {
          actor,
          action: cash ? 'Catat pembayaran tunai' : 'Unggah bukti transfer',
          entity: 'Invoice',
          entityId: id,
          summary: `${inv.number} · ${rp(inv.total)}${paid ? ' → Paid' : ` → Pending${waiting ? ` · menunggu ${waiting.name}` : ''}`}`,
          before: { status: inv.status },
          after: { status: paid ? 'PAID' : 'PENDING', method: dto.method },
          propertyId: inv.contract.room.propertyId,
          ip,
        },
        tx,
      );
      if (paid) await this.notifyInvoice(tx, id, 'paid');
      else await this.notifyStep(tx, inv, steps, [actor.id]);
      return this.detail(tx, actor, id);
    });
  }

  /**
   * Setujui pembayaran. Dengan persetujuan bertingkat, setiap panggilan memutus satu tingkat;
   * invoice baru Paid setelah tingkat terakhir disetujui.
   */
  async approvePayment(actor: AuthUser, paymentId: string, ip?: string) {
    return this.prisma.$transaction(async (tx) => {
      const { inv, payment } = await this.lockPayment(tx, paymentId);
      const steps = await this.decidableSteps(tx, actor, inv, paymentId);
      const now = new Date();
      if (!steps.length) {
        // Pembayaran lama tanpa tahap: satu kali verifikasi seperti sebelumnya.
        await tx.payment.update({
          where: { id: paymentId },
          data: { status: 'APPROVED', verifiedById: actor.id, verifiedAt: now },
        });
        await this.markPaid(tx, inv, now);
      }
      const r = steps.length
        ? await this.approveStep(tx, actor, inv, paymentId, steps, now)
        : { final: true, steps, decided: null };
      const next = PaymentApprovalService.progress(r.steps);
      await this.audit.record(
        {
          actor,
          action: r.final ? 'Verifikasi pembayaran' : 'Setujui pembayaran',
          entity: 'Invoice',
          entityId: inv.id,
          summary: r.final
            ? `${inv.number} → Paid · ${rp(payment.amount)}${r.decided ? ` · ${r.decided.name} (tingkat ${r.decided.step} dari ${r.steps.length})` : ''}`
            : `${inv.number} · ${rp(payment.amount)} · ${r.decided!.name} disetujui (tingkat ${r.decided!.step} dari ${r.steps.length}) → menunggu ${next?.name}`,
          before: { status: inv.status },
          after: r.final
            ? { status: 'PAID', receiptNo: receiptNumber(inv.number) }
            : { status: 'PENDING', step: next?.step },
          propertyId: inv.contract.room.propertyId,
          ip,
        },
        tx,
      );
      if (r.final) await this.notifyInvoice(tx, inv.id, 'paid');
      else
        await this.notifyStep(
          tx,
          inv,
          r.steps,
          r.steps.map((s) => s.decidedById),
        );
      return this.detail(tx, actor, inv.id);
    });
  }

  /** BR-15 + T-16: alasan wajib; status kembali Unpaid/Overdue sesuai tanggal dan denda berjalan lagi. */
  async rejectPayment(
    actor: AuthUser,
    paymentId: string,
    dto: ReasonDto,
    ip?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const { inv } = await this.lockPayment(tx, paymentId);
      const steps = await this.decidableSteps(tx, actor, inv, paymentId);
      const now = new Date();
      const cur = steps.find((s) => s.status === 'PENDING');
      if (cur)
        await tx.paymentApprovalStep.update({
          where: { id: cur.id },
          data: {
            status: 'REJECTED',
            decidedById: actor.id,
            decidedAt: now,
            note: dto.reason,
          },
        });
      await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: 'REJECTED',
          rejectReason: dto.reason,
          verifiedById: actor.id,
          verifiedAt: now,
        },
      });
      const today = jakartaDate();
      const status = unpaidStatus(dateOnly(inv.dueDate), today);
      await tx.invoice.update({ where: { id: inv.id }, data: { status } });
      await this.refresh(tx, await this.lockInvoice(tx, inv.id), today);
      await this.audit.record(
        {
          actor,
          action: 'Tolak bukti transfer',
          entity: 'Invoice',
          entityId: inv.id,
          summary: `${inv.number} → ${INVOICE_STATUS_LABEL[status]}${cur ? ` · ditolak di ${cur.name}` : ''} — ${dto.reason}`,
          before: { status: inv.status },
          after: { status, reason: dto.reason },
          propertyId: inv.contract.room.propertyId,
          ip,
        },
        tx,
      );
      await this.notifyInvoice(tx, inv.id, 'rejected', dto.reason);
      return this.detail(tx, actor, inv.id);
    });
  }

  /** Tahap pembayaran, setelah memastikan pengguna boleh memutus tahap saat ini. */
  private async decidableSteps(
    tx: Tx,
    actor: AuthUser,
    inv: CalcInvoice,
    paymentId: string,
  ) {
    this.assertVisible(actor, inv.contract.room.propertyId);
    const steps = await tx.paymentApprovalStep.findMany({
      where: { paymentId },
      orderBy: { step: 'asc' },
    });
    const block = await this.approval.blockFor(
      actor,
      { steps },
      inv.contract.room.propertyId,
      tx,
    );
    if (block === 'NO_PROPERTY_ACCESS') throw this.forbidden();
    if (block)
      throw new AppException(
        403,
        block === 'SAME_APPROVER' ? 'SAME_APPROVER' : 'APPROVAL_STEP',
        block === 'NOT_YOUR_STEP'
          ? `${DECIDE_MESSAGE[block]} Saat ini menunggu: ${PaymentApprovalService.progress(steps)?.name ?? '-'}.`
          : DECIDE_MESSAGE[block],
      );
    return steps;
  }

  /** Setujui tahap saat ini; tahap terakhir → pembayaran Approved dan invoice Paid. */
  private async approveStep(
    tx: Tx,
    actor: AuthUser,
    inv: CalcInvoice,
    paymentId: string,
    steps: { id: string; step: number; status: string }[],
    now: Date,
  ) {
    const cur = steps.find((s) => s.status === 'PENDING')!;
    const decided = await tx.paymentApprovalStep.update({
      where: { id: cur.id },
      data: { status: 'APPROVED', decidedById: actor.id, decidedAt: now },
    });
    const all = await tx.paymentApprovalStep.findMany({
      where: { paymentId },
      orderBy: { step: 'asc' },
    });
    const final = all.every((s) => s.status === 'APPROVED');
    if (final) {
      await tx.payment.update({
        where: { id: paymentId },
        data: { status: 'APPROVED', verifiedById: actor.id, verifiedAt: now },
      });
      await this.markPaid(tx, inv, now);
    }
    return { final, steps: all, decided };
  }

  async proofUrl(user: AuthUser, paymentId: string) {
    const p = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      select: {
        proofFileId: true,
        invoice: {
          select: {
            contract: { select: { room: { select: { propertyId: true } } } },
          },
        },
      },
    });
    if (!p)
      throw new AppException(404, 'NOT_FOUND', 'Pembayaran tidak ditemukan.');
    this.assertVisible(user, p.invoice.contract.room.propertyId);
    if (!p.proofFileId)
      throw new AppException(404, 'NOT_FOUND', 'Pembayaran ini tanpa bukti.');
    return this.files.downloadUrl(p.proofFileId);
  }

  // ─── Pembatalan, hapus denda, diskon (S4-07) ───

  async cancel(actor: AuthUser, id: string, dto: ReasonDto, ip?: string) {
    return this.adjust(actor, id, 'INVOICE_CANCELLATION', dto.reason, ip);
  }

  async waiveLateFee(
    actor: AuthUser,
    id: string,
    dto: AmountReasonDto,
    ip?: string,
  ) {
    return this.adjust(actor, id, 'LATE_FEE_WAIVER', dto.reason, ip, dto);
  }

  async discount(
    actor: AuthUser,
    id: string,
    dto: AmountReasonDto,
    ip?: string,
  ) {
    return this.adjust(actor, id, 'DISCOUNT', dto.reason, ip, dto);
  }

  /**
   * Super Admin (izin payment.cancel) langsung mengeksekusi; staff (payment.cancel.request)
   * membuat ApprovalRequest yang dieksekusi saat Owner menyetujui (BR-16, FR-M7-11).
   */
  private async adjust(
    actor: AuthUser,
    id: string,
    type: ApprovalType,
    reason: string,
    ip?: string,
    amount?: AmountReasonDto,
  ) {
    if (amount?.attachmentIds?.length)
      await this.files.assertAttachable(
        amount.attachmentIds,
        'approval_attachment',
      );
    return this.prisma.$transaction(async (tx) => {
      let inv = await this.lockInvoice(tx, id);
      const propertyId = inv.contract.room.propertyId;
      const direct = can(actor, 'payment.cancel', propertyId);
      if (!direct && !can(actor, 'payment.cancel.request', propertyId))
        throw this.forbidden();
      this.assertOpen(inv, ADJUST_VERB[type]);
      inv = await this.refresh(tx, inv, jakartaDate());
      if (amount) this.assertAmount(inv, type, amount.amount);

      if (direct) {
        await this.execute(
          tx,
          inv,
          type,
          amount?.amount ?? 0,
          reason,
          actor,
          ip,
        );
      } else {
        const pending = await tx.approvalRequest.findFirst({
          where: {
            subjectType: 'Invoice',
            subjectId: id,
            type,
            status: 'PENDING',
          },
          select: { number: true },
        });
        if (pending)
          throw new AppException(
            409,
            'APPROVAL_PENDING',
            `Sudah ada pengajuan ${pending.number} yang menunggu keputusan Owner.`,
          );
        await this.approvals.create(
          actor,
          {
            type,
            subjectType: 'Invoice',
            subjectId: id,
            subjectLabel: `${inv.number} · ${inv.contract.tenant.fullName} · Kamar ${inv.contract.room.number}`,
            payload: { invoiceId: id, amount: amount?.amount ?? inv.total },
            amount: amount?.amount ?? inv.total,
            reason,
            attachmentIds: amount?.attachmentIds,
            propertyId,
          },
          tx,
        );
      }
      return this.detail(tx, actor, id);
    });
  }

  private assertAmount(inv: CalcInvoice, type: ApprovalType, amount: number) {
    if (type === 'LATE_FEE_WAIVER') {
      const fee = lineSum(inv, 'LATE_FEE') + lineSum(inv, 'LATE_FEE_WAIVER');
      if (fee <= 0)
        throw new AppException(
          422,
          'NO_LATE_FEE',
          'Invoice ini tidak memiliki denda.',
        );
      if (amount > fee)
        throw new AppException(
          422,
          'AMOUNT_TOO_HIGH',
          `Nominal melebihi denda tersisa (${rp(fee)}).`,
          { max: fee },
        );
    }
    if (type === 'DISCOUNT' && amount > inv.total)
      throw new AppException(
        422,
        'AMOUNT_TOO_HIGH',
        `Diskon melebihi total invoice (${rp(inv.total)}).`,
        { max: inv.total },
      );
  }

  /** Eksekusi penyesuaian (langsung oleh Super Admin atau setelah approval). */
  private async execute(
    tx: Tx,
    inv: CalcInvoice,
    type: ApprovalType,
    amount: number,
    reason: string,
    actor: Actor,
    ip?: string,
    approvalNo?: string,
  ) {
    const via = approvalNo ? ` (${approvalNo})` : '';
    const today = jakartaDate();
    if (type === 'INVOICE_CANCELLATION') {
      await tx.invoice.update({
        where: { id: inv.id },
        data: { status: 'CANCELLED', cancelledReason: reason },
      });
      // Credit note yang sudah diterapkan ke invoice ini dilepas agar diterapkan ke invoice berikutnya.
      await tx.creditNote.updateMany({
        where: { appliedInvoiceId: inv.id },
        data: { appliedInvoiceId: null, appliedAt: null },
      });
      await this.closeApprovals(tx, inv.id, 'Invoice dibatalkan');
    } else if (type === 'LATE_FEE_WAIVER') {
      const updated = await tx.invoice.update({
        where: { id: inv.id },
        data: { lateFeeWaived: { increment: amount } },
        include: CALC_INCLUDE,
      });
      await this.refresh(tx, updated, today);
    } else {
      await tx.invoiceLine.create({
        data: {
          invoiceId: inv.id,
          type: 'DISCOUNT',
          description: `Diskon${via}: ${reason}`.slice(0, 200),
          amount: -amount,
        },
      });
      await this.recalcTotal(tx, inv.id);
    }
    const after = await tx.invoice.findUniqueOrThrow({
      where: { id: inv.id },
      select: { status: true, total: true },
    });
    await this.audit.record(
      {
        actor: actor ?? SYSTEM,
        action: ADJUST_ACTION[type],
        entity: 'Invoice',
        entityId: inv.id,
        summary: `${inv.number}${type === 'INVOICE_CANCELLATION' ? '' : ` · ${rp(amount)}`}${via} — ${reason}`,
        before: { status: inv.status, total: inv.total },
        after,
        propertyId: inv.contract.room.propertyId,
        ip,
      },
      tx,
    );
  }

  private async onApproved(req: ApprovalRequest, tx: Tx, actor: AuthUser) {
    if (req.subjectType !== 'Invoice') return;
    const inv = await this.lockInvoice(tx, req.subjectId);
    if (!OPEN_STATUSES.includes(inv.status)) {
      // Invoice sudah lunas/batal sejak diajukan: keputusan dicatat tanpa eksekusi.
      await this.audit.record(
        {
          actor,
          action: 'Approval tidak dieksekusi',
          entity: 'Invoice',
          entityId: inv.id,
          summary: `${req.number} · ${inv.number} sudah ${INVOICE_STATUS_LABEL[inv.status]}`,
          propertyId: inv.contract.room.propertyId,
        },
        tx,
      );
      return;
    }
    const payload = req.payload as { amount?: number };
    const fresh = await this.refresh(tx, inv, jakartaDate());
    let amount = payload.amount ?? 0;
    // Nominal dipotong ke batas saat ini (mis. diskon melebihi total setelah ada penyesuaian lain).
    if (req.type === 'DISCOUNT') amount = Math.min(amount, fresh.total);
    await this.execute(
      tx,
      fresh,
      req.type,
      amount,
      req.reason,
      actor,
      undefined,
      req.number,
    );
  }

  // ─── Credit note (S4-08) ───

  async createCreditNote(
    actor: AuthUser,
    id: string,
    dto: AmountReasonDto,
    ip?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const inv = await this.lockInvoice(tx, id);
      this.assertCan(actor, 'payment.cancel', inv);
      if (inv.status !== 'PAID')
        throw new AppException(
          409,
          'INVALID_INVOICE_STATE',
          'Credit note hanya untuk invoice yang sudah lunas. Invoice belum lunas bisa didiskon atau dibatalkan.',
        );
      const issued = await tx.creditNote.aggregate({
        where: { invoiceId: id },
        _sum: { amount: true },
      });
      const max = inv.total - (issued._sum.amount ?? 0);
      if (dto.amount > max)
        throw new AppException(
          422,
          'AMOUNT_TOO_HIGH',
          `Total credit note tidak boleh melebihi nilai invoice (sisa ${rp(max)}).`,
          { max },
        );
      const prefix = `CN-${inv.contract.room.property.code}-${inv.period}-`;
      const seq =
        (await tx.creditNote.count({
          where: { number: { startsWith: prefix } },
        })) + 1;
      const cn = await tx.creditNote.create({
        data: {
          number: prefix + String(seq).padStart(3, '0'),
          invoiceId: id,
          amount: dto.amount,
          reason: dto.reason,
          createdById: actor.id,
        },
      });
      const target = await tx.invoice.findFirst({
        where: {
          contractId: inv.contract.id,
          status: { in: OPEN_STATUSES },
          id: { not: id },
        },
        orderBy: { dueDate: 'asc' },
        select: { id: true },
      });
      if (target) await this.applyCredits(tx, target.id, inv.contract.id);
      await this.audit.record(
        {
          actor,
          action: 'Buat credit note',
          entity: 'Invoice',
          entityId: id,
          summary: `${cn.number} · ${inv.number} · ${rp(dto.amount)} — ${dto.reason}`,
          after: { creditNote: cn.number, amount: dto.amount },
          propertyId: inv.contract.room.propertyId,
          ip,
        },
        tx,
      );
      return this.detail(tx, actor, id);
    });
  }

  // ─── Kuitansi (S4-06) ───

  async receiptFile(user: AuthUser, id: string) {
    await this.visibleInvoice(user, id);
    return this.renderReceipt(id);
  }

  // ─── Portal penghuni (S7-04) ───

  /** Penghuni mengunggah bukti transfer/QRIS: invoice → Pending, staff `payment.verify` diberi tahu. */
  async tenantProof(
    tenant: TenantPrincipal,
    id: string,
    proofFileId: string,
    ip?: string,
    method: 'TRANSFER' | 'QRIS' = 'TRANSFER',
  ) {
    await this.files.assertAttachable([proofFileId], 'payment_proof');
    return this.prisma.$transaction(async (tx) => {
      let inv = await this.lockInvoice(tx, id);
      if (inv.contract.tenant.id !== tenant.id) throw this.notFound();
      this.assertOpen(inv, 'mengirim bukti transfer');
      inv = await this.refresh(tx, inv, jakartaDate());
      const payment = await tx.payment.create({
        data: {
          invoiceId: id,
          method,
          amount: inv.total,
          proofFileId,
          status: 'PENDING',
        },
      });
      const steps = await this.approval.createSteps(tx, payment.id, inv.total);
      await tx.invoice.update({ where: { id }, data: { status: 'PENDING' } });
      await this.audit.record(
        {
          actor: { id: null, label: tenant.label },
          action:
            method === 'QRIS'
              ? 'Unggah bukti bayar QRIS'
              : 'Unggah bukti transfer',
          entity: 'Invoice',
          entityId: id,
          summary: `${inv.number} · ${rp(inv.total)} → Pending (dari portal)`,
          before: { status: inv.status },
          after: { status: 'PENDING', method },
          propertyId: inv.contract.room.propertyId,
          ip,
        },
        tx,
      );
      await this.notifyStep(tx, inv, steps, []);
      return { id, status: 'PENDING' as const };
    });
  }

  async receiptForTenant(tenant: TenantPrincipal, id: string) {
    const inv = await this.prisma.invoice.findUnique({
      where: { id },
      select: { contract: { select: { tenantId: true } } },
    });
    if (!inv || inv.contract.tenantId !== tenant.id) throw this.notFound();
    return this.renderReceipt(id);
  }

  // ─── Notifikasi (S7-07) ───

  /**
   * Pembayaran menunggu tahap berikutnya → beri tahu pengguna yang boleh memutusnya di properti
   * itu (kecuali pengunggah dan penyetuju tahap sebelumnya).
   */
  private async notifyStep(
    tx: Tx,
    inv: CalcInvoice,
    steps: { step: number; name: string; roleIds: string[]; status: string }[],
    exceptIds: (string | null)[],
  ) {
    const cur = steps.find((s) => s.status === 'PENDING');
    if (!cur) return;
    const ids = await this.approval.eligibleUsers(
      tx,
      cur.roleIds,
      inv.contract.room.propertyId,
      exceptIds,
    );
    const first = cur.step === 1;
    await this.notifications.notifyUsers(tx, ids, {
      title: first
        ? `Bukti transfer kamar ${inv.contract.room.number}`
        : `Persetujuan pembayaran kamar ${inv.contract.room.number}`,
      body: first
        ? `${inv.contract.tenant.fullName} · ${inv.number} · ${rp(inv.total)}. Mohon diverifikasi.`
        : `${inv.contract.tenant.fullName} · ${inv.number} · ${rp(inv.total)} menunggu ${cur.name} (tingkat ${cur.step} dari ${steps.length}).`,
      link: `/tagihan?i=${inv.id}`,
    });
  }

  /** Pesan ke penghuni (in-app + WA) tentang invoice-nya. */
  private async notifyInvoice(
    db: Db,
    id: string,
    event: 'issued' | 'due' | 'overdue' | 'paid' | 'rejected',
    reason?: string,
  ) {
    const inv = await db.invoice.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        number: true,
        period: true,
        kind: true,
        total: true,
        dueDate: true,
        receiptNo: true,
        contract: {
          select: { tenantId: true, tenant: { select: { fullName: true } } },
        },
      },
    });
    const link = `/portal/tagihan?i=${inv.id}`;
    const p = {
      name: inv.contract.tenant.fullName,
      number: inv.number,
      total: rp(inv.total),
      dueDate: formatDmy(dateOnly(inv.dueDate)),
      link: this.notifications.url(link),
    };
    const msg = {
      issued: {
        title: `Tagihan ${periodLabel(inv.period)} terbit`,
        body: `${inv.number} · ${p.total} · jatuh tempo ${p.dueDate}.`,
        wa: {
          template: 'invoice_issued' as const,
          params: { ...p, period: periodLabel(inv.period) },
        },
      },
      due: {
        title: 'Tagihan jatuh tempo besok',
        body: `${inv.number} · ${p.total} · jatuh tempo ${p.dueDate}.`,
        wa: { template: 'invoice_due_tomorrow' as const, params: p },
      },
      overdue: {
        title: 'Tagihan lewat jatuh tempo',
        body: `${inv.number} · ${p.total}. Denda dihitung per hari sampai lunas.`,
        wa: { template: 'invoice_overdue' as const, params: p },
      },
      paid: {
        title: 'Pembayaran diterima',
        body: `${inv.number} lunas${inv.receiptNo ? ` · kuitansi ${inv.receiptNo}` : ''}. Terima kasih.`,
        wa: { template: 'payment_approved' as const, params: p },
      },
      rejected: {
        title: 'Bukti transfer ditolak',
        body: `${inv.number}: ${reason ?? '-'}. Silakan unggah ulang.`,
        wa: {
          template: 'payment_rejected' as const,
          params: { ...p, reason: reason ?? '-' },
        },
      },
    }[event];
    await this.notifications.notifyTenant(
      db,
      inv.contract.tenantId,
      { ...msg, link },
      // Peristiwa terjadwal hanya sekali per invoice; keputusan bukti bisa berulang.
      ['issued', 'due', 'overdue'].includes(event)
        ? { dedupeKey: `inv-${event}:${inv.id}` }
        : {},
    );
  }

  private async renderReceipt(id: string) {
    const inv = await this.prisma.invoice.findUniqueOrThrow({
      where: { id },
      include: {
        lines: true,
        payments: {
          where: { status: 'APPROVED' },
          orderBy: { verifiedAt: 'desc' },
          include: { verifiedBy: { select: { name: true } } },
        },
        contract: {
          include: {
            tenant: { select: { fullName: true } },
            room: { include: { property: true } },
          },
        },
      },
    });
    if (inv.status !== 'PAID' || !inv.receiptNo)
      throw new AppException(
        409,
        'INVALID_INVOICE_STATE',
        'Kuitansi tersedia setelah invoice lunas.',
      );
    const pay = inv.payments[0];
    const proof = pay?.proofFileId
      ? await this.receiptProof(pay.proofFileId)
      : null;
    const buffer = await this.pdf.render(
      receiptPdf({
        receiptNo: inv.receiptNo,
        invoiceNo: inv.number,
        period: inv.period,
        paidDate: jakartaDate(inv.paidAt ?? new Date()),
        method: pay?.method ?? 'TRANSFER',
        verifiedBy: pay?.verifiedBy?.name ?? null,
        submittedAt: pay?.createdAt ?? null,
        verifiedAt: pay?.verifiedAt ?? null,
        tenant: inv.contract.tenant.fullName,
        room: inv.contract.room.number,
        property: inv.contract.room.property,
        lines: sortLines(inv.lines),
        total: inv.total,
        proof: proof?.attachment ?? null,
      }),
      { appendPdfs: proof?.pdf ? [proof.pdf] : [] },
    );
    return { buffer, fileName: `${inv.receiptNo}.pdf` };
  }

  /**
   * Bukti bayar untuk lampiran kuitansi: JPEG/PNG disematkan, PDF digabung di belakang,
   * format lain (WEBP/HEIC) cukup disebut namanya. Storage lambat/gagal → kuitansi tetap terbit.
   */
  private async receiptProof(
    fileId: string,
  ): Promise<{ attachment: ReceiptProof; pdf?: Buffer } | null> {
    const file = await this.prisma.file.findUnique({
      where: { id: fileId },
      select: { originalName: true, contentType: true, uploadedAt: true },
    });
    if (!file) return null;
    const base = {
      fileName: file.originalName,
      contentType: file.contentType,
      uploadedAt: file.uploadedAt,
    };
    const embeddable = ['image/jpeg', 'image/png'].includes(file.contentType);
    const isPdf = file.contentType === 'application/pdf';
    if (!embeddable && !isPdf)
      return { attachment: { ...base, kind: 'unsupported' } };
    const obj = await this.files.readObject(fileId, {
      maxBytes: 10 * 1024 * 1024,
      timeoutMs: 8000,
    });
    if (!obj) return { attachment: { ...base, kind: 'missing' } };
    return isPdf
      ? { attachment: { ...base, kind: 'pdf' }, pdf: obj.bytes }
      : { attachment: { ...base, kind: 'image', image: obj.bytes } };
  }

  // ─── Bantuan bersama (dipakai juga oleh pencatatan meter) ───

  /** Invoice terbuka kontrak (dikunci & dihitung ulang dendanya per hari ini), untuk check-out. */
  async lockOpenInvoices(tx: Tx, contractId: string, today = jakartaDate()) {
    const rows = await tx.invoice.findMany({
      where: { contractId, status: { in: OPEN_STATUSES } },
      orderBy: { dueDate: 'asc' },
      select: { id: true },
    });
    const out: CalcInvoice[] = [];
    for (const r of rows)
      out.push(await this.refresh(tx, await this.lockInvoice(tx, r.id), today));
    return out;
  }

  /** S5-05: tunggakan ditutup dengan memotong deposit (metode DEPOSIT). */
  async payWithDeposit(tx: Tx, inv: CalcInvoice, actor: AuthUser) {
    const now = new Date();
    await tx.payment.create({
      data: {
        invoiceId: inv.id,
        method: 'DEPOSIT',
        amount: inv.total,
        status: 'APPROVED',
        verifiedById: actor.id,
        verifiedAt: now,
        createdById: actor.id,
      },
    });
    await this.markPaid(tx, inv, now);
    await this.audit.record(
      {
        actor,
        action: 'Bayar dari deposit',
        entity: 'Invoice',
        entityId: inv.id,
        summary: `${inv.number} · ${rp(inv.total)} dipotong dari deposit saat check-out`,
        before: { status: inv.status },
        after: { status: 'PAID', method: 'DEPOSIT' },
        propertyId: inv.contract.room.propertyId,
      },
      tx,
    );
  }

  /** Batalkan invoice di dalam transaksi pemanggil (mis. dialihkan ke invoice kekurangan). */
  cancelInTx(tx: Tx, inv: CalcInvoice, reason: string, actor: AuthUser) {
    return this.execute(tx, inv, 'INVOICE_CANCELLATION', 0, reason, actor);
  }

  /** BR-10 / FR-M6-09: invoice kekurangan deposit, jatuh tempo 7 hari setelah check-out. */
  async createShortfall(
    tx: Tx,
    contractId: string,
    lines: LineInput[],
    actor: AuthUser,
  ) {
    const c = await tx.contract.findUniqueOrThrow({
      where: { id: contractId },
      select: CONTRACT_FOR_BILLING,
    });
    const today = jakartaDate();
    const period = periodOf(today);
    let seq = 1;
    const base = `${invoiceNumber(c.room.property.code, period, c.room.number)}-KRG`;
    let number = base;
    while (
      await tx.invoice.findUnique({ where: { number }, select: { id: true } })
    )
      number = `${base}-${++seq}`;
    const due = addDays(today, 7);
    const inv = await tx.invoice.create({
      data: {
        number,
        contractId,
        period,
        kind: 'SHORTFALL',
        issueDate: new Date(today),
        dueDate: new Date(due),
        total: sumLines(lines),
        status: 'UNPAID',
        lines: { create: lines },
      },
    });
    await this.audit.record(
      {
        actor,
        action: 'Terbitkan invoice kekurangan',
        entity: 'Invoice',
        entityId: inv.id,
        summary: `${number} · ${rp(inv.total)} · jatuh tempo ${due}`,
        after: { number, total: inv.total, dueDate: due },
        propertyId: c.room.propertyId,
      },
      tx,
    );
    return inv;
  }

  /** Hitung ulang denda, status Overdue, dan total satu invoice terbuka. */
  async refresh(tx: Tx, inv: CalcInvoice, today: string): Promise<CalcInvoice> {
    if (!OPEN_STATUSES.includes(inv.status)) return inv;
    const due = dateOnly(inv.dueDate);
    const pauses: Pause[] = inv.payments
      .filter((p) => p.status !== 'APPROVED')
      .map((p) => ({
        from: jakartaDate(p.createdAt),
        to:
          p.status === 'PENDING' || !p.verifiedAt
            ? null
            : jakartaDate(p.verifiedAt),
      }));
    const days = lateDays(due, today, pauses);
    // Invoice kekurangan deposit tidak didenda: kontraknya sudah selesai.
    const rule = lateFeeRule(
      inv.kind === 'SHORTFALL' ? 0 : inv.contract.lateFeePerDay,
      inv.contract.room.property.setting,
    );
    const fee = lateFee(days, rule);
    const feeLines = lateFeeLines(days, fee, inv.lateFeeWaived, rule);
    const status = unpaidStatus(due, today);
    const current = inv.lines.filter(
      (l) => l.type === 'LATE_FEE' || l.type === 'LATE_FEE_WAIVER',
    );
    const unchanged =
      inv.status === status &&
      inv.lateDays === days &&
      current.length === feeLines.length &&
      feeLines.every((l) =>
        current.some((c) => c.type === l.type && c.amount === l.amount),
      );
    if (unchanged) return inv;
    await tx.invoiceLine.deleteMany({
      where: {
        invoiceId: inv.id,
        type: { in: ['LATE_FEE', 'LATE_FEE_WAIVER'] },
      },
    });
    if (feeLines.length)
      await tx.invoiceLine.createMany({
        data: feeLines.map((l) => ({ ...l, invoiceId: inv.id })),
      });
    const others = inv.lines.filter((l) => !current.includes(l));
    const updated = await tx.invoice.update({
      where: { id: inv.id },
      data: {
        status,
        lateDays: days,
        total: sumLines(others) + sumLines(feeLines),
      },
      include: CALC_INCLUDE,
    });
    if (
      status === 'OVERDUE' &&
      inv.status !== 'OVERDUE' &&
      inv.kind === 'REGULAR'
    )
      await this.notifyInvoice(tx, inv.id, 'overdue');
    return updated;
  }

  async recalcTotal(tx: Tx, id: string) {
    const lines = await tx.invoiceLine.findMany({ where: { invoiceId: id } });
    return tx.invoice.update({
      where: { id },
      data: { total: sumLines(lines) },
      include: CALC_INCLUDE,
    });
  }

  async lockInvoice(tx: Tx, id: string): Promise<CalcInvoice> {
    const locked = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM invoices WHERE id = ${id}::uuid FOR UPDATE`;
    if (!locked.length) throw this.notFound();
    return tx.invoice.findUniqueOrThrow({
      where: { id },
      include: CALC_INCLUDE,
    });
  }

  // ─── Bantuan ───

  private billingTerms(c: BillingContractRow) {
    return {
      startDate: dateOnly(c.startDate),
      months: c.months,
      dueDay: c.dueDay,
    };
  }

  /** Buat invoice beserta baris dan credit note yang belum diterapkan. Null bila periode sudah ada. */
  private async createInvoice(
    tx: Tx,
    c: BillingContractRow,
    cycle: Cycle,
    issueDate: string,
    lines: LineInput[],
    actor: Actor,
  ) {
    const exists = await tx.invoice.findUnique({
      where: {
        contractId_period_kind: {
          contractId: c.id,
          period: cycle.period,
          kind: 'REGULAR',
        },
      },
      select: { id: true },
    });
    if (exists) return null;
    let seq = 1;
    let number = invoiceNumber(
      c.room.property.code,
      cycle.period,
      c.room.number,
    );
    while (
      await tx.invoice.findUnique({ where: { number }, select: { id: true } })
    )
      number = invoiceNumber(
        c.room.property.code,
        cycle.period,
        c.room.number,
        ++seq,
      );
    const inv = await tx.invoice.create({
      data: {
        number,
        contractId: c.id,
        period: cycle.period,
        issueDate: new Date(issueDate),
        dueDate: new Date(cycle.dueDate),
        total: sumLines(lines),
        status: 'UNPAID',
        lines: { create: lines },
      },
    });
    await this.applyCredits(tx, inv.id, c.id);
    const final = await tx.invoice.findUniqueOrThrow({
      where: { id: inv.id },
      select: { total: true },
    });
    await this.audit.record(
      {
        actor: actor ?? SYSTEM,
        action: 'Terbitkan invoice',
        entity: 'Invoice',
        entityId: inv.id,
        summary: `${number} · ${periodLabel(cycle.period)} · ${rp(final.total)} · jatuh tempo ${cycle.dueDate}`,
        after: { number, total: final.total, dueDate: cycle.dueDate },
        propertyId: c.room.propertyId,
      },
      tx,
    );
    await this.notifyInvoice(tx, inv.id, 'issued');
    return inv;
  }

  /** Terapkan credit note kontrak yang belum terpakai sebagai pengurang invoice (BR-14). */
  private async applyCredits(tx: Tx, invoiceId: string, contractId: string) {
    const credits = await tx.creditNote.findMany({
      where: { appliedInvoiceId: null, invoice: { contractId } },
      orderBy: { createdAt: 'asc' },
    });
    if (!credits.length) return;
    let { total } = await tx.invoice.findUniqueOrThrow({
      where: { id: invoiceId },
      select: { total: true },
    });
    for (const cn of credits) {
      if (cn.amount > total) continue; // sisanya menunggu invoice berikutnya / refund
      await tx.invoiceLine.create({
        data: {
          invoiceId,
          type: 'CREDIT_NOTE',
          description: `Credit note ${cn.number}`,
          amount: -cn.amount,
        },
      });
      await tx.creditNote.update({
        where: { id: cn.id },
        data: { appliedInvoiceId: invoiceId, appliedAt: new Date() },
      });
      total -= cn.amount;
    }
    await this.recalcTotal(tx, invoiceId);
  }

  private async markPaid(tx: Tx, inv: CalcInvoice, at: Date) {
    await tx.invoice.update({
      where: { id: inv.id },
      data: {
        status: 'PAID',
        paidAt: at,
        receiptNo: receiptNumber(inv.number),
      },
    });
    await this.closeApprovals(tx, inv.id, 'Invoice sudah lunas');
  }

  /** Pengajuan penyesuaian yang masih terbuka tidak relevan lagi setelah invoice lunas/batal. */
  private closeApprovals(tx: Tx, invoiceId: string, note: string) {
    return tx.approvalRequest.updateMany({
      where: {
        subjectType: 'Invoice',
        subjectId: invoiceId,
        status: 'PENDING',
      },
      data: { status: 'CANCELLED', decisionNote: note, decidedAt: new Date() },
    });
  }

  private async lockPayment(tx: Tx, paymentId: string) {
    const p = await tx.payment.findUnique({
      where: { id: paymentId },
      select: { invoiceId: true },
    });
    if (!p)
      throw new AppException(404, 'NOT_FOUND', 'Pembayaran tidak ditemukan.');
    const inv = await this.lockInvoice(tx, p.invoiceId);
    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
    });
    if (payment.status !== 'PENDING')
      throw new AppException(
        409,
        'PAYMENT_DECIDED',
        'Bukti pembayaran ini sudah diverifikasi.',
      );
    return { inv, payment };
  }

  private assertOpen(inv: CalcInvoice, action: string) {
    if (OPEN_STATUSES.includes(inv.status)) return;
    throw new AppException(
      409,
      inv.status === 'PENDING' ? 'PAYMENT_PENDING' : 'INVALID_INVOICE_STATE',
      inv.status === 'PENDING'
        ? `Tidak bisa ${action}: ada bukti transfer yang menunggu verifikasi.`
        : inv.status === 'PAID'
          ? `Tidak bisa ${action}: invoice sudah lunas. Gunakan credit note untuk koreksi.`
          : `Tidak bisa ${action}: invoice berstatus ${INVOICE_STATUS_LABEL[inv.status]}.`,
      { status: inv.status },
    );
  }

  private assertCan(
    user: AuthUser,
    perm: Parameters<typeof can>[1],
    inv: CalcInvoice,
  ) {
    this.assertVisible(user, inv.contract.room.propertyId);
    if (!can(user, perm, inv.contract.room.propertyId)) throw this.forbidden();
  }

  private assertVisible(user: AuthUser, propertyId: string) {
    const scope = propertyScope(user);
    if (scope && !scope.includes(propertyId)) throw this.notFound();
  }

  private async visibleInvoice(user: AuthUser, id: string) {
    const inv = await this.prisma.invoice.findUnique({
      where: { id },
      select: {
        contract: { select: { room: { select: { propertyId: true } } } },
      },
    });
    if (!inv) throw this.notFound();
    this.assertVisible(user, inv.contract.room.propertyId);
  }

  private where(
    user: AuthUser,
    q: { property?: string; q?: string; period?: string },
  ): Prisma.InvoiceWhereInput {
    return {
      contract: { room: scopeWhere(user, q.property) },
      ...(q.period ? { period: q.period } : {}),
      ...(q.q
        ? {
            OR: [
              { number: { contains: q.q, mode: 'insensitive' } },
              {
                contract: {
                  tenant: { fullName: { contains: q.q, mode: 'insensitive' } },
                },
              },
              { contract: { room: { number: q.q.toUpperCase() } } },
            ],
          }
        : {}),
    };
  }

  private presentListItem(r: ListRow) {
    const { contract, payments, ...rest } = r;
    return {
      ...rest,
      /** Tingkat persetujuan yang sedang ditunggu (invoice Pending). */
      approval: PaymentApprovalService.progress(payments[0]?.steps ?? []),
      issueDate: dateOnly(r.issueDate),
      dueDate: dateOnly(r.dueDate),
      statusLabel: INVOICE_STATUS_LABEL[r.status],
      periodLabel: periodLabel(r.period),
      contract: { id: contract.id, number: contract.number },
      tenant: contract.tenant,
      room: { id: contract.room.id, number: contract.room.number },
      property: contract.room.property,
    };
  }

  private async detail(db: Db, user: AuthUser, id: string) {
    const inv = await db.invoice.findUniqueOrThrow({
      where: { id },
      select: {
        ...LIST_SELECT,
        lateFeeWaived: true,
        cancelledReason: true,
        createdAt: true,
        lines: true,
        payments: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            method: true,
            amount: true,
            status: true,
            rejectReason: true,
            proofFileId: true,
            createdAt: true,
            createdById: true,
            verifiedAt: true,
            verifiedBy: { select: { id: true, name: true } },
            steps: {
              orderBy: { step: 'asc' },
              select: {
                step: true,
                name: true,
                roleIds: true,
                status: true,
                decidedById: true,
                decidedAt: true,
                note: true,
                decidedBy: { select: { name: true } },
              },
            },
          },
        },
        creditNotes: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            number: true,
            amount: true,
            reason: true,
            createdAt: true,
            appliedAt: true,
            appliedInvoice: { select: { id: true, number: true } },
          },
        },
        contract: {
          select: {
            ...LIST_SELECT.contract.select,
            dueDay: true,
            lateFeePerDay: true,
            room: {
              select: {
                id: true,
                number: true,
                property: { select: { ...PROPERTY.select, setting: true } },
              },
            },
          },
        },
      },
    });
    const approvals = await db.approvalRequest.findMany({
      where: { subjectType: 'Invoice', subjectId: id },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        number: true,
        type: true,
        status: true,
        amount: true,
        reason: true,
        decisionNote: true,
        createdAt: true,
      },
    });
    const creatorIds = [
      ...new Set(inv.payments.map((p) => p.createdById).filter(Boolean)),
    ] as string[];
    const creators = creatorIds.length
      ? await db.user.findMany({
          where: { id: { in: creatorIds } },
          select: { id: true, name: true },
        })
      : [];
    const { setting, ...property } = inv.contract.room.property;
    const propertyId = property.id;
    const open = OPEN_STATUSES.includes(inv.status);
    const pendingPay = inv.payments.find((p) => p.status === 'PENDING');
    const verifyBlock = pendingPay
      ? await this.approval.blockFor(user, pendingPay, propertyId, db)
      : null;
    const roleNames = await this.approval.roleNames(
      db,
      inv.payments.flatMap((p) => p.steps.flatMap((s) => s.roleIds)),
    );
    const adjustMode = can(user, 'payment.cancel', propertyId)
      ? 'direct'
      : can(user, 'payment.cancel.request', propertyId)
        ? 'request'
        : null;
    const rule = lateFeeRule(inv.contract.lateFeePerDay, setting);
    const fee = inv.lines
      .filter((l) => l.type === 'LATE_FEE')
      .reduce((s, l) => s + l.amount, 0);
    return {
      ...this.presentListItem({
        ...inv,
        contract: {
          ...inv.contract,
          room: { ...inv.contract.room, property },
        },
      }),
      cancelledReason: inv.cancelledReason,
      createdAt: inv.createdAt,
      lines: sortLines(inv.lines).map((l) => ({
        ...l,
        label: LINE_LABEL[l.type],
      })),
      lateFee: {
        days: inv.lateDays,
        perDay: rule.perDay,
        graceDays: rule.graceDays,
        cap: rule.cap,
        fee,
        waived: Math.min(inv.lateFeeWaived, fee),
      },
      payments: inv.payments.map(
        ({ proofFileId, createdById, steps, ...p }) => ({
          ...p,
          hasProof: !!proofFileId,
          createdBy: creators.find((u) => u.id === createdById) ?? null,
          /** Tahap persetujuan; kosong untuk pembayaran lama dan pembayaran dari deposit. */
          steps: steps.map((s) => ({
            step: s.step,
            name: s.name,
            status: s.status,
            decidedAt: s.decidedAt,
            note: s.note,
            roles: s.roleIds.map(
              (id) => roleNames.get(id) ?? '(peran dihapus)',
            ),
            decidedBy: s.decidedBy?.name ?? null,
          })),
          waiting:
            p.status === 'PENDING'
              ? PaymentApprovalService.progress(steps)
              : null,
        }),
      ),
      creditNotes: inv.creditNotes,
      approvals,
      bank:
        setting?.bankName && setting.accountNo && setting.accountName
          ? {
              name: setting.bankName,
              accountNo: setting.accountNo,
              accountName: setting.accountName,
            }
          : null,
      dueDay: inv.contract.dueDay,
      can: {
        pay: open && can(user, 'payment.verify', propertyId),
        verify: inv.status === 'PENDING' && !!pendingPay && !verifyBlock,
        adjust: open ? adjustMode : null,
        creditNote:
          inv.status === 'PAID' && can(user, 'payment.cancel', propertyId),
        receipt: inv.status === 'PAID',
      },
      /** Alasan tidak bisa memutus pembayaran yang menunggu (untuk teks di layar). */
      verifyBlocked:
        inv.status === 'PENDING' && verifyBlock
          ? verifyBlock === 'NOT_YOUR_STEP'
            ? null
            : DECIDE_MESSAGE[verifyBlock]
          : null,
    };
  }

  private forbidden() {
    return new AppException(
      403,
      'FORBIDDEN',
      'Anda tidak memiliki izin untuk tindakan ini di properti tersebut.',
    );
  }

  private notFound() {
    return new AppException(404, 'NOT_FOUND', 'Invoice tidak ditemukan.');
  }
}

const ADJUST_VERB: Record<ApprovalType, string> = {
  INVOICE_CANCELLATION: 'membatalkan invoice',
  LATE_FEE_WAIVER: 'menghapus denda',
  DISCOUNT: 'memberi diskon',
  DEPOSIT_REFUND: '',
  BLACKLIST: '',
  PRICE_CHANGE: '',
  BLACKLIST_BOOKING: '',
};

const ADJUST_ACTION: Record<ApprovalType, string> = {
  INVOICE_CANCELLATION: 'Batalkan invoice',
  LATE_FEE_WAIVER: 'Hapus denda',
  DISCOUNT: 'Diskon invoice',
  DEPOSIT_REFUND: '',
  BLACKLIST: '',
  PRICE_CHANGE: '',
  BLACKLIST_BOOKING: '',
};

export function sortLines<T extends { type: InvoiceLineType }>(
  lines: T[],
): T[] {
  return [...lines].sort(
    (a, b) => LINE_ORDER.indexOf(a.type) - LINE_ORDER.indexOf(b.type),
  );
}

const lineSum = (inv: CalcInvoice, type: InvoiceLineType) =>
  inv.lines.filter((l) => l.type === type).reduce((s, l) => s + l.amount, 0);

function isUniqueError(e: unknown) {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
  );
}

import { Injectable, OnModuleInit } from '@nestjs/common';
import type { ApprovalRequest, InspectionType, Prisma } from '@prisma/client';
import { ApprovalsService } from '../approvals/approvals.service';
import { AuditService } from '../audit/audit.service';
import {
  can,
  propertyScope,
  scopeWhere,
  type AuthUser,
} from '../auth/auth-user';
import type { LineInput } from '../billing/billing-rules';
import { InvoicesService } from '../billing/invoices.service';
import { AppException } from '../common/http/http-exception.filter';
import { formatDmy, jakartaDate } from '../common/time/jakarta';
import { rp } from '../contracts/contract-pdf';
import { ContractsService } from '../contracts/contracts.service';
import { FilesService } from '../files/files.service';
import { PdfService } from '../pdf/pdf.service';
import { PrismaService } from '../prisma/prisma.service';
import { RoomsService } from '../rooms/rooms.service';
import { inspectionPdf } from './inspection-pdf';
import {
  calculateRefund,
  checkinRequirements,
  checklistItems,
  checklistMismatch,
  CONDITION_LABEL,
  MIN_CHECKIN_PHOTOS,
  refundNeedsApproval,
  scheduleWhen,
} from './inspection-rules';
import type {
  CheckinDto,
  CheckoutDto,
  CheckoutPreviewDto,
  RefundPaidDto,
} from './inspections.dto';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000)
    .toISOString()
    .slice(0, 10);

const PROPERTY = { select: { id: true, code: true, name: true } } as const;
const CONTRACT_INCLUDE = {
  tenant: {
    select: {
      id: true,
      fullName: true,
      phone: true,
      status: true,
      ktpPhotoId: true,
      selfiePhotoId: true,
      emergencyName: true,
      emergencyPhone: true,
    },
  },
  room: {
    select: {
      id: true,
      number: true,
      floor: true,
      status: true,
      propertyId: true,
      facilities: true,
      property: { select: { id: true, code: true, name: true, setting: true } },
    },
  },
  inspections: { include: { items: true } },
  settlement: true,
  renewal: { select: { id: true, number: true, status: true } },
} satisfies Prisma.ContractInclude;
type ContractRow = Prisma.ContractGetPayload<{
  include: typeof CONTRACT_INCLUDE;
}>;

/**
 * Check-in / check-out & penyelesaian deposit (FR-M6, BR-09–11).
 *   Check-in:  kontrak ACTIVE → RUNNING, kamar → Occupied, tenant → Active.
 *   Check-out: kontrak RUNNING → COMPLETED, kamar → Cleaning, tenant → Checked_out,
 *              tunggakan dipotong dari deposit atau dialihkan ke invoice kekurangan.
 */
@Injectable()
export class InspectionsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalsService,
    private readonly files: FilesService,
    private readonly pdf: PdfService,
    private readonly rooms: RoomsService,
    private readonly invoices: InvoicesService,
    private readonly contracts: ContractsService,
  ) {}

  onModuleInit() {
    // S5-05: refund deposit di atas ambang menunggu Owner; setelah disetujui staff mencatat pembayarannya.
    this.approvals.register('DEPOSIT_REFUND', {
      onApproved: (req, tx, actor) => this.onRefundDecided(req, tx, actor),
      onRejected: (req, tx, actor) => this.onRefundDecided(req, tx, actor),
    });
  }

  // ─── Jadwal (S5-01) ───

  async today(user: AuthUser, property: string | undefined, days: number) {
    const today = jakartaDate();
    const until = new Date(addDays(today, days));
    const select = {
      id: true,
      number: true,
      status: true,
      startDate: true,
      endDate: true,
      tenant: { select: { id: true, fullName: true } },
      room: { select: { id: true, number: true, property: PROPERTY } },
      invoices: {
        where: { kind: 'REGULAR' as const },
        orderBy: { dueDate: 'asc' as const },
        take: 1,
        select: { number: true, status: true, dueDate: true },
      },
      renewal: { select: { id: true, number: true, status: true } },
    } satisfies Prisma.ContractSelect;
    const room = scopeWhere(user, property);
    const [ins, outs] = await Promise.all([
      this.prisma.contract.findMany({
        where: {
          status: 'ACTIVE',
          renewedFromId: null,
          startDate: { lte: until },
          room,
        },
        select,
        orderBy: { startDate: 'asc' },
      }),
      this.prisma.contract.findMany({
        where: {
          status: 'RUNNING',
          endDate: { lte: until },
          room,
          OR: [{ renewal: null }, { renewal: { status: { not: 'ACTIVE' } } }],
        },
        select,
        orderBy: { endDate: 'asc' },
      }),
    ]);
    const present = (
      c: (typeof ins)[number],
      date: string,
      kind: InspectionType,
    ) => {
      const first = c.invoices[0];
      return {
        contractId: c.id,
        number: c.number,
        kind,
        date,
        when: scheduleWhen(date, today),
        tenant: c.tenant,
        room: { id: c.room.id, number: c.room.number },
        property: c.room.property,
        firstInvoice:
          kind === 'CHECKIN' && first
            ? { number: first.number, status: first.status }
            : null,
        renewal: kind === 'CHECKOUT' ? c.renewal : null,
        canHandle: can(user, 'checkin', c.room.property.id),
      };
    };
    const checkins = ins.map((c) =>
      present(c, dateOnly(c.startDate), 'CHECKIN'),
    );
    const checkouts = outs.map((c) =>
      present(c, dateOnly(c.endDate), 'CHECKOUT'),
    );
    return {
      date: today,
      checkins,
      checkouts,
      counts: {
        checkinToday: checkins.filter((x) => x.when !== 'upcoming').length,
        checkoutToday: checkouts.filter((x) => x.when !== 'upcoming').length,
      },
    };
  }

  // ─── Check-in (S5-02, S5-03) ───

  /** Syarat & template checklist dari server (FR-M6-04, T-11). */
  async checkinForm(user: AuthUser, contractId: string) {
    const c = await this.load(this.prisma, user, contractId);
    return this.presentCheckin(this.prisma, user, c);
  }

  async checkin(
    actor: AuthUser,
    contractId: string,
    dto: CheckinDto,
    ip?: string,
  ) {
    if (await this.alreadyDone(dto.idempotencyKey, contractId, 'CHECKIN'))
      return this.checkinForm(actor, contractId);
    if (dto.photoIds.length < MIN_CHECKIN_PHOTOS)
      throw new AppException(
        422,
        'PHOTOS_REQUIRED',
        `Unggah minimal ${MIN_CHECKIN_PHOTOS} foto kondisi kamar.`,
        { min: MIN_CHECKIN_PHOTOS, given: dto.photoIds.length },
      );
    await this.files.assertAttachable(dto.photoIds, 'inspection_photo');
    const run = () =>
      this.prisma.$transaction(async (tx) => {
        await this.lockContract(tx, contractId);
        const c = await this.load(tx, actor, contractId);
        this.assertCan(actor, c);
        if (
          c.status === 'RUNNING' ||
          c.inspections.some((i) => i.type === 'CHECKIN')
        )
          throw new AppException(
            409,
            'ALREADY_CHECKED_IN',
            'Tenant sudah check-in.',
          );
        const reqs = await this.requirements(tx, c);
        const failed = reqs.filter((r) => !r.ok);
        if (failed.length)
          throw new AppException(
            422,
            'CHECKIN_REQUIREMENTS',
            `Syarat check-in belum terpenuhi: ${failed.map((r) => r.detail).join('; ')}.`,
            { failed },
          );
        const template = checklistItems(c.room.facilities);
        this.assertChecklist(
          template,
          dto.items.map((i) => i.name),
        );

        const now = new Date();
        const inspection = await tx.inspection.create({
          data: {
            contractId: c.id,
            type: 'CHECKIN',
            photoIds: dto.photoIds,
            doneById: actor.id,
            doneAt: now,
            note: dto.note ?? null,
            idempotencyKey: dto.idempotencyKey ?? null,
            items: {
              create: dto.items.map((i) => ({
                name: i.name,
                condition: i.condition,
                note: i.note ?? null,
              })),
            },
          },
        });
        await tx.contract.update({
          where: { id: c.id },
          data: { status: 'RUNNING' },
        });
        await this.lockRoom(tx, c.room.id);
        await this.rooms.applyStatus(
          tx,
          c.room,
          'OCCUPIED',
          `Check-in ${c.number}`,
          actor,
          ip,
        );
        if (c.tenant.status !== 'BLACKLISTED' && c.tenant.status !== 'ACTIVE')
          await tx.tenant.update({
            where: { id: c.tenant.id },
            data: { status: 'ACTIVE' },
          });
        const damaged = dto.items.filter((i) => i.condition !== 'GOOD').length;
        await this.audit.record(
          {
            actor,
            action: 'Check-in',
            entity: 'Contract',
            entityId: c.id,
            summary: `${c.number} · ${c.tenant.fullName} · Kamar ${c.room.number} · ${dto.photoIds.length} foto${damaged ? ` · ${damaged} item tidak baik` : ''}`,
            before: { status: c.status, room: c.room.status },
            after: {
              status: 'RUNNING',
              room: 'OCCUPIED',
              inspectionId: inspection.id,
            },
            propertyId: c.room.propertyId,
            ip,
          },
          tx,
        );
        return this.presentCheckin(
          tx,
          actor,
          await this.load(tx, actor, contractId),
        );
      });
    return this.idempotent(run, dto.idempotencyKey, contractId, 'CHECKIN', () =>
      this.checkinForm(actor, contractId),
    );
  }

  // ─── Check-out (S5-04, S5-05) ───

  async checkoutForm(user: AuthUser, contractId: string) {
    const c = await this.load(this.prisma, user, contractId);
    const template = this.checkoutTemplate(c);
    const calc =
      c.status === 'RUNNING'
        ? await this.prisma.$transaction((tx) =>
            this.calculate(
              tx,
              c,
              template.map(() => 0),
              false,
            ),
          )
        : null;
    return this.presentCheckout(this.prisma, user, c, calc);
  }

  /** Perhitungan refund yang sama persis dengan yang disimpan saat check-out (FR-M6-08). */
  async checkoutPreview(
    user: AuthUser,
    contractId: string,
    dto: CheckoutPreviewDto,
  ) {
    const c = await this.load(this.prisma, user, contractId);
    this.assertCan(user, c);
    if (c.status !== 'RUNNING') throw this.stateError(c.status);
    const template = this.checkoutTemplate(c);
    this.assertChecklist(
      template.map((t) => t.name),
      dto.items.map((i) => i.name),
    );
    // Denda tunggakan dihitung per hari ini (sama dengan job harian), lalu refund dihitung.
    const calc = await this.prisma.$transaction((tx) =>
      this.calculate(
        tx,
        c,
        dto.items.map((i) => i.damageCost),
        false,
      ),
    );
    return calc.view;
  }

  async checkout(
    actor: AuthUser,
    contractId: string,
    dto: CheckoutDto,
    ip?: string,
  ) {
    if (await this.alreadyDone(dto.idempotencyKey, contractId, 'CHECKOUT'))
      return this.checkoutForm(actor, contractId);
    if (dto.photoIds?.length)
      await this.files.assertAttachable(dto.photoIds, 'inspection_photo');
    const run = () =>
      this.prisma.$transaction(
        async (tx) => {
          await this.lockContract(tx, contractId);
          const c = await this.load(tx, actor, contractId);
          this.assertCan(actor, c);
          if (c.status !== 'RUNNING') throw this.stateError(c.status);
          if (c.renewal?.status === 'ACTIVE' || c.renewal?.status === 'RUNNING')
            throw new AppException(
              409,
              'CONTRACT_RENEWED',
              `Kontrak sudah diperpanjang (${c.renewal.number}); tidak perlu check-out.`,
            );
          const template = this.checkoutTemplate(c);
          this.assertChecklist(
            template.map((t) => t.name),
            dto.items.map((i) => i.name),
          );
          const calc = await this.calculate(
            tx,
            c,
            dto.items.map((i) => i.damageCost),
            true,
          );
          const { result } = calc;

          if (c.renewal)
            await this.contracts.cancelRenewalInTx(
              tx,
              c.renewal.id,
              'Tenant check-out sebelum perpanjangan ditandatangani',
              actor,
            );
          const inspection = await tx.inspection.create({
            data: {
              contractId: c.id,
              type: 'CHECKOUT',
              photoIds: dto.photoIds ?? [],
              doneById: actor.id,
              doneAt: new Date(),
              note: dto.note ?? null,
              idempotencyKey: dto.idempotencyKey ?? null,
              items: {
                create: dto.items.map((i) => ({
                  name: i.name,
                  condition: i.condition,
                  damageCost: i.damageCost,
                  note: i.note ?? null,
                })),
              },
            },
          });

          // Tunggakan: lunas dari deposit bila cukup; bila tidak, semua dialihkan ke invoice kekurangan.
          let shortfallId: string | null = null;
          if (result.refund >= 0) {
            for (const inv of calc.open)
              await this.invoices.payWithDeposit(tx, inv, actor);
          } else {
            const lines: LineInput[] = [
              ...calc.open.map((inv) => ({
                type: 'SHORTFALL' as const,
                description: `Tunggakan ${inv.number}`,
                amount: inv.total,
              })),
              ...dto.items
                .filter((i) => i.damageCost > 0)
                .map((i) => ({
                  type: 'SHORTFALL' as const,
                  description: `Kerusakan: ${i.name}`,
                  amount: i.damageCost,
                })),
              ...(result.creditTotal
                ? [
                    {
                      type: 'CREDIT_NOTE' as const,
                      description: 'Credit note yang belum terpakai',
                      amount: -result.creditTotal,
                    },
                  ]
                : []),
              {
                type: 'DEPOSIT',
                description: 'Deposit dipotong',
                amount: -result.deposit,
              },
            ];
            const shortfall = await this.invoices.createShortfall(
              tx,
              c.id,
              lines,
              actor,
            );
            shortfallId = shortfall.id;
            for (const inv of calc.open)
              await this.invoices.cancelInTx(
                tx,
                inv,
                `Dialihkan ke invoice kekurangan ${shortfall.number} saat check-out`,
                actor,
              );
          }
          if (calc.credits.length)
            await tx.creditNote.updateMany({
              where: { id: { in: calc.credits.map((x) => x.id) } },
              data: { appliedAt: new Date() },
            });

          const setting = c.room.property.setting;
          const needsApproval = refundNeedsApproval(
            result.refund,
            setting?.refundApprovalCap ?? null,
          );
          let approvalId: string | null = null;
          if (needsApproval) {
            const ap = await this.approvals.create(
              actor,
              {
                type: 'DEPOSIT_REFUND',
                subjectType: 'DepositSettlement',
                subjectId: c.id,
                subjectLabel: `${c.tenant.fullName} · Kamar ${c.room.number}`,
                payload: { contractId: c.id, refund: result.refund },
                amount: result.refund,
                reason: `Refund deposit ${c.number}: deposit ${rp(result.deposit)} − kerusakan ${rp(result.damageTotal)} − tunggakan ${rp(result.arrearsTotal)}${result.creditTotal ? ` + credit note ${rp(result.creditTotal)}` : ''}.`,
                propertyId: c.room.propertyId,
              },
              tx,
            );
            approvalId = ap.id;
          }
          await tx.depositSettlement.create({
            data: {
              contractId: c.id,
              deposit: result.deposit,
              damageTotal: result.damageTotal,
              arrearsTotal: result.arrearsTotal,
              creditTotal: result.creditTotal,
              refundAmount: result.refund,
              shortfallInvoiceId: shortfallId,
              approvalId,
              createdById: actor.id,
              // Tidak ada uang yang perlu dikembalikan: langsung selesai.
              paidAt: result.refund <= 0 ? new Date() : null,
            },
          });

          await tx.contract.update({
            where: { id: c.id },
            data: { status: 'COMPLETED' },
          });
          await this.lockRoom(tx, c.room.id);
          await this.rooms.applyStatus(
            tx,
            c.room,
            'CLEANING',
            `Check-out ${c.number}`,
            actor,
            ip,
          );
          const others = await tx.contract.count({
            where: {
              tenantId: c.tenant.id,
              id: { not: c.id },
              status: {
                in: [
                  'HOLD',
                  'AWAITING_SIGNATURE',
                  'PENDING_APPROVAL',
                  'ACTIVE',
                  'RUNNING',
                ],
              },
            },
          });
          if (!others && c.tenant.status !== 'BLACKLISTED')
            await tx.tenant.update({
              where: { id: c.tenant.id },
              data: { status: 'CHECKED_OUT' },
            });
          await this.audit.record(
            {
              actor,
              action: 'Check-out',
              entity: 'Contract',
              entityId: c.id,
              summary: `${c.number} · ${c.tenant.fullName} · Kamar ${c.room.number} · ${result.refund >= 0 ? `refund ${rp(result.refund)}` : `kekurangan ${rp(-result.refund)}`}${needsApproval ? ' · menunggu approval Owner' : ''}`,
              before: { status: c.status, room: c.room.status },
              after: {
                status: 'COMPLETED',
                room: 'CLEANING',
                inspectionId: inspection.id,
                ...result,
              },
              propertyId: c.room.propertyId,
              ip,
            },
            tx,
          );
          return this.presentCheckout(
            tx,
            actor,
            await this.load(tx, actor, contractId),
            null,
          );
        },
        { timeout: 20_000 },
      );
    return this.idempotent(
      run,
      dto.idempotencyKey,
      contractId,
      'CHECKOUT',
      () => this.checkoutForm(actor, contractId),
    );
  }

  // ─── Sinkron offline (S8-05.2) ───

  /**
   * Kiriman ulang dari antrian offline: kunci yang sama untuk kontrak & jenis yang sama = sudah
   * tersimpan → kembalikan hasilnya tanpa membuat inspeksi baru. Kunci yang dipakai untuk kontrak
   * lain ditolak agar tidak menutupi kiriman yang salah.
   */
  private async alreadyDone(
    key: string | undefined,
    contractId: string,
    type: InspectionType,
  ) {
    if (!key) return false;
    const done = await this.prisma.inspection.findUnique({
      where: { idempotencyKey: key },
      select: { contractId: true, type: true },
    });
    if (!done) return false;
    if (done.contractId === contractId && done.type === type) return true;
    throw new AppException(
      409,
      'IDEMPOTENCY_KEY_REUSED',
      'Kunci kiriman sudah dipakai untuk data lain. Muat ulang halaman lalu kirim ulang.',
    );
  }

  /**
   * Dua kiriman dengan kunci sama yang tiba bersamaan (mis. sinkron otomatis + tombol manual):
   * yang kalah menunggu kunci baris kontrak lalu gagal ALREADY_CHECKED_IN / status, atau bentrok
   * unik `idempotency_key`. Keduanya dijawab dengan hasil kiriman yang menang.
   */
  private async idempotent<T>(
    run: () => Promise<T>,
    key: string | undefined,
    contractId: string,
    type: InspectionType,
    result: () => Promise<T>,
  ): Promise<T> {
    try {
      return await run();
    } catch (e) {
      if (
        key &&
        (await this.alreadyDone(key, contractId, type).catch(() => false))
      )
        return result();
      throw e;
    }
  }

  /** Refund dibayarkan ke tenant (setelah approval bila diperlukan). */
  async refundPaid(
    actor: AuthUser,
    contractId: string,
    dto: RefundPaidDto,
    ip?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockContract(tx, contractId);
      const c = await this.load(tx, actor, contractId);
      if (!can(actor, 'payment.verify', c.room.propertyId))
        throw this.forbidden();
      const s = c.settlement;
      if (!s || s.refundAmount <= 0)
        throw new AppException(
          409,
          'NO_REFUND',
          'Tidak ada refund untuk kontrak ini.',
        );
      if (s.paidAt)
        throw new AppException(
          409,
          'REFUND_PAID',
          'Refund sudah dicatat dibayar.',
        );
      if (s.approvalId) {
        const ap = await tx.approvalRequest.findUniqueOrThrow({
          where: { id: s.approvalId },
          select: { number: true, status: true },
        });
        if (ap.status === 'PENDING')
          throw new AppException(
            409,
            'APPROVAL_PENDING',
            `Refund menunggu persetujuan Owner (${ap.number}).`,
          );
        if (ap.status !== 'APPROVED')
          throw new AppException(
            409,
            'REFUND_REJECTED',
            `Refund ditolak Owner (${ap.number}); hubungi Owner untuk tindak lanjut.`,
          );
      }
      await tx.depositSettlement.update({
        where: { contractId },
        data: {
          paidAt: new Date(),
          paidById: actor.id,
          refundMethod: dto.method,
        },
      });
      await this.audit.record(
        {
          actor,
          action: 'Bayar refund deposit',
          entity: 'DepositSettlement',
          entityId: contractId,
          summary: `${c.tenant.fullName} · ${c.number} · ${rp(s.refundAmount)} · ${dto.method === 'CASH' ? 'Tunai' : 'Transfer'}`,
          after: { paidAt: new Date(), method: dto.method },
          propertyId: c.room.propertyId,
          ip,
        },
        tx,
      );
      return this.presentCheckout(
        tx,
        actor,
        await this.load(tx, actor, contractId),
        null,
      );
    });
  }

  // ─── Berita acara (S5-03) ───

  async inspectionPdfFile(user: AuthUser, inspectionId: string) {
    const ins = await this.prisma.inspection.findUnique({
      where: { id: inspectionId },
      include: {
        items: true,
        doneBy: { select: { name: true } },
        contract: {
          include: {
            tenant: { select: { fullName: true, phone: true } },
            room: { include: { property: true } },
            settlement: true,
          },
        },
      },
    });
    if (!ins)
      throw new AppException(404, 'NOT_FOUND', 'Berita acara tidak ditemukan.');
    this.assertVisible(user, ins.contract.room.propertyId);
    const photos: { bytes: Buffer; contentType: string }[] = [];
    for (const id of ins.photoIds.slice(0, 12)) {
      const f = await this.files.readObject(id, {
        types: ['image/jpeg', 'image/png'],
        timeoutMs: 2500,
      });
      if (f) photos.push(f);
    }
    const buffer = await this.pdf.render(
      inspectionPdf({
        type: ins.type,
        contractNumber: ins.contract.number,
        doneAt: ins.doneAt,
        doneBy: ins.doneBy.name,
        tenant: ins.contract.tenant.fullName,
        room: ins.contract.room.number,
        property: ins.contract.room.property,
        items: sortItems(ins.items),
        note: ins.note,
        photoCount: ins.photoIds.length,
        photos,
        settlement: ins.type === 'CHECKOUT' ? ins.contract.settlement : null,
      }),
    );
    const kind = ins.type === 'CHECKIN' ? 'BA-CHECKIN' : 'BA-CHECKOUT';
    return { buffer, fileName: `${kind}-${ins.contract.number}.pdf` };
  }

  // ─── Bantuan ───

  private async onRefundDecided(req: ApprovalRequest, tx: Tx, actor: AuthUser) {
    if (req.subjectType !== 'DepositSettlement') return;
    const ok = req.status === 'APPROVED';
    await this.audit.record(
      {
        actor,
        action: ok ? 'Refund deposit disetujui' : 'Refund deposit ditolak',
        entity: 'DepositSettlement',
        entityId: req.subjectId,
        summary: `${req.number} · ${req.subjectLabel} · ${rp(req.amount ?? 0)}${ok ? ' · siap dibayarkan' : ''}`,
        propertyId: req.propertyId,
      },
      tx,
    );
  }

  private async calculate(
    tx: Tx,
    c: ContractRow,
    damages: number[],
    lock: boolean,
  ) {
    const today = jakartaDate();
    const pending = await tx.payment.count({
      where: { status: 'PENDING', invoice: { contractId: c.id } },
    });
    if (lock && pending)
      throw new AppException(
        409,
        'PAYMENT_PENDING',
        'Masih ada bukti transfer yang menunggu verifikasi. Verifikasi atau tolak dulu sebelum check-out.',
      );
    const open = await this.invoices.lockOpenInvoices(tx, c.id, today);
    const credits = await tx.creditNote.findMany({
      where: {
        appliedInvoiceId: null,
        appliedAt: null,
        invoice: { contractId: c.id },
      },
      select: { id: true, number: true, amount: true },
    });
    const result = calculateRefund({
      deposit: c.deposit,
      damages,
      arrears: open.map((i) => i.total),
      credits: credits.map((x) => x.amount),
    });
    const cap = c.room.property.setting?.refundApprovalCap ?? null;
    return {
      result,
      open,
      credits,
      view: {
        ...result,
        arrears: open.map((i) => ({
          id: i.id,
          number: i.number,
          status: i.status,
          dueDate: dateOnly(i.dueDate),
          total: i.total,
        })),
        credits,
        pendingPayments: pending,
        refundApprovalCap: cap,
        needsApproval: refundNeedsApproval(result.refund, cap),
      },
    };
  }

  private checkoutTemplate(c: ContractRow) {
    const checkin = c.inspections.find((i) => i.type === 'CHECKIN');
    if (checkin)
      return sortItems(checkin.items).map((i) => ({
        name: i.name,
        checkinCondition: i.condition,
        checkinNote: i.note,
      }));
    // Kontrak lama tanpa berita acara check-in (data awal): pakai fasilitas kamar.
    return checklistItems(c.room.facilities).map((name) => ({
      name,
      checkinCondition: null,
      checkinNote: null,
    }));
  }

  private async requirements(db: Db, c: ContractRow) {
    const first = await db.invoice.findFirst({
      where: { contractId: c.id, kind: 'REGULAR', dueDate: c.startDate },
      select: { number: true, status: true, total: true },
    });
    return checkinRequirements({
      contractStatus: c.status,
      signedAt: c.signedAt ? formatDmy(jakartaDate(c.signedAt)) : null,
      firstInvoice: first,
      tenant: {
        hasKtp: !!c.tenant.ktpPhotoId,
        hasSelfie: !!c.tenant.selfiePhotoId,
        emergencyName: c.tenant.emergencyName,
        emergencyPhone: c.tenant.emergencyPhone,
      },
      roomStatus: c.room.status,
    });
  }

  private assertChecklist(template: string[], names: string[]) {
    const m = checklistMismatch(template, names);
    if (m.missing.length || m.unknown.length || m.duplicate.length)
      throw new AppException(
        422,
        'CHECKLIST_INCOMPLETE',
        [
          m.missing.length && `Belum diisi: ${m.missing.join(', ')}`,
          m.unknown.length && `Tidak dikenal: ${m.unknown.join(', ')}`,
          m.duplicate.length && `Dobel: ${m.duplicate.join(', ')}`,
        ]
          .filter(Boolean)
          .join('. ') + '.',
        m,
      );
  }

  private async presentCheckin(db: Db, user: AuthUser, c: ContractRow) {
    const ins = c.inspections.find((i) => i.type === 'CHECKIN');
    return {
      contract: this.contractRef(c),
      requirements: await this.requirements(db, c),
      items: checklistItems(c.room.facilities),
      minPhotos: MIN_CHECKIN_PHOTOS,
      inspection: ins ? this.presentInspection(ins) : null,
      canHandle:
        can(user, 'checkin', c.room.propertyId) && c.status === 'ACTIVE',
    };
  }

  private async presentCheckout(
    db: Db,
    user: AuthUser,
    c: ContractRow,
    calc: Awaited<ReturnType<InspectionsService['calculate']>> | null,
  ) {
    const ins = c.inspections.find((i) => i.type === 'CHECKOUT');
    const s = c.settlement;
    const approval = s?.approvalId
      ? await db.approvalRequest.findUnique({
          where: { id: s.approvalId },
          select: { id: true, number: true, status: true, decisionNote: true },
        })
      : null;
    const shortfall = s?.shortfallInvoiceId
      ? await db.invoice.findUnique({
          where: { id: s.shortfallInvoiceId },
          select: {
            id: true,
            number: true,
            status: true,
            total: true,
            dueDate: true,
          },
        })
      : null;
    return {
      contract: this.contractRef(c),
      items: this.checkoutTemplate(c),
      deposit: c.deposit,
      preview: calc?.view ?? null,
      inspection: ins ? this.presentInspection(ins) : null,
      checkinInspectionId:
        c.inspections.find((i) => i.type === 'CHECKIN')?.id ?? null,
      settlement: s
        ? {
            deposit: s.deposit,
            damageTotal: s.damageTotal,
            arrearsTotal: s.arrearsTotal,
            creditTotal: s.creditTotal,
            refund: s.refundAmount,
            paidAt: s.paidAt,
            refundMethod: s.refundMethod,
            approval,
            shortfallInvoice: shortfall && {
              ...shortfall,
              dueDate: dateOnly(shortfall.dueDate),
            },
            canPayRefund:
              s.refundAmount > 0 &&
              !s.paidAt &&
              (!approval || approval.status === 'APPROVED') &&
              can(user, 'payment.verify', c.room.propertyId),
          }
        : null,
      canHandle:
        can(user, 'checkin', c.room.propertyId) && c.status === 'RUNNING',
    };
  }

  private presentInspection(ins: ContractRow['inspections'][number]) {
    return {
      id: ins.id,
      type: ins.type,
      doneAt: ins.doneAt,
      note: ins.note,
      photoCount: ins.photoIds.length,
      items: sortItems(ins.items).map((i) => ({
        name: i.name,
        condition: i.condition,
        conditionLabel: CONDITION_LABEL[i.condition],
        damageCost: i.damageCost,
        note: i.note,
      })),
    };
  }

  private contractRef(c: ContractRow) {
    return {
      id: c.id,
      number: c.number,
      status: c.status,
      startDate: dateOnly(c.startDate),
      endDate: dateOnly(c.endDate),
      tenant: {
        id: c.tenant.id,
        fullName: c.tenant.fullName,
        phone: c.tenant.phone,
      },
      room: {
        id: c.room.id,
        number: c.room.number,
        floor: c.room.floor,
        status: c.room.status,
      },
      property: {
        id: c.room.property.id,
        code: c.room.property.code,
        name: c.room.property.name,
      },
      renewal: c.renewal,
    };
  }

  private async load(db: Db, user: AuthUser, id: string) {
    const c = await db.contract.findUnique({
      where: { id },
      include: CONTRACT_INCLUDE,
    });
    if (!c)
      throw new AppException(404, 'NOT_FOUND', 'Kontrak tidak ditemukan.');
    this.assertVisible(user, c.room.propertyId);
    return c;
  }

  private async lockContract(tx: Tx, id: string) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM contracts WHERE id = ${id}::uuid FOR UPDATE`;
    if (!rows.length)
      throw new AppException(404, 'NOT_FOUND', 'Kontrak tidak ditemukan.');
  }

  private async lockRoom(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${id}::uuid FOR UPDATE`;
  }

  private assertCan(user: AuthUser, c: ContractRow) {
    if (!can(user, 'checkin', c.room.propertyId)) throw this.forbidden();
  }

  private assertVisible(user: AuthUser, propertyId: string) {
    const scope = propertyScope(user);
    if (scope && !scope.includes(propertyId))
      throw new AppException(404, 'NOT_FOUND', 'Kontrak tidak ditemukan.');
  }

  private stateError(status: string) {
    return new AppException(
      409,
      'INVALID_CONTRACT_STATE',
      status === 'ACTIVE'
        ? 'Tenant belum check-in.'
        : `Tidak bisa check-out: kontrak berstatus ${status}.`,
      { status },
    );
  }

  private forbidden() {
    return new AppException(
      403,
      'FORBIDDEN',
      'Anda tidak memiliki izin untuk tindakan ini di properti tersebut.',
    );
  }
}

/** Urutan item mengikuti urutan pengisian (id tidak berurutan), jadi diurutkan berdasarkan nama dasar dulu. */
function sortItems<T extends { name: string }>(items: T[]): T[] {
  const base = checklistItems([]);
  const rank = (n: string) => {
    const i = base.indexOf(n);
    return i === -1 ? base.length : i;
  };
  return [...items].sort(
    (a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name),
  );
}

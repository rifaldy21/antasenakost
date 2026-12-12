import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type {
  ApprovalRequest,
  ContractStatus,
  Prisma,
  Tenant,
} from '@prisma/client';
import { ApprovalsService } from '../approvals/approvals.service';
import { AuditService } from '../audit/audit.service';
import { InvoicesService } from '../billing/invoices.service';
import {
  can,
  propertyScope,
  scopeWhere,
  type AuthUser,
} from '../auth/auth-user';
import { PiiCipher } from '../common/crypto/pii';
import { AppException } from '../common/http/http-exception.filter';
import { paginate, toSkipTake } from '../common/http/pagination';
import { daysBetween, jakartaDate, JAKARTA_TZ } from '../common/time/jakarta';
import type { TenantPrincipal } from '../auth/decorators';
import { FilesService } from '../files/files.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PdfService } from '../pdf/pdf.service';
import { PrismaService } from '../prisma/prisma.service';
import { PropertiesService } from '../properties/properties.service';
import { ROOM_STATUS_LABEL } from '../rooms/room-rules';
import { RoomsService } from '../rooms/rooms.service';
import { maskedNik } from '../tenants/tenants.service';
import { contractPdf, rp } from './contract-pdf';
import {
  addMonths,
  BLOCKING_STATUSES,
  calculateContract,
  CANCELLABLE_STATUSES,
  CONTRACT_MONTHS,
  CONTRACT_STATUS_LABEL,
  contractNumber,
  contractProblems,
  discountNeedsApproval,
  type ContractTerms,
} from './contract-rules';
import type {
  CancelContractDto,
  ContractQueryDto,
  ContractTermsDto,
  CreateContractDto,
  PayFeeDto,
  PreviewContractDto,
  RenewContractDto,
  SignedContractDto,
} from './contracts.dto';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;
const SYSTEM = { id: null, label: 'Sistem' } as const;
const HOUR_MS = 3_600_000;

const PROPERTY = { select: { id: true, code: true, name: true } } as const;
const LIST_SELECT = {
  id: true,
  number: true,
  status: true,
  startDate: true,
  endDate: true,
  months: true,
  monthlyRent: true,
  deposit: true,
  bookingFee: true,
  firstMonthDiscount: true,
  holdUntil: true,
  bookingFeePaidAt: true,
  signedAt: true,
  createdAt: true,
  tenant: { select: { id: true, fullName: true, phone: true } },
  room: { select: { id: true, number: true, property: PROPERTY } },
  renewal: { select: { id: true, number: true, status: true } },
  renewalRequestedAt: true,
  renewalRequestMonths: true,
  renewalRequestNote: true,
} satisfies Prisma.ContractSelect;

const DETAIL_SELECT = {
  ...LIST_SELECT,
  dueDay: true,
  lateFeePerDay: true,
  bookingFeeMethod: true,
  bookingFeeProofId: true,
  signedFileId: true,
  cancelledReason: true,
  updatedAt: true,
  tenant: {
    select: {
      id: true,
      fullName: true,
      phone: true,
      nikLast4: true,
      status: true,
    },
  },
  room: {
    select: {
      id: true,
      number: true,
      floor: true,
      status: true,
      roomType: { select: { name: true } },
      property: PROPERTY,
    },
  },
  createdById: true,
  renewedFrom: { select: { id: true, number: true, endDate: true } },
  renewal: { select: { id: true, number: true, status: true } },
} satisfies Prisma.ContractSelect;

type ListRow = Prisma.ContractGetPayload<{ select: typeof LIST_SELECT }>;

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
const termsOf = (c: {
  startDate: Date;
  months: number;
  monthlyRent: number;
  deposit: number;
  bookingFee: number;
  firstMonthDiscount: number;
  renewedFromId?: string | null;
}): ContractTerms => ({
  startDate: dateOnly(c.startDate),
  months: c.months,
  monthlyRent: c.monthlyRent,
  deposit: c.deposit,
  bookingFee: c.bookingFee,
  discount: c.firstMonthDiscount,
  depositCarried: !!c.renewedFromId,
});

/**
 * Booking & kontrak (FR-M5). Alur status:
 *   PENDING_APPROVAL ──disetujui──▶ HOLD ──booking fee──▶ AWAITING_SIGNATURE ──unggah TTD──▶ ACTIVE ──check-in (S5)──▶ RUNNING
 *   (booking fee 0: HOLD ──unggah TTD──▶ ACTIVE). Sebelum ACTIVE bisa CANCELLED (manual, ditolak, atau hold kedaluwarsa).
 * Kamar menjadi Reserved sejak booking dibuat dan kembali Available bila booking batal.
 */
@Injectable()
export class ContractsService implements OnModuleInit {
  private readonly logger = new Logger(ContractsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalsService,
    private readonly files: FilesService,
    private readonly rooms: RoomsService,
    private readonly pdf: PdfService,
    private readonly pii: PiiCipher,
    private readonly invoices: InvoicesService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    // S3-05.2: diskon di atas batas (BR-05) dan booking NIK blacklist (BR-17) diputus Owner.
    for (const type of ['DISCOUNT', 'BLACKLIST_BOOKING'] as const)
      this.approvals.register(type, {
        onApproved: (req, tx, actor) => this.onApproved(req, tx, actor),
        onRejected: (req, tx, actor) => this.onRejected(req, tx, actor),
      });
  }

  // ─── Pratinjau & ketersediaan (S3-04, S3-05) ───

  /** Ringkasan dihitung server (FR-M5-06); layar wizard menampilkan hasil ini apa adanya. */
  async preview(user: AuthUser, dto: PreviewContractDto) {
    const r = await this.resolveTerms(this.prisma, dto);
    PropertiesService.assertCan(user, 'booking.create', r.room.propertyId);
    const summary = calculateContract(r.terms);
    const tenant = dto.tenantId
      ? await this.prisma.tenant.findUnique({ where: { id: dto.tenantId } })
      : null;
    const reasons = this.approvalReasons(
      r.terms,
      r.setting.discountCap,
      tenant,
    );
    const conflicts = await this.conflicts(
      this.prisma,
      r.room.id,
      summary.startDate,
      summary.endDate,
    );
    return {
      room: {
        id: r.room.id,
        number: r.room.number,
        floor: r.room.floor,
        type: r.room.roomType.name,
        status: r.room.status,
        property: {
          id: r.room.property.id,
          code: r.room.property.code,
          name: r.room.property.name,
        },
      },
      terms: { ...r.terms, dueDay: r.dueDay, lateFeePerDay: r.lateFeePerDay },
      summary,
      discountCap: r.setting.discountCap,
      holdHours: r.setting.holdHours,
      needsApproval: reasons.length > 0,
      approvalReasons: reasons,
      problems: [
        ...contractProblems(r.terms),
        ...(summary.startDate < jakartaDate()
          ? ['Tanggal mulai tidak boleh sebelum hari ini.']
          : []),
      ],
      conflicts,
    };
  }

  /** S3-04.1: apakah kamar bisa dibooking untuk periode tertentu. */
  async availability(
    user: AuthUser,
    roomId: string,
    startDate: string,
    months: number,
  ) {
    const room = await this.prisma.room.findUnique({ where: { id: roomId } });
    if (!room)
      throw new AppException(404, 'NOT_FOUND', 'Kamar tidak ditemukan.');
    this.assertVisible(user, room.propertyId);
    const endDate = addMonths(startDate, months);
    const conflicts = await this.conflicts(
      this.prisma,
      roomId,
      startDate,
      endDate,
    );
    return {
      roomId,
      roomStatus: room.status,
      startDate,
      endDate,
      available: room.status === 'AVAILABLE' && conflicts.length === 0,
      conflicts,
    };
  }

  // ─── Buat booking (S3-05, S3-06) ───

  async create(actor: AuthUser, dto: CreateContractDto, ip?: string) {
    if (dto.startDate < jakartaDate())
      throw new AppException(
        422,
        'START_DATE_PAST',
        'Tanggal mulai tidak boleh sebelum hari ini.',
      );
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // Kunci kamar: dua staff yang menyimpan bersamaan diproses bergantian (S3-04.3).
          await this.lockRoom(tx, dto.roomId);
          const r = await this.resolveTerms(tx, dto);
          const room = r.room;
          PropertiesService.assertCan(actor, 'booking.create', room.propertyId);
          if (room.status !== 'AVAILABLE')
            throw new AppException(
              409,
              'ROOM_NOT_AVAILABLE',
              `Kamar ${room.number} sedang ${ROOM_STATUS_LABEL[room.status]}, tidak bisa dibooking.`,
              { status: room.status },
            );
          const problems = contractProblems(r.terms);
          if (problems.length)
            throw new AppException(
              422,
              'CONTRACT_INVALID',
              problems.join(' '),
              problems,
            );
          const tenant = await tx.tenant.findUnique({
            where: { id: dto.tenantId },
          });
          if (!tenant)
            throw new AppException(
              422,
              'TENANT_INVALID',
              'Tenant tidak ditemukan.',
            );
          const summary = calculateContract(r.terms);
          const conflicts = await this.conflicts(
            tx,
            room.id,
            summary.startDate,
            summary.endDate,
          );
          if (conflicts.length) throw this.bookedError(room.number, conflicts);

          const reasons = this.approvalReasons(
            r.terms,
            r.setting.discountCap,
            tenant,
          );
          const needsApproval = reasons.length > 0;
          const number = await this.nextNumber(
            tx,
            room.property.code,
            summary.startDate,
            room.number,
          );
          const contract = await tx.contract.create({
            data: {
              number,
              tenantId: tenant.id,
              roomId: room.id,
              startDate: new Date(summary.startDate),
              endDate: new Date(summary.endDate),
              months: summary.months,
              monthlyRent: summary.monthlyRent,
              deposit: summary.deposit,
              bookingFee: summary.bookingFee,
              firstMonthDiscount: summary.discount,
              dueDay: r.dueDay,
              lateFeePerDay: r.lateFeePerDay,
              status: needsApproval ? 'PENDING_APPROVAL' : 'HOLD',
              holdUntil: needsApproval
                ? null
                : this.holdUntil(r.setting.holdHours),
              createdById: actor.id,
            },
          });
          await this.rooms.applyStatus(
            tx,
            room,
            'RESERVED',
            `Booking ${number}`,
            actor,
            ip,
          );
          if (tenant.status === 'CHECKED_OUT')
            await tx.tenant.update({
              where: { id: tenant.id },
              data: { status: 'RESERVED' },
            });
          if (needsApproval)
            await this.approvals.create(
              actor,
              {
                type:
                  tenant.status === 'BLACKLISTED'
                    ? 'BLACKLIST_BOOKING'
                    : 'DISCOUNT',
                subjectType: 'Contract',
                subjectId: contract.id,
                subjectLabel: `${tenant.fullName} · Kamar ${room.number}`,
                payload: {
                  contractId: contract.id,
                  firstMonthDiscount: summary.discount,
                },
                amount: summary.discount || undefined,
                reason: [...reasons, dto.note].filter(Boolean).join(' '),
                propertyId: room.propertyId,
              },
              tx,
            );
          await this.audit.record(
            {
              actor,
              action: 'Buat booking',
              entity: 'Contract',
              entityId: contract.id,
              summary: `${number} · ${tenant.fullName} · Kamar ${room.number} · ${summary.months} bulan${needsApproval ? ' · menunggu approval' : ''}`,
              after: {
                status: contract.status,
                startDate: summary.startDate,
                endDate: summary.endDate,
                monthlyRent: summary.monthlyRent,
                deposit: summary.deposit,
                bookingFee: summary.bookingFee,
                discount: summary.discount,
                holdUntil: contract.holdUntil,
              },
              propertyId: room.propertyId,
              ip,
            },
            tx,
          );
          return this.detail(tx, actor, contract.id);
        },
        { timeout: 15_000 },
      );
    } catch (e) {
      // Penjaga terakhir: exclusion constraint contracts_no_overlap (BR-01).
      if (isOverlapError(e)) throw this.bookedError();
      throw e;
    }
  }

  // ─── Booking fee, tanda tangan, batal (S3-06, S3-07) ───

  async payFee(actor: AuthUser, id: string, dto: PayFeeDto, ip?: string) {
    if (dto.proofFileId)
      await this.files.assertAttachable([dto.proofFileId], 'payment_proof');
    return this.prisma.$transaction(async (tx) => {
      const c = await this.lockContract(tx, id);
      PropertiesService.assertCan(actor, 'booking.create', c.room.propertyId);
      this.assertHoldOpen(c);
      if (c.bookingFee <= 0)
        throw new AppException(
          422,
          'NO_BOOKING_FEE',
          'Kontrak ini tanpa booking fee.',
        );
      await tx.contract.update({
        where: { id },
        data: {
          status: 'AWAITING_SIGNATURE',
          bookingFeePaidAt: new Date(),
          bookingFeeMethod: dto.method,
          bookingFeeProofId: dto.proofFileId ?? null,
          holdUntil: null,
        },
      });
      await this.audit.record(
        {
          actor,
          action: 'Catat booking fee',
          entity: 'Contract',
          entityId: id,
          summary: `${c.number} · ${rp(c.bookingFee)} · ${dto.method === 'CASH' ? 'Tunai' : 'Transfer'}`,
          before: { status: c.status },
          after: { status: 'AWAITING_SIGNATURE', method: dto.method },
          propertyId: c.room.propertyId,
          ip,
        },
        tx,
      );
      return this.detail(tx, actor, id);
    });
  }

  /** FR-M5-10: kontrak bertanda tangan diunggah → Active; kamar tetap Reserved sampai check-in. */
  async uploadSigned(
    actor: AuthUser,
    id: string,
    dto: SignedContractDto,
    ip?: string,
  ) {
    await this.files.assertAttachable([dto.fileId], 'contract_signed');
    return this.prisma.$transaction(async (tx) => {
      const c = await this.lockContract(tx, id);
      PropertiesService.assertCan(actor, 'booking.create', c.room.propertyId);
      if (c.status === 'HOLD') {
        this.assertHoldOpen(c);
        if (c.bookingFee > 0)
          throw new AppException(
            409,
            'BOOKING_FEE_UNPAID',
            'Catat pembayaran booking fee sebelum mengunggah kontrak bertanda tangan.',
          );
      } else if (c.status !== 'AWAITING_SIGNATURE') {
        throw this.stateError(c.status, 'mengunggah kontrak bertanda tangan');
      }
      await tx.contract.update({
        where: { id },
        data: {
          status: 'ACTIVE',
          signedFileId: dto.fileId,
          signedAt: new Date(),
          holdUntil: null,
        },
      });
      await this.audit.record(
        {
          actor,
          action: 'Aktifkan kontrak',
          entity: 'Contract',
          entityId: id,
          summary: `${c.number} · ${c.tenant.fullName} · Kamar ${c.room.number} · kontrak bertanda tangan diunggah`,
          before: { status: c.status },
          after: { status: 'ACTIVE', signedFileId: dto.fileId },
          propertyId: c.room.propertyId,
          ip,
        },
        tx,
      );
      // S4-01: invoice pertama (sewa − diskon + deposit − booking fee) terbit saat kontrak aktif.
      await this.invoices.issueFirstInvoice(tx, id, actor);
      return this.detail(tx, actor, id);
    });
  }

  async cancel(
    actor: AuthUser,
    id: string,
    dto: CancelContractDto,
    ip?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const c = await this.lockContract(tx, id);
      PropertiesService.assertCan(actor, 'booking.create', c.room.propertyId);
      if (!CANCELLABLE_STATUSES.includes(c.status))
        throw this.stateError(c.status, 'membatalkan booking');
      await this.cancelInTx(tx, c, dto.reason, actor, ip);
      return this.detail(tx, actor, id);
    });
  }

  /** S3-06: hold yang lewat batas waktu tanpa booking fee dibatalkan (BR-02). Job setiap 5 menit. */
  @Cron('*/5 * * * *', { timeZone: JAKARTA_TZ, name: 'expire-holds' })
  async expireHoldsJob() {
    const n = await this.expireHolds();
    if (n) this.logger.log(`${n} booking hold kedaluwarsa dibatalkan.`);
  }

  async expireHolds(now = new Date()) {
    const due = await this.prisma.contract.findMany({
      where: { status: 'HOLD', holdUntil: { lt: now } },
      select: { id: true },
    });
    let n = 0;
    for (const { id } of due) {
      const done = await this.prisma.$transaction(async (tx) => {
        const c = await this.lockContract(tx, id);
        // Periksa ulang setelah dikunci: bisa saja booking fee baru saja dicatat.
        if (c.status !== 'HOLD' || !c.holdUntil || c.holdUntil >= now)
          return false;
        await this.cancelInTx(
          tx,
          c,
          'Hold kedaluwarsa: booking fee belum dibayar dalam masa hold.',
          null,
        );
        return true;
      });
      if (done) n++;
    }
    return n;
  }

  // ─── Perpanjangan (S5-06, T-14, Q-07) ───

  /**
   * Ketentuan perpanjangan (kebijakan sementara sampai Q-07 dijawab): kontrak lanjutan dimulai tepat
   * di tanggal berakhir kontrak lama (tanpa jeda/tumpang tindih), harga = harga kamar yang berlaku
   * di tanggal mulai (BR-06: perubahan harga berlaku untuk perpanjangan), deposit dibawa, tanpa
   * booking fee, jatuh tempo & denda sama dengan kontrak lama.
   */
  async renewalTerms(user: AuthUser, id: string) {
    const c = await this.renewable(this.prisma, user, id);
    return this.renewalPlan(this.prisma, c);
  }

  async renew(actor: AuthUser, id: string, dto: RenewContractDto, ip?: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.lockContract(tx, id);
        const c = await this.renewable(tx, actor, id);
        const plan = await this.renewalPlan(tx, c);
        const endDate = addMonths(plan.startDate, dto.months);
        const conflicts = await this.conflicts(
          tx,
          c.room.id,
          plan.startDate,
          endDate,
        );
        if (conflicts.length) throw this.bookedError(c.room.number, conflicts);
        const number = await this.nextNumber(
          tx,
          c.room.property.code,
          plan.startDate,
          c.room.number,
        );
        const renewal = await tx.contract.create({
          data: {
            number,
            tenantId: c.tenantId,
            roomId: c.room.id,
            startDate: new Date(plan.startDate),
            endDate: new Date(endDate),
            months: dto.months,
            monthlyRent: plan.monthlyRent,
            deposit: plan.deposit,
            bookingFee: 0,
            firstMonthDiscount: 0,
            dueDay: plan.dueDay,
            lateFeePerDay: plan.lateFeePerDay,
            status: 'AWAITING_SIGNATURE',
            renewedFromId: c.id,
            createdById: actor.id,
          },
        });
        await this.audit.record(
          {
            actor,
            action: 'Perpanjang kontrak',
            entity: 'Contract',
            entityId: renewal.id,
            summary: `${number} · lanjutan ${c.number} · ${dto.months} bulan · ${rp(plan.monthlyRent)}/bulan${dto.note ? ` — ${dto.note}` : ''}`,
            after: {
              startDate: plan.startDate,
              endDate,
              monthlyRent: plan.monthlyRent,
              deposit: plan.deposit,
            },
            propertyId: c.room.propertyId,
            ip,
          },
          tx,
        );
        return this.detail(tx, actor, renewal.id);
      });
    } catch (e) {
      if (isOverlapError(e)) throw this.bookedError();
      throw e;
    }
  }

  /**
   * S7-05: penghuni mengajukan perpanjangan dari portal. Hanya dicatat di kontrak dan diberitahukan
   * ke staff properti (`booking.create`); staff yang membuat perpanjangan lewat `renew`.
   */
  async requestRenewal(
    tenant: TenantPrincipal,
    id: string,
    dto: RenewContractDto,
    ip?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockContract(tx, id);
      const c = await tx.contract.findUnique({
        where: { id },
        include: {
          room: { select: { number: true, propertyId: true } },
          renewal: { select: { number: true, status: true } },
        },
      });
      if (!c || c.tenantId !== tenant.id) throw this.notFound();
      if (c.status !== 'RUNNING')
        throw this.stateError(c.status, 'mengajukan perpanjangan');
      if (c.renewal && c.renewal.status !== 'CANCELLED')
        throw new AppException(
          409,
          'ALREADY_RENEWED',
          `Kontrak sudah diperpanjang (${c.renewal.number}).`,
        );
      if (c.renewalRequestedAt && !c.renewal)
        throw new AppException(
          409,
          'RENEWAL_REQUESTED',
          'Pengajuan perpanjangan sudah dikirim dan sedang diproses pengelola.',
        );
      const now = new Date();
      await tx.contract.update({
        where: { id },
        data: {
          renewalRequestedAt: now,
          renewalRequestMonths: dto.months,
          renewalRequestNote: dto.note ?? null,
        },
      });
      await this.audit.record(
        {
          actor: { id: null, label: tenant.label },
          action: 'Ajukan perpanjangan',
          entity: 'Contract',
          entityId: id,
          summary: `${c.number} · ${dto.months} bulan${dto.note ? ` — ${dto.note}` : ''}`,
          after: { months: dto.months, note: dto.note ?? null },
          propertyId: c.room.propertyId,
          ip,
        },
        tx,
      );
      await this.notifications.notifyStaff(
        tx,
        'booking.create',
        c.room.propertyId,
        {
          title: `Pengajuan perpanjangan kamar ${c.room.number}`,
          body: `${tenant.name} ingin memperpanjang ${dto.months} bulan (${c.number}).${dto.note ? ` Catatan: ${dto.note}` : ''}`,
          link: `/booking?k=${id}`,
        },
      );
      return {
        requestedAt: now,
        months: dto.months,
        note: dto.note ?? null,
      };
    });
  }

  /**
   * Job harian: kontrak lama yang sudah berakhir dan punya perpanjangan aktif diselesaikan,
   * perpanjangannya berjalan (tanpa check-out/check-in; kamar tetap Occupied).
   */
  @Cron('10 0 * * *', { timeZone: JAKARTA_TZ, name: 'roll-renewals' })
  async rollRenewalsJob() {
    const n = await this.rollRenewals();
    if (n) this.logger.log(`${n} kontrak berlanjut ke perpanjangan.`);
  }

  async rollRenewals(today = jakartaDate()) {
    const due = await this.prisma.contract.findMany({
      where: {
        status: 'RUNNING',
        endDate: { lte: new Date(today) },
        renewal: { status: 'ACTIVE' },
      },
      select: { id: true },
    });
    for (const { id } of due)
      await this.prisma.$transaction(async (tx) => {
        const c = await this.lockContract(tx, id);
        const next = await tx.contract.findUnique({
          where: { renewedFromId: id },
        });
        if (c.status !== 'RUNNING' || next?.status !== 'ACTIVE') return;
        await tx.contract.update({
          where: { id },
          data: { status: 'COMPLETED' },
        });
        await tx.contract.update({
          where: { id: next.id },
          data: { status: 'RUNNING' },
        });
        await this.audit.record(
          {
            actor: SYSTEM,
            action: 'Lanjut ke perpanjangan',
            entity: 'Contract',
            entityId: next.id,
            summary: `${c.number} selesai → ${next.number} berjalan · ${c.tenant.fullName} · Kamar ${c.room.number}`,
            before: { [c.number]: 'RUNNING', [next.number]: 'ACTIVE' },
            after: { [c.number]: 'COMPLETED', [next.number]: 'RUNNING' },
            propertyId: c.room.propertyId,
          },
          tx,
        );
      });
    return due.length;
  }

  /** Dipakai check-out: perpanjangan yang belum ditandatangani ikut dibatalkan. */
  async cancelRenewalInTx(
    tx: Tx,
    renewalId: string,
    reason: string,
    actor: AuthUser,
  ) {
    const r = await this.lockContract(tx, renewalId);
    if (CANCELLABLE_STATUSES.includes(r.status))
      await this.cancelInTx(tx, r, reason, actor);
  }

  private async renewable(db: Db, user: AuthUser, id: string) {
    const c = await db.contract.findUnique({
      where: { id },
      include: {
        tenant: { select: { status: true, fullName: true } },
        room: {
          select: {
            id: true,
            number: true,
            propertyId: true,
            monthlyPrice: true,
            property: { select: { code: true } },
          },
        },
        renewal: { select: { number: true, status: true } },
      },
    });
    if (!c) throw this.notFound();
    this.assertVisible(user, c.room.propertyId);
    PropertiesService.assertCan(user, 'booking.create', c.room.propertyId);
    if (c.status !== 'RUNNING')
      throw this.stateError(c.status, 'memperpanjang kontrak');
    if (c.renewal && c.renewal.status !== 'CANCELLED')
      throw new AppException(
        409,
        'ALREADY_RENEWED',
        `Kontrak sudah diperpanjang (${c.renewal.number}).`,
      );
    if (c.tenant.status === 'BLACKLISTED')
      throw new AppException(
        409,
        'TENANT_BLACKLISTED',
        'Tenant masuk daftar hitam; perpanjangan tidak bisa dibuat.',
      );
    return c;
  }

  private async renewalPlan(
    db: Db,
    c: Awaited<ReturnType<ContractsService['renewable']>>,
  ) {
    const startDate = dateOnly(c.endDate);
    const change = await db.priceChange.findFirst({
      where: {
        roomId: c.room.id,
        appliedAt: null,
        effectiveDate: { lte: new Date(startDate) },
        OR: [{ approvalId: null }, { approval: { status: 'APPROVED' } }],
      },
      orderBy: { effectiveDate: 'desc' },
    });
    const monthlyRent = change?.newMonthly ?? c.room.monthlyPrice;
    return {
      renewedFrom: { id: c.id, number: c.number, endDate: startDate },
      startDate,
      months: CONTRACT_MONTHS,
      monthlyRent,
      previousRent: c.monthlyRent,
      deposit: c.deposit,
      dueDay: c.dueDay,
      lateFeePerDay: c.lateFeePerDay,
      previews: CONTRACT_MONTHS.map((months) => ({
        months,
        endDate: addMonths(startDate, months),
        contractValue: monthlyRent * months,
      })),
    };
  }

  // ─── Daftar & detail (S3-08) ───

  async list(user: AuthUser, q: ContractQueryDto) {
    const today = jakartaDate();
    const live: ContractStatus[] = ['ACTIVE', 'RUNNING'];
    const statuses = q.expiring
      ? (q.status?.length ? q.status : live).filter((s) => live.includes(s))
      : q.status;
    const where: Prisma.ContractWhereInput = {
      room: scopeWhere(user, q.property),
      ...(statuses?.length ? { status: { in: statuses } } : {}),
      ...(q.tenant ? { tenantId: q.tenant } : {}),
      ...(q.expiring
        ? {
            endDate: {
              gte: new Date(today),
              lte: new Date(addDays(today, q.expiring)),
            },
          }
        : {}),
      ...(q.q
        ? {
            OR: [
              { number: { contains: q.q, mode: 'insensitive' } },
              { tenant: { fullName: { contains: q.q, mode: 'insensitive' } } },
              { room: { number: q.q.toUpperCase() } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.contract.findMany({
        where,
        select: LIST_SELECT,
        orderBy: q.expiring ? [{ endDate: 'asc' }] : [{ createdAt: 'desc' }],
        ...toSkipTake(q),
      }),
      this.prisma.contract.count({ where }),
    ]);
    const approvals = await this.pendingApprovals(rows.map((r) => r.id));
    return paginate(
      rows.map((r) => ({
        ...this.presentListItem(r, today),
        pendingApproval: approvals.get(r.id) ?? null,
        canManage: can(user, 'booking.create', r.room.property.id),
      })),
      total,
      q,
    );
  }

  async get(user: AuthUser, id: string) {
    const c = await this.prisma.contract.findUnique({
      where: { id },
      select: { room: { select: { propertyId: true } } },
    });
    if (!c) throw this.notFound();
    this.assertVisible(user, c.room.propertyId);
    return this.detail(this.prisma, user, id);
  }

  /** S3-07.3: PDF perjanjian dari template. Berisi NIK lengkap, jadi aksesnya dicatat di audit. */
  async pdfFile(user: AuthUser, id: string, ip?: string) {
    const c = await this.prisma.contract.findUnique({
      where: { id },
      select: { room: { select: { propertyId: true } } },
    });
    if (!c) throw this.notFound();
    this.assertVisible(user, c.room.propertyId);
    return this.renderPdf(id, user, ip);
  }

  /** S7-03: penghuni mengunduh kontraknya sendiri dari portal. */
  async pdfForTenant(tenant: TenantPrincipal, id: string, ip?: string) {
    const c = await this.prisma.contract.findUnique({
      where: { id },
      select: { tenantId: true },
    });
    if (!c || c.tenantId !== tenant.id) throw this.notFound();
    return this.renderPdf(id, { id: null, label: tenant.label }, ip);
  }

  private async renderPdf(
    id: string,
    actor: AuthUser | { id: null; label: string },
    ip?: string,
  ) {
    const c = await this.prisma.contract.findUnique({
      where: { id },
      include: {
        tenant: true,
        room: {
          include: {
            roomType: { select: { name: true } },
            property: { include: { setting: true } },
          },
        },
      },
    });
    if (!c) throw this.notFound();
    if (
      c.status === 'PENDING_APPROVAL' ||
      c.status === 'CANCELLED' ||
      c.status === 'DRAFT'
    )
      throw new AppException(
        409,
        'INVALID_CONTRACT_STATE',
        c.status === 'PENDING_APPROVAL'
          ? 'PDF kontrak tersedia setelah approval diputus.'
          : `Kontrak berstatus ${CONTRACT_STATUS_LABEL[c.status]}.`,
      );
    const s = c.room.property.setting;
    const buffer = await this.pdf.render(
      contractPdf({
        number: c.number,
        issuedDate: jakartaDate(c.createdAt),
        tenant: {
          fullName: c.tenant.fullName,
          nik: this.pii.decrypt(c.tenant.nikEncrypted),
          phone: c.tenant.phone,
          emergencyName: c.tenant.emergencyName,
          emergencyPhone: c.tenant.emergencyPhone,
        },
        property: {
          name: c.room.property.name,
          address: c.room.property.address,
          city: c.room.property.city,
          phone: c.room.property.phone,
        },
        room: {
          number: c.room.number,
          floor: c.room.floor,
          type: c.room.roomType.name,
          area: c.room.area,
          facilities: c.room.facilities,
          meterType: c.room.meterType,
        },
        summary: calculateContract(termsOf(c)),
        dueDay: c.dueDay,
        lateFeePerDay: c.lateFeePerDay,
        lateFeeGraceDays: s?.lateFeeGraceDays ?? 0,
        lateFeeCap: s?.lateFeeCap ?? null,
        checkInTime: s?.checkInTime ?? '14:00',
        checkOutTime: s?.checkOutTime ?? '12:00',
        bank:
          s?.bankName && s.accountNo && s.accountName
            ? {
                name: s.bankName,
                accountNo: s.accountNo,
                accountName: s.accountName,
              }
            : null,
      }),
    );
    await this.audit.record({
      actor,
      action: 'Unduh PDF kontrak',
      entity: 'Contract',
      entityId: id,
      summary: `${c.number} · ${c.tenant.fullName}`,
      propertyId: c.room.propertyId,
      ip,
    });
    return { buffer, fileName: `${c.number}.pdf` };
  }

  /** URL sementara file kontrak bertanda tangan / bukti booking fee. */
  async fileUrl(user: AuthUser, id: string, kind: 'signed' | 'fee-proof') {
    const c = await this.prisma.contract.findUnique({
      where: { id },
      select: {
        signedFileId: true,
        bookingFeeProofId: true,
        room: { select: { propertyId: true } },
      },
    });
    if (!c) throw this.notFound();
    this.assertVisible(user, c.room.propertyId);
    const fileId = kind === 'signed' ? c.signedFileId : c.bookingFeeProofId;
    if (!fileId) throw new AppException(404, 'NOT_FOUND', 'File belum ada.');
    return this.files.downloadUrl(fileId);
  }

  // ─── Approval (S3-05.2) ───

  private async onApproved(req: ApprovalRequest, tx: Tx, actor: AuthUser) {
    if (req.subjectType !== 'Contract') return;
    const c = await this.lockContract(tx, req.subjectId);
    if (c.status !== 'PENDING_APPROVAL') return; // sudah dibatalkan staff
    const setting = await tx.propertySetting.findUnique({
      where: { propertyId: c.room.propertyId },
    });
    const holdUntil = this.holdUntil(setting?.holdHours ?? 24);
    await tx.contract.update({
      where: { id: c.id },
      data: { status: 'HOLD', holdUntil },
    });
    await this.audit.record(
      {
        actor,
        action: 'Booking disetujui',
        entity: 'Contract',
        entityId: c.id,
        summary: `${c.number} · ${req.number} disetujui · hold sampai ${holdUntil.toISOString()}`,
        before: { status: c.status },
        after: { status: 'HOLD', holdUntil },
        propertyId: c.room.propertyId,
      },
      tx,
    );
  }

  private async onRejected(req: ApprovalRequest, tx: Tx, actor: AuthUser) {
    if (req.subjectType !== 'Contract') return;
    const c = await this.lockContract(tx, req.subjectId);
    if (c.status !== 'PENDING_APPROVAL') return;
    await this.cancelInTx(
      tx,
      c,
      `Ditolak (${req.number})${req.decisionNote ? `: ${req.decisionNote}` : ''}`,
      actor,
    );
  }

  // ─── Bantuan ───

  private async cancelInTx(
    tx: Tx,
    c: Awaited<ReturnType<ContractsService['lockContract']>>,
    reason: string,
    actor: AuthUser | null,
    ip?: string,
  ) {
    await tx.contract.update({
      where: { id: c.id },
      // Perpanjangan yang batal dilepas dari kontrak lama agar bisa diperpanjang ulang.
      data: {
        status: 'CANCELLED',
        cancelledReason: c.renewedFromId
          ? `${reason} (perpanjangan dari kontrak sebelumnya)`
          : reason,
        holdUntil: null,
        renewedFromId: null,
      },
    });
    // Pengajuan approval yang masih terbuka untuk kontrak ini tidak relevan lagi.
    await tx.approvalRequest.updateMany({
      where: { subjectType: 'Contract', subjectId: c.id, status: 'PENDING' },
      data: {
        status: 'CANCELLED',
        decisionNote: 'Booking dibatalkan',
        decidedAt: new Date(),
      },
    });
    await this.audit.record(
      {
        actor: actor ?? SYSTEM,
        action: 'Batalkan booking',
        entity: 'Contract',
        entityId: c.id,
        summary: `${c.number} · ${c.tenant.fullName} · Kamar ${c.room.number} — ${reason}`,
        before: { status: c.status },
        after: { status: 'CANCELLED', reason },
        propertyId: c.room.propertyId,
        ip,
      },
      tx,
    );
    // Kamar kembali Available bila tidak ada booking/kontrak lain yang menempatinya (BR-02).
    const room = await this.lockRoom(tx, c.room.id);
    const others = await tx.contract.count({
      where: { roomId: room.id, status: { in: BLOCKING_STATUSES } },
    });
    if (room.status === 'RESERVED' && others === 0)
      await this.rooms.applyStatus(
        tx,
        room,
        'AVAILABLE',
        `Booking ${c.number} batal`,
        actor,
        ip,
      );
  }

  private async resolveTerms(db: Db, dto: ContractTermsDto) {
    const room = await db.room.findUnique({
      where: { id: dto.roomId },
      include: {
        roomType: { select: { name: true } },
        property: {
          select: { id: true, code: true, name: true, setting: true },
        },
      },
    });
    if (!room)
      throw new AppException(404, 'NOT_FOUND', 'Kamar tidak ditemukan.');
    const setting = room.property.setting;
    if (!setting)
      throw new AppException(
        422,
        'PROPERTY_SETTINGS_MISSING',
        'Pengaturan properti belum diisi.',
      );
    const terms: ContractTerms = {
      startDate: dto.startDate,
      months: dto.months,
      monthlyRent: room.monthlyPrice, // FR-M5-05: tidak bisa diubah
      deposit: dto.deposit ?? setting.defaultDeposit,
      bookingFee: dto.bookingFee ?? 0,
      discount: dto.discount ?? 0,
    };
    return {
      room,
      setting,
      terms,
      dueDay: dto.dueDay ?? setting.dueDay,
      lateFeePerDay: dto.lateFeePerDay ?? setting.lateFeePerDay,
    };
  }

  private approvalReasons(
    terms: ContractTerms,
    discountCap: number,
    tenant: Pick<Tenant, 'fullName' | 'status' | 'blacklistReason'> | null,
  ) {
    const out: string[] = [];
    if (discountNeedsApproval(terms.discount, discountCap))
      out.push(
        `Diskon bulan pertama ${rp(terms.discount)} melebihi batas ${rp(discountCap)}.`,
      );
    if (tenant?.status === 'BLACKLISTED')
      out.push(
        `NIK ${tenant.fullName} masuk blacklist${tenant.blacklistReason ? ` (${tenant.blacklistReason})` : ''}.`,
      );
    return out;
  }

  /** Kontrak lain yang periodenya beririsan dengan [start, end). */
  private async conflicts(db: Db, roomId: string, start: string, end: string) {
    const rows = await db.contract.findMany({
      where: {
        roomId,
        status: { in: BLOCKING_STATUSES },
        startDate: { lt: new Date(end) },
        endDate: { gt: new Date(start) },
      },
      orderBy: { startDate: 'asc' },
      select: {
        number: true,
        status: true,
        startDate: true,
        endDate: true,
      },
    });
    return rows.map((r) => ({
      number: r.number,
      status: r.status,
      startDate: dateOnly(r.startDate),
      endDate: dateOnly(r.endDate),
    }));
  }

  private bookedError(
    room?: string,
    conflicts?: { number: string; startDate: string; endDate: string }[],
  ) {
    const c = conflicts?.[0];
    return new AppException(
      409,
      'ROOM_BOOKED',
      c
        ? `Kamar ${room} sudah dipesan pada periode ${c.startDate} s/d ${c.endDate} (${c.number}).`
        : 'Kamar sudah dipesan pada periode tersebut.',
      conflicts ? { conflicts } : undefined,
    );
  }

  private async nextNumber(tx: Tx, code: string, start: string, room: string) {
    const base = contractNumber(code, start, room);
    const used = await tx.contract.findMany({
      where: { number: { startsWith: base } },
      select: { number: true },
    });
    const taken = new Set(used.map((u) => u.number));
    let seq = 1;
    while (taken.has(contractNumber(code, start, room, seq))) seq++;
    return contractNumber(code, start, room, seq);
  }

  private holdUntil(hours: number) {
    return new Date(Date.now() + hours * HOUR_MS);
  }

  private assertHoldOpen(c: {
    status: ContractStatus;
    holdUntil: Date | null;
  }) {
    if (c.status !== 'HOLD')
      throw this.stateError(c.status, 'mencatat booking fee');
    if (c.holdUntil && c.holdUntil < new Date())
      throw new AppException(
        409,
        'HOLD_EXPIRED',
        'Masa hold sudah habis. Booking akan dibatalkan otomatis; buat booking baru.',
      );
  }

  private stateError(status: ContractStatus, action: string) {
    return new AppException(
      409,
      'INVALID_CONTRACT_STATE',
      `Tidak bisa ${action}: kontrak berstatus ${CONTRACT_STATUS_LABEL[status]}.`,
      { status },
    );
  }

  private async lockRoom(tx: Tx, id: string) {
    const locked = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM rooms WHERE id = ${id}::uuid FOR UPDATE`;
    if (!locked.length)
      throw new AppException(404, 'NOT_FOUND', 'Kamar tidak ditemukan.');
    return tx.room.findUniqueOrThrow({ where: { id } });
  }

  private async lockContract(tx: Tx, id: string) {
    const locked = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM contracts WHERE id = ${id}::uuid FOR UPDATE`;
    if (!locked.length) throw this.notFound();
    return tx.contract.findUniqueOrThrow({
      where: { id },
      include: {
        tenant: { select: { id: true, fullName: true } },
        room: { select: { id: true, number: true, propertyId: true } },
      },
    });
  }

  private assertVisible(user: AuthUser, propertyId: string) {
    const scope = propertyScope(user);
    if (scope && !scope.includes(propertyId)) throw this.notFound();
  }

  private async pendingApprovals(contractIds: string[]) {
    const map = new Map<string, { id: string; number: string; type: string }>();
    if (!contractIds.length) return map;
    const rows = await this.prisma.approvalRequest.findMany({
      where: {
        subjectType: 'Contract',
        subjectId: { in: contractIds },
        status: 'PENDING',
      },
      select: { id: true, number: true, type: true, subjectId: true },
    });
    for (const r of rows)
      map.set(r.subjectId, { id: r.id, number: r.number, type: r.type });
    return map;
  }

  private presentListItem(r: ListRow, today: string) {
    const endDate = dateOnly(r.endDate);
    return {
      ...r,
      startDate: dateOnly(r.startDate),
      endDate,
      statusLabel: CONTRACT_STATUS_LABEL[r.status],
      daysLeft: daysBetween(today, endDate),
      room: { id: r.room.id, number: r.room.number },
      property: r.room.property,
    };
  }

  private async detail(db: Db, user: AuthUser, id: string) {
    const c = await db.contract.findUniqueOrThrow({
      where: { id },
      select: DETAIL_SELECT,
    });
    const approval = await db.approvalRequest.findFirst({
      where: { subjectType: 'Contract', subjectId: id },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        number: true,
        type: true,
        status: true,
        reason: true,
        decisionNote: true,
      },
    });
    const invoices = await db.invoice.findMany({
      where: { contractId: id },
      orderBy: { dueDate: 'asc' },
      select: {
        id: true,
        number: true,
        status: true,
        total: true,
        dueDate: true,
      },
    });
    const {
      bookingFeeProofId,
      signedFileId,
      tenant,
      room,
      renewedFrom,
      renewal,
      ...rest
    } = c;
    const today = jakartaDate();
    return {
      ...rest,
      startDate: dateOnly(c.startDate),
      endDate: dateOnly(c.endDate),
      statusLabel: CONTRACT_STATUS_LABEL[c.status],
      daysLeft: daysBetween(today, dateOnly(c.endDate)),
      hasBookingFeeProof: !!bookingFeeProofId,
      hasSignedFile: !!signedFileId,
      tenant: {
        id: tenant.id,
        fullName: tenant.fullName,
        phone: tenant.phone,
        nikMasked: maskedNik(tenant.nikLast4),
        status: tenant.status,
      },
      room: {
        id: room.id,
        number: room.number,
        floor: room.floor,
        status: room.status,
        type: room.roomType.name,
      },
      property: room.property,
      summary: calculateContract(
        termsOf({ ...c, renewedFromId: renewedFrom?.id }),
      ),
      renewedFrom: renewedFrom && {
        id: renewedFrom.id,
        number: renewedFrom.number,
      },
      renewal,
      approval,
      invoices: invoices.map((i) => ({ ...i, dueDate: dateOnly(i.dueDate) })),
      canManage: can(user, 'booking.create', room.property.id),
    };
  }

  private notFound() {
    return new AppException(404, 'NOT_FOUND', 'Kontrak tidak ditemukan.');
  }
}

function addDays(iso: string, n: number) {
  return new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** Pelanggaran exclusion constraint (SQLSTATE 23P01) dari Prisma. */
function isOverlapError(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.includes('contracts_no_overlap') || msg.includes('23P01');
}

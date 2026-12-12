import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Prisma,
  type ApprovalRequest,
  type ApprovalType,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { can, scopeWhere, type AuthUser } from '../auth/auth-user';
import { AppException } from '../common/http/http-exception.filter';
import { paginate, toSkipTake } from '../common/http/pagination';
import type { Env } from '../config/env';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type { ApprovalQueryDto, DecideDto } from './approvals.dto';

type Tx = Prisma.TransactionClient;

/**
 * Eksekutor per jenis persetujuan, didaftarkan oleh modul domain (Tagihan, Kontrak, Kamar, ...).
 * Dijalankan di dalam transaksi keputusan: bila gagal, keputusan ikut dibatalkan.
 */
export interface ApprovalHandler {
  onApproved(request: ApprovalRequest, tx: Tx, actor: AuthUser): Promise<void>;
  onRejected?(request: ApprovalRequest, tx: Tx, actor: AuthUser): Promise<void>;
}

export interface CreateApprovalInput {
  type: ApprovalType;
  subjectType: string;
  subjectId: string;
  subjectLabel: string;
  payload: Prisma.InputJsonValue;
  amount?: number;
  reason: string;
  attachmentIds?: string[];
  propertyId: string;
}

export const APPROVAL_TYPE_LABEL: Record<ApprovalType, string> = {
  DISCOUNT: 'Diskon',
  LATE_FEE_WAIVER: 'Penghapusan denda',
  DEPOSIT_REFUND: 'Pengembalian deposit',
  BLACKLIST: 'Blacklist penghuni',
  PRICE_CHANGE: 'Perubahan harga',
  INVOICE_CANCELLATION: 'Pembatalan tagihan',
  BLACKLIST_BOOKING: 'Booking tenant blacklist',
};

const SELECT = {
  id: true,
  number: true,
  type: true,
  subjectType: true,
  subjectId: true,
  subjectLabel: true,
  payload: true,
  amount: true,
  reason: true,
  attachmentIds: true,
  status: true,
  decisionNote: true,
  decidedAt: true,
  createdAt: true,
  property: { select: { id: true, code: true, name: true } },
  requestedBy: { select: { id: true, name: true, role: true } },
  decidedBy: { select: { id: true, name: true, role: true } },
} satisfies Prisma.ApprovalRequestSelect;

/** Antrean persetujuan (FR-M10, BR-20/21). */
@Injectable()
export class ApprovalsService {
  private readonly logger = new Logger(ApprovalsService.name);
  private readonly handlers = new Map<ApprovalType, ApprovalHandler[]>();
  private readonly allowSuperadmin: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    config: ConfigService<Env, true>,
  ) {
    this.allowSuperadmin = config.get('APPROVAL_ALLOW_SUPERADMIN', {
      infer: true,
    });
  }

  /**
   * Satu jenis bisa punya beberapa handler (mis. DISCOUNT untuk kontrak dan untuk invoice);
   * setiap handler memeriksa `subjectType` sendiri.
   */
  register(type: ApprovalType, handler: ApprovalHandler) {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), handler]);
  }

  /** Jenis yang punya eksekutor (regresi S6-01: semua jenis harus terdaftar). */
  registeredTypes(): ApprovalType[] {
    return [...this.handlers.keys()];
  }

  /** Dipanggil modul domain, di dalam transaksinya sendiri bila perlu. */
  async create(actor: AuthUser, input: CreateApprovalInput, tx: Tx) {
    const number = await this.nextNumber(tx);
    const req = await tx.approvalRequest.create({
      data: {
        ...input,
        attachmentIds: input.attachmentIds ?? [],
        number,
        requestedById: actor.id,
      },
      select: SELECT,
    });
    await this.audit.record(
      {
        actor,
        action: 'Ajukan persetujuan',
        entity: 'ApprovalRequest',
        entityId: req.id,
        summary: `${number} · ${APPROVAL_TYPE_LABEL[input.type]} · ${input.subjectLabel}`,
        after: req,
        propertyId: input.propertyId,
      },
      tx,
    );
    // S7-06: Owner (dan Super Admin bila diizinkan) diberi tahu lewat in-app + push.
    await this.notifications.notifyStaff(
      tx,
      'approve',
      input.propertyId,
      {
        title: `Persetujuan baru ${number}`,
        body: `${APPROVAL_TYPE_LABEL[input.type]} · ${input.subjectLabel} · diajukan ${actor.name}.`,
        link: '/persetujuan',
      },
      { exceptUserId: actor.id },
    );
    return req;
  }

  async list(user: AuthUser, q: ApprovalQueryDto) {
    const where: Prisma.ApprovalRequestWhereInput = {
      ...scopeWhere(user, q.property, 'approve'),
      ...(q.status === 'DONE'
        ? { status: { not: 'PENDING' as const } }
        : q.status
          ? { status: q.status }
          : {}),
      ...(q.from || q.to
        ? {
            [q.status === 'PENDING' ? 'createdAt' : 'decidedAt']: {
              ...(q.from ? { gte: new Date(`${q.from}T00:00:00+07:00`) } : {}),
              ...(q.to
                ? {
                    lt: new Date(
                      Date.parse(`${q.to}T00:00:00+07:00`) + 86_400_000,
                    ),
                  }
                : {}),
            },
          }
        : {}),
      ...(q.type ? { type: q.type } : {}),
      ...(q.q
        ? {
            OR: [
              { number: { contains: q.q, mode: 'insensitive' } },
              { subjectLabel: { contains: q.q, mode: 'insensitive' } },
              { reason: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.approvalRequest.findMany({
        where,
        select: SELECT,
        orderBy:
          q.status === 'DONE'
            ? [{ decidedAt: 'desc' }, { createdAt: 'desc' }]
            : [{ createdAt: 'desc' }],
        ...toSkipTake(q),
      }),
      this.prisma.approvalRequest.count({ where }),
    ]);
    const fileIds = [...new Set(items.flatMap((a) => a.attachmentIds))];
    const files = fileIds.length
      ? await this.prisma.file.findMany({
          where: { id: { in: fileIds }, uploadedAt: { not: null } },
          select: { id: true, originalName: true, contentType: true },
        })
      : [];
    const fileOf = new Map(files.map((f) => [f.id, f]));
    return paginate(
      items.map((a) => ({
        ...a,
        attachments: a.attachmentIds.flatMap((id) => fileOf.get(id) ?? []),
        canDecide: this.canDecide(user, a),
      })),
      total,
      q,
    );
  }

  async summary(user: AuthUser) {
    const grouped = await this.prisma.approvalRequest.groupBy({
      by: ['type'],
      where: { ...scopeWhere(user, undefined, 'approve'), status: 'PENDING' },
      _count: { _all: true },
    });
    return {
      pending: grouped.reduce((n, g) => n + g._count._all, 0),
      byType: Object.fromEntries(grouped.map((g) => [g.type, g._count._all])),
    };
  }

  async decide(actor: AuthUser, id: string, dto: DecideDto, ip?: string) {
    return this.prisma.$transaction(async (tx) => {
      // Kunci baris agar dua penyetuju tidak memutus permintaan yang sama bersamaan.
      const locked = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM approval_requests WHERE id = ${id}::uuid FOR UPDATE`;
      if (!locked.length)
        throw new AppException(
          404,
          'NOT_FOUND',
          'Permintaan persetujuan tidak ditemukan.',
        );
      const req = await tx.approvalRequest.findUniqueOrThrow({ where: { id } });

      if (!can(actor, 'approve', req.propertyId))
        throw new AppException(
          403,
          'FORBIDDEN',
          'Anda tidak berwenang memutus permintaan di properti ini.',
        );
      if (req.status !== 'PENDING')
        throw new AppException(
          409,
          'ALREADY_DECIDED',
          'Permintaan ini sudah diputus.',
        );
      if (req.requestedById === actor.id)
        throw new AppException(
          403,
          'SELF_APPROVAL',
          'Anda tidak bisa memutus permintaan yang Anda ajukan sendiri.',
        );
      if (actor.role === 'SUPERADMIN' && !this.allowSuperadmin)
        throw new AppException(
          403,
          'FORBIDDEN',
          'Super Admin tidak diizinkan memutus persetujuan.',
        );

      const decided = await tx.approvalRequest.update({
        where: { id },
        data: {
          status: dto.decision,
          decidedById: actor.id,
          decisionNote: dto.note || null,
          decidedAt: new Date(),
        },
      });

      const handlers = this.handlers.get(req.type) ?? [];
      if (dto.decision === 'APPROVED') {
        if (!handlers.length)
          this.logger.warn(
            `Belum ada handler untuk ${req.type}; keputusan dicatat tanpa eksekusi.`,
          );
        for (const h of handlers) await h.onApproved(decided, tx, actor);
      } else {
        for (const h of handlers) await h.onRejected?.(decided, tx, actor);
      }

      const verb = dto.decision === 'APPROVED' ? 'disetujui' : 'ditolak';
      await this.audit.record(
        {
          actor,
          action:
            dto.decision === 'APPROVED'
              ? 'Setujui permintaan'
              : 'Tolak permintaan',
          entity: 'ApprovalRequest',
          entityId: id,
          summary: `${req.number} · ${APPROVAL_TYPE_LABEL[req.type]} · ${req.subjectLabel}${dto.note ? ` — ${dto.note}` : ''}`,
          before: { status: req.status },
          after: { status: decided.status, note: decided.decisionNote },
          propertyId: req.propertyId,
          ip,
        },
        tx,
      );
      await this.notifications.notifyUsers(tx, [req.requestedById], {
        title: `Permintaan ${req.number} ${verb}`,
        body: `${APPROVAL_TYPE_LABEL[req.type]} · ${req.subjectLabel} ${verb} oleh ${actor.name}.${dto.note ? ` Catatan: ${dto.note}` : ''}`,
        link: '/persetujuan',
      });
      return tx.approvalRequest.findUniqueOrThrow({
        where: { id },
        select: SELECT,
      });
    });
  }

  private canDecide(
    user: AuthUser,
    a: {
      status: string;
      requestedBy: { id: string };
      property: { id: string };
    },
  ) {
    return (
      a.status === 'PENDING' &&
      a.requestedBy.id !== user.id &&
      can(user, 'approve', a.property.id) &&
      (user.role !== 'SUPERADMIN' || this.allowSuperadmin)
    );
  }

  /** Nomor berurutan AP-001, AP-002, ... (dikunci advisory lock agar tidak bentrok). */
  private async nextNumber(tx: Tx) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('approval_number'))`;
    const rows = await tx.$queryRaw<{ max: number | null }[]>`
      SELECT MAX(CAST(SUBSTRING(number FROM 4) AS INTEGER)) AS max FROM approval_requests WHERE number ~ '^AP-[0-9]+$'`;
    const next = (rows[0]?.max ?? 0) + 1;
    return `AP-${String(next).padStart(3, '0')}`;
  }
}

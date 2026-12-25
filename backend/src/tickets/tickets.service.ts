import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Prisma, TicketStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { can, propertyScope, type AuthUser } from '../auth/auth-user';
import { PORTAL_CONTRACT_STATUSES } from '../auth/auth-user.loader';
import type { TenantPrincipal } from '../auth/decorators';
import { AppException } from '../common/http/http-exception.filter';
import { jakartaDate } from '../common/time/jakarta';
import { paginate, toSkipTake } from '../common/http/pagination';
import type { Env } from '../config/env';
import { FilesService } from '../files/files.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { manualTargets, ROOM_STATUS_LABEL } from '../rooms/room-rules';
import { RoomsService } from '../rooms/rooms.service';
import {
  isMonitor,
  seesAllTickets,
  visibleTicketsWhere,
} from './ticket-access';
import {
  ACTIVE_STATUSES,
  autoCloseBefore,
  averageRating,
  isActive,
  isSlaBreached,
  monthRange,
  SLA_HOURS,
  slaDueAt,
  staffTargets,
  ticketKpi,
  TICKET_CATEGORY_LABEL,
  TICKET_PRIORITY_LABEL,
  TICKET_STATUS_LABEL,
} from './ticket-rules';
import type {
  CreateTicketDto,
  RateTicketDto,
  ReopenTicketDto,
  TicketMaintenanceDto,
  TicketKpiQueryDto,
  TicketNoteDto,
  TicketQueryDto,
  UpdateTicketDto,
} from './tickets.dto';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;

const SYSTEM = { id: null, label: 'Sistem' } as const;
const PROPERTY = { select: { id: true, code: true, name: true } } as const;

const LIST_SELECT = {
  id: true,
  number: true,
  title: true,
  category: true,
  priority: true,
  status: true,
  slaDueAt: true,
  slaEscalatedAt: true,
  rating: true,
  resolvedAt: true,
  closedAt: true,
  createdAt: true,
  updatedAt: true,
  photoIds: true,
  propertyId: true,
  property: PROPERTY,
  room: { select: { id: true, number: true, status: true } },
  tenant: { select: { id: true, fullName: true } },
  assignee: { select: { id: true, name: true } },
} satisfies Prisma.TicketSelect;
type ListRow = Prisma.TicketGetPayload<{ select: typeof LIST_SELECT }>;

const UPDATE_SELECT = {
  id: true,
  at: true,
  byName: true,
  byUserId: true,
  byTenantId: true,
  text: true,
  statusChange: true,
} satisfies Prisma.TicketUpdateSelect;
type UpdateRow = Prisma.TicketUpdateGetPayload<{
  select: typeof UPDATE_SELECT;
}>;

const DETAIL_SELECT = {
  ...LIST_SELECT,
  detail: true,
  visitWindow: true,
  allowEnter: true,
  tenantId: true,
  roomId: true,
  assigneeId: true,
  updates: { orderBy: { at: 'asc' }, select: UPDATE_SELECT },
} satisfies Prisma.TicketSelect;
type DetailRow = Prisma.TicketGetPayload<{ select: typeof DETAIL_SELECT }>;

/**
 * Keluhan / laporan kerusakan (Sprint 8, FR-M12).
 *   Penghuni: lapor dari portal (S8-01), beri nilai atau buka kembali (S8-03).
 *   Staff: tugaskan, catatan, status, jadikan kamar Maintenance (S8-02, S8-04).
 *   Job: eskalasi SLA terlewat (S8-04) dan tutup otomatis tiket Selesai (S8-03, BR-21).
 * Setiap perubahan dicatat di timeline (`ticket_updates`) yang juga dilihat penghuni.
 */
/**
 * Pengguna yang bisa ditugaskan menangani keluhan di sebuah properti: staff/peran per properti
 * yang penugasannya memuat `ticket.handle`, atau peran kustom global (mis. "Teknisi" untuk semua
 * properti) yang izinnya memuat `ticket.handle`. Izin peran adalah batas atas penugasan,
 * jadi peran juga harus memuat izin itu.
 */
const assigneeWhere = (propertyId: string): Prisma.UserWhereInput => ({
  isActive: true,
  roleDef: { permissions: { has: 'ticket.handle' } },
  OR: [
    {
      role: 'STAFF',
      assignments: {
        some: { propertyId, permissions: { has: 'ticket.handle' } },
      },
    },
    { role: 'CUSTOM_GLOBAL' },
  ],
});

@Injectable()
export class TicketsService {
  private readonly logger = new Logger(TicketsService.name);
  readonly autoCloseDays: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
    private readonly notifications: NotificationsService,
    private readonly rooms: RoomsService,
    config: ConfigService<Env, true>,
  ) {
    this.autoCloseDays = config.get('TICKET_AUTO_CLOSE_DAYS', { infer: true });
  }

  // ─── Portal penghuni (S8-01, S8-03) ───

  async createForTenant(t: TenantPrincipal, dto: CreateTicketDto, ip?: string) {
    const contract = await this.runningContract(t.id);
    if (!contract)
      throw new AppException(
        409,
        'NOT_CHECKED_IN',
        'Laporan kerusakan bisa dikirim setelah Anda check-in di kamar.',
      );
    const attachments = dto.attachmentIds ?? [];
    await this.files.assertAttachable(attachments, 'ticket_attachment');
    const id = await this.prisma.$transaction(async (tx) => {
      const number = await this.nextNumber(tx);
      const now = new Date();
      const ticket = await tx.ticket.create({
        data: {
          number,
          propertyId: contract.room.propertyId,
          roomId: contract.room.id,
          tenantId: t.id,
          category: dto.category,
          priority: dto.priority,
          title: dto.title,
          detail: dto.detail,
          photoIds: attachments,
          visitWindow: dto.visitWindow,
          allowEnter: dto.allowEnter,
          slaDueAt: slaDueAt(dto.priority, now),
          createdAt: now,
          updates: {
            create: {
              byName: t.name,
              byTenantId: t.id,
              text: 'Laporan dibuat.',
              statusChange: 'NEW',
              at: now,
            },
          },
        },
      });
      await this.audit.record(
        {
          actor: { id: null, label: t.label },
          action: 'Buat laporan kerusakan',
          entity: 'Ticket',
          entityId: ticket.id,
          summary: `${number} · Kamar ${contract.room.number} · ${TICKET_PRIORITY_LABEL[dto.priority]} · ${dto.title}`,
          after: {
            category: dto.category,
            priority: dto.priority,
            attachments: attachments.length,
          },
          propertyId: contract.room.propertyId,
          ip,
        },
        tx,
      );
      // FR-M12-03: staff properti yang bisa menugaskan keluhan langsung diberi tahu
      // (teknisi baru diberi tahu saat keluhan ditugaskan kepadanya).
      await this.notifications.notifyStaff(
        tx,
        'ticket.assign',
        contract.room.propertyId,
        {
          title: `${dto.priority === 'EMERGENCY' ? 'DARURAT · ' : ''}Keluhan baru ${number}`,
          body: `Kamar ${contract.room.number} ${contract.room.property.name} · ${dto.title}`,
          link: `/keluhan?t=${ticket.id}`,
        },
      );
      return ticket.id;
    });
    return this.tenantTicket(t, id);
  }

  async listForTenant(t: TenantPrincipal) {
    const [rows, contract] = await Promise.all([
      this.prisma.ticket.findMany({
        where: { tenantId: t.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: DETAIL_SELECT,
      }),
      this.runningContract(t.id),
    ]);
    return {
      items: rows.map((r) => this.presentForTenant(r)),
      room: contract
        ? {
            number: contract.room.number,
            property: contract.room.property.name,
          }
        : null,
      slaHours: SLA_HOURS,
      autoCloseDays: this.autoCloseDays,
    };
  }

  async tenantTicket(t: TenantPrincipal, id: string) {
    return this.presentForTenant(await this.loadForTenant(this.prisma, t, id));
  }

  /** FR-M12-08: nilai 1–5 menutup tiket Selesai (BR-21). */
  async rate(t: TenantPrincipal, id: string, dto: RateTicketDto, ip?: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      const row = await this.loadForTenant(tx, t, id);
      if (row.status !== 'RESOLVED')
        throw new AppException(
          409,
          'TICKET_NOT_RESOLVED',
          'Nilai hanya bisa diberikan setelah laporan ditandai Selesai oleh pengelola.',
        );
      const now = new Date();
      await tx.ticket.update({
        where: { id },
        data: { status: 'CLOSED', rating: dto.rating, closedAt: now },
      });
      await tx.ticketUpdate.create({
        data: {
          ticketId: id,
          byName: t.name,
          byTenantId: t.id,
          statusChange: 'CLOSED',
          text: `Dikonfirmasi selesai, nilai ${dto.rating}/5.${dto.comment ? ` ${dto.comment}` : ''}`,
          at: now,
        },
      });
      await this.audit.record(
        {
          actor: { id: null, label: t.label },
          action: 'Beri nilai laporan',
          entity: 'Ticket',
          entityId: id,
          summary: `${row.number} · nilai ${dto.rating}/5 · Ditutup`,
          before: { status: row.status },
          after: { status: 'CLOSED', rating: dto.rating },
          propertyId: row.propertyId,
          ip,
        },
        tx,
      );
      if (row.assigneeId)
        await this.notifications.notifyUsers(tx, [row.assigneeId], {
          title: `${row.number} ditutup · ${'★'.repeat(dto.rating)}`,
          body: `${t.name} memberi nilai ${dto.rating}/5 untuk "${row.title}".`,
          link: `/keluhan?t=${id}`,
        });
    });
    return this.tenantTicket(t, id);
  }

  /** FR-M12-08: "Masih bermasalah" mengembalikan tiket Selesai ke Diproses, SLA dihitung ulang. */
  async reopen(
    t: TenantPrincipal,
    id: string,
    dto: ReopenTicketDto,
    ip?: string,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      const row = await this.loadForTenant(tx, t, id);
      if (row.status !== 'RESOLVED')
        throw new AppException(
          409,
          'TICKET_NOT_RESOLVED',
          row.status === 'CLOSED'
            ? 'Laporan sudah ditutup. Kirim laporan baru bila masalah muncul lagi.'
            : 'Laporan masih ditangani pengelola.',
        );
      const now = new Date();
      await tx.ticket.update({
        where: { id },
        data: {
          status: 'IN_PROGRESS',
          resolvedAt: null,
          slaDueAt: slaDueAt(row.priority, now),
          slaEscalatedAt: null,
        },
      });
      await tx.ticketUpdate.create({
        data: {
          ticketId: id,
          byName: t.name,
          byTenantId: t.id,
          statusChange: 'IN_PROGRESS',
          text: `Masih bermasalah, laporan dibuka kembali: ${dto.reason}`,
          at: now,
        },
      });
      await this.audit.record(
        {
          actor: { id: null, label: t.label },
          action: 'Buka kembali laporan',
          entity: 'Ticket',
          entityId: id,
          summary: `${row.number} · Selesai → Diproses · ${dto.reason}`,
          before: { status: row.status },
          after: { status: 'IN_PROGRESS' },
          propertyId: row.propertyId,
          ip,
        },
        tx,
      );
      const msg = {
        title: `${row.number} dibuka kembali`,
        body: `Kamar ${row.room.number} · ${row.title}: ${dto.reason}`,
        link: `/keluhan?t=${id}`,
      };
      if (row.assigneeId)
        await this.notifications.notifyUsers(tx, [row.assigneeId], msg);
      else
        await this.notifications.notifyStaff(
          tx,
          'ticket.assign',
          row.propertyId,
          msg,
        );
    });
    return this.tenantTicket(t, id);
  }

  async attachmentUrlForTenant(t: TenantPrincipal, id: string, fileId: string) {
    const row = await this.loadForTenant(this.prisma, t, id);
    return this.attachmentUrlOf(row.photoIds, fileId);
  }

  // ─── Staff (S8-02, S8-04) ───

  async list(user: AuthUser, q: TicketQueryDto) {
    const where: Prisma.TicketWhereInput = {
      ...visibleTicketsWhere(user, q.property),
      ...this.tabWhere(q.status),
      ...(q.mine ? { assigneeId: user.id } : {}),
      ...(q.q?.trim() ? this.searchWhere(q.q.trim()) : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.ticket.findMany({
        where,
        select: LIST_SELECT,
        // Enum urgensi dideklarasikan LOW → EMERGENCY, jadi desc = Darurat dulu.
        orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
        ...toSkipTake(q),
      }),
      this.prisma.ticket.count({ where }),
    ]);
    const now = new Date();
    return paginate(
      rows.map((r) => this.presentListItem(user, r, now)),
      total,
      q,
    );
  }

  /** KPI halaman keluhan & ringkasan dashboard (FR-M12-04). */
  async summary(user: AuthUser, property?: string) {
    const scope = visibleTicketsWhere(user, property);
    const now = new Date();
    const [byStatus, emergency, breached, ratings, latest] = await Promise.all([
      this.prisma.ticket.groupBy({
        by: ['status'],
        where: scope,
        _count: true,
      }),
      this.prisma.ticket.count({
        where: {
          ...scope,
          status: { in: ACTIVE_STATUSES },
          priority: 'EMERGENCY',
        },
      }),
      this.prisma.ticket.count({
        where: {
          ...scope,
          status: { in: ACTIVE_STATUSES },
          slaDueAt: { lt: now },
        },
      }),
      this.prisma.ticket.findMany({
        where: { ...scope, rating: { not: null } },
        select: { rating: true },
      }),
      this.prisma.ticket.findMany({
        where: { ...scope, status: { in: ACTIVE_STATUSES } },
        select: LIST_SELECT,
        orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
        take: 5,
      }),
    ]);
    const counts = Object.fromEntries(
      (Object.keys(TICKET_STATUS_LABEL) as TicketStatus[]).map((s) => [
        s,
        byStatus.find((b) => b.status === s)?._count ?? 0,
      ]),
    ) as Record<TicketStatus, number>;
    const active = ACTIVE_STATUSES.reduce((s, k) => s + counts[k], 0);
    return {
      counts: {
        ...counts,
        ACTIVE: active,
        ALL: Object.values(counts).reduce((s, n) => s + n, 0),
      },
      emergencyActive: emergency,
      slaBreached: breached,
      rating: {
        average: averageRating(ratings.map((r) => r.rating)),
        count: ratings.length,
      },
      latest: latest.map((r) => this.presentListItem(user, r, now)),
      slaHours: SLA_HOURS,
    };
  }

  /**
   * KPI penyelesaian tugas per petugas untuk satu bulan. Pemilik `ticket.assign` dan pemantau
   * melihat semua petugas; teknisi hanya melihat KPI miliknya sendiri.
   */
  async kpi(user: AuthUser, q: TicketKpiQueryDto) {
    const month = q.month ?? jakartaDate().slice(0, 7);
    const range = monthRange(month);
    const all = isMonitor(user) || can(user, 'ticket.assign');
    const rows = await this.prisma.ticket.findMany({
      where: {
        AND: [
          visibleTicketsWhere(user, q.property),
          all ? { assigneeId: { not: null } } : { assigneeId: user.id },
          {
            OR: [
              { createdAt: { gte: range.from, lt: range.to } },
              { resolvedAt: { gte: range.from, lt: range.to } },
              { status: { in: ACTIVE_STATUSES } },
            ],
          },
        ],
      },
      select: {
        status: true,
        createdAt: true,
        slaDueAt: true,
        resolvedAt: true,
        rating: true,
        assignee: { select: { id: true, name: true } },
      },
    });
    const kpi = ticketKpi(
      rows.flatMap((r) => (r.assignee ? [{ ...r, assignee: r.assignee }] : [])),
      range,
    );
    // Teknisi yang belum punya tugas tetap melihat barisnya sendiri (angka nol).
    if (!all && !kpi.rows.length)
      kpi.rows.push({
        assignee: { id: user.id, name: user.name },
        ...kpi.total,
      });
    return { month, scope: all ? 'ALL' : 'MINE', ...kpi };
  }

  async get(user: AuthUser, id: string) {
    const row = await this.loadForUser(this.prisma, user, id);
    return this.presentDetail(this.prisma, user, row);
  }

  /** FR-M12-05/06: penugasan (BR-20), status, urgensi, catatan — satu entri timeline. */
  async update(user: AuthUser, id: string, dto: UpdateTicketDto, ip?: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      const row = await this.loadForUser(tx, user, id);
      this.assertHandle(user, row);
      if (row.status === 'CLOSED')
        throw new AppException(
          409,
          'TICKET_CLOSED',
          'Laporan sudah ditutup dan tidak bisa diubah.',
        );
      const data: Prisma.TicketUncheckedUpdateInput = {};
      const parts: string[] = [];
      const before: Record<string, unknown> = {};
      const after: Record<string, unknown> = {};
      const now = new Date();
      let status: TicketStatus | undefined;
      let assignee: { id: string; name: string } | null | undefined;

      if (dto.assigneeId !== undefined && dto.assigneeId !== row.assigneeId) {
        if (!can(user, 'ticket.assign', row.propertyId))
          throw new AppException(
            403,
            'FORBIDDEN',
            'Anda tidak memiliki izin menugaskan keluhan di properti ini.',
          );
        assignee = dto.assigneeId
          ? await this.assertAssignable(tx, dto.assigneeId, row.propertyId)
          : null;
        data.assigneeId = assignee?.id ?? null;
        parts.push(
          assignee ? `Ditugaskan ke ${assignee.name}.` : 'Penugasan dilepas.',
        );
        before.assignee = row.assignee?.name ?? null;
        after.assignee = assignee?.name ?? null;
        // FR-M12-05: penugasan pertama mengubah Baru → Diproses.
        if (assignee && row.status === 'NEW' && !dto.status)
          status = 'IN_PROGRESS';
      }

      if (dto.priority && dto.priority !== row.priority) {
        const due = slaDueAt(dto.priority, row.createdAt);
        data.priority = dto.priority;
        data.slaDueAt = due;
        if (due > now) data.slaEscalatedAt = null;
        parts.push(
          `Urgensi diubah: ${TICKET_PRIORITY_LABEL[row.priority]} → ${TICKET_PRIORITY_LABEL[dto.priority]}.`,
        );
        before.priority = row.priority;
        after.priority = dto.priority;
      }

      if (dto.status && dto.status !== row.status) {
        if (!staffTargets(row.status).includes(dto.status))
          throw new AppException(
            422,
            'INVALID_TRANSITION',
            dto.status === 'CLOSED'
              ? 'Laporan ditutup oleh penghuni (beri nilai) atau otomatis setelah beberapa hari.'
              : `Status ${TICKET_STATUS_LABEL[row.status]} tidak bisa diubah ke ${TICKET_STATUS_LABEL[dto.status]}.`,
            {
              from: row.status,
              to: dto.status,
              allowed: staffTargets(row.status),
            },
          );
        status = dto.status;
      }

      if (status) {
        data.status = status;
        if (status === 'RESOLVED') data.resolvedAt = now;
        if (row.status === 'RESOLVED') {
          // Dibuka kembali oleh staff: SLA berjalan lagi dari sekarang.
          data.resolvedAt = null;
          data.slaDueAt = slaDueAt(dto.priority ?? row.priority, now);
          data.slaEscalatedAt = null;
        }
        parts.push(`Status → ${TICKET_STATUS_LABEL[status]}.`);
        before.status = row.status;
        after.status = status;
      }
      if (dto.note) parts.push(dto.note);
      if (!parts.length)
        throw new AppException(
          422,
          'NOTHING_TO_UPDATE',
          'Tidak ada perubahan yang dikirim.',
        );

      if (Object.keys(data).length)
        await tx.ticket.update({ where: { id }, data });
      await tx.ticketUpdate.create({
        data: {
          ticketId: id,
          byName: user.name,
          byUserId: user.id,
          statusChange: status ?? null,
          text: parts.join(' '),
          at: now,
        },
      });
      await this.audit.record(
        {
          actor: user,
          action: 'Ubah laporan kerusakan',
          entity: 'Ticket',
          entityId: id,
          summary: `${row.number} · ${parts.join(' ')}`.slice(0, 500),
          before,
          after,
          propertyId: row.propertyId,
          ip,
        },
        tx,
      );
      if (assignee && assignee.id !== user.id)
        await this.notifications.notifyUsers(tx, [assignee.id], {
          title: `Tugas keluhan ${row.number}`,
          body: `Kamar ${row.room.number} ${row.property.name} · ${row.title} (${TICKET_PRIORITY_LABEL[dto.priority ?? row.priority]})`,
          link: `/keluhan?t=${id}`,
        });
      await this.notifyTenant(tx, row, status, dto.note);
      return this.presentDetail(tx, user, await this.loadForUser(tx, user, id));
    });
  }

  /** FR-M12-06: catatan staff, terlihat oleh penghuni. */
  async addNote(user: AuthUser, id: string, dto: TicketNoteDto, ip?: string) {
    return this.update(user, id, { note: dto.text }, ip);
  }

  /** FR-M12-10: jadikan kamar Maintenance dari tiket, alasan otomatis berisi nomor tiket. */
  async markMaintenance(
    user: AuthUser,
    id: string,
    dto: TicketMaintenanceDto,
    ip?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, id);
      const row = await this.loadForUser(tx, user, id);
      this.assertHandle(user, row);
      if (!can(user, 'room.status', row.propertyId))
        throw new AppException(
          403,
          'FORBIDDEN',
          'Anda tidak memiliki izin mengubah status kamar di properti ini.',
        );
      const locked = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM rooms WHERE id = ${row.roomId}::uuid FOR UPDATE`;
      if (!locked.length)
        throw new AppException(404, 'NOT_FOUND', 'Kamar tidak ditemukan.');
      const room = await tx.room.findUniqueOrThrow({
        where: { id: row.roomId },
        select: { id: true, number: true, status: true, propertyId: true },
      });
      if (room.status === 'MAINTENANCE')
        throw new AppException(
          409,
          'ROOM_ALREADY_MAINTENANCE',
          `Kamar ${room.number} sudah berstatus Maintenance.`,
        );
      const occupied =
        (await tx.contract.count({
          where: { roomId: room.id, status: 'RUNNING' },
        })) > 0;
      if (!manualTargets(room.status, occupied).includes('MAINTENANCE'))
        throw new AppException(
          422,
          'INVALID_TRANSITION',
          `Kamar ${ROOM_STATUS_LABEL[room.status]} tidak bisa diubah manual ke Maintenance.`,
        );
      const reason = `Tiket ${row.number}: ${row.title}${dto.note ? ` — ${dto.note}` : ''}`;
      await this.rooms.applyStatus(
        tx,
        room,
        'MAINTENANCE',
        reason.slice(0, 300),
        user,
        ip,
      );
      await tx.ticketUpdate.create({
        data: {
          ticketId: id,
          byName: user.name,
          byUserId: user.id,
          text: `Kamar ${room.number} sementara berstatus Maintenance.${dto.note ? ` ${dto.note}` : ''}`,
        },
      });
      return this.presentDetail(tx, user, await this.loadForUser(tx, user, id));
    });
  }

  async attachmentUrl(user: AuthUser, id: string, fileId: string) {
    const row = await this.loadForUser(this.prisma, user, id);
    return this.attachmentUrlOf(row.photoIds, fileId);
  }

  // ─── Job (S8-03, S8-04) ───

  @Cron(CronExpression.EVERY_10_MINUTES, { name: 'ticket-sla-escalation' })
  async escalationJob() {
    const n = await this.escalate();
    if (n) this.logger.log(`Eskalasi SLA: ${n} tiket.`);
  }

  /**
   * FR-M12-11: tiket aktif yang melewati SLA → push/WA ke PIC properti dan Owner (+ petugas).
   * Sekali per tiket (`slaEscalatedAt`); dibuka kembali atau urgensi diubah → bisa tereskalasi lagi.
   */
  async escalate(now = new Date()) {
    const due = await this.prisma.ticket.findMany({
      where: {
        status: { in: ACTIVE_STATUSES },
        slaDueAt: { lt: now },
        slaEscalatedAt: null,
      },
      select: { id: true },
      take: 100,
    });
    let done = 0;
    for (const { id } of due) {
      const ok = await this.prisma.$transaction(async (tx) => {
        const claim = await tx.ticket.updateMany({
          where: { id, slaEscalatedAt: null, status: { in: ACTIVE_STATUSES } },
          data: { slaEscalatedAt: now },
        });
        if (!claim.count) return false;
        const t = await tx.ticket.findUniqueOrThrow({
          where: { id },
          select: {
            number: true,
            title: true,
            priority: true,
            status: true,
            slaDueAt: true,
            assigneeId: true,
            room: { select: { number: true } },
            property: { select: { name: true, picUserId: true } },
          },
        });
        const owners = await tx.user.findMany({
          where: { role: 'OWNER', isActive: true },
          select: { id: true },
        });
        const ids = [
          ...new Set(
            [
              t.property.picUserId,
              t.assigneeId,
              ...owners.map((o) => o.id),
            ].filter((x): x is string => !!x),
          ),
        ];
        const late = Math.max(
          1,
          Math.round((now.getTime() - t.slaDueAt.getTime()) / 3_600_000),
        );
        await this.notifications.notifyUsers(
          tx,
          ids,
          {
            title: `SLA terlewat · ${t.number}`,
            body: `${TICKET_PRIORITY_LABEL[t.priority]} · Kamar ${t.room.number} ${t.property.name} · ${t.title} · ${TICKET_STATUS_LABEL[t.status]}, lewat ±${late} jam`,
            link: `/keluhan?t=${id}`,
            wa: {
              template: 'ticket_sla_breached',
              params: {
                number: t.number,
                priority: TICKET_PRIORITY_LABEL[t.priority],
                room: `${t.room.number} ${t.property.name}`,
                status: TICKET_STATUS_LABEL[t.status],
                link: this.notifications.url(`/keluhan?t=${id}`),
              },
            },
          },
          { dedupeKey: `sla:${id}:${now.toISOString()}` },
        );
        await tx.ticketUpdate.create({
          data: {
            ticketId: id,
            byName: 'Sistem',
            text: `Batas respons ${SLA_HOURS[t.priority]} jam terlewat. Eskalasi dikirim ke PIC properti dan Owner.`,
            at: now,
          },
        });
        return true;
      });
      if (ok) done++;
    }
    return done;
  }

  @Cron(CronExpression.EVERY_HOUR, { name: 'ticket-auto-close' })
  async autoCloseJob() {
    const n = await this.autoClose();
    if (n) this.logger.log(`Tutup otomatis: ${n} tiket.`);
  }

  /** BR-21, T-20: tiket Selesai tanpa respons penghuni selama N hari → Ditutup. */
  async autoClose(now = new Date()) {
    const rows = await this.prisma.ticket.findMany({
      where: {
        status: 'RESOLVED',
        resolvedAt: { lt: autoCloseBefore(this.autoCloseDays, now) },
      },
      select: {
        id: true,
        number: true,
        title: true,
        tenantId: true,
        propertyId: true,
      },
      take: 200,
    });
    let done = 0;
    for (const r of rows) {
      const ok = await this.prisma.$transaction(async (tx) => {
        const claim = await tx.ticket.updateMany({
          where: { id: r.id, status: 'RESOLVED' },
          data: { status: 'CLOSED', closedAt: now },
        });
        if (!claim.count) return false;
        const text = `Ditutup otomatis: tidak ada respons penghuni ${this.autoCloseDays} hari setelah Selesai.`;
        await tx.ticketUpdate.create({
          data: {
            ticketId: r.id,
            byName: 'Sistem',
            statusChange: 'CLOSED',
            text,
            at: now,
          },
        });
        await this.audit.record(
          {
            actor: SYSTEM,
            action: 'Tutup otomatis laporan',
            entity: 'Ticket',
            entityId: r.id,
            summary: `${r.number} · ${text}`,
            before: { status: 'RESOLVED' },
            after: { status: 'CLOSED' },
            propertyId: r.propertyId,
          },
          tx,
        );
        await this.notifications.notifyTenant(
          tx,
          r.tenantId,
          {
            title: `Laporan ${r.number} ditutup`,
            body: `"${r.title}" ditutup otomatis. Kirim laporan baru bila masalah muncul lagi.`,
            link: `/portal/laporan?t=${r.id}`,
          },
          { push: false },
        );
        return true;
      });
      if (ok) done++;
    }
    return done;
  }

  // ─── Bantuan ───

  /** Kontrak berjalan (sudah check-in): laporan selalu untuk kamar yang sedang ditempati. */
  private async runningContract(tenantId: string) {
    const rows = await this.prisma.contract.findMany({
      where: { tenantId, status: { in: [...PORTAL_CONTRACT_STATUSES] } },
      orderBy: { startDate: 'desc' },
      select: {
        status: true,
        room: {
          select: {
            id: true,
            number: true,
            propertyId: true,
            property: { select: { name: true } },
          },
        },
      },
    });
    return rows.find((c) => c.status === 'RUNNING') ?? null;
  }

  /** Nomor berurutan TK-0001 (advisory lock agar tidak bentrok). */
  private async nextNumber(tx: Tx) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ticket_number'))`;
    const rows = await tx.$queryRaw<{ max: number | null }[]>`
      SELECT MAX(CAST(SUBSTRING(number FROM 4) AS INTEGER)) AS max FROM tickets WHERE number ~ '^TK-[0-9]+$'`;
    return `TK-${String((rows[0]?.max ?? 0) + 1).padStart(4, '0')}`;
  }

  private async lock(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM tickets WHERE id = ${id}::uuid FOR UPDATE`;
  }

  /** Di luar cakupan properti = 404 (jangan bocorkan keberadaannya). */
  private async loadForUser(db: Db, user: AuthUser, id: string) {
    const row = await db.ticket.findUnique({
      where: { id },
      select: DETAIL_SELECT,
    });
    const scope = propertyScope(user);
    if (!row || (scope !== null && !scope.includes(row.propertyId)))
      throw this.notFound();
    // Teknisi: keluhan yang tidak ditugaskan kepadanya = 404.
    if (!seesAllTickets(user, row.propertyId) && row.assigneeId !== user.id)
      throw this.notFound();
    return row;
  }

  /** Tiket milik penghuni lain = 404 (FR-M13-07). */
  private async loadForTenant(db: Db, t: TenantPrincipal, id: string) {
    const row = await db.ticket.findUnique({
      where: { id },
      select: DETAIL_SELECT,
    });
    if (!row || row.tenantId !== t.id) throw this.notFound();
    return row;
  }

  private assertHandle(user: AuthUser, row: { propertyId: string }) {
    if (!can(user, 'ticket.handle', row.propertyId))
      throw new AppException(
        403,
        'FORBIDDEN',
        'Anda tidak memiliki izin menangani keluhan di properti ini.',
      );
  }

  /** BR-20: petugas = staff aktif yang punya `ticket.handle` di properti tiket. */
  private async assertAssignable(db: Db, userId: string, propertyId: string) {
    const u = await db.user.findFirst({
      where: { id: userId, ...assigneeWhere(propertyId) },
      select: { id: true, name: true },
    });
    if (!u)
      throw new AppException(
        422,
        'ASSIGNEE_INVALID',
        'Petugas harus pengguna yang punya izin menangani keluhan di properti ini.',
      );
    return u;
  }

  private assignees(db: Db, propertyId: string) {
    return db.user.findMany({
      where: assigneeWhere(propertyId),
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  /** Penghuni diberi tahu: in-app + push untuk catatan; WhatsApp juga bila status berubah. */
  private async notifyTenant(
    tx: Tx,
    row: DetailRow,
    status: TicketStatus | undefined,
    note: string | undefined,
  ) {
    if (!status && !note) return;
    const tenant = await tx.tenant.findUnique({
      where: { id: row.tenantId },
      select: { fullName: true },
    });
    if (!tenant) return;
    const link = `/portal/laporan?t=${row.id}`;
    const statusText = status ? TICKET_STATUS_LABEL[status] : null;
    await this.notifications.notifyTenant(tx, row.tenantId, {
      title: statusText
        ? `Laporan ${row.number}: ${statusText}`
        : `Balasan untuk laporan ${row.number}`,
      body:
        status === 'RESOLVED'
          ? `"${row.title}" ditandai selesai. Beri nilai, atau pilih "Masih bermasalah" bila belum beres.`
          : (note ?? `"${row.title}" sekarang ${statusText}.`),
      link,
      ...(statusText
        ? {
            wa: {
              template: 'ticket_update' as const,
              params: {
                name: tenant.fullName,
                number: row.number,
                status: statusText,
                link: this.notifications.url(link),
              },
            },
          }
        : {}),
    });
  }

  private async attachmentUrlOf(photoIds: string[], fileId: string) {
    if (!photoIds.includes(fileId))
      throw new AppException(404, 'NOT_FOUND', 'Lampiran tidak ditemukan.');
    return this.files.downloadUrl(fileId);
  }

  private tabWhere(tab: TicketQueryDto['status']): Prisma.TicketWhereInput {
    if (tab === 'ALL') return {};
    if (tab === 'ACTIVE') return { status: { in: ACTIVE_STATUSES } };
    return { status: tab };
  }

  private searchWhere(q: string): Prisma.TicketWhereInput {
    return {
      OR: [
        { number: { contains: q, mode: 'insensitive' } },
        { title: { contains: q, mode: 'insensitive' } },
        { room: { number: { contains: q } } },
        { tenant: { fullName: { contains: q, mode: 'insensitive' } } },
      ],
    };
  }

  private presentListItem(user: AuthUser, r: ListRow, now = new Date()) {
    return {
      id: r.id,
      number: r.number,
      title: r.title,
      category: r.category,
      categoryLabel: TICKET_CATEGORY_LABEL[r.category],
      priority: r.priority,
      priorityLabel: TICKET_PRIORITY_LABEL[r.priority],
      status: r.status,
      statusLabel: TICKET_STATUS_LABEL[r.status],
      slaDueAt: r.slaDueAt,
      slaBreached: isSlaBreached(r, now),
      slaEscalatedAt: r.slaEscalatedAt,
      rating: r.rating,
      resolvedAt: r.resolvedAt,
      closedAt: r.closedAt,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      attachmentCount: r.photoIds.length,
      property: r.property,
      room: {
        id: r.room.id,
        number: r.room.number,
        status: r.room.status,
      },
      tenant: r.tenant,
      assignee: r.assignee,
      canHandle: can(user, 'ticket.handle', r.propertyId),
      canAssign: can(user, 'ticket.assign', r.propertyId),
    };
  }

  private async presentDetail(db: Db, user: AuthUser, r: DetailRow) {
    const item = this.presentListItem(user, r);
    const handle = item.canHandle;
    const [attachments, assignees, occupied] = await Promise.all([
      this.attachmentsOf(db, r.photoIds),
      item.canAssign && r.status !== 'CLOSED'
        ? this.assignees(db, r.propertyId)
        : Promise.resolve([]),
      db.contract.count({ where: { roomId: r.roomId, status: 'RUNNING' } }),
    ]);
    const canMaintenance =
      handle &&
      isActive(r.status) &&
      can(user, 'room.status', r.propertyId) &&
      manualTargets(r.room.status, occupied > 0).includes('MAINTENANCE');
    return {
      ...item,
      detail: r.detail,
      visitWindow: r.visitWindow,
      allowEnter: r.allowEnter,
      room: { ...item.room, statusLabel: ROOM_STATUS_LABEL[r.room.status] },
      attachments,
      updates: r.updates.map((u) => this.presentUpdate(u)),
      statusTargets:
        handle && r.status !== 'CLOSED' ? staffTargets(r.status) : [],
      assignees,
      canMaintenance,
      slaHours: SLA_HOURS[r.priority],
    };
  }

  private presentForTenant(r: DetailRow) {
    return {
      id: r.id,
      number: r.number,
      title: r.title,
      detail: r.detail,
      category: r.category,
      categoryLabel: TICKET_CATEGORY_LABEL[r.category],
      priority: r.priority,
      priorityLabel: TICKET_PRIORITY_LABEL[r.priority],
      status: r.status,
      statusLabel: TICKET_STATUS_LABEL[r.status],
      visitWindow: r.visitWindow,
      allowEnter: r.allowEnter,
      slaDueAt: r.slaDueAt,
      rating: r.rating,
      resolvedAt: r.resolvedAt,
      closedAt: r.closedAt,
      createdAt: r.createdAt,
      room: r.room.number,
      property: r.property.name,
      assignee: r.assignee?.name ?? null,
      attachmentIds: r.photoIds,
      updates: r.updates.map((u) => this.presentUpdate(u)),
      canRate: r.status === 'RESOLVED',
      canReopen: r.status === 'RESOLVED',
    };
  }

  private presentUpdate(u: UpdateRow) {
    return {
      id: u.id,
      at: u.at,
      by: u.byName,
      kind: u.byTenantId ? 'TENANT' : u.byUserId ? 'STAFF' : 'SYSTEM',
      text: u.text,
      statusChange: u.statusChange,
    } as const;
  }

  private async attachmentsOf(db: Db, ids: string[]) {
    if (!ids.length) return [];
    const files = await db.file.findMany({
      where: { id: { in: ids } },
      select: { id: true, originalName: true, contentType: true, size: true },
    });
    return ids.flatMap((id) => files.filter((f) => f.id === id));
  }

  private notFound() {
    return new AppException(404, 'NOT_FOUND', 'Laporan tidak ditemukan.');
  }
}

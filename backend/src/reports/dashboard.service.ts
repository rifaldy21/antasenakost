import { Injectable } from '@nestjs/common';
import { APPROVAL_TYPE_LABEL } from '../approvals/approvals.service';
import {
  can,
  propertiesWith,
  scopeWhere,
  type AuthUser,
} from '../auth/auth-user';
import { canView } from '../auth/view-access';
import { ACTIVE_STATUSES as ACTIVE_TICKETS } from '../tickets/ticket-rules';
import { visibleTicketsWhere } from '../tickets/ticket-access';
import { jakartaDate } from '../common/time/jakarta';
import { InspectionsService } from '../inspections/inspections.service';
import { PaymentApprovalService } from '../billing/payment-approval.service';
import { PrismaService } from '../prisma/prisma.service';
import { lastMonths, monthShort } from './report-rules';
import { ReportsService } from './reports.service';

const OPEN_BOOKINGS = [
  'PENDING_APPROVAL',
  'HOLD',
  'AWAITING_SIGNATURE',
] as const;

/** Dashboard Owner/Super Admin (S6-02), agenda staff (S6-03), dan badge menu (S6-01). */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reports: ReportsService,
    private readonly inspections: InspectionsService,
    private readonly approval: PaymentApprovalService,
  ) {}

  /**
   * KPI mengikuti filter properti. Angka tunggakan & okupansi sama dengan laporan (fungsi yang sama);
   * pendapatan & target hanya untuk pemilik izin `report.revenue`.
   */
  async dashboard(user: AuthUser, property?: string) {
    const today = jakartaDate();
    // Bagian yang areanya tidak boleh dilihat (mis. teknisi keluhan saja) dikirim null.
    const seeRooms = canView(user, 'rooms');
    const seeBilling = canView(user, 'billing');
    const [occupancy, aging, approvals, props] = await Promise.all([
      seeRooms
        ? this.reports.occupancy(user, { property, from: today.slice(0, 7) })
        : null,
      seeBilling ? this.reports.aging(user, { property }) : null,
      can(user, 'approve') ? this.pendingApprovals(user, property) : null,
      this.reports.properties(user, property),
    ]);

    let revenue: {
      months: { month: string; label: string; total: number }[];
      thisMonth: number;
      target: number | null;
      targetPct: number | null;
    } | null = null;
    if (can(user, 'report.revenue')) {
      const r = await this.reports.revenue(user, {
        property,
        ...lastMonths(today, 6),
      });
      const settings = await this.prisma.propertySetting.findMany({
        where: { propertyId: { in: r.properties.map((p) => p.id) } },
        select: { monthlyTarget: true },
      });
      const targets = settings.filter((s) => s.monthlyTarget !== null);
      const target = targets.length
        ? targets.reduce((s, t) => s + t.monthlyTarget!, 0)
        : null;
      const thisMonth = r.months.at(-1)!.total;
      revenue = {
        months: r.months.map((m) => ({
          month: m.month,
          label: monthShort(m.month),
          total: m.total,
        })),
        thisMonth,
        target,
        targetPct: target ? Math.round((thisMonth / target) * 1000) / 10 : null,
      };
    }

    return {
      date: today,
      properties: props,
      occupancy: occupancy?.total ?? null,
      occupancyByProperty: occupancy?.byProperty ?? [],
      arrears: aging
        ? {
            ...aging.total,
            items: aging.items.filter((i) => i.daysLate > 0).slice(0, 10),
          }
        : null,
      approvals,
      pendingPayments: await this.pendingPaymentCount(user, property),
      revenue,
    };
  }

  /** S6-03: tugas hari ini dari jadwal check-in/out, bukti bayar, booking, dan kamar perlu perhatian. */
  async agenda(user: AuthUser, property?: string) {
    const schedule = canView(user, 'inspections')
      ? await this.inspections.today(user, property, 0)
      : { date: jakartaDate(), checkins: [], checkouts: [] };
    const props = await this.reports.properties(user, property);
    const ids = props.map((p) => p.id);
    // Pembayaran yang menunggu keputusan pengguna ini (sesuai tingkat persetujuannya).
    const awaiting = (await this.approval.awaiting(user)).map((p) => p.id);
    const bookIn = this.allowedIn(user, 'booking.create', ids);
    const seeRooms = canView(user, 'rooms');
    const seeBilling = canView(user, 'billing');
    const [payments, rooms, bookings, live, aging] = await Promise.all([
      awaiting.length
        ? this.prisma.payment.findMany({
            where: {
              id: { in: awaiting },
              invoice: { contract: { room: { propertyId: { in: ids } } } },
            },
            orderBy: { createdAt: 'asc' },
            take: 20,
            select: {
              id: true,
              amount: true,
              method: true,
              createdAt: true,
              invoice: {
                select: {
                  id: true,
                  number: true,
                  contract: {
                    select: {
                      tenant: { select: { fullName: true } },
                      room: { select: { number: true } },
                    },
                  },
                },
              },
            },
          })
        : [],
      this.prisma.room.findMany({
        where: {
          propertyId: { in: seeRooms ? ids : [] },
          status: { in: ['CLEANING', 'MAINTENANCE'] },
        },
        select: {
          id: true,
          number: true,
          floor: true,
          status: true,
          updatedAt: true,
          property: { select: { id: true, code: true, name: true } },
        },
        orderBy: [{ status: 'asc' }, { number: 'asc' }],
      }),
      bookIn.length
        ? this.prisma.contract.findMany({
            where: {
              status: { in: [...OPEN_BOOKINGS] },
              room: { propertyId: { in: bookIn } },
            },
            select: {
              id: true,
              number: true,
              status: true,
              holdUntil: true,
              tenant: { select: { fullName: true } },
              room: { select: { number: true } },
            },
            orderBy: [{ holdUntil: 'asc' }, { createdAt: 'asc' }],
            take: 20,
          })
        : [],
      this.reports.liveCounts(seeRooms ? ids : []),
      seeBilling ? this.reports.aging(user, { property }) : null,
    ]);
    const available = [...live.values()].reduce((s, c) => s + c.available, 0);
    const checkins = [...schedule.checkins, ...schedule.checkouts].filter(
      (s) => s.when !== 'upcoming',
    );
    return {
      date: schedule.date,
      properties: props,
      inspections: checkins,
      payments: payments.map((p) => ({
        id: p.id,
        amount: p.amount,
        method: p.method,
        createdAt: p.createdAt,
        invoice: { id: p.invoice.id, number: p.invoice.number },
        tenant: p.invoice.contract.tenant.fullName,
        room: p.invoice.contract.room.number,
      })),
      bookings: bookings.map((b) => ({
        id: b.id,
        number: b.number,
        status: b.status,
        holdUntil: b.holdUntil,
        tenant: b.tenant.fullName,
        room: b.room.number,
      })),
      rooms,
      counts: {
        inspections: checkins.length,
        payments: payments.length,
        bookings: bookings.length,
        attention: rooms.length,
        available,
        overdue: aging?.total.overdueCount ?? 0,
      },
    };
  }

  /** Angka badge menu & topbar (menggantikan angka tetap di roles.ts). */
  async badges(user: AuthUser) {
    const today = jakartaDate();
    const approveIn = propertiesWith(user, 'approve');
    const [approvals, bookings, payments, schedule, notifications, tickets] =
      await Promise.all([
        approveIn !== null && !approveIn.length
          ? 0
          : this.prisma.approvalRequest.count({
              where: {
                ...scopeWhere(user, undefined, 'approve'),
                status: 'PENDING',
              },
            }),
        this.prisma.contract.count({
          where: {
            status: { in: [...OPEN_BOOKINGS] },
            room: scopeWhere(user, undefined, 'booking.create'),
          },
        }),
        this.approval.awaiting(user).then((rows) => rows.length),
        can(user, 'checkin')
          ? this.inspections.today(user, undefined, 0)
          : null,
        this.prisma.notification.count({
          where: { userId: user.id, readAt: null, channel: 'IN_APP' },
        }),
        // S8-02: laporan Baru yang belum ditangani di properti tempat pengguna menangani keluhan.
        can(user, 'ticket.handle')
          ? this.prisma.ticket.count({
              where: {
                ...visibleTicketsWhere(user),
                ...scopeWhere(user, undefined, 'ticket.handle'),
                status: {
                  in: can(user, 'ticket.assign') ? ['NEW'] : ACTIVE_TICKETS,
                },
              },
            })
          : 0,
      ]);
    return {
      date: today,
      approvals,
      bookings: can(user, 'booking.create') ? bookings : 0,
      payments,
      inspections: schedule
        ? schedule.counts.checkinToday + schedule.counts.checkoutToday
        : 0,
      notifications,
      tickets,
    };
  }

  private async pendingApprovals(user: AuthUser, property?: string) {
    const where = {
      ...scopeWhere(user, property, 'approve'),
      status: 'PENDING' as const,
    };
    const [count, items] = await Promise.all([
      this.prisma.approvalRequest.count({ where }),
      this.prisma.approvalRequest.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        take: 5,
        select: {
          id: true,
          number: true,
          type: true,
          subjectLabel: true,
          amount: true,
          createdAt: true,
        },
      }),
    ]);
    return {
      count,
      items: items.map((a) => ({
        ...a,
        typeLabel: APPROVAL_TYPE_LABEL[a.type],
      })),
    };
  }

  private async pendingPaymentCount(user: AuthUser, property?: string) {
    if (!can(user, 'payment.verify')) return null;
    return this.prisma.payment.count({
      where: {
        status: 'PENDING',
        invoice: {
          contract: { room: scopeWhere(user, property, 'payment.verify') },
        },
      },
    });
  }

  private allowedIn(
    user: AuthUser,
    perm: Parameters<typeof can>[1],
    ids: string[],
  ) {
    return ids.filter((id) => can(user, perm, id));
  }
}

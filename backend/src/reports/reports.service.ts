import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma, type RoomStatus } from '@prisma/client';
import {
  can,
  propertiesWith,
  propertyScope,
  type AuthUser,
} from '../auth/auth-user';
import type { Permission } from '../auth/permissions';
import { INVOICE_STATUS_LABEL } from '../billing/billing-rules';
import { AppException } from '../common/http/http-exception.filter';
import { JAKARTA_TZ, jakartaDate } from '../common/time/jakarta';
import { PrismaService } from '../prisma/prisma.service';
import {
  addCounts,
  addRevenue,
  AGING_BUCKETS,
  AGING_LABEL,
  agingBucket,
  daysPastDue,
  emptyCounts,
  emptyRevenue,
  lastMonths,
  LINE_COMPONENT,
  monthBounds,
  monthLabel,
  monthRange,
  occupancyPct,
  type RevenueRow,
  type StatusCounts,
} from './report-rules';
import type { PeriodQueryDto } from './reports.dto';

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
type PropertyRef = { id: string; code: string; name: string };

/**
 * Laporan (S6-04): pendapatan per komponen, okupansi (historis dari snapshot harian), dan aging tunggakan.
 * Semua agregasi dikerjakan di database; dashboard (S6-02) memakai fungsi yang sama.
 */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Properti yang dicakup: izin (opsional) ∩ filter ?property=. */
  async properties(
    user: AuthUser,
    requested?: string,
    perm?: Permission,
  ): Promise<PropertyRef[]> {
    const allowed = perm ? propertiesWith(user, perm) : propertyScope(user);
    const ids = requested
      ? allowed === null || allowed.includes(requested)
        ? [requested]
        : []
      : allowed;
    return this.prisma.property.findMany({
      where: { isActive: true, ...(ids === null ? {} : { id: { in: ids } }) },
      select: { id: true, code: true, name: true },
      orderBy: { code: 'asc' },
    });
  }

  period(q: Pick<PeriodQueryDto, 'from' | 'to'>, months = 6) {
    const today = jakartaDate();
    const to =
      q.to ??
      (q.from && q.from > today.slice(0, 7) ? q.from : today.slice(0, 7));
    const from = q.from ?? lastMonths(to + '-01', months).from;
    if (from > to)
      throw new AppException(
        422,
        'PERIOD_INVALID',
        'Bulan awal harus sebelum atau sama dengan bulan akhir.',
      );
    if (monthRange(from, to).length > 24)
      throw new AppException(
        422,
        'PERIOD_INVALID',
        'Periode laporan maksimal 24 bulan.',
      );
    return { from, to };
  }

  // ─── Pendapatan ───

  /**
   * Pendapatan diakui saat invoice lunas (`paid_at`, WIB), per komponen baris invoice; deposit tidak
   * dihitung. Booking fee diakui saat dibayar; biaya kerusakan yang dipotong dari deposit saat
   * check-out diakui di tanggal penyelesaian (bila kurang, sudah masuk invoice kekurangan).
   */
  async revenue(user: AuthUser, q: PeriodQueryDto) {
    if (!can(user, 'report.revenue'))
      throw new AppException(
        403,
        'FORBIDDEN',
        'Laporan pendapatan hanya untuk Owner dan Super Admin.',
      );
    const { from, to } = this.period(q);
    const props = await this.properties(user, q.property, 'report.revenue');
    const ids = props.map((p) => p.id);
    const { start, end } = monthBounds(from, to);
    const months = new Map(
      monthRange(from, to).map((m) => [m, emptyRevenue()]),
    );
    const byProperty = new Map(ids.map((id) => [id, emptyRevenue()]));
    const add = (
      month: string,
      propertyId: string,
      component: Parameters<typeof addRevenue>[1],
      amount: number,
    ) => {
      const m = months.get(month);
      const p = byProperty.get(propertyId);
      if (m) addRevenue(m, component, amount);
      if (p) addRevenue(p, component, amount);
    };

    if (ids.length) {
      const month = (col: Prisma.Sql) =>
        Prisma.sql`to_char(${col} AT TIME ZONE ${JAKARTA_TZ}, 'YYYY-MM')`;
      const [lines, fees, damages] = await Promise.all([
        this.prisma.$queryRaw<
          { month: string; property_id: string; type: string; amount: bigint }[]
        >`
          SELECT ${month(Prisma.sql`i.paid_at`)} AS month, r.property_id, l.type, SUM(l.amount) AS amount
          FROM invoice_lines l
          JOIN invoices i ON i.id = l.invoice_id
          JOIN contracts c ON c.id = i.contract_id
          JOIN rooms r ON r.id = c.room_id
          WHERE i.status = 'PAID' AND i.paid_at >= ${start} AND i.paid_at < ${end}
            AND r.property_id = ANY(${ids}::uuid[])
          GROUP BY 1, 2, 3`,
        this.prisma.$queryRaw<
          { month: string; property_id: string; amount: bigint }[]
        >`
          SELECT ${month(Prisma.sql`c.booking_fee_paid_at`)} AS month, r.property_id, SUM(c.booking_fee) AS amount
          FROM contracts c
          JOIN rooms r ON r.id = c.room_id
          WHERE c.booking_fee > 0 AND c.booking_fee_paid_at >= ${start} AND c.booking_fee_paid_at < ${end}
            AND r.property_id = ANY(${ids}::uuid[])
          GROUP BY 1, 2`,
        this.prisma.$queryRaw<
          { month: string; property_id: string; amount: bigint }[]
        >`
          SELECT ${month(Prisma.sql`s.created_at`)} AS month, r.property_id, SUM(s.damage_total) AS amount
          FROM deposit_settlements s
          JOIN contracts c ON c.id = s.contract_id
          JOIN rooms r ON r.id = c.room_id
          WHERE s.shortfall_invoice_id IS NULL AND s.damage_total > 0
            AND s.created_at >= ${start} AND s.created_at < ${end}
            AND r.property_id = ANY(${ids}::uuid[])
          GROUP BY 1, 2`,
      ]);
      for (const l of lines)
        add(
          l.month,
          l.property_id,
          LINE_COMPONENT[l.type as keyof typeof LINE_COMPONENT],
          Number(l.amount),
        );
      for (const f of fees)
        add(f.month, f.property_id, 'bookingFee', Number(f.amount));
      for (const d of damages)
        add(d.month, d.property_id, 'other', Number(d.amount));
    }

    const total = emptyRevenue();
    for (const r of months.values())
      for (const k of Object.keys(total) as (keyof RevenueRow)[])
        total[k] += r[k];
    return {
      from,
      to,
      properties: props,
      months: [...months].map(([month, r]) => ({
        month,
        label: monthLabel(month),
        ...r,
      })),
      byProperty: props.map((p) => ({
        property: p,
        ...byProperty.get(p.id)!,
      })),
      total,
    };
  }

  // ─── Okupansi ───

  /** Jumlah kamar per status saat ini, per properti. */
  async liveCounts(ids: string[]) {
    const rows = await this.prisma.room.groupBy({
      by: ['propertyId', 'status'],
      where: { propertyId: { in: ids } },
      _count: { _all: true },
    });
    const out = new Map(ids.map((id) => [id, emptyCounts()]));
    for (const r of rows) {
      const c = out.get(r.propertyId)!;
      c[r.status.toLowerCase() as Lowercase<RoomStatus>] += r._count._all;
      c.total += r._count._all;
    }
    return out;
  }

  /**
   * Okupansi per bulan: posisi akhir bulan dari snapshot harian (snapshot terakhir di bulan itu);
   * bulan berjalan memakai kondisi saat ini. Bulan tanpa snapshot ditandai `source: null`.
   */
  async occupancy(user: AuthUser, q: PeriodQueryDto) {
    const { from, to } = this.period(q);
    const props = await this.properties(user, q.property);
    const ids = props.map((p) => p.id);
    const today = jakartaDate();
    const current = today.slice(0, 7);
    const live = await this.liveCounts(ids);
    const snaps = ids.length
      ? await this.prisma.$queryRaw<
          ({ month: string; property_id: string } & Record<
            keyof StatusCounts,
            number
          >)[]
        >`
          SELECT DISTINCT ON (to_char(date, 'YYYY-MM'), property_id)
            to_char(date, 'YYYY-MM') AS month, property_id, total, occupied, reserved, available, maintenance, cleaning
          FROM occupancy_snapshots
          WHERE date >= ${new Date(from + '-01')} AND date < ${monthBounds(from, to).end}
            AND property_id = ANY(${ids}::uuid[])
          ORDER BY to_char(date, 'YYYY-MM'), property_id, date DESC`
      : [];

    const months = monthRange(from, to).map((month) => {
      let counts = emptyCounts();
      let source: 'live' | 'snapshot' | null = null;
      if (month === current) {
        for (const c of live.values()) counts = addCounts(counts, c);
        source = 'live';
      } else if (month < current) {
        const rows = snaps.filter((s) => s.month === month);
        if (rows.length) source = 'snapshot';
        for (const s of rows) counts = addCounts(counts, s);
      }
      return {
        month,
        label: monthLabel(month),
        source,
        ...counts,
        pct: source ? occupancyPct(counts) : null,
      };
    });
    const byProperty = props.map((p) => {
      const c = live.get(p.id)!;
      return { property: p, ...c, pct: occupancyPct(c) };
    });
    const all = byProperty.reduce<StatusCounts>(
      (a, b) => addCounts(a, b),
      emptyCounts(),
    );
    return {
      from,
      to,
      date: today,
      properties: props,
      months,
      byProperty,
      total: { ...all, pct: occupancyPct(all) },
    };
  }

  /** S6-04.2: posisi kamar akhir hari, dijalankan 23.55 WIB. Aman diulang (upsert). */
  @Cron('55 23 * * *', { timeZone: JAKARTA_TZ, name: 'occupancy-snapshot' })
  async snapshotJob() {
    const n = await this.snapshot();
    this.logger.log(`Snapshot okupansi ${n} properti.`);
  }

  async snapshot(date = jakartaDate()) {
    const props = await this.prisma.property.findMany({
      where: { isActive: true },
      select: { id: true },
    });
    const live = await this.liveCounts(props.map((p) => p.id));
    for (const [propertyId, c] of live)
      await this.prisma.occupancySnapshot.upsert({
        where: { date_propertyId: { date: new Date(date), propertyId } },
        create: { date: new Date(date), propertyId, ...c },
        update: c,
      });
    return live.size;
  }

  // ─── Tunggakan ───

  /** Invoice terbuka (Unpaid, Overdue, Pending) per hari ini, dikelompokkan per umur tunggakan. */
  async aging(user: AuthUser, q: { property?: string }) {
    const props = await this.properties(user, q.property);
    const today = jakartaDate();
    const invoices = await this.prisma.invoice.findMany({
      where: {
        status: { in: ['UNPAID', 'OVERDUE', 'PENDING'] },
        contract: { room: { propertyId: { in: props.map((p) => p.id) } } },
      },
      select: {
        id: true,
        number: true,
        kind: true,
        dueDate: true,
        total: true,
        status: true,
        contract: {
          select: {
            id: true,
            tenant: { select: { id: true, fullName: true, phone: true } },
            room: {
              select: { id: true, number: true, propertyId: true },
            },
          },
        },
      },
      orderBy: [{ dueDate: 'asc' }, { number: 'asc' }],
    });
    const propOf = new Map(props.map((p) => [p.id, p]));
    const rows = invoices.map((i) => {
      const dueDate = dateOnly(i.dueDate);
      const daysLate = daysPastDue(dueDate, today);
      return {
        id: i.id,
        number: i.number,
        kind: i.kind,
        dueDate,
        total: i.total,
        status: i.status,
        statusLabel: INVOICE_STATUS_LABEL[i.status],
        daysLate,
        bucket: agingBucket(daysLate),
        contractId: i.contract.id,
        tenant: i.contract.tenant,
        room: { id: i.contract.room.id, number: i.contract.room.number },
        property: propOf.get(i.contract.room.propertyId)!,
      };
    });
    const buckets = AGING_BUCKETS.map((bucket) => {
      const list = rows.filter((r) => r.bucket === bucket);
      return {
        bucket,
        label: AGING_LABEL[bucket],
        count: list.length,
        amount: list.reduce((s, r) => s + r.total, 0),
      };
    });
    const overdue = rows.filter((r) => r.daysLate > 0);
    return {
      date: today,
      properties: props,
      items: rows.sort((a, b) => b.daysLate - a.daysLate),
      buckets,
      total: {
        count: rows.length,
        amount: rows.reduce((s, r) => s + r.total, 0),
        overdueCount: overdue.length,
        overdueAmount: overdue.reduce((s, r) => s + r.total, 0),
      },
    };
  }
}

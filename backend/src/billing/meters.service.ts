import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { can, propertyScope, type AuthUser } from '../auth/auth-user';
import { AppException } from '../common/http/http-exception.filter';
import { jakartaDate } from '../common/time/jakarta';
import { rp } from '../contracts/contract-pdf';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  cycles,
  issueDateOf,
  meterCharge,
  meterLines,
  OPEN_STATUSES,
  periodLabel,
  periodOf,
  shiftPeriod,
} from './billing-rules';
import type { MeterReadingDto } from './billing.dto';
import { InvoicesService } from './invoices.service';

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Pencatatan meter listrik & air (S4-02, T-03, Q-05). Satu catatan per kamar per periode invoice:
 * angka akhir periode ini menjadi angka awal periode berikutnya. Hanya kamar meter pascabayar yang
 * ditagih; kamar token prabayar dan "termasuk sewa" dilewati.
 */
@Injectable()
export class MetersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
    private readonly invoices: InvoicesService,
  ) {}

  /** Lembar input per properti & periode, dikelompokkan per lantai di layar. */
  async sheet(user: AuthUser, propertyId: string, period: string) {
    this.assertVisible(user, propertyId);
    const property = await this.prisma.property.findUnique({
      where: { id: propertyId },
      select: { id: true, code: true, name: true, setting: true },
    });
    if (!property)
      throw new AppException(404, 'NOT_FOUND', 'Properti tidak ditemukan.');
    const lead = property.setting?.invoiceLeadDays ?? 7;
    const rooms = await this.prisma.room.findMany({
      where: { propertyId },
      orderBy: [{ floor: 'asc' }, { number: 'asc' }],
      select: {
        id: true,
        number: true,
        floor: true,
        meterType: true,
        meterNo: true,
        status: true,
        contracts: {
          where: { status: { in: ['ACTIVE', 'RUNNING'] } },
          select: {
            id: true,
            startDate: true,
            months: true,
            dueDay: true,
            tenant: { select: { fullName: true } },
            invoices: {
              where: { period, kind: 'REGULAR' },
              select: { id: true, number: true, status: true },
            },
          },
        },
        meterReadings: {
          where: { period: { lte: shiftPeriod(period, 1) } },
          orderBy: { period: 'desc' },
          take: 3,
          select: {
            period: true,
            startKwh: true,
            endKwh: true,
            amount: true,
            waterAmount: true,
            photoId: true,
            createdAt: true,
          },
        },
      },
    });
    const later = await this.prisma.meterReading.findMany({
      where: { room: { propertyId }, period: { gt: period } },
      select: { roomId: true },
      distinct: ['roomId'],
    });
    const laterSet = new Set(later.map((r) => r.roomId));

    const rows = rooms.map((r) => {
      // Kontrak yang ditagih pada periode ini (siklus bulanan, bukan bulan pertama).
      let billing: { issueDate: string; dueDate: string } | null = null;
      let tenant: string | null = null;
      let invoice: { id: string; number: string; status: string } | null = null;
      for (const c of r.contracts) {
        const cycle = cycles({
          startDate: dateOnly(c.startDate),
          months: c.months,
          dueDay: c.dueDay,
        }).find((k) => k.period === period && k.index > 0);
        if (!cycle) continue;
        billing = {
          issueDate: issueDateOf(cycle.dueDate, lead),
          dueDate: cycle.dueDate,
        };
        tenant = c.tenant.fullName;
        invoice = c.invoices[0] ?? null;
      }
      const current = r.meterReadings.find((m) => m.period === period) ?? null;
      const prev = r.meterReadings.find((m) => m.period < period) ?? null;
      const billed = r.meterType === 'POSTPAID';
      return {
        room: {
          id: r.id,
          number: r.number,
          floor: r.floor,
          meterType: r.meterType,
          meterNo: r.meterNo,
          status: r.status,
        },
        tenant,
        billed,
        billing,
        prevEndKwh: prev?.endKwh ?? null,
        reading: current,
        invoice,
        locked:
          laterSet.has(r.id) ||
          (!!invoice && !OPEN_STATUSES.includes(invoice.status as never)),
        missing: billed && !!billing && !current,
      };
    });
    const missing = rows.filter((r) => r.missing);
    return {
      property: { id: property.id, code: property.code, name: property.name },
      period,
      periodLabel: periodLabel(period),
      electricityTariff: property.setting?.electricityTariff ?? null,
      waterFlatFee: property.setting?.waterFlatFee ?? null,
      missingCount: missing.length,
      nextIssueDate: missing.map((r) => r.billing!.issueDate).sort()[0] ?? null,
      canRecord: can(user, 'payment.verify', propertyId),
      rows,
    };
  }

  async record(actor: AuthUser, dto: MeterReadingDto, ip?: string) {
    const room = await this.prisma.room.findUnique({
      where: { id: dto.roomId },
      select: {
        id: true,
        number: true,
        propertyId: true,
        meterType: true,
        property: { select: { setting: true } },
      },
    });
    if (!room)
      throw new AppException(404, 'NOT_FOUND', 'Kamar tidak ditemukan.');
    this.assertVisible(actor, room.propertyId);
    if (!can(actor, 'payment.verify', room.propertyId))
      throw new AppException(
        403,
        'FORBIDDEN',
        'Anda tidak memiliki izin untuk tindakan ini di properti tersebut.',
      );
    if (room.meterType !== 'POSTPAID')
      throw new AppException(
        422,
        'METER_NOT_BILLED',
        room.meterType === 'TOKEN'
          ? 'Kamar ini memakai token prabayar; listrik tidak ditagih.'
          : 'Listrik kamar ini sudah termasuk sewa.',
      );
    const tariff = room.property.setting?.electricityTariff;
    if (!tariff)
      throw new AppException(
        422,
        'TARIFF_NOT_SET',
        'Tarif listrik per kWh belum diatur di pengaturan properti.',
      );
    const current = periodOf(jakartaDate());
    if (
      dto.period < shiftPeriod(current, -1) ||
      dto.period > shiftPeriod(current, 1)
    )
      throw new AppException(
        422,
        'PERIOD_OUT_OF_RANGE',
        'Meter hanya bisa dicatat untuk periode bulan lalu, bulan ini, atau bulan depan.',
      );
    if (dto.photoId)
      await this.files.assertAttachable([dto.photoId], 'meter_photo');
    const water = room.property.setting?.waterFlatFee ?? 0;

    return this.prisma.$transaction(async (tx) => {
      // Kunci kamar: dua staff mencatat kamar yang sama tidak saling menimpa angka awal.
      await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${room.id}::uuid FOR UPDATE`;
      const later = await tx.meterReading.findFirst({
        where: { roomId: room.id, period: { gt: dto.period } },
        select: { period: true },
      });
      if (later)
        throw new AppException(
          409,
          'METER_LOCKED',
          `Periode ${periodLabel(later.period)} sudah dicatat; catatan sebelumnya tidak bisa diubah.`,
        );
      const prev = await tx.meterReading.findFirst({
        where: { roomId: room.id, period: { lt: dto.period } },
        orderBy: { period: 'desc' },
      });
      const startKwh = prev?.endKwh ?? dto.startKwh;
      if (startKwh === undefined)
        throw new AppException(
          422,
          'START_REQUIRED',
          'Isi angka awal meter untuk pencatatan pertama kamar ini.',
        );
      const charge = meterCharge(startKwh, dto.endKwh, tariff);
      if (!charge)
        throw new AppException(
          422,
          'METER_BACKWARDS',
          `Angka meter tidak boleh lebih kecil dari angka sebelumnya (${startKwh} kWh).`,
          { startKwh },
        );
      const invoice = await tx.invoice.findFirst({
        where: {
          period: dto.period,
          kind: 'REGULAR',
          contract: { roomId: room.id },
          status: { not: 'CANCELLED' },
        },
        select: { id: true, number: true, status: true },
      });
      if (invoice && !OPEN_STATUSES.includes(invoice.status))
        throw new AppException(
          409,
          'INVOICE_LOCKED',
          `Invoice ${invoice.number} sudah ${invoice.status === 'PAID' ? 'lunas' : 'menunggu verifikasi'}; angka meter tidak bisa diubah.`,
        );
      const before = await tx.meterReading.findUnique({
        where: { roomId_period: { roomId: room.id, period: dto.period } },
      });
      const data = {
        startKwh,
        endKwh: dto.endKwh,
        tariff,
        amount: charge.electricity,
        waterAmount: water,
        photoId: dto.photoId ?? before?.photoId ?? null,
        recordedById: actor.id,
      };
      const reading = await tx.meterReading.upsert({
        where: { roomId_period: { roomId: room.id, period: dto.period } },
        create: { roomId: room.id, period: dto.period, ...data },
        update: data,
      });
      // Invoice periode ini sudah terbit dan belum dibayar: perbarui baris listrik & air.
      if (invoice) {
        await tx.invoiceLine.deleteMany({
          where: {
            invoiceId: invoice.id,
            type: { in: ['ELECTRICITY', 'WATER'] },
          },
        });
        const lines = meterLines(reading);
        if (lines.length)
          await tx.invoiceLine.createMany({
            data: lines.map((l) => ({ ...l, invoiceId: invoice.id })),
          });
        await this.invoices.recalcTotal(tx, invoice.id);
      }
      await this.audit.record(
        {
          actor,
          action: before ? 'Ubah catatan meter' : 'Catat meter',
          entity: 'MeterReading',
          entityId: reading.id,
          summary: `Kamar ${room.number} · ${periodLabel(dto.period)} · ${startKwh}→${dto.endKwh} kWh · ${rp(charge.electricity)}${invoice ? ` · ${invoice.number} diperbarui` : ''}`,
          before: before
            ? { endKwh: before.endKwh, amount: before.amount }
            : undefined,
          after: { endKwh: dto.endKwh, amount: charge.electricity },
          propertyId: room.propertyId,
          ip,
        },
        tx,
      );
      return {
        ...reading,
        usage: charge.usage,
        invoice: invoice ? { id: invoice.id, number: invoice.number } : null,
      };
    });
  }

  private assertVisible(user: AuthUser, propertyId: string) {
    const scope = propertyScope(user);
    if (scope && !scope.includes(propertyId))
      throw new AppException(404, 'NOT_FOUND', 'Properti tidak ditemukan.');
  }
}

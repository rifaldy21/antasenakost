import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { ContractStatus, Prisma, RoomStatus } from '@prisma/client';
import { ApprovalsService } from '../approvals/approvals.service';
import { AuditService } from '../audit/audit.service';
import { can, type AuthUser } from '../auth/auth-user';
import { AppException } from '../common/http/http-exception.filter';
import { jakartaDate, JAKARTA_TZ } from '../common/time/jakarta';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import { PropertiesService } from '../properties/properties.service';
import {
  manualTargets,
  ROOM_STATUS_LABEL,
  roomDeleteBlockers,
} from './room-rules';
import type {
  AssignRoomTypeDto,
  ChangeStatusDto,
  CreateRoomTypeDto,
  CreateRoomsDto,
  DeleteRoomsDto,
  PriceChangeDto,
  UpdateRoomDto,
  UpdateRoomTypeDto,
} from './rooms.dto';

type Tx = Prisma.TransactionClient;
const SYSTEM = { id: null, label: 'Sistem' } as const;

/** Kontrak yang "menempati" kamar: penghuni (RUNNING) atau booking yang sedang berjalan. */
const OCCUPYING: ContractStatus[] = [
  'HOLD',
  'AWAITING_SIGNATURE',
  'ACTIVE',
  'RUNNING',
];

const ROOM_SELECT = {
  id: true,
  propertyId: true,
  number: true,
  floor: true,
  area: true,
  monthlyPrice: true,
  dailyPrice: true,
  facilities: true,
  meterType: true,
  meterNo: true,
  status: true,
  photoIds: true,
  roomType: { select: { id: true, name: true } },
  contracts: {
    where: { status: { in: OCCUPYING } },
    orderBy: { startDate: 'asc' },
    take: 1,
    select: {
      id: true,
      number: true,
      status: true,
      startDate: true,
      endDate: true,
      tenant: { select: { id: true, fullName: true } },
    },
  },
  priceChanges: {
    where: {
      appliedAt: null,
      OR: [
        { approvalId: null },
        { approval: { status: { in: ['PENDING', 'APPROVED'] } } },
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: {
      id: true,
      newMonthly: true,
      newDaily: true,
      effectiveDate: true,
      approval: { select: { number: true, status: true } },
    },
  },
} satisfies Prisma.RoomSelect;

type RoomRow = Prisma.RoomGetPayload<{ select: typeof ROOM_SELECT }>;

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

@Injectable()
export class RoomsService implements OnModuleInit {
  private readonly logger = new Logger(RoomsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalsService,
    private readonly files: FilesService,
    private readonly properties: PropertiesService,
  ) {}

  onModuleInit() {
    // S2-08: perubahan harga yang butuh approval dijalankan saat disetujui.
    this.approvals.register('PRICE_CHANGE', {
      onApproved: async (req, tx) => {
        const p = req.payload as {
          roomTypeId?: string;
          newMonthly?: number;
          newDaily?: number;
        };
        if (p.roomTypeId && p.newMonthly)
          await tx.roomType.update({
            where: { id: p.roomTypeId },
            data: {
              defaultMonthly: p.newMonthly,
              ...(p.newDaily ? { defaultDaily: p.newDaily } : {}),
            },
          });
        await this.applyDue(tx, req.id);
      },
    });
  }

  // ─── Tipe kamar (S2-04) ───

  roomTypes(user: AuthUser, propertyId: string) {
    this.properties.assertInScope(user, propertyId);
    return this.prisma.roomType.findMany({
      where: { propertyId },
      orderBy: { defaultMonthly: 'asc' },
      include: { _count: { select: { rooms: true } } },
    });
  }

  async createRoomType(actor: AuthUser, dto: CreateRoomTypeDto, ip?: string) {
    this.properties.assertInScope(actor, dto.propertyId);
    PropertiesService.assertCan(actor, 'property.manage', dto.propertyId);
    const property = await this.prisma.property.findUnique({
      where: { id: dto.propertyId },
      select: { id: true },
    });
    if (!property)
      throw new AppException(404, 'NOT_FOUND', 'Properti tidak ditemukan.');
    await this.assertTypeNameFree(dto.propertyId, dto.name);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.roomType.create({ data: dto });
      await this.audit.record(
        {
          actor,
          action: 'Tambah tipe kamar',
          entity: 'RoomType',
          entityId: row.id,
          summary: `${row.name} · ${row.defaultArea} m² · Rp ${row.defaultMonthly.toLocaleString('id-ID')}`,
          after: row,
          propertyId: row.propertyId,
          ip,
        },
        tx,
      );
      return row;
    });
  }

  async updateRoomType(
    actor: AuthUser,
    id: string,
    dto: UpdateRoomTypeDto,
    ip?: string,
  ) {
    const before = await this.prisma.roomType.findUnique({ where: { id } });
    if (!before)
      throw new AppException(404, 'NOT_FOUND', 'Tipe kamar tidak ditemukan.');
    PropertiesService.assertCan(actor, 'property.manage', before.propertyId);
    const { applyToRooms, ...data } = dto;
    if (applyToRooms)
      PropertiesService.assertCan(actor, 'room.price', before.propertyId);
    if (data.name && data.name.toLowerCase() !== before.name.toLowerCase())
      await this.assertTypeNameFree(before.propertyId, data.name, id);
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.roomType.update({ where: { id }, data });
      await this.audit.record(
        {
          actor,
          action: 'Ubah tipe kamar',
          entity: 'RoomType',
          entityId: id,
          summary: after.name,
          before,
          after,
          propertyId: after.propertyId,
          ip,
        },
        tx,
      );
      const rooms = applyToRooms
        ? await this.applyTypePrice(tx, actor, after)
        : null;
      return { ...after, rooms };
    });
  }

  /**
   * Terapkan harga tipe ke kamar-kamarnya. Kamar yang belum pernah disewa langsung berubah
   * (tidak ada penghuni atau tagihan yang terdampak). Kamar yang pernah/sedang disewa mengikuti
   * aturan perubahan harga (BR-07): satu pengajuan ke Owner untuk semua kamar itu. Owner sendiri tidak
   * bisa mengubah tipe kamar (butuh property.manage), jadi tidak ada jalur langsung untuk kamar tersebut.
   * Kontrak berjalan tetap memakai harga di kontraknya (BR-06).
   */
  private async applyTypePrice(
    tx: Tx,
    actor: AuthUser,
    type: {
      id: string;
      name: string;
      propertyId: string;
      defaultMonthly: number;
      defaultDaily: number;
    },
  ) {
    const rooms = await tx.room.findMany({
      where: { roomTypeId: type.id },
      select: {
        id: true,
        number: true,
        monthlyPrice: true,
        dailyPrice: true,
        _count: { select: { contracts: true } },
        priceChanges: {
          where: {
            appliedAt: null,
            OR: [
              { approvalId: null },
              { approval: { status: { in: ['PENDING', 'APPROVED'] } } },
            ],
          },
          select: { id: true },
          take: 1,
        },
      },
      orderBy: { number: 'asc' },
    });
    const changed = rooms.filter(
      (r) =>
        r.monthlyPrice !== type.defaultMonthly ||
        r.dailyPrice !== type.defaultDaily,
    );
    // Kamar dengan perubahan harga yang belum berlaku tidak ditimpa.
    const skipped = changed.filter((r) => r.priceChanges.length);
    const todo = changed.filter((r) => !r.priceChanges.length);
    const direct = todo.filter((r) => r._count.contracts === 0);
    const viaApproval = todo.filter((r) => !direct.includes(r));
    const today = jakartaDate();
    const reason = `Harga tipe ${type.name}`;
    const changeRow = (
      r: (typeof todo)[number],
      approvalId: string | null,
    ) => ({
      roomId: r.id,
      oldMonthly: r.monthlyPrice,
      newMonthly: type.defaultMonthly,
      oldDaily: r.dailyPrice,
      newDaily: type.defaultDaily,
      effectiveDate: new Date(today),
      reason,
      createdById: actor.id,
      approvalId,
    });

    if (direct.length) {
      const ids: string[] = [];
      for (const r of direct)
        ids.push(
          (await tx.priceChange.create({ data: changeRow(r, null) })).id,
        );
      await this.applyDue(tx, undefined, ids);
    }

    let approval: { id: string; number: string } | null = null;
    if (viaApproval.length) {
      const property = await tx.property.findUniqueOrThrow({
        where: { id: type.propertyId },
        select: { name: true },
      });
      const numbers = viaApproval.map((r) => r.number).join(', ');
      approval = await this.approvals.create(
        actor,
        {
          type: 'PRICE_CHANGE',
          subjectType: 'RoomType',
          subjectId: type.id,
          subjectLabel: `Tipe ${type.name} · ${viaApproval.length} kamar · ${property.name}`,
          payload: {
            roomIds: viaApproval.map((r) => r.id),
            newMonthly: type.defaultMonthly,
            newDaily: type.defaultDaily,
            effectiveDate: today,
          },
          amount: type.defaultMonthly,
          reason: `Samakan harga kamar ${numbers} dengan harga tipe ${type.name}: Rp ${type.defaultMonthly.toLocaleString('id-ID')}/bulan, Rp ${type.defaultDaily.toLocaleString('id-ID')}/hari.`,
          propertyId: type.propertyId,
        },
        tx,
      );
      await tx.priceChange.createMany({
        data: viaApproval.map((r) => changeRow(r, approval!.id)),
      });
    }

    return {
      applied: direct.map((r) => r.number),
      pending: viaApproval.map((r) => r.number),
      skipped: skipped.map((r) => r.number),
      approval: approval ? { id: approval.id, number: approval.number } : null,
    };
  }

  private async assertTypeNameFree(
    propertyId: string,
    name: string,
    exceptId?: string,
  ) {
    const dup = await this.prisma.roomType.findFirst({
      where: {
        propertyId,
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { name: true },
    });
    if (dup)
      throw new AppException(
        409,
        'ROOM_TYPE_NAME_TAKEN',
        `Tipe ${dup.name} sudah ada di properti ini.`,
      );
  }

  /** Pindahkan kamar ke tipe ini; luas boleh disamakan. Harga tetap (BR-06: lewat perubahan harga). */
  async assignRoomType(
    actor: AuthUser,
    id: string,
    dto: AssignRoomTypeDto,
    ip?: string,
  ) {
    const type = await this.prisma.roomType.findUnique({ where: { id } });
    if (!type)
      throw new AppException(404, 'NOT_FOUND', 'Tipe kamar tidak ditemukan.');
    this.properties.assertInScope(actor, type.propertyId);
    PropertiesService.assertCan(actor, 'room.create', type.propertyId);
    const rooms = await this.prisma.room.findMany({
      where: { id: { in: dto.roomIds } },
      select: {
        id: true,
        number: true,
        propertyId: true,
        area: true,
        roomType: { select: { id: true, name: true } },
      },
      orderBy: { number: 'asc' },
    });
    const foreign = dto.roomIds.filter(
      (r) => !rooms.some((x) => x.id === r && x.propertyId === type.propertyId),
    );
    if (foreign.length)
      throw new AppException(
        422,
        'ROOM_NOT_IN_PROPERTY',
        'Ada kamar yang tidak ditemukan di properti tipe ini.',
        { roomIds: foreign },
      );
    const moved = rooms.filter((r) => r.roomType.id !== id);
    const resized = dto.applyArea
      ? rooms.filter((r) => r.area !== type.defaultArea)
      : [];

    await this.prisma.$transaction(async (tx) => {
      await tx.room.updateMany({
        where: { id: { in: rooms.map((r) => r.id) } },
        data: {
          roomTypeId: id,
          ...(dto.applyArea ? { area: type.defaultArea } : {}),
        },
      });
      if (moved.length || resized.length)
        await this.audit.record(
          {
            actor,
            action: 'Ubah tipe kamar',
            entity: 'RoomType',
            entityId: id,
            summary: `${moved.length} kamar → ${type.name}${moved.length ? `: ${moved.map((r) => r.number).join(', ')}` : ''}${resized.length ? ` · luas ${type.defaultArea} m² untuk ${resized.length} kamar` : ''}`,
            before: rooms.map((r) => ({
              room: r.number,
              type: r.roomType.name,
              area: r.area,
            })),
            after: {
              type: type.name,
              ...(dto.applyArea ? { area: type.defaultArea } : {}),
            },
            propertyId: type.propertyId,
            ip,
          },
          tx,
        );
    });
    return {
      moved: moved.length,
      resized: resized.length,
      roomTypes: await this.roomTypes(actor, type.propertyId),
    };
  }

  async deleteRoomType(actor: AuthUser, id: string, ip?: string) {
    const row = await this.prisma.roomType.findUnique({
      where: { id },
      include: { _count: { select: { rooms: true } } },
    });
    if (!row)
      throw new AppException(404, 'NOT_FOUND', 'Tipe kamar tidak ditemukan.');
    PropertiesService.assertCan(actor, 'property.manage', row.propertyId);
    if (row._count.rooms)
      throw new AppException(
        409,
        'ROOM_TYPE_IN_USE',
        `Tipe ${row.name} masih dipakai ${row._count.rooms} kamar.`,
      );
    await this.prisma.$transaction(async (tx) => {
      await tx.roomType.delete({ where: { id } });
      await this.audit.record(
        {
          actor,
          action: 'Hapus tipe kamar',
          entity: 'RoomType',
          entityId: id,
          summary: row.name,
          before: row,
          propertyId: row.propertyId,
          ip,
        },
        tx,
      );
    });
  }

  /**
   * Hapus permanen kamar yang belum pernah dipakai, satu atau banyak sekaligus (semua atau tidak sama sekali).
   * Ditolak bila ada kamar yang terisi/dipesan, punya kontrak, catatan meter, keluhan, atau pengajuan
   * yang menunggu persetujuan; pesan menyebut nomor kamar dan alasannya.
   */
  async deleteRooms(
    actor: AuthUser,
    propertyId: string,
    dto: DeleteRoomsDto,
    ip?: string,
  ) {
    PropertiesService.assertCan(actor, 'property.manage', propertyId);
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM rooms WHERE id = ANY(${dto.roomIds}::uuid[]) AND property_id = ${propertyId}::uuid FOR UPDATE`;
      if (locked.length !== dto.roomIds.length)
        throw new AppException(
          404,
          'NOT_FOUND',
          'Sebagian kamar tidak ditemukan di properti ini.',
        );
      const rooms = await tx.room.findMany({
        where: { id: { in: dto.roomIds } },
        orderBy: [{ floor: 'asc' }, { number: 'asc' }],
        include: {
          roomType: { select: { name: true } },
          property: { select: { name: true } },
          _count: {
            select: { contracts: true, meterReadings: true, tickets: true },
          },
        },
      });
      const pending = await tx.approvalRequest.findMany({
        where: { propertyId, status: 'PENDING', subjectType: 'Room' },
        select: { subjectId: true, payload: true },
      });
      // Pengajuan harga bisa mencakup beberapa kamar sekaligus (payload.roomIds).
      const payloadRooms = (payload: unknown): unknown[] => {
        const ids = (payload as { roomIds?: unknown } | null)?.roomIds;
        return Array.isArray(ids) ? ids : [];
      };
      const pendingFor = (id: string) =>
        pending.filter(
          (a) => a.subjectId === id || payloadRooms(a.payload).includes(id),
        ).length;
      const blocked = rooms
        .map((r) => ({
          number: r.number,
          reasons: roomDeleteBlockers({
            number: r.number,
            status: r.status,
            contracts: r._count.contracts,
            meterReadings: r._count.meterReadings,
            tickets: r._count.tickets,
            pendingApprovals: pendingFor(r.id),
          }),
        }))
        .filter((b) => b.reasons.length);
      if (blocked.length)
        throw new AppException(
          409,
          'ROOM_IN_USE',
          `${blocked.length} kamar tidak bisa dihapus karena sudah dipakai. Ubah statusnya menjadi Perbaikan bila tidak ingin disewakan.`,
          blocked.map((b) => `${b.number}: ${b.reasons.join(', ')}`),
        );

      await tx.room.deleteMany({ where: { id: { in: dto.roomIds } } });
      const numbers = rooms.map((r) => r.number);
      await this.audit.record(
        {
          actor,
          action: 'Hapus kamar',
          entity: 'Room',
          entityId: rooms[0].id,
          summary: `${numbers.length > 1 ? `${numbers.length} kamar (${numbers.join(', ')})` : `Kamar ${numbers[0]}`} · ${rooms[0].property.name}`,
          before: rooms.map((r) => ({
            id: r.id,
            number: r.number,
            floor: r.floor,
            roomType: r.roomType.name,
            area: r.area,
            monthlyPrice: r.monthlyPrice,
            dailyPrice: r.dailyPrice,
            status: r.status,
            facilities: r.facilities,
            photoIds: r.photoIds,
          })),
          propertyId,
          ip,
        },
        tx,
      );
      return { deleted: rooms.length, numbers };
    });
  }

  // ─── Denah & detail (S2-05) ───

  async listByProperty(user: AuthUser, propertyId: string) {
    this.properties.assertInScope(user, propertyId);
    const rows = await this.prisma.room.findMany({
      where: { propertyId },
      select: ROOM_SELECT,
      orderBy: [{ floor: 'asc' }, { number: 'asc' }],
    });
    return rows.map((r) => this.present(r));
  }

  async get(user: AuthUser, id: string) {
    const row = await this.prisma.room.findUnique({
      where: { id },
      select: {
        ...ROOM_SELECT,
        statusHistory: {
          orderBy: { at: 'desc' },
          take: 20,
          select: {
            id: true,
            from: true,
            to: true,
            reason: true,
            at: true,
            user: { select: { name: true } },
          },
        },
      },
    });
    if (!row)
      throw new AppException(404, 'NOT_FOUND', 'Kamar tidak ditemukan.');
    this.properties.assertInScope(user, row.propertyId);
    const { statusHistory, ...room } = row;
    const history = await this.prisma.priceChange.findMany({
      where: { roomId: id },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: {
        id: true,
        oldMonthly: true,
        newMonthly: true,
        oldDaily: true,
        newDaily: true,
        effectiveDate: true,
        appliedAt: true,
        reason: true,
        createdAt: true,
        createdBy: { select: { name: true } },
        approval: { select: { number: true, status: true } },
      },
    });
    return {
      ...this.present(room),
      statusHistory: statusHistory.map((h) => ({
        ...h,
        user: h.user?.name ?? 'Sistem',
      })),
      priceHistory: history.map((h) => ({
        ...h,
        effectiveDate: dateOnly(h.effectiveDate),
        status: priceStatus(h),
      })),
    };
  }

  // ─── Tambah kamar (S2-07) ───

  async create(actor: AuthUser, dto: CreateRoomsDto, ip?: string) {
    PropertiesService.assertCan(actor, 'room.create', dto.propertyId);
    const property = await this.prisma.property.findUnique({
      where: { id: dto.propertyId },
    });
    if (!property)
      throw new AppException(404, 'NOT_FOUND', 'Properti tidak ditemukan.');
    if (dto.floor > property.floors)
      throw new AppException(
        422,
        'FLOOR_OUT_OF_RANGE',
        `${property.name} hanya punya ${property.floors} lantai.`,
      );
    const type = await this.prisma.roomType.findUnique({
      where: { id: dto.roomTypeId },
    });
    if (type?.propertyId !== dto.propertyId)
      throw new AppException(
        422,
        'ROOM_TYPE_INVALID',
        'Tipe kamar tidak ada di properti ini.',
      );
    const dupes = await this.prisma.room.findMany({
      where: { propertyId: dto.propertyId, number: { in: dto.numbers } },
      select: { number: true },
    });
    if (dupes.length)
      throw new AppException(
        409,
        'ROOM_NUMBER_TAKEN',
        `Nomor ${dupes.map((d) => d.number).join(', ')} sudah ada di ${property.name}.`,
        { numbers: dupes.map((d) => d.number) },
      );
    await this.files.assertAttachable(dto.photoIds, 'room_photo');

    // FR-M3-08: harga khusus tanpa izin room.price → kamar memakai harga tipe, harga khusus diajukan ke Owner.
    const special =
      dto.monthlyPrice !== type.defaultMonthly ||
      dto.dailyPrice !== type.defaultDaily;
    const needApproval = special && !can(actor, 'room.price', dto.propertyId);
    const monthlyPrice = needApproval ? type.defaultMonthly : dto.monthlyPrice;
    const dailyPrice = needApproval ? type.defaultDaily : dto.dailyPrice;
    const { numbers, ...rest } = dto;

    return this.prisma.$transaction(async (tx) => {
      const rooms = await tx.room.createManyAndReturn({
        data: numbers.map((number) => ({
          ...rest,
          number,
          monthlyPrice,
          dailyPrice,
        })),
        select: { id: true, number: true },
      });
      const label = `${numbers.length > 1 ? `Kamar ${numbers[0]}–${numbers.at(-1)}` : `Kamar ${numbers[0]}`} · ${property.name}`;
      await this.audit.record(
        {
          actor,
          action: 'Tambah kamar',
          entity: 'Room',
          entityId: rooms[0].id,
          summary: `${label} · ${type.name} · ${ROOM_STATUS_LABEL[dto.status]}`,
          after: { ...rest, numbers, monthlyPrice, dailyPrice },
          propertyId: dto.propertyId,
          ip,
        },
        tx,
      );
      let approval: { id: string; number: string } | null = null;
      if (needApproval) {
        const today = jakartaDate();
        approval = await this.approvals.create(
          actor,
          {
            type: 'PRICE_CHANGE',
            subjectType: 'Room',
            subjectId: rooms[0].id,
            subjectLabel: label,
            payload: {
              roomIds: rooms.map((r) => r.id),
              newMonthly: dto.monthlyPrice,
              newDaily: dto.dailyPrice,
              effectiveDate: today,
            },
            reason: `Harga khusus kamar baru: Rp ${dto.monthlyPrice.toLocaleString('id-ID')}/bulan (harga tipe ${type.name} Rp ${type.defaultMonthly.toLocaleString('id-ID')}).`,
            propertyId: dto.propertyId,
          },
          tx,
        );
        await tx.priceChange.createMany({
          data: rooms.map((r) => ({
            roomId: r.id,
            oldMonthly: monthlyPrice,
            newMonthly: dto.monthlyPrice,
            oldDaily: dailyPrice,
            newDaily: dto.dailyPrice,
            effectiveDate: new Date(today),
            reason: 'Harga khusus saat tambah kamar',
            createdById: actor.id,
            approvalId: approval!.id,
          })),
        });
      }
      return {
        created: rooms,
        monthlyPrice,
        dailyPrice,
        priceApproval: approval?.number ?? null,
      };
    });
  }

  // ─── Pengaturan kamar: fasilitas, foto, data teknis ───

  async updateDetails(
    actor: AuthUser,
    id: string,
    dto: UpdateRoomDto,
    ip?: string,
  ) {
    const before = await this.prisma.room.findUnique({
      where: { id },
      select: {
        id: true,
        propertyId: true,
        number: true,
        roomTypeId: true,
        area: true,
        facilities: true,
        meterType: true,
        meterNo: true,
        photoIds: true,
      },
    });
    if (!before)
      throw new AppException(404, 'NOT_FOUND', 'Kamar tidak ditemukan.');
    this.properties.assertInScope(actor, before.propertyId);
    PropertiesService.assertCan(actor, 'room.create', before.propertyId);
    if (dto.roomTypeId && dto.roomTypeId !== before.roomTypeId) {
      const type = await this.prisma.roomType.findUnique({
        where: { id: dto.roomTypeId },
      });
      if (type?.propertyId !== before.propertyId)
        throw new AppException(
          422,
          'ROOM_TYPE_INVALID',
          'Tipe kamar tidak ada di properti ini.',
        );
    }
    if (dto.photoIds)
      await this.files.assertAttachable(
        dto.photoIds.filter((f) => !before.photoIds.includes(f)),
        'room_photo',
      );

    const data: Prisma.RoomUncheckedUpdateInput = { ...dto };
    if ((dto.meterType ?? before.meterType) === 'INCLUDED') data.meterNo = null;
    const { propertyId, number } = before;
    const old = {
      roomTypeId: before.roomTypeId,
      area: before.area,
      facilities: before.facilities,
      meterType: before.meterType,
      meterNo: before.meterNo,
      photoIds: before.photoIds,
    };
    const changed = (Object.keys(old) as (keyof typeof old)[]).filter(
      (k) =>
        data[k] !== undefined &&
        JSON.stringify(data[k]) !== JSON.stringify(old[k]),
    );
    const LABEL: Record<keyof typeof old, string> = {
      roomTypeId: 'tipe',
      area: 'luas',
      facilities: 'fasilitas',
      meterType: 'jenis meter',
      meterNo: 'no. meter',
      photoIds: 'foto',
    };

    return this.prisma.$transaction(async (tx) => {
      const row = await tx.room.update({
        where: { id },
        data,
        select: ROOM_SELECT,
      });
      if (changed.length)
        await this.audit.record(
          {
            actor,
            action: 'Ubah detail kamar',
            entity: 'Room',
            entityId: id,
            summary: `Kamar ${number}: ${changed.map((k) => LABEL[k]).join(', ')}`,
            before: Object.fromEntries(changed.map((k) => [k, old[k]])),
            after: Object.fromEntries(changed.map((k) => [k, data[k]])),
            propertyId,
            ip,
          },
          tx,
        );
      return this.present(row);
    });
  }

  // ─── Ubah status manual (S2-06) ───

  async changeStatus(
    actor: AuthUser,
    id: string,
    dto: ChangeStatusDto,
    ip?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const room = await this.lock(tx, id);
      PropertiesService.assertCan(actor, 'room.status', room.propertyId);
      const occupied = await this.hasRunningContract(tx, id);
      const allowed = manualTargets(room.status, occupied);
      if (!allowed.includes(dto.to)) {
        throw new AppException(
          422,
          'INVALID_TRANSITION',
          allowed.length
            ? `Status ${ROOM_STATUS_LABEL[room.status]} hanya bisa diubah manual ke ${allowed.map((s) => ROOM_STATUS_LABEL[s]).join(' atau ')}.`
            : `Status ${ROOM_STATUS_LABEL[room.status]} hanya berubah otomatis lewat booking, check-in, atau check-out.`,
          { from: room.status, to: dto.to, allowed },
        );
      }
      await this.applyStatus(tx, room, dto.to, dto.reason, actor, ip);
      return this.present(
        await tx.room.findUniqueOrThrow({ where: { id }, select: ROOM_SELECT }),
        occupied,
      );
    });
  }

  /**
   * Ubah status + riwayat + audit. Dipakai juga oleh proses otomatis (booking, check-in, check-out)
   * dengan actor `null` (Sistem). Pemanggil wajib sudah mengunci baris kamar.
   */
  async applyStatus(
    tx: Tx,
    room: {
      id: string;
      number: string;
      status: RoomStatus;
      propertyId: string;
    },
    to: RoomStatus,
    reason: string,
    actor: AuthUser | null,
    ip?: string,
  ) {
    await tx.room.update({ where: { id: room.id }, data: { status: to } });
    await tx.roomStatusHistory.create({
      data: {
        roomId: room.id,
        from: room.status,
        to,
        reason,
        userId: actor?.id ?? null,
      },
    });
    await this.audit.record(
      {
        actor: actor ?? SYSTEM,
        action: 'Ubah status kamar',
        entity: 'Room',
        entityId: room.id,
        summary: `Kamar ${room.number}: ${ROOM_STATUS_LABEL[room.status]} → ${ROOM_STATUS_LABEL[to]} — ${reason}`,
        before: { status: room.status },
        after: { status: to, reason },
        propertyId: room.propertyId,
        ip,
      },
      tx,
    );
  }

  // ─── Perubahan harga (S2-08) ───

  async requestPriceChange(
    actor: AuthUser,
    id: string,
    dto: PriceChangeDto,
    ip?: string,
  ) {
    const today = jakartaDate();
    if (dto.effectiveDate < today)
      throw new AppException(
        422,
        'EFFECTIVE_DATE_PAST',
        'Tanggal berlaku tidak boleh sebelum hari ini.',
      );
    return this.prisma.$transaction(async (tx) => {
      const room = await this.lock(tx, id);
      PropertiesService.assertCan(actor, 'room.price', room.propertyId);
      const newDaily = dto.newDaily ?? null;
      if (
        dto.newMonthly === room.monthlyPrice &&
        (newDaily === null || newDaily === room.dailyPrice)
      )
        throw new AppException(
          422,
          'PRICE_UNCHANGED',
          'Harga baru sama dengan harga sekarang.',
        );
      const pending = await tx.priceChange.findFirst({
        where: {
          roomId: id,
          appliedAt: null,
          OR: [
            { approvalId: null },
            { approval: { status: { in: ['PENDING', 'APPROVED'] } } },
          ],
        },
        include: { approval: { select: { number: true } } },
      });
      if (pending)
        throw new AppException(
          409,
          'PRICE_CHANGE_PENDING',
          `Kamar ${room.number} masih punya perubahan harga yang belum berlaku${pending.approval ? ` (${pending.approval.number})` : ''}.`,
        );

      const property = await tx.property.findUniqueOrThrow({
        where: { id: room.propertyId },
        select: { name: true },
      });
      // FR-M3-05 / BR-07: hanya Owner yang langsung menyimpan; peran lain mengajukan ke Owner.
      const direct = actor.role === 'OWNER';
      const approval = direct
        ? null
        : await this.approvals.create(
            actor,
            {
              type: 'PRICE_CHANGE',
              subjectType: 'Room',
              subjectId: room.id,
              subjectLabel: `Kamar ${room.number} · ${property.name}`,
              payload: {
                roomIds: [room.id],
                oldMonthly: room.monthlyPrice,
                newMonthly: dto.newMonthly,
                newDaily,
                effectiveDate: dto.effectiveDate,
              },
              amount: dto.newMonthly,
              reason: `Harga bulanan Rp ${room.monthlyPrice.toLocaleString('id-ID')} → Rp ${dto.newMonthly.toLocaleString('id-ID')}, berlaku ${dto.effectiveDate}. ${dto.reason}`,
              propertyId: room.propertyId,
            },
            tx,
          );
      const change = await tx.priceChange.create({
        data: {
          roomId: id,
          oldMonthly: room.monthlyPrice,
          newMonthly: dto.newMonthly,
          oldDaily: room.dailyPrice,
          newDaily,
          effectiveDate: new Date(dto.effectiveDate),
          reason: dto.reason,
          createdById: actor.id,
          approvalId: approval?.id ?? null,
        },
      });
      if (direct) {
        await this.audit.record(
          {
            actor,
            action: 'Ubah harga kamar',
            entity: 'Room',
            entityId: id,
            summary: `Kamar ${room.number}: Rp ${room.monthlyPrice.toLocaleString('id-ID')} → Rp ${dto.newMonthly.toLocaleString('id-ID')}, berlaku ${dto.effectiveDate}`,
            before: {
              monthlyPrice: room.monthlyPrice,
              dailyPrice: room.dailyPrice,
            },
            after: {
              monthlyPrice: dto.newMonthly,
              dailyPrice: newDaily ?? room.dailyPrice,
              effectiveDate: dto.effectiveDate,
            },
            propertyId: room.propertyId,
            ip,
          },
          tx,
        );
        if (dto.effectiveDate <= today)
          await this.applyDue(tx, undefined, [change.id]);
      }
      const applied = await tx.priceChange.findUniqueOrThrow({
        where: { id: change.id },
      });
      return {
        id: change.id,
        status: approval
          ? 'PENDING_APPROVAL'
          : applied.appliedAt
            ? 'APPLIED'
            : 'SCHEDULED',
        approval: approval
          ? { id: approval.id, number: approval.number }
          : null,
      };
    });
  }

  /** Job harian 00.05 WIB: terapkan perubahan harga yang tanggal berlakunya sudah tiba. */
  @Cron('5 0 * * *', { timeZone: JAKARTA_TZ, name: 'apply-price-changes' })
  async applyDueJob() {
    const n = await this.prisma.$transaction((tx) => this.applyDue(tx));
    if (n) this.logger.log(`${n} perubahan harga diterapkan.`);
  }

  /**
   * Terapkan perubahan harga yang sudah jatuh tempo dan (bila perlu) sudah disetujui.
   * Kontrak berjalan tidak tersentuh: harga sewa dikunci di kontrak saat dibuat (BR-06).
   */
  async applyDue(tx: Tx, approvalId?: string, ids?: string[]) {
    const rows = await tx.priceChange.findMany({
      where: {
        appliedAt: null,
        effectiveDate: { lte: new Date(jakartaDate()) },
        ...(ids ? { id: { in: ids } } : {}),
        ...(approvalId
          ? { approvalId }
          : {
              OR: [{ approvalId: null }, { approval: { status: 'APPROVED' } }],
            }),
      },
      include: { room: { select: { number: true, propertyId: true } } },
    });
    for (const r of rows) {
      await tx.room.update({
        where: { id: r.roomId },
        data: {
          monthlyPrice: r.newMonthly,
          ...(r.newDaily !== null ? { dailyPrice: r.newDaily } : {}),
        },
      });
      await tx.priceChange.update({
        where: { id: r.id },
        data: { appliedAt: new Date() },
      });
      await this.audit.record(
        {
          actor: SYSTEM,
          action: 'Terapkan harga kamar',
          entity: 'Room',
          entityId: r.roomId,
          summary: `Kamar ${r.room.number}: Rp ${r.oldMonthly.toLocaleString('id-ID')} → Rp ${r.newMonthly.toLocaleString('id-ID')}`,
          before: { monthlyPrice: r.oldMonthly },
          after: { monthlyPrice: r.newMonthly },
          propertyId: r.room.propertyId,
        },
        tx,
      );
    }
    return rows.length;
  }

  private async lock(tx: Tx, id: string) {
    const locked = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM rooms WHERE id = ${id}::uuid FOR UPDATE`;
    if (!locked.length)
      throw new AppException(404, 'NOT_FOUND', 'Kamar tidak ditemukan.');
    return tx.room.findUniqueOrThrow({ where: { id } });
  }

  private async hasRunningContract(db: Tx | PrismaService, roomId: string) {
    return (
      (await db.contract.count({ where: { roomId, status: 'RUNNING' } })) > 0
    );
  }

  private present(r: RoomRow, occupied?: boolean) {
    const { contracts, priceChanges, ...room } = r;
    const c = contracts[0];
    const running = occupied ?? c?.status === 'RUNNING';
    const pc = priceChanges[0];
    return {
      ...room,
      occupant: c
        ? {
            contractId: c.id,
            contractNumber: c.number,
            status: c.status,
            tenantId: c.tenant.id,
            name: c.tenant.fullName,
            startDate: dateOnly(c.startDate),
            endDate: dateOnly(c.endDate),
          }
        : null,
      pendingPrice: pc
        ? {
            id: pc.id,
            newMonthly: pc.newMonthly,
            newDaily: pc.newDaily,
            effectiveDate: dateOnly(pc.effectiveDate),
            approval: pc.approval,
          }
        : null,
      allowedTransitions: manualTargets(room.status, running),
    };
  }
}

function priceStatus(h: {
  appliedAt: Date | null;
  approval: { status: string } | null;
}) {
  if (h.appliedAt) return 'APPLIED';
  if (h.approval?.status === 'PENDING') return 'PENDING_APPROVAL';
  if (h.approval && h.approval.status !== 'APPROVED') return h.approval.status; // REJECTED / CANCELLED
  return 'SCHEDULED';
}

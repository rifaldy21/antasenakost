import { Injectable } from '@nestjs/common';
import type { Prisma, RoomStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { can, propertyScope, type AuthUser } from '../auth/auth-user';
import { AppException } from '../common/http/http-exception.filter';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import { generateRoomNumbers, layoutRooms } from '../rooms/room-rules';
import {
  DEFAULT_ROOM_TYPES,
  type AutoRoomsDto,
  type CreatePropertyDto,
  type PropertySettingsDto,
  type UpdatePropertyDto,
} from './properties.dto';

const STATUSES: RoomStatus[] = [
  'AVAILABLE',
  'RESERVED',
  'OCCUPIED',
  'MAINTENANCE',
  'CLEANING',
];

const SELECT = {
  id: true,
  code: true,
  name: true,
  city: true,
  address: true,
  mapsUrl: true,
  phone: true,
  floors: true,
  roomCapacity: true,
  facilities: true,
  photoIds: true,
  isActive: true,
  pic: { select: { id: true, name: true } },
  setting: { select: { checkInTime: true, checkOutTime: true } },
} satisfies Prisma.PropertySelect;

/** Field pengaturan yang berdampak ke uang: dicatat di audit dengan nilai lama dan baru (FR-M2-07). */
const SETTING_KEYS = [
  'checkInTime',
  'checkOutTime',
  'holdHours',
  'dueDay',
  'invoiceLeadDays',
  'lateFeePerDay',
  'lateFeeGraceDays',
  'lateFeeCap',
  'defaultDeposit',
  'discountCap',
  'refundApprovalCap',
  'electricityTariff',
  'waterFlatFee',
  'monthlyTarget',
  'bankName',
  'accountNo',
  'accountName',
  'qrisFileId',
] as const;

type Occupancy = {
  total: number;
  occupied: number;
  byStatus: Record<RoomStatus, number>;
};

@Injectable()
export class PropertiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
  ) {}

  /** FR-M2-01: properti dalam cakupan pengguna + okupansi dari data kamar. */
  async list(user: AuthUser) {
    const scope = propertyScope(user);
    const rows = await this.prisma.property.findMany({
      where: { isActive: true, ...(scope ? { id: { in: scope } } : {}) },
      select: SELECT,
      orderBy: { code: 'asc' },
    });
    const occ = await this.occupancy(rows.map((r) => r.id));
    return rows.map((r) => this.present(r, occ.get(r.id)));
  }

  async get(user: AuthUser, id: string) {
    this.assertInScope(user, id);
    const row = await this.prisma.property.findUnique({
      where: { id },
      select: {
        ...SELECT,
        setting: true,
        roomTypes: { orderBy: { defaultMonthly: 'asc' } },
      },
    });
    if (!row)
      throw new AppException(404, 'NOT_FOUND', 'Properti tidak ditemukan.');
    const occ = await this.occupancy([id]);
    const { setting, roomTypes, ...rest } = row;
    return {
      ...this.present({ ...rest, setting }, occ.get(id)),
      settings: setting,
      roomTypes,
    };
  }

  /** FR-M2-02–04: properti, pengaturan, tipe kamar default, dan N kamar dalam satu transaksi. */
  /** Nomor kamar awal: susunan manual per lantai (layout) atau pola otomatis (perFloor × numbering). */
  private roomNumbers(floors: number, rooms: AutoRoomsDto) {
    if (!rooms.layout)
      return generateRoomNumbers(floors, rooms.perFloor!, rooms.numbering!);
    const { rooms: list, errors } = layoutRooms(rooms.layout, floors);
    if (errors.length)
      throw new AppException(
        422,
        'VALIDATION_FAILED',
        'Susunan kamar per lantai tidak valid.',
        errors,
      );
    return list;
  }

  async create(actor: AuthUser, dto: CreatePropertyDto, ip?: string) {
    const missing = (['bankName', 'accountNo', 'accountName'] as const).filter(
      (k) => !dto.settings[k],
    );
    if (missing.length)
      throw new AppException(
        422,
        'VALIDATION_FAILED',
        'Data rekening wajib diisi untuk invoice.',
        missing.map((k) => `settings.${k} wajib diisi`),
      );
    if (await this.prisma.property.findUnique({ where: { code: dto.code } }))
      throw new AppException(
        409,
        'PROPERTY_CODE_TAKEN',
        `Kode ${dto.code} sudah dipakai properti lain.`,
      );
    await this.assertPic(dto.picUserId);
    await this.files.assertAttachable(dto.photoIds, 'property_photo');
    if (dto.settings.qrisFileId)
      await this.files.assertAttachable([dto.settings.qrisFileId], 'qris');

    const { settings, rooms, ...data } = dto;
    const numbers = rooms ? this.roomNumbers(data.floors, rooms) : [];
    const roomCapacity =
      data.roomCapacity ?? (rooms ? numbers.length : undefined);
    if (!roomCapacity)
      throw new AppException(422, 'VALIDATION_FAILED', 'Isi kapasitas kamar.', [
        'roomCapacity wajib diisi bila kamar tidak dibuat otomatis',
      ]);

    const created = await this.prisma.$transaction(
      async (tx) => {
        const property = await tx.property.create({
          data: {
            ...data,
            roomCapacity,
            setting: {
              create: settings,
            },
          },
          select: SELECT,
        });
        const types = await Promise.all(
          DEFAULT_ROOM_TYPES.map((t) =>
            tx.roomType.create({
              data: {
                propertyId: property.id,
                ...t,
                // Harga yang diisi di form menjadi default tipe terpilih untuk properti ini.
                ...(rooms && rooms.roomType === t.name
                  ? {
                      defaultMonthly: rooms.monthlyPrice,
                      defaultDaily: rooms.dailyPrice,
                    }
                  : {}),
              },
            }),
          ),
        );
        if (rooms) {
          const type = types.find((t) => t.name === rooms.roomType)!;
          await tx.room.createMany({
            data: numbers.map((n) => ({
              propertyId: property.id,
              roomTypeId: type.id,
              number: n.number,
              floor: n.floor,
              area: type.defaultArea,
              monthlyPrice: rooms.monthlyPrice,
              dailyPrice: rooms.dailyPrice,
            })),
          });
        }
        await this.audit.record(
          {
            actor,
            action: 'Tambah properti',
            entity: 'Property',
            entityId: property.id,
            summary: `${property.code} · ${property.name}${rooms ? ` · ${numbers.length} kamar ${rooms.roomType}` : ''}`,
            after: { ...property, settings, rooms },
            propertyId: property.id,
            ip,
          },
          tx,
        );
        return property;
      },
      { timeout: 30_000 }, // 20 lantai × 50 kamar
    );
    return { ...this.present(created), roomsCreated: numbers.length };
  }

  async update(
    actor: AuthUser,
    id: string,
    dto: UpdatePropertyDto,
    ip?: string,
  ) {
    const before = await this.prisma.property.findUnique({
      where: { id },
      select: SELECT,
    });
    if (!before)
      throw new AppException(404, 'NOT_FOUND', 'Properti tidak ditemukan.');
    if (dto.picUserId) await this.assertPic(dto.picUserId);
    if (dto.photoIds)
      await this.files.assertAttachable(
        dto.photoIds.filter((f) => !before.photoIds.includes(f)),
        'property_photo',
      );
    if (dto.floors !== undefined) {
      const top = await this.prisma.room.aggregate({
        where: { propertyId: id },
        _max: { floor: true },
      });
      if ((top._max.floor ?? 0) > dto.floors)
        throw new AppException(
          422,
          'FLOORS_BELOW_ROOMS',
          `Masih ada kamar di lantai ${top._max.floor}. Jumlah lantai tidak bisa kurang dari itu.`,
        );
    }
    const after = await this.prisma.$transaction(async (tx) => {
      const after = await tx.property.update({
        where: { id },
        data: dto,
        select: SELECT,
      });
      await this.audit.record(
        {
          actor,
          action: 'Ubah properti',
          entity: 'Property',
          entityId: id,
          summary: `${after.code} · ${after.name}`,
          ...diff(before, after),
          propertyId: id,
          ip,
        },
        tx,
      );
      return after;
    });
    const occ = await this.occupancy([id]);
    return this.present(after, occ.get(id));
  }

  async getSettings(user: AuthUser, id: string) {
    this.assertInScope(user, id);
    const s = await this.prisma.propertySetting.findUnique({
      where: { propertyId: id },
    });
    if (!s)
      throw new AppException(404, 'NOT_FOUND', 'Properti tidak ditemukan.');
    return s;
  }

  async updateSettings(
    actor: AuthUser,
    id: string,
    dto: PropertySettingsDto,
    ip?: string,
  ) {
    const before = await this.prisma.propertySetting.findUnique({
      where: { propertyId: id },
      include: { property: { select: { code: true } } },
    });
    if (!before)
      throw new AppException(404, 'NOT_FOUND', 'Properti tidak ditemukan.');
    if (dto.qrisFileId && dto.qrisFileId !== before.qrisFileId)
      await this.files.assertAttachable([dto.qrisFileId], 'qris');
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.propertySetting.update({
        where: { propertyId: id },
        data: dto,
      });
      const d = diff(before, after, SETTING_KEYS);
      if (d.changed.length)
        await this.audit.record(
          {
            actor,
            action: 'Ubah pengaturan properti',
            entity: 'PropertySetting',
            entityId: id,
            summary: `${before.property.code}: ${d.changed.join(', ')}`,
            before: d.before,
            after: d.after,
            propertyId: id,
            ip,
          },
          tx,
        );
      return after;
    });
  }

  assertInScope(user: AuthUser, propertyId: string) {
    const scope = propertyScope(user);
    if (scope && !scope.includes(propertyId))
      throw new AppException(
        403,
        'FORBIDDEN',
        'Properti ini di luar cakupan Anda.',
      );
  }

  /** Dipakai modul lain: lempar 403 bila pengguna tidak punya izin di properti tersebut. */
  static assertCan(
    user: AuthUser,
    perm: Parameters<typeof can>[1],
    propertyId: string,
  ) {
    if (!can(user, perm, propertyId))
      throw new AppException(
        403,
        'FORBIDDEN',
        'Anda tidak memiliki izin untuk tindakan ini di properti tersebut.',
      );
  }

  private async assertPic(userId: string) {
    const pic = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!pic?.isActive)
      throw new AppException(422, 'PIC_INVALID', 'PIC harus pengguna aktif.');
  }

  private async occupancy(ids: string[]) {
    const grouped = await this.prisma.room.groupBy({
      by: ['propertyId', 'status'],
      where: { propertyId: { in: ids } },
      _count: { _all: true },
    });
    const map = new Map<string, Occupancy>();
    for (const id of ids)
      map.set(id, {
        total: 0,
        occupied: 0,
        byStatus: Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<
          RoomStatus,
          number
        >,
      });
    for (const g of grouped) {
      const o = map.get(g.propertyId)!;
      o.byStatus[g.status] = g._count._all;
      o.total += g._count._all;
    }
    for (const o of map.values()) o.occupied = o.byStatus.OCCUPIED;
    return map;
  }

  private present(
    {
      setting,
      ...p
    }:
      | Prisma.PropertyGetPayload<{ select: typeof SELECT }>
      | (Omit<
          Prisma.PropertyGetPayload<{ select: typeof SELECT }>,
          'setting'
        > & { setting: { checkInTime: string; checkOutTime: string } | null }),
    occupancy?: Occupancy,
  ) {
    return {
      ...p,
      checkInTime: setting?.checkInTime ?? null,
      checkOutTime: setting?.checkOutTime ?? null,
      occupancy: occupancy ?? {
        total: 0,
        occupied: 0,
        byStatus: Object.fromEntries(STATUSES.map((s) => [s, 0])),
      },
    };
  }
}

/** Nilai sebelum/sesudah hanya untuk field yang berubah. */
function diff<T extends object>(
  before: T,
  after: T,
  keys?: readonly (keyof T & string)[],
) {
  const ks = keys ?? (Object.keys(after) as (keyof T & string)[]);
  const changed = ks.filter(
    (k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]),
  );
  return {
    changed,
    before: Object.fromEntries(changed.map((k) => [k, before[k]])),
    after: Object.fromEntries(changed.map((k) => [k, after[k]])),
  };
}

/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Prisma } from '@prisma/client';
import { execSync } from 'node:child_process';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { jakartaDate } from '../src/common/time/jakarta';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

interface Body {
  data?: any;
  error?: { code: string; message: string; details?: any };
}
const body = (res: request.Response) => res.body as Body;

// Sprint 2: properti, tipe kamar, denah, status, tambah kamar, perubahan harga.
describe('Properti & Kamar (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const agents: Record<string, ReturnType<typeof request.agent>> = {};
  const ids: Record<string, string> = {};

  const as = async (who: string) => {
    if (agents[who]) return agents[who];
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/v1/auth/login')
      .send({ email: `${who}@antasena.id`, password: 'demo1234' })
      .expect(200);
    return (agents[who] = agent);
  };
  const room = (code: string, number: string) =>
    prisma.room.findFirstOrThrow({ where: { number, property: { code } } });

  beforeAll(async () => {
    execSync('npx ts-node prisma/seed.ts', { stdio: 'ignore' });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    for (const p of await prisma.property.findMany()) ids[p.code] = p.id;
    ids.budi = (
      await prisma.user.findUniqueOrThrow({
        where: { email: 'budi@antasena.id' },
      })
    ).id;
  }, 120_000);

  afterAll(async () => {
    await app.close();
  });

  describe('S2-01 daftar & detail properti', () => {
    it('staff hanya melihat properti tugasnya, dengan okupansi', async () => {
      const res = await (
        await as('budi')
      )
        .get('/api/v1/properties')
        .expect(200);
      expect(body(res).data).toHaveLength(1);
      expect(body(res).data[0]).toMatchObject({
        code: 'BGR',
        occupancy: {
          total: 30,
          byStatus: { AVAILABLE: 1, MAINTENANCE: 1, RESERVED: 1 },
        },
        checkInTime: '14:00',
      });
    });

    it('detail properti di luar cakupan → 403', async () => {
      await (await as('budi')).get(`/api/v1/properties/${ids.CLD}`).expect(403);
      const res = await (
        await as('rina')
      )
        .get(`/api/v1/properties/${ids.CLD}`)
        .expect(200);
      expect(body(res).data.settings).toMatchObject({
        dueDay: 1,
        lateFeePerDay: 50000,
      });
      expect(
        body(res).data.roomTypes.map((t: { name: string }) => t.name),
      ).toEqual(['Standard', 'Deluxe', 'Suite']);
    });
  });

  describe('S2-02 tambah properti + kamar otomatis', () => {
    const base = () => ({
      name: 'Kost Living Depok',
      code: 'DPK',
      city: 'Depok',
      address: 'Jl. Margonda Raya No. 12, Pondok Cina',
      picUserId: ids.budi,
      floors: 20,
      facilities: ['WiFi', 'CCTV 24 jam'],
      photoIds: [],
      settings: {
        bankName: 'BCA',
        accountNo: '1234567890',
        accountName: 'PT Antasena Tropical',
        dueDay: 10,
      },
      rooms: {
        perFloor: 50,
        numbering: 'FLOOR',
        roomType: 'Deluxe',
        monthlyPrice: 2_000_000,
        dailyPrice: 200_000,
      },
    });

    it('Owner tidak boleh menambah properti', async () => {
      await (
        await as('rina')
      )
        .post('/api/v1/properties')
        .send(base())
        .expect(403);
    });

    it('rekening wajib diisi', async () => {
      const dto = base();
      dto.settings = { dueDay: 10 } as typeof dto.settings;
      const res = await (
        await as('admin')
      )
        .post('/api/v1/properties')
        .send(dto)
        .expect(422);
      expect(body(res).error?.code).toBe('VALIDATION_FAILED');
    });

    it('batas 20 lantai × 50 kamar dibuat dalam satu transaksi', async () => {
      const res = await (
        await as('admin')
      )
        .post('/api/v1/properties')
        .send(base())
        .expect(201);
      expect(body(res).data).toMatchObject({
        code: 'DPK',
        roomsCreated: 1000,
        roomCapacity: 1000,
      });
      ids.DPK = body(res).data.id;
      const rooms = await prisma.room.findMany({
        where: { propertyId: ids.DPK },
        orderBy: { number: 'asc' },
      });
      expect(rooms).toHaveLength(1000);
      expect(rooms.find((r) => r.number === '2050')).toMatchObject({
        floor: 20,
        monthlyPrice: 2_000_000,
        area: 16,
      });
      const deluxe = await prisma.roomType.findFirstOrThrow({
        where: { propertyId: ids.DPK, name: 'Deluxe' },
      });
      expect(deluxe.defaultMonthly).toBe(2_000_000);
      expect(
        await prisma.propertySetting.findUnique({
          where: { propertyId: ids.DPK },
        }),
      ).toMatchObject({ dueDay: 10, holdHours: 24 });
    });

    it('kode duplikat → 409 dan tidak ada data setengah jadi', async () => {
      const res = await (
        await as('admin')
      )
        .post('/api/v1/properties')
        .send({ ...base(), name: 'Kost Lain' })
        .expect(409);
      expect(body(res).error?.code).toBe('PROPERTY_CODE_TAKEN');
      expect(
        await prisma.property.count({ where: { name: 'Kost Lain' } }),
      ).toBe(0);
    });

    it('kode properti tidak bisa diubah (BR-24)', async () => {
      await (
        await as('admin')
      )
        .patch(`/api/v1/properties/${ids.DPK}`)
        .send({ code: 'XYZ' })
        .expect(422);
    });

    it('jumlah & nomor kamar bisa diatur per lantai (layout)', async () => {
      const dto = {
        ...base(),
        code: 'BKS',
        name: 'Kost Living Bekasi',
        floors: 3,
        rooms: {
          layout: [
            { floor: 1, numbers: ['A-01'] },
            { floor: 2, numbers: ['201'] },
          ],
          roomType: 'Standard',
          monthlyPrice: 1_500_000,
          dailyPrice: 150_000,
        },
      };
      const bad = await (
        await as('admin')
      )
        .post('/api/v1/properties')
        .send(dto)
        .expect(422);
      expect(body(bad).error?.details).toEqual([
        expect.stringContaining('"A-01"'),
      ]);
      expect(await prisma.property.count({ where: { code: 'BKS' } })).toBe(0);

      dto.rooms.layout = [
        { floor: 1, numbers: ['101', '102', '102a'] },
        { floor: 3, numbers: ['301'] },
      ];
      const res = await (
        await as('admin')
      )
        .post('/api/v1/properties')
        .send(dto)
        .expect(201);
      expect(body(res).data).toMatchObject({
        roomsCreated: 4,
        roomCapacity: 4,
      });
      const rooms = await prisma.room.findMany({
        where: { propertyId: body(res).data.id },
        orderBy: { number: 'asc' },
        select: { number: true, floor: true },
      });
      expect(rooms).toEqual([
        { number: '101', floor: 1 },
        { number: '102', floor: 1 },
        { number: '102A', floor: 1 },
        { number: '301', floor: 3 },
      ]);
    });
  });

  describe('S2-03 edit properti & pengaturan', () => {
    it('jumlah lantai tidak bisa di bawah lantai kamar yang ada', async () => {
      const res = await (
        await as('admin')
      )
        .patch(`/api/v1/properties/${ids.BGR}`)
        .send({ floors: 2 })
        .expect(422);
      expect(body(res).error?.code).toBe('FLOORS_BELOW_ROOMS');
    });

    it('ubah pengaturan finansial tercatat di audit dengan nilai lama dan baru', async () => {
      const res = await (
        await as('admin')
      )
        .put(`/api/v1/properties/${ids.BGR}/settings`)
        .send({
          lateFeePerDay: 75_000,
          lateFeeCap: 500_000,
          monthlyTarget: 45_000_000,
        })
        .expect(200);
      expect(body(res).data).toMatchObject({
        lateFeePerDay: 75_000,
        lateFeeCap: 500_000,
        dueDay: 1,
      });
      const log = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'Ubah pengaturan properti', propertyId: ids.BGR },
      });
      expect(log.before).toEqual({
        lateFeePerDay: 50_000,
        lateFeeCap: null,
        monthlyTarget: 42_000_000,
      });
      expect(log.after).toEqual({
        lateFeePerDay: 75_000,
        lateFeeCap: 500_000,
        monthlyTarget: 45_000_000,
      });
    });

    it('nilai di luar batas ditolak', async () => {
      await (
        await as('admin')
      )
        .put(`/api/v1/properties/${ids.BGR}/settings`)
        .send({ dueDay: 31 })
        .expect(422);
      await (
        await as('admin')
      )
        .put(`/api/v1/properties/${ids.BGR}/settings`)
        .send({ dueDay: null })
        .expect(422);
    });
  });

  describe('S2-04 tipe kamar', () => {
    it('daftar, tambah, dan tidak bisa hapus tipe yang dipakai', async () => {
      const admin = await as('admin');
      const list = await admin
        .get(`/api/v1/room-types?property=${ids.BGR}`)
        .expect(200);
      const standard = body(list).data.find(
        (t: { name: string }) => t.name === 'Standard',
      );
      expect(standard._count.rooms).toBe(30);
      const res = await admin
        .delete(`/api/v1/room-types/${standard.id}`)
        .expect(409);
      expect(body(res).error?.code).toBe('ROOM_TYPE_IN_USE');
      await admin
        .post('/api/v1/room-types')
        .send({
          propertyId: ids.BGR,
          name: 'Studio',
          defaultArea: 24,
          defaultMonthly: 3_000_000,
          defaultDaily: 300_000,
        })
        .expect(201);
      await (
        await as('budi')
      )
        .post('/api/v1/room-types')
        .send({
          propertyId: ids.BGR,
          name: 'X',
          defaultArea: 10,
          defaultMonthly: 1_000_000,
          defaultDaily: 0,
        })
        .expect(403);
    });
  });

  describe('S2-05 denah & detail kamar', () => {
    it('denah berisi penghuni dari kontrak aktif dan transisi yang valid', async () => {
      const res = await (
        await as('budi')
      )
        .get(`/api/v1/properties/${ids.BGR}/rooms`)
        .expect(200);
      const rooms = body(res).data as {
        number: string;
        occupant: unknown;
        allowedTransitions: string[];
      }[];
      expect(rooms).toHaveLength(30);
      const r101 = rooms.find((r) => r.number === '101')!;
      expect(r101.occupant).toMatchObject({ status: 'RUNNING' });
      expect(r101.allowedTransitions).toEqual(['MAINTENANCE']);
      expect(rooms.find((r) => r.number === '104')).toMatchObject({
        occupant: null,
        allowedTransitions: ['MAINTENANCE', 'CLEANING'],
      });
      await (
        await as('budi')
      )
        .get(`/api/v1/properties/${ids.CLD}/rooms`)
        .expect(403);
    });
  });

  describe('S2-06 ubah status kamar', () => {
    it('Occupied → Available ditolak (T-15)', async () => {
      const r = await room('BGR', '101');
      const res = await (
        await as('budi')
      )
        .post(`/api/v1/rooms/${r.id}/status`)
        .send({ to: 'AVAILABLE', reason: 'Coba' })
        .expect(422);
      expect(body(res).error).toMatchObject({
        code: 'INVALID_TRANSITION',
        details: { allowed: ['MAINTENANCE'] },
      });
    });

    it('alasan wajib (BR-08)', async () => {
      const r = await room('BGR', '101');
      await (
        await as('budi')
      )
        .post(`/api/v1/rooms/${r.id}/status`)
        .send({ to: 'MAINTENANCE' })
        .expect(422);
      await (
        await as('budi')
      )
        .post(`/api/v1/rooms/${r.id}/status`)
        .send({ to: 'MAINTENANCE', reason: '  ' })
        .expect(422);
    });

    it('Occupied → Maintenance → Occupied tersimpan di riwayat & audit', async () => {
      const r = await room('BGR', '101');
      const andi = await as('andi'); // andi punya room.status di BGR
      const res = await andi
        .post(`/api/v1/rooms/${r.id}/status`)
        .send({ to: 'MAINTENANCE', reason: 'AC bocor' })
        .expect(200);
      expect(body(res).data).toMatchObject({
        status: 'MAINTENANCE',
        allowedTransitions: ['OCCUPIED'],
      });
      await andi
        .post(`/api/v1/rooms/${r.id}/status`)
        .send({ to: 'AVAILABLE', reason: 'Selesai' })
        .expect(422);
      await andi
        .post(`/api/v1/rooms/${r.id}/status`)
        .send({ to: 'OCCUPIED', reason: 'AC sudah diperbaiki' })
        .expect(200);
      const detail = await andi.get(`/api/v1/rooms/${r.id}`).expect(200);
      expect(
        body(detail).data.statusHistory.map((h: { to: string }) => h.to),
      ).toEqual(['OCCUPIED', 'MAINTENANCE']);
      expect(
        await prisma.auditLog.count({
          where: { action: 'Ubah status kamar', entityId: r.id },
        }),
      ).toBe(2);
    });

    it('Reserved hanya berubah otomatis; staff properti lain → 403', async () => {
      const r302 = await room('BGR', '302');
      await (
        await as('budi')
      )
        .post(`/api/v1/rooms/${r302.id}/status`)
        .send({ to: 'MAINTENANCE', reason: 'x x x' })
        .expect(422);
      const cld = await room('CLD', '108');
      await (
        await as('budi')
      )
        .post(`/api/v1/rooms/${cld.id}/status`)
        .send({ to: 'MAINTENANCE', reason: 'Bocor' })
        .expect(403);
    });
  });

  describe('S2-07 tambah kamar', () => {
    const dto = (numbers: string[], over: Record<string, unknown> = {}) => ({
      propertyId: ids.BGR,
      floor: 1,
      numbers,
      area: 12,
      monthlyPrice: 1_500_000,
      dailyPrice: 150_000,
      facilities: ['AC'],
      meterType: 'TOKEN',
      status: 'AVAILABLE',
      photoIds: [],
      ...over,
    });
    let standardId = '';
    beforeAll(async () => {
      standardId = (
        await prisma.roomType.findFirstOrThrow({
          where: { propertyId: ids.BGR, name: 'Standard' },
        })
      ).id;
    });

    it('format 118A diterima, duplikat & lantai di luar batas ditolak', async () => {
      const budi = await as('budi');
      const ok = await budi
        .post('/api/v1/rooms')
        .send(dto(['118A'], { roomTypeId: standardId }))
        .expect(201);
      expect(body(ok).data).toMatchObject({
        priceApproval: null,
        monthlyPrice: 1_500_000,
      });
      const dup = await budi
        .post('/api/v1/rooms')
        .send(dto(['101', '119'], { roomTypeId: standardId }))
        .expect(409);
      expect(body(dup).error).toMatchObject({
        code: 'ROOM_NUMBER_TAKEN',
        details: { numbers: ['101'] },
      });
      expect(
        await prisma.room.count({
          where: { propertyId: ids.BGR, number: '119' },
        }),
      ).toBe(0);
      const floor = await budi
        .post('/api/v1/rooms')
        .send(dto(['401'], { roomTypeId: standardId, floor: 4 }))
        .expect(422);
      expect(body(floor).error?.code).toBe('FLOOR_OUT_OF_RANGE');
      await budi
        .post('/api/v1/rooms')
        .send(dto(['11-B8'], { roomTypeId: standardId }))
        .expect(422);
      const many = Array.from(
        { length: 31 },
        (_, i) => `1${String(i + 20).padStart(2, '0')}`,
      );
      await budi
        .post('/api/v1/rooms')
        .send(dto(many, { roomTypeId: standardId }))
        .expect(422);
    });

    it('staff tanpa room.create → 403', async () => {
      await (
        await as('andi')
      )
        .post('/api/v1/rooms')
        .send(dto(['120'], { roomTypeId: standardId }))
        .expect(403);
    });

    it('harga khusus tanpa room.price → harga tipe + diajukan ke Owner', async () => {
      const res = await (
        await as('budi')
      )
        .post('/api/v1/rooms')
        .send(
          dto(['121', '122'], {
            roomTypeId: standardId,
            monthlyPrice: 1_700_000,
          }),
        )
        .expect(201);
      expect(body(res).data).toMatchObject({ monthlyPrice: 1_500_000 });
      const number = body(res).data.priceApproval as string;
      expect(number).toMatch(/^AP-\d{3}$/);
      const ap = await prisma.approvalRequest.findUniqueOrThrow({
        where: { number },
        include: { priceChanges: true },
      });
      expect(ap).toMatchObject({ type: 'PRICE_CHANGE', status: 'PENDING' });
      expect(ap.priceChanges).toHaveLength(2);

      await (
        await as('rina')
      )
        .post(`/api/v1/approvals/${ap.id}/decide`)
        .send({ decision: 'APPROVED' })
        .expect(200);
      expect((await room('BGR', '121')).monthlyPrice).toBe(1_700_000);
      expect((await room('BGR', '122')).monthlyPrice).toBe(1_700_000);
    });
  });

  describe('S2-08 perubahan harga', () => {
    const today = jakartaDate();

    it('Owner langsung menyimpan; kontrak berjalan tidak berubah (BR-06)', async () => {
      const r = await room('BGR', '102');
      const contract = await prisma.contract.findFirstOrThrow({
        where: { roomId: r.id, status: 'RUNNING' },
      });
      const res = await (
        await as('rina')
      )
        .post(`/api/v1/rooms/${r.id}/price-changes`)
        .send({
          newMonthly: 1_650_000,
          effectiveDate: today,
          reason: 'Penyesuaian harga pasar',
        })
        .expect(201);
      expect(body(res).data).toMatchObject({
        status: 'APPLIED',
        approval: null,
      });
      expect((await room('BGR', '102')).monthlyPrice).toBe(1_650_000);
      expect(
        (
          await prisma.contract.findUniqueOrThrow({
            where: { id: contract.id },
          })
        ).monthlyRent,
      ).toBe(contract.monthlyRent);
    });

    it('Super Admin mengajukan; berlaku setelah disetujui Owner', async () => {
      const r = await room('BGR', '103');
      const res = await (
        await as('admin')
      )
        .post(`/api/v1/rooms/${r.id}/price-changes`)
        .send({
          newMonthly: 1_600_000,
          effectiveDate: today,
          reason: 'Renovasi kamar mandi',
        })
        .expect(201);
      expect(body(res).data.status).toBe('PENDING_APPROVAL');
      expect((await room('BGR', '103')).monthlyPrice).toBe(1_500_000);
      const dup = await (
        await as('admin')
      )
        .post(`/api/v1/rooms/${r.id}/price-changes`)
        .send({ newMonthly: 1_700_000, effectiveDate: today, reason: 'Lagi' })
        .expect(409);
      expect(body(dup).error?.code).toBe('PRICE_CHANGE_PENDING');
      await (
        await as('rina')
      )
        .post(`/api/v1/approvals/${body(res).data.approval.id}/decide`)
        .send({ decision: 'APPROVED' })
        .expect(200);
      expect((await room('BGR', '103')).monthlyPrice).toBe(1_600_000);
    });

    it('tanggal berlaku di masa depan: tersimpan, diterapkan job saat tiba', async () => {
      const r = await room('BGR', '104');
      const res = await (
        await as('rina')
      )
        .post(`/api/v1/rooms/${r.id}/price-changes`)
        .send({
          newMonthly: 1_800_000,
          effectiveDate: '2099-01-01',
          reason: 'Tahun depan',
        })
        .expect(201);
      expect(body(res).data.status).toBe('SCHEDULED');
      expect((await room('BGR', '104')).monthlyPrice).toBe(1_500_000);
      const detail = await (
        await as('rina')
      )
        .get(`/api/v1/rooms/${r.id}`)
        .expect(200);
      expect(body(detail).data.pendingPrice).toMatchObject({
        newMonthly: 1_800_000,
        effectiveDate: '2099-01-01',
      });
    });

    it('tanggal lampau & staff tanpa room.price ditolak', async () => {
      const r = await room('BGR', '105');
      const past = await (
        await as('rina')
      )
        .post(`/api/v1/rooms/${r.id}/price-changes`)
        .send({
          newMonthly: 1_800_000,
          effectiveDate: '2020-01-01',
          reason: 'x x x',
        })
        .expect(422);
      expect(body(past).error?.code).toBe('EFFECTIVE_DATE_PAST');
      await (
        await as('budi')
      )
        .post(`/api/v1/rooms/${r.id}/price-changes`)
        .send({ newMonthly: 1_800_000, effectiveDate: today, reason: 'x x x' })
        .expect(403);
    });

    it('AP-029 (per tipe): disetujui → harga default tipe berubah, kamar menunggu tanggal berlaku', async () => {
      const ap = await prisma.approvalRequest.findUniqueOrThrow({
        where: { number: 'AP-029' },
      });
      await (
        await as('rina')
      )
        .post(`/api/v1/approvals/${ap.id}/decide`)
        .send({ decision: 'APPROVED' })
        .expect(200);
      const type = await prisma.roomType.findFirstOrThrow({
        where: { propertyId: ids.CLD, name: 'Standard' },
      });
      expect(type.defaultMonthly).toBe(1_450_000);
      expect((await room('CLD', '101')).monthlyPrice).toBe(1_400_000); // berlaku 01-02-2027
      expect(
        await prisma.priceChange.count({
          where: { approvalId: ap.id, appliedAt: null },
        }),
      ).toBe(18);
    });
  });

  describe('Pengaturan kamar (fasilitas & foto)', () => {
    it('staff ber-izin room.create menyimpan fasilitas; tercatat di audit', async () => {
      const r = await room('BGR', '102');
      const res = await (
        await as('budi')
      )
        .patch(`/api/v1/rooms/${r.id}`)
        .send({
          facilities: [
            ' AC ',
            'Kamar mandi dalam',
            'Water heater',
            'Kasur double',
          ],
          area: 14,
        })
        .expect(200);
      expect(body(res).data).toMatchObject({
        number: '102',
        area: 14,
        facilities: ['AC', 'Kamar mandi dalam', 'Water heater', 'Kasur double'],
      });
      const log = await prisma.auditLog.findFirstOrThrow({
        where: { entityId: r.id, action: 'Ubah detail kamar' },
      });
      expect(log.summary).toBe('Kamar 102: luas, fasilitas');
    });

    it('meter INCLUDED menghapus no. meter; foto harus file room_photo yang terunggah', async () => {
      const r = await room('BGR', '103');
      const budi = await as('budi');
      await budi
        .patch(`/api/v1/rooms/${r.id}`)
        .send({ meterType: 'INCLUDED', meterNo: '12345678' })
        .expect(200);
      expect((await room('BGR', '103')).meterNo).toBeNull();
      const bad = await budi
        .patch(`/api/v1/rooms/${r.id}`)
        .send({ photoIds: ['00000000-0000-4000-8000-000000000000'] })
        .expect(422);
      expect(body(bad).error?.code).toBe('FILE_INVALID');
    });

    it('tipe dari properti lain ditolak; staff tanpa izin / di luar cakupan → 403', async () => {
      const r = await room('BGR', '104');
      const other = await prisma.roomType.findFirstOrThrow({
        where: { propertyId: ids.CLD },
      });
      const res = await (
        await as('budi')
      )
        .patch(`/api/v1/rooms/${r.id}`)
        .send({ roomTypeId: other.id })
        .expect(422);
      expect(body(res).error?.code).toBe('ROOM_TYPE_INVALID');
      await (
        await as('andi')
      )
        .patch(`/api/v1/rooms/${r.id}`)
        .send({ facilities: ['AC'] })
        .expect(403);
      const cld = await room('CLD', '101');
      await (
        await as('budi')
      )
        .patch(`/api/v1/rooms/${cld.id}`)
        .send({ facilities: ['AC'] })
        .expect(403);
    });
  });

  describe('Distribusi kamar per tipe', () => {
    const deluxe = () =>
      prisma.roomType.findFirstOrThrow({
        where: { propertyId: ids.BGR, name: 'Deluxe' },
      });

    it('nama tipe kembar (beda huruf besar/kecil) → 409', async () => {
      const res = await (
        await as('admin')
      )
        .post('/api/v1/room-types')
        .send({
          propertyId: ids.BGR,
          name: 'deluxe',
          defaultArea: 16,
          defaultMonthly: 1_900_000,
          defaultDaily: 190_000,
        })
        .expect(409);
      expect(body(res).error?.code).toBe('ROOM_TYPE_NAME_TAKEN');
    });

    it('kamar dipindah ke tipe lain; harga tetap, luas ikut bila diminta, jumlah per tipe berubah', async () => {
      const type = await deluxe();
      const [a, b] = [await room('BGR', '105'), await room('BGR', '106')];
      const res = await (
        await as('budi')
      )
        .post(`/api/v1/room-types/${type.id}/rooms`)
        .send({ roomIds: [a.id, b.id], applyArea: true })
        .expect(200);
      expect(body(res).data).toMatchObject({ moved: 2, resized: 2 });
      const counts = body(res).data.roomTypes as {
        name: string;
        _count: { rooms: number };
      }[];
      expect(counts.find((t) => t.name === 'Deluxe')?._count.rooms).toBe(2);
      const after = await room('BGR', '105');
      expect(after).toMatchObject({
        roomTypeId: type.id,
        area: 16,
        monthlyPrice: a.monthlyPrice,
      });
      expect(
        await prisma.auditLog.count({
          where: { entityId: type.id, action: 'Ubah tipe kamar' },
        }),
      ).toBeGreaterThan(0);
    });

    it('kamar properti lain ditolak; staff tanpa izin → 403', async () => {
      const type = await deluxe();
      const cld = await room('CLD', '101');
      const res = await (
        await as('admin')
      )
        .post(`/api/v1/room-types/${type.id}/rooms`)
        .send({ roomIds: [cld.id] })
        .expect(422);
      expect(body(res).error?.code).toBe('ROOM_NOT_IN_PROPERTY');
      await (
        await as('andi')
      )
        .post(`/api/v1/room-types/${type.id}/rooms`)
        .send({ roomIds: [(await room('BGR', '107')).id] })
        .expect(403);
    });
  });

  describe('Harga tipe diterapkan ke kamar', () => {
    const pendingWhere: Prisma.PriceChangeWhereInput = {
      appliedAt: null,
      OR: [
        { approvalId: null },
        { approval: { status: { in: ['PENDING', 'APPROVED'] } } },
      ],
    };

    it('kamar belum disewa langsung ikut; pernah disewa lewat persetujuan Owner; tanpa opsi tidak berubah', async () => {
      const admin = await as('admin');
      const fresh = await prisma.room.findFirstOrThrow({
        where: {
          propertyId: ids.CLD,
          contracts: { none: {} },
          priceChanges: { none: pendingWhere },
        },
        orderBy: { number: 'asc' },
      });
      const rented = await prisma.room.findFirstOrThrow({
        where: {
          propertyId: ids.CLD,
          contracts: { some: {} },
          priceChanges: { none: pendingWhere },
        },
        orderBy: { number: 'asc' },
      });
      const created = await admin
        .post('/api/v1/room-types')
        .send({
          propertyId: ids.CLD,
          name: 'Uji Harga',
          defaultArea: 14,
          defaultMonthly: 1_000_000,
          defaultDaily: 100_000,
        })
        .expect(201);
      const typeId = body(created).data.id as string;
      await admin
        .post(`/api/v1/room-types/${typeId}/rooms`)
        .send({ roomIds: [fresh.id, rented.id] })
        .expect(200);

      // Tanpa applyToRooms: hanya harga default tipe yang berubah.
      const plain = await admin
        .patch(`/api/v1/room-types/${typeId}`)
        .send({ defaultMonthly: 1_100_000 })
        .expect(200);
      expect(body(plain).data).toMatchObject({
        defaultMonthly: 1_100_000,
        rooms: null,
      });
      expect(
        (await prisma.room.findUniqueOrThrow({ where: { id: fresh.id } }))
          .monthlyPrice,
      ).toBe(fresh.monthlyPrice);

      // Staff tanpa property.manage/room.price → 403.
      await (
        await as('budi')
      )
        .patch(`/api/v1/room-types/${typeId}`)
        .send({ defaultMonthly: 1_300_000, applyToRooms: true })
        .expect(403);

      const res = await admin
        .patch(`/api/v1/room-types/${typeId}`)
        .send({
          defaultMonthly: 1_250_000,
          defaultDaily: 125_000,
          applyToRooms: true,
        })
        .expect(200);
      const r = body(res).data.rooms;
      expect(r.applied).toEqual([fresh.number]);
      expect(r.pending).toEqual([rented.number]);
      expect(r.approval?.number).toBeTruthy();
      expect(
        await prisma.room.findUniqueOrThrow({ where: { id: fresh.id } }),
      ).toMatchObject({ monthlyPrice: 1_250_000, dailyPrice: 125_000 });
      expect(
        (await prisma.room.findUniqueOrThrow({ where: { id: rented.id } }))
          .monthlyPrice,
      ).toBe(rented.monthlyPrice);

      // Diulang saat pengajuan masih menunggu: kamar itu dilewati, tidak ada pengajuan ganda.
      const again = await admin
        .patch(`/api/v1/room-types/${typeId}`)
        .send({ defaultMonthly: 1_250_000, applyToRooms: true })
        .expect(200);
      expect(body(again).data.rooms).toMatchObject({
        applied: [],
        pending: [],
        skipped: [rented.number],
        approval: null,
      });

      // Owner menyetujui → kamar yang pernah disewa ikut harga tipe.
      await (
        await as('rina')
      )
        .post(`/api/v1/approvals/${r.approval.id}/decide`)
        .send({ decision: 'APPROVED' })
        .expect(200);
      expect(
        await prisma.room.findUniqueOrThrow({ where: { id: rented.id } }),
      ).toMatchObject({ monthlyPrice: 1_250_000, dailyPrice: 125_000 });
      expect(
        await prisma.priceChange.count({
          where: {
            roomId: { in: [fresh.id, rented.id] },
            reason: 'Harga tipe Uji Harga',
            appliedAt: { not: null },
          },
        }),
      ).toBe(2);
    });
  });

  describe('Hapus kamar', () => {
    const fresh = async (numbers: string[]) => {
      const std = await prisma.roomType.findFirstOrThrow({
        where: { propertyId: ids.BGR, name: 'Standard' },
      });
      await prisma.room.createMany({
        data: numbers.map((number) => ({
          propertyId: ids.BGR,
          roomTypeId: std.id,
          number,
          floor: 3,
          area: 12,
          monthlyPrice: 1_500_000,
          dailyPrice: 150_000,
        })),
      });
      return Promise.all(numbers.map((n) => room('BGR', n)));
    };

    it('kamar yang belum dipakai terhapus permanen dan tercatat di audit; staff → 403', async () => {
      const [a, b] = await fresh(['391', '392']);
      await (
        await as('budi')
      )
        .post(`/api/v1/properties/${ids.BGR}/rooms/delete`)
        .send({ roomIds: [a.id] })
        .expect(403);
      const res = await (
        await as('admin')
      )
        .post(`/api/v1/properties/${ids.BGR}/rooms/delete`)
        .send({ roomIds: [a.id, b.id] })
        .expect(200);
      expect(body(res).data).toEqual({ deleted: 2, numbers: ['391', '392'] });
      expect(
        await prisma.room.count({ where: { id: { in: [a.id, b.id] } } }),
      ).toBe(0);
      expect(
        await prisma.auditLog.count({
          where: { entityId: a.id, action: 'Hapus kamar' },
        }),
      ).toBe(1);
    });

    it('kamar yang sudah dipakai menggagalkan semuanya, dengan alasan per kamar', async () => {
      const [clean] = await fresh(['393']);
      const used = await room('BGR', '301');
      const res = await (
        await as('admin')
      )
        .post(`/api/v1/properties/${ids.BGR}/rooms/delete`)
        .send({ roomIds: [clean.id, used.id] })
        .expect(409);
      expect(body(res).error?.code).toBe('ROOM_IN_USE');
      expect(body(res).error?.details).toEqual([
        expect.stringMatching(/^301: .*kontrak/),
      ]);
      expect(await prisma.room.count({ where: { id: clean.id } })).toBe(1);
    });

    it('kamar dari properti lain → 404', async () => {
      const cld = await room('CLD', '101');
      await (
        await as('admin')
      )
        .post(`/api/v1/properties/${ids.BGR}/rooms/delete`)
        .send({ roomIds: [cld.id] })
        .expect(404);
    });
  });
});

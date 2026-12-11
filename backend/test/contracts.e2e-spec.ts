/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { jakartaDate } from '../src/common/time/jakarta';
import { ContractsService } from '../src/contracts/contracts.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

interface Body {
  data?: any;
  meta?: any;
  error?: { code: string; message: string; details?: any };
}
const body = (res: request.Response) => res.body as Body;
const addDays = (iso: string, n: number) =>
  new Date(Date.parse(iso + 'T00:00:00Z') + n * 86_400_000)
    .toISOString()
    .slice(0, 10);

const NIK = {
  dimas: '3201000000002210',
  hendra: '3201000000004471',
  baru: '3271999900001234',
};

// Sprint 3: tenant, booking & kontrak.
describe('Tenant, Booking & Kontrak (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const agents: Record<string, ReturnType<typeof request.agent>> = {};
  const ids: Record<string, string> = {};
  const start = addDays(jakartaDate(), 3);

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
  const tenant = (fullName: string) =>
    prisma.tenant.findFirstOrThrow({ where: { fullName } });
  /** File yang sudah "terunggah" (tanpa object storage). */
  const file = async (purpose: string) =>
    (
      await prisma.file.create({
        data: {
          key: `test/${purpose}/${randomUUID()}.jpg`,
          originalName: `${purpose}.jpg`,
          contentType: 'image/jpeg',
          size: 1000,
          purpose,
          uploadedAt: new Date(),
        },
      })
    ).id;
  const book = async (
    who: string,
    data: Record<string, unknown>,
    status?: number,
  ) => {
    const req = (await as(who))
      .post('/api/v1/contracts')
      .send({ startDate: start, months: 12, ...data });
    return status ? req.expect(status) : req;
  };
  const decide = async (number: string, decision: string, note?: string) => {
    const ap = await prisma.approvalRequest.findUniqueOrThrow({
      where: { number },
    });
    return (await as('rina'))
      .post(`/api/v1/approvals/${ap.id}/decide`)
      .send({ decision, note })
      .expect(200);
  };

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
  }, 120_000);

  afterAll(async () => {
    await app.close();
  });

  describe('S3-01 daftar, detail & edit tenant', () => {
    it('staff hanya melihat tenant propertinya; NIK tidak bocor di respons', async () => {
      const res = await (
        await as('budi')
      )
        .get('/api/v1/tenants?pageSize=100')
        .expect(200);
      const names = body(res).data.map((t: any) => t.fullName);
      expect(names).toContain('Dimas Pratama');
      expect(names).not.toContain('Sari Wulandari');
      const raw = JSON.stringify(res.body);
      expect(raw).not.toContain(NIK.dimas);
      expect(raw).not.toMatch(/nikEncrypted|nikHash/);
      const dimas = body(res).data.find(
        (t: any) => t.fullName === 'Dimas Pratama',
      );
      expect(dimas).toMatchObject({
        nikMasked: '************2210',
        currentContract: { room: { number: '205' }, status: 'RUNNING' },
      });
    });

    it('S3-01.3 cari NIK lengkap (blind index), 4 digit akhir, dan no. HP', async () => {
      const budi = await as('budi');
      const full = await budi.get(`/api/v1/tenants?q=${NIK.dimas}`).expect(200);
      expect(body(full).data.map((t: any) => t.fullName)).toEqual([
        'Dimas Pratama',
      ]);
      const last4 = await budi.get('/api/v1/tenants?q=4471').expect(200);
      expect(body(last4).data.map((t: any) => t.fullName)).toEqual([
        'Hendra K.',
      ]);
      const phone = await budi.get('/api/v1/tenants?q=0857-0000').expect(200);
      expect(body(phone).data[0].fullName).toBe('Dimas Pratama');
      const status = await budi
        .get('/api/v1/tenants?status=BLACKLISTED')
        .expect(200);
      expect(body(status).meta.total).toBe(1);
    });

    it('detail: riwayat kontrak & mode blacklist per peran; di luar cakupan → 404', async () => {
      const dimas = await tenant('Dimas Pratama');
      const res = await (
        await as('budi')
      )
        .get(`/api/v1/tenants/${dimas.id}`)
        .expect(200);
      expect(body(res).data).toMatchObject({
        canEdit: true,
        blacklistMode: 'REQUEST',
        contracts: [{ room: { number: '205' } }],
      });
      const owner = await (
        await as('rina')
      )
        .get(`/api/v1/tenants/${dimas.id}`)
        .expect(200);
      expect(body(owner).data).toMatchObject({
        canEdit: false,
        blacklistMode: 'DIRECT',
      });
      await (await as('lia')).get(`/api/v1/tenants/${dimas.id}`).expect(404);
    });

    it('edit oleh staff properti → audit tanpa NIK; staff properti lain → 404', async () => {
      const dimas = await tenant('Dimas Pratama');
      await (
        await as('budi')
      )
        .patch(`/api/v1/tenants/${dimas.id}`)
        .send({ emergencyName: 'Ibu Siti (ibu)', nik: NIK.dimas })
        .expect(200);
      const log = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'Ubah data tenant', entityId: dimas.id },
      });
      expect(JSON.stringify(log)).not.toContain(NIK.dimas);
      expect(log.after).toMatchObject({ emergencyName: 'Ibu Siti (ibu)' });
      await (
        await as('lia')
      )
        .patch(`/api/v1/tenants/${dimas.id}`)
        .send({ emergencyName: 'x' })
        .expect(403);
    });

    it('foto KTP hanya lewat endpoint tenant dan tercatat di audit', async () => {
      const dimas = await tenant('Dimas Pratama');
      const ktp = await file('ktp');
      await (
        await as('budi')
      )
        .patch(`/api/v1/tenants/${dimas.id}`)
        .send({ ktpPhotoId: ktp })
        .expect(200);
      const res = await (
        await as('rina')
      )
        .get(`/api/v1/tenants/${dimas.id}/documents/ktp`)
        .expect(200);
      expect(body(res).data.url).toContain('http');
      expect(
        await prisma.auditLog.count({
          where: { action: 'Lihat foto KTP', entityId: dimas.id },
        }),
      ).toBe(1);
      const direct = await (
        await as('budi')
      )
        .get(`/api/v1/files/${ktp}/url`)
        .expect(403);
      expect(body(direct).error?.code).toBe('FILE_RESTRICTED');
    });
  });

  describe('S3-02 pendaftaran & cek NIK', () => {
    it('cek NIK lintas properti: blacklist & belum terdaftar; tanpa izin → 403', async () => {
      const hit = await (
        await as('lia')
      )
        .get(`/api/v1/tenants/check-nik?nik=${NIK.hendra}`)
        .expect(200);
      expect(body(hit).data).toMatchObject({
        registered: true,
        tenant: { fullName: 'Hendra K.', blacklisted: true, inScope: false },
      });
      const miss = await (
        await as('lia')
      )
        .get(`/api/v1/tenants/check-nik?nik=${NIK.baru}`)
        .expect(200);
      expect(body(miss).data).toEqual({ registered: false, tenant: null });
      await (
        await as('andi')
      )
        .get(`/api/v1/tenants/check-nik?nik=${NIK.baru}`)
        .expect(403);
    });

    it('daftar tenant baru; NIK/no. HP ganda dan file salah peruntukan ditolak', async () => {
      const budi = await as('budi');
      const valid = {
        propertyId: ids.BGR,
        fullName: 'Tenant Uji Baru',
        nik: '3271 9999 0000 1234',
        phone: '+62 812-9999-1234',
        emergencyName: 'Ayah',
        emergencyPhone: '081300001234',
        ktpPhotoId: await file('ktp'),
        selfiePhotoId: await file('selfie'),
      };
      await budi
        .post('/api/v1/tenants')
        .send({ ...valid, ktpPhotoId: valid.selfiePhotoId })
        .expect(422);
      const res = await budi.post('/api/v1/tenants').send(valid).expect(201);
      ids.baru = body(res).data.id;
      const row = await prisma.tenant.findUniqueOrThrow({
        where: { id: ids.baru },
      });
      expect(row).toMatchObject({
        phone: '081299991234',
        nikLast4: '1234',
        propertyId: ids.BGR,
      });
      expect(row.nikEncrypted).not.toContain('1234');
      const dupNik = await budi
        .post('/api/v1/tenants')
        .send({ ...valid, phone: '081299990000' })
        .expect(409);
      expect(body(dupNik).error?.code).toBe('NIK_TAKEN');
      const dupPhone = await budi
        .post('/api/v1/tenants')
        .send({ ...valid, nik: '3271999900005678' })
        .expect(409);
      expect(body(dupPhone).error?.code).toBe('PHONE_TAKEN');
      await budi
        .post('/api/v1/tenants')
        .send({ ...valid, nik: '1234' })
        .expect(422);
      await (
        await as('lia')
      )
        .post('/api/v1/tenants')
        .send({ ...valid, nik: '3271999900009999', phone: '081299998888' })
        .expect(403);
    });
  });

  describe('S3-03 blacklist', () => {
    it('staff mengajukan dengan bukti → Owner menyetujui → BLACKLISTED', async () => {
      const yoga = await tenant('Yoga Firmansyah');
      const budi = await as('budi');
      const noEvidence = await budi
        .post(`/api/v1/tenants/${yoga.id}/blacklist`)
        .send({ reason: 'Merusak pintu kamar dua kali.' })
        .expect(422);
      expect(body(noEvidence).error?.code).toBe('EVIDENCE_REQUIRED');
      const evidence = await file('approval_attachment');
      const res = await budi
        .post(`/api/v1/tenants/${yoga.id}/blacklist`)
        .send({
          reason: 'Merusak pintu kamar dua kali.',
          attachmentIds: [evidence],
        })
        .expect(200);
      expect(body(res).data.status).toBe('PENDING_APPROVAL');
      const again = await budi
        .post(`/api/v1/tenants/${yoga.id}/blacklist`)
        .send({
          reason: 'Merusak pintu kamar dua kali.',
          attachmentIds: [evidence],
        })
        .expect(409);
      expect(body(again).error?.code).toBe('BLACKLIST_PENDING');
      await decide(body(res).data.approval.number, 'APPROVED');
      expect(
        (await prisma.tenant.findUniqueOrThrow({ where: { id: yoga.id } }))
          .status,
      ).toBe('BLACKLISTED');
    });

    it('Owner langsung; blacklist ulang → 409', async () => {
      const putri = await tenant('Putri Amelia');
      const rina = await as('rina');
      const res = await rina
        .post(`/api/v1/tenants/${putri.id}/blacklist`)
        .send({ reason: 'Menunggak tiga bulan berturut-turut.' })
        .expect(200);
      expect(body(res).data).toEqual({ status: 'BLACKLISTED', approval: null });
      const again = await rina
        .post(`/api/v1/tenants/${putri.id}/blacklist`)
        .send({ reason: 'Menunggak tiga bulan berturut-turut.' })
        .expect(409);
      expect(body(again).error?.code).toBe('ALREADY_BLACKLISTED');
    });
  });

  describe('S3-04 – S3-07 booking, hold, booking fee, PDF & aktivasi', () => {
    it('pratinjau: default dari pengaturan properti, ringkasan dihitung server', async () => {
      const r104 = await room('BGR', '104');
      const res = await (
        await as('budi')
      )
        .post('/api/v1/contracts/preview')
        .send({
          roomId: r104.id,
          startDate: start,
          months: 12,
          bookingFee: 500_000,
          discount: 150_000,
        })
        .expect(200);
      const rent = r104.monthlyPrice;
      expect(body(res).data).toMatchObject({
        terms: { deposit: 1_000_000, dueDay: 1, lateFeePerDay: 50_000 },
        summary: {
          firstMonthRent: rent - 150_000,
          payBeforeCheckIn: rent - 150_000 + 1_000_000 - 500_000,
          contractValue: rent * 12 - 150_000,
        },
        needsApproval: true,
        conflicts: [],
        problems: [],
      });
    });

    it('booking → Hold 24 jam, kamar Reserved; booking kedua & tanggal lampau ditolak', async () => {
      const r104 = await room('BGR', '104');
      const before = Date.now();
      const res = await book(
        'budi',
        {
          roomId: r104.id,
          tenantId: ids.baru,
          bookingFee: 500_000,
        },
        201,
      );
      const k = body(res).data;
      ids.k104 = k.id;
      expect(k).toMatchObject({
        status: 'HOLD',
        room: { number: '104', status: 'RESERVED' },
        summary: { months: 12, deposit: 1_000_000 },
      });
      const holdMs = Date.parse(k.holdUntil) - before;
      expect(holdMs).toBeGreaterThan(23.9 * 3_600_000);
      expect(holdMs).toBeLessThan(24.1 * 3_600_000);

      const second = await book(
        'budi',
        {
          roomId: r104.id,
          tenantId: ids.baru,
        },
        409,
      );
      expect(body(second).error?.code).toBe('ROOM_NOT_AVAILABLE');
      const past = await book(
        'budi',
        {
          roomId: r104.id,
          tenantId: ids.baru,
          startDate: addDays(jakartaDate(), -1),
        },
        422,
      );
      expect(body(past).error?.code).toBe('START_DATE_PAST');

      const avail = await (
        await as('budi')
      )
        .get(`/api/v1/rooms/${r104.id}/availability?start=${start}&months=1`)
        .expect(200);
      expect(body(avail).data).toMatchObject({
        available: false,
        conflicts: [{ status: 'HOLD' }],
      });
    });

    it('S3-04.1 exclusion constraint menolak kontrak tumpang tindih di database', async () => {
      const r104 = await room('BGR', '104');
      const existing = await prisma.contract.findUniqueOrThrow({
        where: { id: ids.k104 },
      });
      await expect(
        prisma.contract.create({
          data: {
            number: 'KTR-UJI-OVERLAP',
            tenantId: existing.tenantId,
            roomId: r104.id,
            startDate: new Date(addDays(start, 30)),
            endDate: new Date(addDays(start, 60)),
            months: 1,
            monthlyRent: 1,
            deposit: 0,
            dueDay: 1,
            lateFeePerDay: 0,
            status: 'HOLD',
          },
        }),
      ).rejects.toThrow(/contracts_no_overlap|23P01/);
    });

    it('S3-04.3 dua staff menyimpan bersamaan: satu berhasil, satu ditolak', async () => {
      const r108 = await room('CLD', '108');
      const sari = await tenant('Sari Wulandari');
      const rizky = await tenant('Rizky Hidayat');
      const results = await Promise.all([
        book('lia', { roomId: r108.id, tenantId: sari.id }),
        book('admin', { roomId: r108.id, tenantId: rizky.id }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(
        await prisma.contract.count({
          where: { roomId: r108.id, status: 'HOLD' },
        }),
      ).toBe(1);
    });

    it('booking fee → TTD → Active; PDF kontrak tersedia', async () => {
      const budi = await as('budi');
      const signed = await file('contract_signed');
      const early = await budi
        .post(`/api/v1/contracts/${ids.k104}/signed`)
        .send({ fileId: signed })
        .expect(409);
      expect(body(early).error?.code).toBe('BOOKING_FEE_UNPAID');
      const paid = await budi
        .post(`/api/v1/contracts/${ids.k104}/pay-fee`)
        .send({ method: 'CASH' })
        .expect(200);
      expect(body(paid).data).toMatchObject({
        status: 'AWAITING_SIGNATURE',
        bookingFeeMethod: 'CASH',
        holdUntil: null,
      });

      const pdf = await budi
        .get(`/api/v1/contracts/${ids.k104}/pdf`)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      expect(
        await prisma.auditLog.count({
          where: { action: 'Unduh PDF kontrak', entityId: ids.k104 },
        }),
      ).toBe(1);

      const active = await budi
        .post(`/api/v1/contracts/${ids.k104}/signed`)
        .send({ fileId: signed })
        .expect(200);
      expect(body(active).data).toMatchObject({
        status: 'ACTIVE',
        hasSignedFile: true,
        room: { status: 'RESERVED' },
      });
      await budi
        .post(`/api/v1/contracts/${ids.k104}/cancel`)
        .send({ reason: 'Uji batal' })
        .expect(409);
    });

    it('S3-06.3 hold kedaluwarsa → batal otomatis, kamar Available, audit oleh Sistem', async () => {
      const r205 = await room('CLD', '205');
      const gilang = await tenant('Gilang R.');
      const res = await book(
        'lia',
        {
          roomId: r205.id,
          tenantId: gilang.id,
          bookingFee: 300_000,
        },
        201,
      );
      const id = body(res).data.id;
      await prisma.contract.update({
        where: { id },
        data: { holdUntil: new Date(Date.now() - 60_000) },
      });
      const late = await (
        await as('lia')
      )
        .post(`/api/v1/contracts/${id}/pay-fee`)
        .send({ method: 'TRANSFER' })
        .expect(409);
      expect(body(late).error?.code).toBe('HOLD_EXPIRED');

      expect(await app.get(ContractsService).expireHolds()).toBe(1);
      const k = await prisma.contract.findUniqueOrThrow({ where: { id } });
      expect(k.status).toBe('CANCELLED');
      expect((await room('CLD', '205')).status).toBe('AVAILABLE');
      const log = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'Batalkan booking', entityId: id },
      });
      expect(log.actorLabel).toBe('Sistem');
    });

    it('S3-05.2 diskon di atas batas → Menunggu Approval → disetujui → Hold', async () => {
      const r205 = await room('CLD', '205');
      const gilang = await tenant('Gilang R.');
      const res = await book(
        'lia',
        {
          roomId: r205.id,
          tenantId: gilang.id,
          discount: 200_000,
          note: 'Promo akhir tahun.',
        },
        201,
      );
      const k = body(res).data;
      expect(k).toMatchObject({
        status: 'PENDING_APPROVAL',
        holdUntil: null,
        approval: { type: 'DISCOUNT', status: 'PENDING' },
        summary: { discount: 200_000 },
      });
      expect(k.approval.reason).toContain('Promo akhir tahun.');
      await (await as('lia')).get(`/api/v1/contracts/${k.id}/pdf`).expect(409);
      await decide(k.approval.number, 'APPROVED');
      const after = await (
        await as('lia')
      )
        .get(`/api/v1/contracts/${k.id}`)
        .expect(200);
      expect(body(after).data.status).toBe('HOLD');
      expect(body(after).data.holdUntil).not.toBeNull();

      await (
        await as('lia')
      )
        .post(`/api/v1/contracts/${k.id}/cancel`)
        .send({ reason: 'Calon penghuni batal pindah.' })
        .expect(200);
      expect((await room('CLD', '205')).status).toBe('AVAILABLE');
    });

    it('approval ditolak (AP-030) → kontrak batal, kamar Available', async () => {
      await decide('AP-030', 'REJECTED', 'Diskon terlalu besar');
      const nadia = await prisma.contract.findFirstOrThrow({
        where: { tenant: { fullName: 'Nadia Putri' } },
      });
      expect(nadia.status).toBe('CANCELLED');
      expect(nadia.cancelledReason).toContain('Diskon terlalu besar');
      expect((await room('BGR', '302')).status).toBe('AVAILABLE');
    });

    it('BR-17 tenant blacklist → booking menunggu approval Owner', async () => {
      const r302 = await room('BGR', '302');
      const hendra = await tenant('Hendra K.');
      const res = await book(
        'budi',
        {
          roomId: r302.id,
          tenantId: hendra.id,
        },
        201,
      );
      expect(body(res).data).toMatchObject({
        status: 'PENDING_APPROVAL',
        approval: { type: 'BLACKLIST_BOOKING' },
      });
    });

    it('tanpa izin booking → 403', async () => {
      const r302 = await room('BGR', '302');
      await (
        await as('andi')
      )
        .post('/api/v1/contracts')
        .send({
          roomId: r302.id,
          tenantId: ids.baru,
          startDate: start,
          months: 1,
        })
        .expect(403);
    });
  });

  describe('S3-08 daftar kontrak & kontrak akan habis', () => {
    it('Owner melihat daftar kontrak (mode lihat)', async () => {
      const res = await (
        await as('rina')
      )
        .get('/api/v1/contracts?status=RUNNING&pageSize=5')
        .expect(200);
      expect(body(res).data.length).toBe(5);
      expect(body(res).data[0]).toMatchObject({
        status: 'RUNNING',
        canManage: false,
      });
    });

    it('?expiring=30 sesuai data, urut tanggal berakhir, dibatasi cakupan', async () => {
      const today = jakartaDate();
      const expected = await prisma.contract.count({
        where: {
          status: { in: ['ACTIVE', 'RUNNING'] },
          endDate: {
            gte: new Date(today),
            lte: new Date(addDays(today, 30)),
          },
          room: { propertyId: ids.BGR },
        },
      });
      const res = await (
        await as('budi')
      )
        .get('/api/v1/contracts?expiring=30&pageSize=100')
        .expect(200);
      const items = body(res).data;
      expect(items).toHaveLength(expected);
      expect(items.every((c: any) => c.property.code === 'BGR')).toBe(true);
      const ends = items.map((c: any) => c.endDate);
      expect([...ends].sort()).toEqual(ends);
    });
  });
});

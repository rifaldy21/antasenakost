/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return */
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
  error?: { code: string; message: string; details?: any };
}
const body = (res: request.Response) => res.body as Body;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const binary = (res: request.Response, cb: (e: null, b: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

// Sprint 5: check-in / check-out & perpanjangan.
describe('Check-in, Check-out & Perpanjangan (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let contracts: ContractsService;
  const agents: Record<string, ReturnType<typeof request.agent>> = {};
  const today = jakartaDate();

  const as = async (who: string) => {
    if (agents[who]) return agents[who];
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/v1/auth/login')
      .send({ email: `${who}@antasena.id`, password: 'demo1234' })
      .expect(200);
    return (agents[who] = agent);
  };
  const contractOf = (code: string, room: string) =>
    prisma.contract.findFirstOrThrow({
      where: {
        status: { in: ['ACTIVE', 'RUNNING'] },
        renewedFromId: null,
        room: { number: room, property: { code } },
      },
      include: { tenant: true, room: true },
    });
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
  const photos = (n: number) =>
    Promise.all(Array.from({ length: n }, () => file('inspection_photo')));
  /** Item checkout dari template server dengan biaya kerusakan per nama. */
  const checkoutItems = async (
    who: string,
    id: string,
    damage: Record<string, number> = {},
  ) => {
    const form = body(
      await (await as(who)).get(`/api/v1/contracts/${id}/checkout`).expect(200),
    ).data;
    return form.items.map((i: any) => ({
      name: i.name,
      condition: damage[i.name] ? 'MAJOR_DAMAGE' : 'GOOD',
      damageCost: damage[i.name] ?? 0,
    }));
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
    contracts = app.get(ContractsService);
  }, 120_000);

  afterAll(async () => {
    await app.close();
  });

  describe('S5-01 jadwal', () => {
    it('staff melihat check-in & check-out propertinya; hari ini dihitung', async () => {
      const lia = body(
        await (await as('lia')).get('/api/v1/inspections/today').expect(200),
      ).data;
      expect(lia.date).toBe(today);
      const cin = lia.checkins.find((x: any) => x.room.number === '204');
      expect(cin).toMatchObject({
        kind: 'CHECKIN',
        date: today,
        when: 'today',
        firstInvoice: { status: 'PAID' },
        canHandle: true,
      });
      expect(lia.counts.checkinToday).toBeGreaterThanOrEqual(1);
      expect(lia.checkins.every((x: any) => x.property.code === 'CLD')).toBe(
        true,
      );

      const budi = body(
        await (await as('budi')).get('/api/v1/inspections/today').expect(200),
      ).data;
      const out = budi.checkouts.find((x: any) => x.room.number === '203');
      expect(out).toMatchObject({ kind: 'CHECKOUT', date: today });
      expect(budi.counts.checkoutToday).toBeGreaterThanOrEqual(1);
      expect(budi.checkins.some((x: any) => x.room.number === '204')).toBe(
        false,
      );
    });
  });

  describe('S5-02/03 check-in', () => {
    it('syarat dari server; gagal bila invoice pertama belum lunas, foto < 3, atau checklist kurang', async () => {
      const lia = await as('lia');
      const k = await contractOf('CLD', '204');
      const form = body(
        await lia.get(`/api/v1/contracts/${k.id}/checkin`).expect(200),
      ).data;
      expect(form.requirements.every((r: any) => r.ok)).toBe(true);
      expect(form.items.slice(0, 3)).toEqual([
        'Pintu & kunci',
        'Dinding & lantai',
        'Lampu & stop kontak',
      ]);
      expect(form.minPhotos).toBe(3);
      const items = form.items.map((name: string) => ({
        name,
        condition: 'GOOD',
      }));

      const few = await lia
        .post(`/api/v1/contracts/${k.id}/checkin`)
        .send({ items, photoIds: await photos(2) })
        .expect(422);
      expect(body(few).error?.code).toBe('PHOTOS_REQUIRED');

      const missing = await lia
        .post(`/api/v1/contracts/${k.id}/checkin`)
        .send({ items: items.slice(1), photoIds: await photos(3) })
        .expect(422);
      expect(body(missing).error?.code).toBe('CHECKLIST_INCOMPLETE');

      const first = await prisma.invoice.findFirstOrThrow({
        where: { contractId: k.id },
      });
      await prisma.invoice.update({
        where: { id: first.id },
        data: { status: 'UNPAID' },
      });
      const unpaid = await lia
        .post(`/api/v1/contracts/${k.id}/checkin`)
        .send({ items, photoIds: await photos(3) })
        .expect(422);
      expect(body(unpaid).error?.code).toBe('CHECKIN_REQUIREMENTS');
      expect(body(unpaid).error?.details.failed.map((f: any) => f.key)).toEqual(
        ['first_invoice_paid'],
      );
      await prisma.invoice.update({
        where: { id: first.id },
        data: { status: 'PAID' },
      });

      await (
        await as('budi')
      )
        .post(`/api/v1/contracts/${k.id}/checkin`)
        .send({ items, photoIds: await photos(3) })
        .expect(404);
    });

    it('check-in sukses → kontrak Running, kamar Occupied, tenant Active; tidak bisa dua kali; berita acara PDF', async () => {
      const lia = await as('lia');
      const k = await contractOf('CLD', '204');
      const form = body(
        await lia.get(`/api/v1/contracts/${k.id}/checkin`).expect(200),
      ).data;
      const items = form.items.map((name: string, i: number) => ({
        name,
        condition: i === 0 ? 'MINOR_DAMAGE' : 'GOOD',
        note: i === 0 ? 'Gagang pintu agak longgar' : undefined,
      }));
      const key = randomUUID();
      const res = await lia
        .post(`/api/v1/contracts/${k.id}/checkin`)
        .send({ items, photoIds: await photos(3), idempotencyKey: key })
        .expect(200);
      const d = body(res).data;
      expect(d.contract).toMatchObject({
        status: 'RUNNING',
        room: { status: 'OCCUPIED' },
      });
      expect(d.inspection).toMatchObject({ type: 'CHECKIN', photoCount: 3 });
      expect(d.inspection.items[0]).toMatchObject({
        name: 'Pintu & kunci',
        condition: 'MINOR_DAMAGE',
      });
      const tenant = await prisma.tenant.findUniqueOrThrow({
        where: { id: k.tenantId },
      });
      expect(tenant.status).toBe('ACTIVE');

      // Kiriman ulang dari perangkat offline (kunci sama) tidak dobel.
      await lia
        .post(`/api/v1/contracts/${k.id}/checkin`)
        .send({ items, photoIds: await photos(3), idempotencyKey: key })
        .expect(200);
      expect(
        await prisma.inspection.count({ where: { contractId: k.id } }),
      ).toBe(1);
      const again = await lia
        .post(`/api/v1/contracts/${k.id}/checkin`)
        .send({ items, photoIds: await photos(3) })
        .expect(409);
      expect(body(again).error?.code).toBe('ALREADY_CHECKED_IN');

      const pdf = await lia
        .get(`/api/v1/inspections/${d.inspection.id}/pdf`)
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      await (
        await as('budi')
      )
        .get(`/api/v1/inspections/${d.inspection.id}/pdf`)
        .expect(404);

      // Template checkout memakai kondisi saat check-in.
      const out = body(
        await lia.get(`/api/v1/contracts/${k.id}/checkout`).expect(200),
      ).data;
      expect(out.items[0]).toMatchObject({
        name: 'Pintu & kunci',
        checkinCondition: 'MINOR_DAMAGE',
      });
      expect(out.checkinInspectionId).toBe(d.inspection.id);
    });
  });

  describe('S5-04/05 check-out & deposit', () => {
    it('refund positif → menunggu approval Owner → dicatat dibayar', async () => {
      const budi = await as('budi');
      const k = await contractOf('BGR', '203');
      const items = await checkoutItems('budi', k.id, {
        'Pintu & kunci': 200_000,
      });
      const preview = body(
        await budi
          .post(`/api/v1/contracts/${k.id}/checkout/preview`)
          .send({ items })
          .expect(200),
      ).data;
      expect(preview).toMatchObject({
        deposit: 1_000_000,
        damageTotal: 200_000,
        arrearsTotal: 0,
        refund: 800_000,
        needsApproval: true,
      });

      const res = await budi
        .post(`/api/v1/contracts/${k.id}/checkout`)
        .send({ items, photoIds: await photos(1), note: 'Kunci dikembalikan' })
        .expect(200);
      const d = body(res).data;
      expect(d.contract).toMatchObject({
        status: 'COMPLETED',
        room: { status: 'CLEANING' },
      });
      expect(d.settlement).toMatchObject({
        refund: 800_000,
        paidAt: null,
        approval: { status: 'PENDING' },
        canPayRefund: false,
      });
      expect(
        (await prisma.tenant.findUniqueOrThrow({ where: { id: k.tenantId } }))
          .status,
      ).toBe('CHECKED_OUT');

      const early = await budi
        .post(`/api/v1/contracts/${k.id}/refund-paid`)
        .send({ method: 'TRANSFER' })
        .expect(409);
      expect(body(early).error?.code).toBe('APPROVAL_PENDING');

      await (
        await as('rina')
      )
        .post(`/api/v1/approvals/${d.settlement.approval.id}/decide`)
        .send({ decision: 'APPROVED' })
        .expect(200);
      const paid = await budi
        .post(`/api/v1/contracts/${k.id}/refund-paid`)
        .send({ method: 'TRANSFER' })
        .expect(200);
      expect(body(paid).data.settlement).toMatchObject({
        refundMethod: 'TRANSFER',
        canPayRefund: false,
      });
      expect(body(paid).data.settlement.paidAt).not.toBeNull();
      const twice = await budi
        .post(`/api/v1/contracts/${k.id}/refund-paid`)
        .send({ method: 'TRANSFER' })
        .expect(409);
      expect(body(twice).error?.code).toBe('REFUND_PAID');

      const again = await budi
        .post(`/api/v1/contracts/${k.id}/checkout`)
        .send({ items })
        .expect(409);
      expect(body(again).error?.code).toBe('INVALID_CONTRACT_STATE');

      const ins = await prisma.inspection.findFirstOrThrow({
        where: { contractId: k.id, type: 'CHECKOUT' },
      });
      const pdf = await budi
        .get(`/api/v1/inspections/${ins.id}/pdf`)
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    });

    it('tunggakan ≤ deposit → invoice dilunasi dari deposit', async () => {
      const budi = await as('budi');
      const k = await contractOf('BGR', '108');
      await prisma.contract.update({
        where: { id: k.id },
        data: { deposit: 3_000_000 },
      });
      const items = await checkoutItems('budi', k.id);
      const res = await budi
        .post(`/api/v1/contracts/${k.id}/checkout`)
        .send({ items })
        .expect(200);
      const s = body(res).data.settlement;
      const inv = await prisma.invoice.findUniqueOrThrow({
        where: { number: 'INV-BGR-2612-108' },
        include: { payments: true },
      });
      expect(inv.status).toBe('PAID');
      expect(inv.payments.at(-1)).toMatchObject({
        method: 'DEPOSIT',
        status: 'APPROVED',
        amount: inv.total,
      });
      expect(s).toMatchObject({
        arrearsTotal: inv.total,
        refund: 3_000_000 - inv.total,
        approval: { status: 'PENDING' },
      });
    });

    it('refund nol → selesai tanpa approval', async () => {
      const k = await contractOf('BGR', '101');
      const items = await checkoutItems('budi', k.id, {
        'Dinding & lantai': 1_000_000,
      });
      const res = await (
        await as('budi')
      )
        .post(`/api/v1/contracts/${k.id}/checkout`)
        .send({ items })
        .expect(200);
      const s = body(res).data.settlement;
      expect(s).toMatchObject({ refund: 0, approval: null });
      expect(s.paidAt).not.toBeNull();
    });

    it('tunggakan > deposit → invoice kekurangan, invoice lama dibatalkan', async () => {
      const k = await contractOf('BGR', '205');
      const before = await prisma.invoice.findUniqueOrThrow({
        where: { number: 'INV-BGR-2612-205' },
      });
      const items = await checkoutItems('budi', k.id, {
        'Lampu & stop kontak': 150_000,
      });
      const res = await (
        await as('budi')
      )
        .post(`/api/v1/contracts/${k.id}/checkout`)
        .send({ items })
        .expect(200);
      const s = body(res).data.settlement;
      const old = await prisma.invoice.findUniqueOrThrow({
        where: { id: before.id },
      });
      expect(old.status).toBe('CANCELLED');
      expect(s.refund).toBe(1_000_000 - 150_000 - s.arrearsTotal);
      expect(s.refund).toBeLessThan(0);
      expect(s.shortfallInvoice).toMatchObject({
        number: 'INV-BGR-2612-205-KRG',
        total: -s.refund,
        status: 'UNPAID',
      });
      const shortfall = await prisma.invoice.findUniqueOrThrow({
        where: { id: s.shortfallInvoice.id },
        include: { lines: true },
      });
      expect(shortfall.kind).toBe('SHORTFALL');
      expect(shortfall.lines.reduce((a, l) => a + l.amount, 0)).toBe(
        shortfall.total,
      );
      expect(s.approval).toBeNull();
    });

    it('bukti transfer menunggu verifikasi memblokir check-out', async () => {
      const k = await contractOf('BGR', '210');
      const items = await checkoutItems('budi', k.id);
      const res = await (
        await as('budi')
      )
        .post(`/api/v1/contracts/${k.id}/checkout`)
        .send({ items })
        .expect(409);
      expect(body(res).error?.code).toBe('PAYMENT_PENDING');
    });
  });

  describe('S5-05 alur penuh', () => {
    it('kamar yang baru check-in bisa check-out: deposit penuh kembali, kamar Cleaning', async () => {
      const lia = await as('lia');
      const k = await prisma.contract.findFirstOrThrow({
        where: {
          status: 'RUNNING',
          room: { number: '204', property: { code: 'CLD' } },
        },
      });
      const items = await checkoutItems('lia', k.id);
      expect(items.find((i: any) => i.name === 'Pintu & kunci')).toBeDefined();
      const res = await lia
        .post(`/api/v1/contracts/${k.id}/checkout`)
        .send({ items })
        .expect(200);
      expect(body(res).data).toMatchObject({
        contract: { status: 'COMPLETED', room: { status: 'CLEANING' } },
        settlement: { refund: k.deposit, arrearsTotal: 0, damageTotal: 0 },
      });
    });
  });

  describe('S5-06 perpanjangan', () => {
    let oldId: string;
    let renewalId: string;

    it('perpanjang → menunggu TTD; tidak bisa dua kali', async () => {
      const lia = await as('lia');
      const k = await contractOf('CLD', '107');
      oldId = k.id;
      const terms = body(
        await lia.get(`/api/v1/contracts/${k.id}/renewal`).expect(200),
      ).data;
      expect(terms).toMatchObject({
        startDate: iso(k.endDate),
        deposit: k.deposit,
      });
      const res = await lia
        .post(`/api/v1/contracts/${k.id}/renew`)
        .send({ months: 6 })
        .expect(201);
      const d = body(res).data;
      renewalId = d.id;
      expect(d).toMatchObject({
        status: 'AWAITING_SIGNATURE',
        startDate: iso(k.endDate),
        bookingFee: 0,
        renewedFrom: { id: k.id },
      });
      const twice = await lia
        .post(`/api/v1/contracts/${k.id}/renew`)
        .send({ months: 6 })
        .expect(409);
      expect(body(twice).error?.code).toBe('ALREADY_RENEWED');
    });

    it('TTD → Active, invoice pertama tanpa deposit; check-out lama diblokir; job harian melanjutkan', async () => {
      const lia = await as('lia');
      await lia
        .post(`/api/v1/contracts/${renewalId}/signed`)
        .send({ fileId: await file('contract_signed') })
        .expect(200);
      const r = await prisma.contract.findUniqueOrThrow({
        where: { id: renewalId },
        include: { invoices: { include: { lines: true } } },
      });
      expect(r.status).toBe('ACTIVE');
      expect(r.invoices).toHaveLength(1);
      expect(r.invoices[0].lines.map((l) => l.type)).not.toContain('DEPOSIT');

      // Jadwal: tidak muncul sebagai check-in maupun check-out.
      const sched = body(
        await lia.get('/api/v1/inspections/today?days=31').expect(200),
      ).data;
      expect(sched.checkins.some((x: any) => x.contractId === renewalId)).toBe(
        false,
      );
      expect(sched.checkouts.some((x: any) => x.contractId === oldId)).toBe(
        false,
      );

      const items = await checkoutItems('lia', oldId);
      const blocked = await lia
        .post(`/api/v1/contracts/${oldId}/checkout`)
        .send({ items })
        .expect(409);
      expect(body(blocked).error?.code).toBe('CONTRACT_RENEWED');

      expect(await contracts.rollRenewals(iso(r.startDate))).toBe(1);
      const [old, next] = await Promise.all([
        prisma.contract.findUniqueOrThrow({ where: { id: oldId } }),
        prisma.contract.findUniqueOrThrow({ where: { id: renewalId } }),
      ]);
      expect(old.status).toBe('COMPLETED');
      expect(next.status).toBe('RUNNING');
    });

    it('check-out sebelum perpanjangan ditandatangani → perpanjangan dibatalkan', async () => {
      const budi = await as('budi');
      const k = await contractOf('BGR', '209');
      const r = body(
        await budi
          .post(`/api/v1/contracts/${k.id}/renew`)
          .send({ months: 12 })
          .expect(201),
      ).data;
      const items = await checkoutItems('budi', k.id);
      await budi
        .post(`/api/v1/contracts/${k.id}/checkout`)
        .send({ items })
        .expect(200);
      const cancelled = await prisma.contract.findUniqueOrThrow({
        where: { id: r.id },
      });
      expect(cancelled.status).toBe('CANCELLED');
      expect(cancelled.renewedFromId).toBeNull();
    });
  });
});

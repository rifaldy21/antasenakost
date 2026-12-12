/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import {
  addDays,
  issueDateOf,
  lateDays,
  nextCycle,
  shiftPeriod,
} from '../src/billing/billing-rules';
import { InvoicesService } from '../src/billing/invoices.service';
import { jakartaDate } from '../src/common/time/jakarta';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

interface Body {
  data?: any;
  meta?: any;
  error?: { code: string; message: string; details?: any };
}
const body = (res: request.Response) => res.body as Body;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const sum = (lines: { amount: number }[]) =>
  lines.reduce((s, l) => s + l.amount, 0);

// Sprint 4: tagihan & pembayaran.
describe('Tagihan & Pembayaran (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let invoices: InvoicesService;
  const agents: Record<string, ReturnType<typeof request.agent>> = {};
  const today = jakartaDate();
  /** Invoice bulan depan yang diterbitkan job di S4-01 (nomor kamar → id). */
  const next: Record<string, string> = {};

  const as = async (who: string) => {
    if (agents[who]) return agents[who];
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/v1/auth/login')
      .send({ email: `${who}@antasena.id`, password: 'demo1234' })
      .expect(200);
    return (agents[who] = agent);
  };
  const inv = (number: string) =>
    prisma.invoice.findUniqueOrThrow({
      where: { number },
      include: { lines: true, payments: true },
    });
  const contractOf = (code: string, room: string) =>
    prisma.contract.findFirstOrThrow({
      where: {
        status: { in: ['ACTIVE', 'RUNNING'] },
        room: { number: room, property: { code } },
      },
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
  const decide = async (subjectId: string, type: string) => {
    const ap = await prisma.approvalRequest.findFirstOrThrow({
      where: { subjectId, type: type as never, status: 'PENDING' },
    });
    await (
      await as('rina')
    )
      .post(`/api/v1/approvals/${ap.id}/decide`)
      .send({ decision: 'APPROVED' })
      .expect(200);
    return ap;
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
    invoices = app.get(InvoicesService);
  }, 120_000);

  afterAll(async () => {
    await app.close();
  });

  describe('S4-03 daftar & detail', () => {
    it('staff hanya melihat invoice propertinya; hitungan tab sesuai daftar', async () => {
      const budi = await as('budi');
      const res = await budi.get('/api/v1/invoices?pageSize=100').expect(200);
      const items = body(res).data;
      expect(items.length).toBeGreaterThan(0);
      expect(items.every((i: any) => i.property.code === 'BGR')).toBe(true);
      const counts = body(
        await budi.get('/api/v1/invoices/counts').expect(200),
      ).data;
      // Seed berisi riwayat 6 bulan (S6), jadi daftar penuh dipaginasi: bandingkan dengan meta.total.
      expect(counts.ALL).toBe(body(res).meta.total);
      const overdue = body(
        await budi
          .get('/api/v1/invoices?status=OVERDUE&pageSize=100')
          .expect(200),
      ).data.length;
      expect(counts.OVERDUE).toBe(overdue);
      const tab = await budi
        .get('/api/v1/invoices?status=OVERDUE&pageSize=100')
        .expect(200);
      expect(body(tab).data).toHaveLength(overdue);

      const cld = await inv('INV-CLD-2612-106');
      await budi.get(`/api/v1/invoices/${cld.id}`).expect(404);
    });

    it('detail: total = jumlah baris; denda Dimas dihitung per hari; Owner mode lihat', async () => {
      const dimas = await inv('INV-BGR-2612-205');
      const res = await (
        await as('budi')
      )
        .get(`/api/v1/invoices/${dimas.id}`)
        .expect(200);
      const d = body(res).data;
      expect(d.total).toBe(sum(d.lines));
      const days = lateDays('2026-12-01', today);
      expect(d.lateFee).toMatchObject({
        days,
        perDay: 50_000,
        fee: days * 50_000,
      });
      expect(d.lines.map((l: any) => l.type)).toEqual(['RENT', 'LATE_FEE']);
      expect(d.can).toMatchObject({ pay: true, adjust: 'request' });

      const owner = body(
        await (
          await as('rina')
        )
          .get(`/api/v1/invoices/${dimas.id}`)
          .expect(200),
      ).data;
      expect(owner.can).toMatchObject({
        pay: false,
        verify: false,
        adjust: null,
        creditNote: false,
      });
    });

    it('FR-M7-14 jadwal terbit berikutnya', async () => {
      const res = await (
        await as('budi')
      )
        .get('/api/v1/invoices/schedule')
        .expect(200);
      const rows = body(res).data;
      expect(rows.length).toBeGreaterThan(0);
      expect(rows[0].issueDate > today).toBe(true);
      expect(rows[0].count).toBeGreaterThan(0);
      expect(rows[0].periodLabel).toMatch(/\d{4}$/);
    });
  });

  describe('S4-01 penerbitan', () => {
    it('job menerbitkan invoice bulan berikutnya pada H-7 dan idempoten', async () => {
      const john = await contractOf('BGR', '101');
      const cycle = nextCycle(
        {
          startDate: iso(john.startDate),
          months: john.months,
          dueDay: john.dueDay,
        },
        today,
        7,
      )!;
      const issueDate = issueDateOf(cycle.dueDate, 7);
      const before = await prisma.invoice.count();
      expect(await invoices.issueDue(addDays(issueDate, -1))).toBe(0);
      const n = await invoices.issueDue(issueDate);
      expect(n).toBeGreaterThan(0);
      expect(await prisma.invoice.count()).toBe(before + n);
      // Dijalankan ulang: tidak ada invoice ganda.
      expect(await invoices.issueDue(issueDate)).toBe(0);
      expect(await prisma.invoice.count()).toBe(before + n);

      const row = await inv(`INV-BGR-${cycle.period}-101`);
      expect(iso(row.dueDate)).toBe(cycle.dueDate);
      expect(iso(row.issueDate)).toBe(issueDate);
      expect(row.status).toBe('UNPAID');
      expect(row.lines.map((l) => l.type)).toEqual(['RENT']);
      expect(row.total).toBe(john.monthlyRent);
      for (const room of ['101', '209'])
        next[room] = (await inv(`INV-BGR-${cycle.period}-${room}`)).id;
      next.period = cycle.period;
      const audit = await prisma.auditLog.findFirst({
        where: { entityId: row.id, action: 'Terbitkan invoice' },
      });
      expect(audit?.actorLabel).toBe('Sistem');
    });

    it('kontrak aktif → invoice pertama = sewa − diskon + deposit − booking fee', async () => {
      const room = await prisma.room.findFirstOrThrow({
        where: { status: 'AVAILABLE', property: { code: 'BGR' } },
      });
      const tenant = await prisma.tenant.findFirstOrThrow({
        where: { fullName: 'Rudi Hartono' },
      });
      const budi = await as('budi');
      const start = addDays(today, 5);
      const k = body(
        await budi
          .post('/api/v1/contracts')
          .send({
            roomId: room.id,
            tenantId: tenant.id,
            startDate: start,
            months: 6,
            deposit: 1_000_000,
            bookingFee: 500_000,
            discount: 50_000,
          })
          .expect(201),
      ).data;
      await budi
        .post(`/api/v1/contracts/${k.id}/pay-fee`)
        .send({ method: 'CASH' })
        .expect(200);
      expect(await prisma.invoice.count({ where: { contractId: k.id } })).toBe(
        0,
      );
      await budi
        .post(`/api/v1/contracts/${k.id}/signed`)
        .send({ fileId: await file('contract_signed') })
        .expect(200);
      const res = await budi
        .get(`/api/v1/invoices?contract=${k.id}`)
        .expect(200);
      expect(body(res).data).toHaveLength(1);
      const first = body(
        await budi.get(`/api/v1/invoices/${body(res).data[0].id}`).expect(200),
      ).data;
      expect(first).toMatchObject({
        dueDate: start,
        status: 'UNPAID',
        total: k.summary.payBeforeCheckIn,
      });
      expect(first.lines.map((l: any) => [l.type, l.amount])).toEqual([
        ['RENT', room.monthlyPrice],
        ['DEPOSIT', 1_000_000],
        ['DISCOUNT', -50_000],
        ['BOOKING_FEE_CREDIT', -500_000],
      ]);
      expect(first.number).toBe(
        `INV-BGR-${start.slice(2, 4)}${start.slice(5, 7)}-${room.number}`,
      );
    });
  });

  describe('S4-04 pembayaran', () => {
    it('tunai → langsung Paid dengan kuitansi; tidak bisa dibayar dua kali', async () => {
      const andiS = await inv('INV-BGR-2612-301');
      const budi = await as('budi');
      const d = body(
        await budi
          .post(`/api/v1/invoices/${andiS.id}/payments`)
          .send({ method: 'CASH' })
          .expect(201),
      ).data;
      expect(d).toMatchObject({
        status: 'PAID',
        receiptNo: 'KWT-BGR-2612-301',
      });
      expect(d.payments[0]).toMatchObject({
        method: 'CASH',
        status: 'APPROVED',
        amount: d.total,
        verifiedBy: { name: 'Budi' },
      });
      const again = await budi
        .post(`/api/v1/invoices/${andiS.id}/payments`)
        .send({ method: 'CASH' })
        .expect(409);
      expect(body(again).error?.code).toBe('INVALID_INVOICE_STATE');

      const pdf = await budi
        .get(`/api/v1/invoices/${andiS.id}/receipt`)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(pdf.headers['content-type']).toContain('application/pdf');
      expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    });

    it('kuitansi belum tersedia untuk invoice belum lunas', async () => {
      const dimas = await inv('INV-BGR-2612-205');
      const res = await (
        await as('budi')
      )
        .get(`/api/v1/invoices/${dimas.id}/receipt`)
        .expect(409);
      expect(body(res).error?.code).toBe('INVALID_INVOICE_STATE');
    });

    it('verifikasi bukti transfer Pending → Paid; tidak bisa diverifikasi dua kali', async () => {
      const fajar = await inv('INV-BGR-2612-210');
      const pay = fajar.payments[0];
      const budi = await as('budi');
      const d = body(
        await budi.post(`/api/v1/payments/${pay.id}/approve`).expect(200),
      ).data;
      expect(d).toMatchObject({
        status: 'PAID',
        receiptNo: 'KWT-BGR-2612-210',
      });
      const again = await budi
        .post(`/api/v1/payments/${pay.id}/approve`)
        .expect(409);
      expect(body(again).error?.code).toBe('PAYMENT_DECIDED');
    });

    it('bukti transfer wajib; denda berhenti saat Pending; tolak wajib alasan → Overdue (T-16)', async () => {
      const melati = await inv('INV-BGR-2612-108');
      const budi = await as('budi');
      const noProof = await budi
        .post(`/api/v1/invoices/${melati.id}/payments`)
        .send({ method: 'TRANSFER' })
        .expect(422);
      expect(body(noProof).error?.code).toBe('PROOF_REQUIRED');

      const pending = body(
        await budi
          .post(`/api/v1/invoices/${melati.id}/payments`)
          .send({
            method: 'TRANSFER',
            proofFileId: await file('payment_proof'),
          })
          .expect(201),
      ).data;
      expect(pending.status).toBe('PENDING');
      const payId = pending.payments[0].id;
      const dup = await budi
        .post(`/api/v1/invoices/${melati.id}/payments`)
        .send({ method: 'CASH' })
        .expect(409);
      expect(body(dup).error?.code).toBe('PAYMENT_PENDING');
      const proof = await budi
        .get(`/api/v1/payments/${payId}/proof`)
        .expect(200);
      expect(body(proof).data.url).toContain('payment_proof');

      // Job hari-hari berikutnya: invoice Pending tidak ikut dihitung ulang.
      await invoices.refreshOverdue(addDays(today, 3));
      expect((await inv(melati.number)).total).toBe(pending.total);

      await budi
        .post(`/api/v1/payments/${payId}/reject`)
        .send({ reason: '' })
        .expect(422);
      const rejected = body(
        await budi
          .post(`/api/v1/payments/${payId}/reject`)
          .send({ reason: 'Nominal transfer kurang Rp 3.000.' })
          .expect(200),
      ).data;
      expect(rejected.status).toBe('OVERDUE');
      expect(rejected.payments[0]).toMatchObject({
        status: 'REJECTED',
        rejectReason: 'Nominal transfer kurang Rp 3.000.',
      });
      // Hari-hari selama Pending tidak didenda; setelah ditolak denda berjalan lagi.
      const frozen = lateDays('2026-12-10', today);
      expect(rejected.lateFee.days).toBe(frozen);
      await invoices.refreshOverdue(addDays(today, 2));
      expect((await inv(melati.number)).lateDays).toBe(frozen + 2);
      await invoices.refreshOverdue(today);
    });

    it('T-16: bukti ditolak sebelum jatuh tempo → Unpaid', async () => {
      const id = next['209'];
      const budi = await as('budi');
      const d = body(
        await budi
          .post(`/api/v1/invoices/${id}/payments`)
          .send({
            method: 'TRANSFER',
            proofFileId: await file('payment_proof'),
          })
          .expect(201),
      ).data;
      const res = await budi
        .post(`/api/v1/payments/${d.payments[0].id}/reject`)
        .send({ reason: 'Foto bukti buram.' })
        .expect(200);
      expect(body(res).data.status).toBe('UNPAID');
    });

    it('staff tanpa izin pembayaran ditolak', async () => {
      const dimas = await inv('INV-BGR-2612-205');
      await (
        await as('andi')
      )
        .post(`/api/v1/invoices/${dimas.id}/payments`)
        .send({ method: 'CASH' })
        .expect(403);
    });
  });

  describe('S4-05 overdue & denda', () => {
    it('job harian idempoten; denda bertambah per hari', async () => {
      const dimas = await inv('INV-BGR-2612-205');
      await invoices.refreshOverdue(today);
      const a = await inv(dimas.number);
      await invoices.refreshOverdue(today);
      expect((await inv(dimas.number)).total).toBe(a.total);
      await invoices.refreshOverdue(addDays(today, 1));
      expect((await inv(dimas.number)).total).toBe(a.total + 50_000);
      await invoices.refreshOverdue(today);
      expect((await inv(dimas.number)).total).toBe(a.total);
    });

    it('invoice belum jatuh tempo menjadi Overdue setelah lewat', async () => {
      const row = await prisma.invoice.findUniqueOrThrow({
        where: { id: next['101'] },
      });
      await invoices.refreshOverdue(addDays(iso(row.dueDate), 2));
      const after = await inv(row.number);
      expect(after.status).toBe('OVERDUE');
      expect(after.lateDays).toBe(2);
      // Dihitung ulang per hari ini: belum jatuh tempo lagi → Unpaid tanpa denda.
      await invoices.refreshOverdue(today);
      await prisma.$transaction(async (tx) =>
        invoices.refresh(tx, await invoices.lockInvoice(tx, row.id), today),
      );
      const back = await inv(row.number);
      expect(back).toMatchObject({
        status: 'UNPAID',
        lateDays: 0,
        total: row.total,
      });
    });
  });

  describe('S4-02 meter listrik & air', () => {
    it('lembar meter menandai kamar yang belum dicatat; meter mundur ditolak; catatan memperbarui invoice terbuka', async () => {
      const budi = await as('budi');
      const prop = await prisma.property.findUniqueOrThrow({
        where: { code: 'BGR' },
        include: { setting: true },
      });
      const period = next.period;
      const sheet = body(
        await budi
          .get(
            `/api/v1/meter-readings/sheet?property=${prop.id}&period=${period}`,
          )
          .expect(200),
      ).data;
      const row101 = sheet.rows.find((r: any) => r.room.number === '101');
      expect(row101).toMatchObject({
        billed: true,
        missing: true,
        reading: null,
      });
      expect(row101.invoice?.id).toBe(next['101']);
      const prev = await prisma.meterReading.findFirstOrThrow({
        where: { room: { number: '101', propertyId: prop.id }, period: '2612' },
      });
      expect(row101.prevEndKwh).toBe(prev.endKwh);

      const back = await budi
        .post('/api/v1/meter-readings')
        .send({ roomId: row101.room.id, period, endKwh: prev.endKwh - 1 })
        .expect(422);
      expect(body(back).error?.code).toBe('METER_BACKWARDS');

      const ok = body(
        await budi
          .post('/api/v1/meter-readings')
          .send({
            roomId: row101.room.id,
            period,
            endKwh: prev.endKwh + 80,
            photoId: await file('meter_photo'),
          })
          .expect(200),
      ).data;
      expect(ok).toMatchObject({
        startKwh: prev.endKwh,
        usage: 80,
        amount: 80 * prop.setting!.electricityTariff!,
        waterAmount: prop.setting!.waterFlatFee,
      });
      const updated = await inv(`INV-BGR-${period}-101`);
      expect(updated.lines.map((l) => l.type).sort()).toEqual([
        'ELECTRICITY',
        'RENT',
        'WATER',
      ]);
      expect(updated.total).toBe(sum(updated.lines));

      const after = body(
        await budi
          .get(
            `/api/v1/meter-readings/sheet?property=${prop.id}&period=${period}`,
          )
          .expect(200),
      ).data;
      expect(after.missingCount).toBe(sheet.missingCount - 1);

      // Periode sebelumnya tidak bisa diubah lagi.
      const locked = await budi
        .post('/api/v1/meter-readings')
        .send({
          roomId: row101.room.id,
          period: shiftPeriod(period, -1),
          endKwh: prev.endKwh + 5,
        })
        .expect(409);
      expect(body(locked).error?.code).toBe('METER_LOCKED');
    });

    it('kamar token prabayar dilewati; pencatatan pertama wajib angka awal; staff lain ditolak', async () => {
      const budi = await as('budi');
      const token = await prisma.room.update({
        where: {
          propertyId_number: {
            propertyId: (
              await prisma.property.findUniqueOrThrow({
                where: { code: 'BGR' },
              })
            ).id,
            number: '102',
          },
        },
        data: { meterType: 'TOKEN' },
      });
      const res = await budi
        .post('/api/v1/meter-readings')
        .send({ roomId: token.id, period: next.period, endKwh: 100 })
        .expect(422);
      expect(body(res).error?.code).toBe('METER_NOT_BILLED');

      const fresh = await prisma.room.findFirstOrThrow({
        where: { number: '103', property: { code: 'BGR' } },
      });
      await prisma.meterReading.deleteMany({ where: { roomId: fresh.id } });
      const noStart = await budi
        .post('/api/v1/meter-readings')
        .send({ roomId: fresh.id, period: next.period, endKwh: 100 })
        .expect(422);
      expect(body(noStart).error?.code).toBe('START_REQUIRED');
      await budi
        .post('/api/v1/meter-readings')
        .send({
          roomId: fresh.id,
          period: next.period,
          startKwh: 40,
          endKwh: 100,
        })
        .expect(200);

      await (
        await as('andi')
      )
        .post('/api/v1/meter-readings')
        .send({ roomId: fresh.id, period: next.period, endKwh: 120 })
        .expect(403);
    });
  });

  describe('S4-07 pembatalan, hapus denda, diskon', () => {
    it('staff mengajukan pembatalan → Owner setuju → Cancelled; pengajuan ganda ditolak', async () => {
      const id = next['209'];
      const budi = await as('budi');
      const d = body(
        await budi
          .post(`/api/v1/invoices/${id}/cancel`)
          .send({ reason: 'Penghuni pindah kamar, tagihan diterbitkan ulang.' })
          .expect(200),
      ).data;
      expect(d.status).toBe('UNPAID');
      expect(d.approvals[0]).toMatchObject({
        type: 'INVOICE_CANCELLATION',
        status: 'PENDING',
      });
      const dup = await budi
        .post(`/api/v1/invoices/${id}/cancel`)
        .send({ reason: 'Pengajuan kedua.' })
        .expect(409);
      expect(body(dup).error?.code).toBe('APPROVAL_PENDING');
      await decide(id, 'INVOICE_CANCELLATION');
      const row = await inv(d.number);
      expect(row.status).toBe('CANCELLED');
      expect(row.cancelledReason).toContain('pindah kamar');
    });

    it('Super Admin membatalkan langsung; Owner tidak bisa; invoice lunas tidak bisa dibatalkan', async () => {
      const gilang = await inv('INV-CLD-2612-109');
      // Pending → tolak dulu.
      await (
        await as('lia')
      )
        .post(`/api/v1/payments/${gilang.payments[0].id}/reject`)
        .send({ reason: 'Bukti transfer untuk bulan lain.' })
        .expect(200);
      await (
        await as('rina')
      )
        .post(`/api/v1/invoices/${gilang.id}/cancel`)
        .send({ reason: 'Owner mencoba membatalkan.' })
        .expect(403);
      const d = body(
        await (
          await as('admin')
        )
          .post(`/api/v1/invoices/${gilang.id}/cancel`)
          .send({ reason: 'Invoice dobel, dibatalkan.' })
          .expect(200),
      ).data;
      expect(d.status).toBe('CANCELLED');
      expect(
        await prisma.auditLog.count({
          where: { entityId: gilang.id, action: 'Batalkan invoice' },
        }),
      ).toBe(1);

      const paid = await inv('INV-BGR-2612-101');
      const res = await (
        await as('admin')
      )
        .post(`/api/v1/invoices/${paid.id}/cancel`)
        .send({ reason: 'Coba batalkan invoice lunas.' })
        .expect(409);
      expect(body(res).error?.message).toMatch(/credit note/);
    });

    it('AP-031 hapus denda disetujui → denda dikurangi sesuai nominal', async () => {
      const dimas = await inv('INV-BGR-2612-205');
      const tooHigh = await (
        await as('budi')
      )
        .post(`/api/v1/invoices/${dimas.id}/waive-late-fee`)
        .send({ amount: 10_000_000, reason: 'Nominal terlalu besar.' })
        .expect(422);
      expect(body(tooHigh).error?.code).toBe('AMOUNT_TOO_HIGH');
      await decide(dimas.id, 'LATE_FEE_WAIVER');
      const after = await inv(dimas.number);
      expect(after.lateFeeWaived).toBe(250_000);
      const waiver = after.lines.find((l) => l.type === 'LATE_FEE_WAIVER');
      expect(waiver?.amount).toBe(-250_000);
      expect(after.total).toBe(dimas.total - 250_000);
      // Job berikutnya tetap mempertahankan penghapusan denda.
      await invoices.refreshOverdue(addDays(today, 1));
      expect((await inv(dimas.number)).total).toBe(dimas.total - 200_000);
      await invoices.refreshOverdue(today);
    });

    it('diskon invoice diajukan staff, dieksekusi setelah disetujui', async () => {
      const sari = await inv('INV-CLD-2612-106');
      await (
        await as('lia')
      )
        .post(`/api/v1/invoices/${sari.id}/discount`)
        .send({ amount: 100_000, reason: 'Air mati 3 hari.' })
        .expect(200);
      expect((await inv(sari.number)).total).toBe(sari.total);
      const ap = await decide(sari.id, 'DISCOUNT');
      const after = await inv(sari.number);
      expect(after.total).toBe(sari.total - 100_000);
      expect(
        after.lines.find((l) => l.type === 'DISCOUNT')?.description,
      ).toContain(ap.number);
    });
  });

  describe('S4-08 credit note', () => {
    it('hanya untuk invoice lunas, oleh Super Admin; diterapkan ke invoice berikutnya', async () => {
      const paid = await inv('INV-BGR-2612-101');
      await (
        await as('budi')
      )
        .post(`/api/v1/invoices/${paid.id}/credit-notes`)
        .send({ amount: 100_000, reason: 'Kelebihan tagihan listrik.' })
        .expect(403);
      const admin = await as('admin');
      const tooHigh = await admin
        .post(`/api/v1/invoices/${paid.id}/credit-notes`)
        .send({ amount: paid.total + 1, reason: 'Melebihi nilai invoice.' })
        .expect(422);
      expect(body(tooHigh).error?.code).toBe('AMOUNT_TOO_HIGH');

      const target = await inv(`INV-BGR-${next.period}-101`);
      const d = body(
        await admin
          .post(`/api/v1/invoices/${paid.id}/credit-notes`)
          .send({ amount: 100_000, reason: 'Kelebihan tagihan listrik.' })
          .expect(201),
      ).data;
      expect(d.status).toBe('PAID');
      expect(d.total).toBe(paid.total);
      expect(d.creditNotes[0]).toMatchObject({
        number: 'CN-BGR-2612-001',
        amount: 100_000,
        appliedInvoice: { id: target.id },
      });
      const after = await inv(target.number);
      expect(after.lines.find((l) => l.type === 'CREDIT_NOTE')?.amount).toBe(
        -100_000,
      );
      expect(after.total).toBe(target.total - 100_000);

      const unpaid = await inv('INV-BGR-2612-205');
      await admin
        .post(`/api/v1/invoices/${unpaid.id}/credit-notes`)
        .send({ amount: 10_000, reason: 'Belum lunas.' })
        .expect(409);
    });
  });
});

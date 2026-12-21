/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-return */
import * as ExcelJS from 'exceljs';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ApprovalType } from '@prisma/client';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ApprovalsService } from '../src/approvals/approvals.service';
import { daysBetween, jakartaDate } from '../src/common/time/jakarta';
import { PrismaService } from '../src/prisma/prisma.service';
import { monthBounds } from '../src/reports/report-rules';
import { ReportsService } from '../src/reports/reports.service';
import { setupApp } from '../src/setup-app';

interface Body {
  data?: any;
  meta?: any;
  error?: { code: string; message: string; details?: any };
}
const body = (res: request.Response) => res.body as Body;
const binary = (res: request.Response, cb: (e: null, b: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

// Sprint 6: dashboard, laporan, ekspor, pencarian, approval lengkap.
describe('Dashboard, Laporan & Pencarian (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const agents: Record<string, ReturnType<typeof request.agent>> = {};
  const today = jakartaDate();
  const month = today.slice(0, 7);
  const props: Record<string, string> = {};

  const as = async (who: string) => {
    if (agents[who]) return agents[who];
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/v1/auth/login')
      .send({ email: `${who}@antasena.id`, password: 'demo1234' })
      .expect(200);
    return (agents[who] = agent);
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
    for (const p of await prisma.property.findMany()) props[p.code] = p.id;
  }, 120_000);

  afterAll(async () => {
    await app.close();
  });

  describe('S6-04 laporan', () => {
    it('pendapatan bulan ini = baris invoice lunas (tanpa deposit) + booking fee, dihitung ulang dari database', async () => {
      const res = await (
        await as('rina')
      )
        .get(
          `/api/v1/reports/revenue?from=${month}&to=${month}&property=${props.BGR}`,
        )
        .expect(200);
      const r = body(res).data;
      const { start, end } = monthBounds(month, month);
      const lines = await prisma.invoiceLine.findMany({
        where: {
          type: { not: 'DEPOSIT' },
          invoice: {
            status: 'PAID',
            paidAt: { gte: start, lt: end },
            contract: { room: { propertyId: props.BGR } },
          },
        },
      });
      const fees = await prisma.contract.aggregate({
        _sum: { bookingFee: true },
        where: {
          bookingFeePaidAt: { gte: start, lt: end },
          room: { propertyId: props.BGR },
        },
      });
      const expected =
        lines.reduce((s, l) => s + l.amount, 0) + (fees._sum.bookingFee ?? 0);
      expect(r.months).toHaveLength(1);
      expect(r.total.total).toBe(expected);
      expect(r.total.total).toBe(
        r.total.rent +
          r.total.bookingFee +
          r.total.electricity +
          r.total.water +
          r.total.lateFee +
          r.total.other,
      );
      expect(r.properties.map((p: any) => p.code)).toEqual(['BGR']);
    });

    it('pendapatan 6 bulan: ada data tiap bulan; hanya untuk report.revenue', async () => {
      const r = body(
        await (await as('rina')).get('/api/v1/reports/revenue').expect(200),
      ).data;
      expect(r.months).toHaveLength(6);
      expect(r.months.at(-1).month).toBe(month);
      expect(r.months.every((m: any) => m.total > 0)).toBe(true);
      expect(r.byProperty.map((p: any) => p.property.code)).toEqual([
        'BGR',
        'CLD',
      ]);
      expect(r.byProperty.reduce((s: number, p: any) => s + p.total, 0)).toBe(
        r.total.total,
      );

      const denied = await (
        await as('budi')
      )
        .get('/api/v1/reports/revenue')
        .expect(403);
      expect(body(denied).error?.code).toBe('FORBIDDEN');
      const bad = await (
        await as('rina')
      )
        .get('/api/v1/reports/revenue?from=2026-12&to=2026-01')
        .expect(422);
      expect(body(bad).error?.code).toBe('PERIOD_INVALID');
    });

    it('okupansi: bulan lalu dari snapshot, bulan ini = status kamar saat ini', async () => {
      const o = body(
        await (await as('budi')).get('/api/v1/reports/occupancy').expect(200),
      ).data;
      expect(o.properties.map((p: any) => p.code)).toEqual(['BGR']);
      const cur = o.months.at(-1);
      const rooms = await prisma.room.findMany({
        where: { propertyId: props.BGR },
      });
      expect(cur).toMatchObject({
        month,
        source: 'live',
        total: rooms.length,
        occupied: rooms.filter((r) => r.status === 'OCCUPIED').length,
      });
      expect(
        o.months.slice(0, -1).every((m: any) => m.source === 'snapshot'),
      ).toBe(true);
      expect(o.total.pct).toBe(cur.pct);

      // Job snapshot aman diulang.
      const reports = app.get(ReportsService);
      await reports.snapshot(today);
      await reports.snapshot(today);
      expect(
        await prisma.occupancySnapshot.count({
          where: { date: new Date(today) },
        }),
      ).toBe(2);
    });

    it('aging: semua invoice terbuka, ember sesuai hari terlambat, total = jumlah ember', async () => {
      const a = body(
        await (await as('budi')).get('/api/v1/reports/aging').expect(200),
      ).data;
      const open = await prisma.invoice.findMany({
        where: {
          status: { in: ['UNPAID', 'OVERDUE', 'PENDING'] },
          contract: { room: { propertyId: props.BGR } },
        },
      });
      expect(a.total.count).toBe(open.length);
      expect(a.total.amount).toBe(open.reduce((s, i) => s + i.total, 0));
      expect(a.buckets.reduce((s: number, b: any) => s + b.amount, 0)).toBe(
        a.total.amount,
      );
      const dimas = a.items.find((i: any) => i.number === 'INV-BGR-2612-205');
      const days = daysBetween('2026-12-01', today);
      expect(dimas).toMatchObject({ daysLate: days, status: 'OVERDUE' });
      expect(a.items.every((i: any) => i.property.code === 'BGR')).toBe(true);
    });
  });

  describe('S6-05 ekspor', () => {
    it('Excel (.xlsx): kop, header, angka rupiah sebagai angka; tercatat di audit', async () => {
      const res = await (
        await as('rina')
      )
        .get('/api/v1/reports/aging/export')
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(res.headers['content-type']).toContain(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      expect(res.headers['content-disposition']).toMatch(
        /laporan-tunggakan-.*\.xlsx/,
      );
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(res.body as Buffer);
      const ws = wb.worksheets[0];
      const cells: { v: unknown; fmt: string }[] = [];
      ws.eachRow((row) =>
        row.eachCell((c) => cells.push({ v: c.value, fmt: c.numFmt })),
      );
      expect(ws.getCell('A2').value).toBe('LAPORAN TUNGGAKAN');
      expect(cells.map((c) => c.v)).toEqual(
        expect.arrayContaining([
          'Invoice',
          'Tenant',
          'Kamar',
          'INV-BGR-2612-205',
        ]),
      );
      const money = cells.find(
        (c) => typeof c.v === 'number' && c.fmt.includes('Rp'),
      );
      expect(money).toBeDefined();
      expect(ws.autoFilter).toBeTruthy();
      expect(
        await prisma.auditLog.count({ where: { action: 'Ekspor laporan' } }),
      ).toBeGreaterThanOrEqual(1);
    });

    it('PDF berkop untuk ketiga laporan; pendapatan ditolak untuk staff', async () => {
      for (const type of ['revenue', 'occupancy', 'aging']) {
        const res = await (
          await as('rina')
        )
          .get(`/api/v1/reports/${type}/export?format=pdf`)
          .buffer(true)
          .parse(binary)
          .expect(200);
        expect(res.headers['content-type']).toBe('application/pdf');
        expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      }
      await (
        await as('budi')
      )
        .get('/api/v1/reports/revenue/export?format=xlsx')
        .expect(403);
      await (
        await as('rina')
      )
        .get('/api/v1/reports/unknown/export')
        .expect(400);
    });
  });

  describe('S6-02/03 dashboard', () => {
    it('angka dashboard sama dengan laporan (okupansi, tunggakan, pendapatan)', async () => {
      const rina = await as('rina');
      const d = body(await rina.get('/api/v1/dashboard').expect(200)).data;
      const occ = body(
        await rina.get('/api/v1/reports/occupancy').expect(200),
      ).data;
      const aging = body(
        await rina.get('/api/v1/reports/aging').expect(200),
      ).data;
      const rev = body(
        await rina.get('/api/v1/reports/revenue').expect(200),
      ).data;
      expect(d.occupancy).toEqual(occ.total);
      expect(d.arrears.overdueAmount).toBe(aging.total.overdueAmount);
      expect(d.arrears.overdueCount).toBe(aging.total.overdueCount);
      expect(d.revenue.months.map((m: any) => m.total)).toEqual(
        rev.months.map((m: any) => m.total),
      );
      const settings = await prisma.propertySetting.findMany();
      const target = settings.reduce((s, x) => s + (x.monthlyTarget ?? 0), 0);
      expect(d.revenue).toMatchObject({
        thisMonth: rev.months.at(-1).total,
        target,
      });
      expect(d.approvals.count).toBe(
        await prisma.approvalRequest.count({ where: { status: 'PENDING' } }),
      );

      const cld = body(
        await rina.get(`/api/v1/dashboard?property=${props.CLD}`).expect(200),
      ).data;
      expect(cld.properties.map((p: any) => p.code)).toEqual(['CLD']);
      expect(cld.occupancy.total).toBe(
        await prisma.room.count({ where: { propertyId: props.CLD } }),
      );
    });

    it('staff: tanpa pendapatan; agenda berisi check-out hari ini dan bukti menunggu verifikasi', async () => {
      const budi = await as('budi');
      const d = body(await budi.get('/api/v1/dashboard').expect(200)).data;
      expect(d.revenue).toBeNull();
      expect(d.properties.map((p: any) => p.code)).toEqual(['BGR']);

      const a = body(
        await budi.get('/api/v1/dashboard/agenda').expect(200),
      ).data;
      expect(
        a.inspections.some(
          (x: any) => x.kind === 'CHECKOUT' && x.room.number === '203',
        ),
      ).toBe(true);
      expect(a.payments.map((p: any) => p.invoice.number)).toContain(
        'INV-BGR-2612-210',
      );
      expect(
        a.payments.every((p: any) => p.invoice.number.startsWith('INV-BGR')),
      ).toBe(true);
      expect(a.counts.payments).toBe(a.payments.length);
      expect(
        a.rooms.every((r: any) =>
          ['CLEANING', 'MAINTENANCE'].includes(r.status),
        ),
      ).toBe(true);
    });
  });

  describe('S6-01 approval & badge', () => {
    it('badge dari API sesuai cakupan & izin', async () => {
      const rina = body(
        await (await as('rina')).get('/api/v1/dashboard/badges').expect(200),
      ).data;
      expect(rina.approvals).toBe(
        await prisma.approvalRequest.count({ where: { status: 'PENDING' } }),
      );
      expect(rina).toMatchObject({ bookings: 0, payments: 0, inspections: 0 });

      const budi = body(
        await (await as('budi')).get('/api/v1/dashboard/badges').expect(200),
      ).data;
      expect(budi.approvals).toBe(0);
      expect(budi.payments).toBe(
        await prisma.payment.count({
          where: {
            status: 'PENDING',
            invoice: { contract: { room: { propertyId: props.BGR } } },
          },
        }),
      );
      expect(budi.inspections).toBeGreaterThanOrEqual(1);
    });

    it('riwayat (DONE) dengan filter tanggal; lampiran tampil', async () => {
      const rina = await as('rina');
      const pending = body(
        await rina.get('/api/v1/approvals?status=PENDING').expect(200),
      ).data;
      const target = pending[0];
      const file = await prisma.file.create({
        data: {
          key: `test/approval/${randomUUID()}.pdf`,
          originalName: 'surat-dokter.pdf',
          contentType: 'application/pdf',
          size: 1000,
          purpose: 'approval_attachment',
          uploadedAt: new Date(),
        },
      });
      await prisma.approvalRequest.update({
        where: { id: target.id },
        data: { attachmentIds: [file.id] },
      });
      const withFile = body(
        await rina.get('/api/v1/approvals?status=PENDING').expect(200),
      ).data;
      expect(withFile.find((a: any) => a.id === target.id).attachments).toEqual(
        [
          {
            id: file.id,
            originalName: 'surat-dokter.pdf',
            contentType: 'application/pdf',
          },
        ],
      );

      await rina
        .post(`/api/v1/approvals/${target.id}/decide`)
        .send({ decision: 'REJECTED', note: 'Lampiran kurang jelas' })
        .expect(200);
      const done = body(
        await rina
          .get(`/api/v1/approvals?status=DONE&from=${today}&to=${today}`)
          .expect(200),
      ).data;
      expect(done.map((a: any) => a.id)).toContain(target.id);
      expect(done.every((a: any) => a.status !== 'PENDING')).toBe(true);
      const old = body(
        await rina
          .get('/api/v1/approvals?status=DONE&to=2020-01-01')
          .expect(200),
      ).data;
      expect(old).toHaveLength(0);
    });

    it('regresi: setiap jenis approval punya eksekutor terdaftar', () => {
      const registered = app.get(ApprovalsService).registeredTypes();
      expect([...registered].sort()).toEqual(
        Object.values(ApprovalType).sort(),
      );
    });
  });

  describe('S6-06 pencarian', () => {
    it('hasil dalam cakupan pengguna: kamar, tenant, kontrak, invoice', async () => {
      const budi = await as('budi');
      const r = body(await budi.get('/api/v1/search?q=dimas').expect(200)).data;
      expect(r.tenants.map((t: any) => t.fullName)).toContain('Dimas Pratama');
      expect(r.tenants[0].href).toMatch(/^\/tenant\?t=/);

      const inv = body(
        await budi.get('/api/v1/search?q=INV-BGR-2612-205').expect(200),
      ).data;
      expect(inv.invoices[0]).toMatchObject({
        number: 'INV-BGR-2612-205',
        href: expect.stringMatching(/^\/tagihan\?i=/),
      });
      const cld = body(
        await budi.get('/api/v1/search?q=INV-CLD').expect(200),
      ).data;
      expect(cld.invoices).toHaveLength(0);

      const rooms = body(
        await budi.get('/api/v1/search?q=20').expect(200),
      ).data;
      expect(rooms.rooms.length).toBeGreaterThan(0);
      expect(rooms.rooms.every((x: any) => x.property.code === 'BGR')).toBe(
        true,
      );
      const ktr = body(
        await budi.get('/api/v1/search?q=KTR-BGR').expect(200),
      ).data;
      expect(ktr.contracts.length).toBeGreaterThan(0);

      const short = await budi.get('/api/v1/search?q=a').expect(422);
      expect(body(short).error?.code).toBe('VALIDATION_FAILED');
    });
  });
});

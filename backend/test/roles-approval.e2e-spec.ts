import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

interface Body<T = unknown> {
  data: T;
  error?: { code: string; message: string };
}
const body = <T>(res: request.Response) => res.body as Body<T>;
const API = '/api/v1';

interface RoleRow {
  id: string;
  key: string | null;
  name: string;
  scope: 'GLOBAL' | 'PROPERTY';
  permissions: string[];
  userCount: number;
}
interface InvoiceDetail {
  id: string;
  status: string;
  can: { verify: boolean };
  payments: {
    id: string;
    status: string;
    waiting: { step: number; total: number; name: string } | null;
    steps: {
      step: number;
      name: string;
      status: string;
      decidedBy: string | null;
    }[];
  }[];
}

jest.setTimeout(90_000);

// Peran kustom (CRUD) dan persetujuan pembayaran bertingkat sampai Owner.
describe('Peran & persetujuan bertingkat (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const agents: Record<string, ReturnType<typeof request.agent>> = {};
  const roles: Record<string, string> = {};
  let openInvoices: string[] = [];
  let cldInvoice: string;

  const as = async (email: string, password = 'demo1234') => {
    if (agents[email]) return agents[email];
    const a = request.agent(app.getHttpServer());
    await a.post(`${API}/auth/login`).send({ email, password }).expect(200);
    return (agents[email] = a);
  };
  const admin = () => as('admin@antasena.id');
  const setPolicy = async (
    levels: { name: string; roleIds: string[]; minAmount: number }[],
    distinctApprovers = true,
  ) =>
    (await admin())
      .put(`${API}/payment-approval-policy`)
      .send({ levels, distinctApprovers });
  const payCash = async (who: string, invoiceId: string) =>
    body<InvoiceDetail>(
      await (
        await as(who)
      )
        .post(`${API}/invoices/${invoiceId}/payments`)
        .send({ method: 'CASH' })
        .expect(201),
    ).data;

  beforeAll(async () => {
    execSync('npx ts-node prisma/seed.ts', { stdio: 'ignore' });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    for (const r of await prisma.role.findMany())
      if (r.key) roles[r.key] = r.id;
    openInvoices = (
      await prisma.invoice.findMany({
        where: {
          status: { in: ['UNPAID', 'OVERDUE'] },
          contract: { room: { property: { code: 'BGR' } } },
        },
        orderBy: { number: 'asc' },
        select: { id: true },
      })
    ).map((i) => i.id);
    expect(openInvoices.length).toBeGreaterThanOrEqual(3);
    cldInvoice = (
      await prisma.invoice.findFirstOrThrow({
        where: {
          status: { in: ['UNPAID', 'OVERDUE'] },
          contract: { room: { property: { code: 'CLD' } } },
        },
        select: { id: true },
      })
    ).id;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('CRUD peran', () => {
    it('daftar memuat tiga peran bawaan dan katalog izin', async () => {
      const res = await (await admin()).get(`${API}/roles`).expect(200);
      const d = body<{ roles: RoleRow[]; permissions: { key: string }[] }>(
        res,
      ).data;
      expect(d.roles.slice(0, 3).map((r) => r.key)).toEqual([
        'SUPERADMIN',
        'OWNER',
        'STAFF',
      ]);
      expect(d.permissions.length).toBeGreaterThan(10);
      await (await as('rina@antasena.id')).get(`${API}/roles`).expect(403);
    });

    it('tambah peran global & per properti; izin di luar cakupan ditolak', async () => {
      const a = await admin();
      const fin = await a
        .post(`${API}/roles`)
        .send({
          name: 'Finance',
          description: 'Verifikasi pembayaran semua properti',
          scope: 'GLOBAL',
          permissions: ['payment.verify', 'report.revenue'],
        })
        .expect(201);
      roles.FINANCE = body<RoleRow>(fin).data.id;
      const kasir = await a
        .post(`${API}/roles`)
        .send({
          name: 'Kasir',
          scope: 'PROPERTY',
          permissions: ['payment.verify', 'room.status'],
        })
        .expect(201);
      roles.KASIR = body<RoleRow>(kasir).data.id;

      const bad = await a
        .post(`${API}/roles`)
        .send({ name: 'Manajer', scope: 'PROPERTY', permissions: ['approve'] })
        .expect(422);
      expect(body(bad).error?.code).toBe('PERMISSION_OUT_OF_SCOPE');
      const dup = await a
        .post(`${API}/roles`)
        .send({ name: 'finance', scope: 'GLOBAL', permissions: [] })
        .expect(409);
      expect(body(dup).error?.code).toBe('ROLE_NAME_TAKEN');
    });

    it('peran bawaan terkunci: Super Admin tak bisa diubah, bawaan tak bisa dihapus', async () => {
      const a = await admin();
      const r1 = await a
        .patch(`${API}/roles/${roles.SUPERADMIN}`)
        .send({ permissions: ['audit.view'] })
        .expect(422);
      expect(body(r1).error?.code).toBe('ROLE_LOCKED');
      await a.delete(`${API}/roles/${roles.OWNER}`).expect(422);
    });

    it('pengguna dengan peran kustom global: izin berlaku di semua properti', async () => {
      const a = await admin();
      const res = await a
        .post(`${API}/users`)
        .send({
          name: 'Fina',
          email: 'fina@antasena.id',
          roleId: roles.FINANCE,
          password: 'rahasia123',
        })
        .expect(201);
      expect(body(res).data).toMatchObject({
        role: 'CUSTOM_GLOBAL',
        roleName: 'Finance',
        roleScope: 'GLOBAL',
      });
      const fina = await as('fina@antasena.id', 'rahasia123');
      const me = body<{ roleName: string; isGlobal: boolean }>(
        await fina.get(`${API}/auth/me`).expect(200),
      ).data;
      expect(me).toMatchObject({ roleName: 'Finance', isGlobal: true });
      await fina.get(`${API}/reports/revenue`).expect(200);
      await fina.get(`${API}/users`).expect(403);
      // Peran dipakai → tidak bisa dihapus.
      const del = await a.delete(`${API}/roles/${roles.FINANCE}`).expect(409);
      expect(body(del).error?.code).toBe('ROLE_IN_USE');
    });

    it('penugasan dibatasi izin peran per properti; mencabut izin memangkas penugasan', async () => {
      const a = await admin();
      const bgr = await prisma.property.findUniqueOrThrow({
        where: { code: 'BGR' },
      });
      const u = body<{ id: string }>(
        await a
          .post(`${API}/users`)
          .send({
            name: 'Kiki',
            email: 'kiki@antasena.id',
            roleId: roles.KASIR,
            password: 'rahasia123',
          })
          .expect(201),
      ).data;
      const above = await a
        .put(`${API}/users/${u.id}/assignments`)
        .send({
          assignments: [
            { propertyId: bgr.id, permissions: ['payment.verify', 'checkin'] },
          ],
        })
        .expect(422);
      expect(body(above).error?.code).toBe('PERMISSION_ABOVE_CEILING');
      await a
        .put(`${API}/users/${u.id}/assignments`)
        .send({
          assignments: [
            {
              propertyId: bgr.id,
              permissions: ['payment.verify', 'room.status'],
            },
          ],
        })
        .expect(200);
      const upd = await a
        .patch(`${API}/roles/${roles.KASIR}`)
        .send({ permissions: ['payment.verify'] })
        .expect(200);
      expect(
        body<{ trimmedAssignments: number }>(upd).data.trimmedAssignments,
      ).toBe(1);
      const as1 = await prisma.staffAssignment.findFirstOrThrow({
        where: { userId: u.id },
      });
      expect(as1.permissions).toEqual(['payment.verify']);
    });
  });

  describe('persetujuan pembayaran bertingkat', () => {
    it('kebijakan divalidasi; peran yang dipakai kebijakan tidak bisa dihapus', async () => {
      const bad = await setPolicy([
        { name: 'Owner', roleIds: [roles.OWNER], minAmount: 1000 },
      ]);
      expect(bad.status).toBe(422);
      expect(body(bad).error?.code).toBe('POLICY_INVALID');
      await (
        await as('budi@antasena.id')
      )
        .put(`${API}/payment-approval-policy`)
        .send({ levels: [], distinctApprovers: true })
        .expect(403);

      const tmp = body<RoleRow>(
        await (
          await admin()
        )
          .post(`${API}/roles`)
          .send({ name: 'Auditor', scope: 'GLOBAL', permissions: [] })
          .expect(201),
      ).data;
      const saved = await setPolicy([
        { name: 'Verifikasi', roleIds: [roles.STAFF], minAmount: 0 },
        { name: 'Audit', roleIds: [tmp.id], minAmount: 0 },
      ]);
      expect(saved.status).toBe(200);
      const del = await (
        await admin()
      )
        .delete(`${API}/roles/${tmp.id}`)
        .expect(409);
      expect(body(del).error?.code).toBe('ROLE_IN_APPROVAL');
    });

    it('Staff → Owner: tunai dicatat staff (tingkat 1), Paid setelah Owner menyetujui', async () => {
      expect(
        (
          await setPolicy([
            {
              name: 'Verifikasi staff',
              roleIds: [roles.SUPERADMIN, roles.STAFF],
              minAmount: 0,
            },
            { name: 'Persetujuan Owner', roleIds: [roles.OWNER], minAmount: 0 },
          ])
        ).status,
      ).toBe(200);
      const id = openInvoices[0];
      const d = await payCash('budi@antasena.id', id);
      expect(d.status).toBe('PENDING');
      const pay = d.payments[0];
      expect(pay.steps.map((s) => [s.name, s.status, s.decidedBy])).toEqual([
        ['Verifikasi staff', 'APPROVED', 'Budi'],
        ['Persetujuan Owner', 'PENDING', null],
      ]);
      expect(pay.waiting).toMatchObject({
        step: 2,
        total: 2,
        name: 'Persetujuan Owner',
      });
      expect(d.can.verify).toBe(false);

      // Staff tidak bisa memutus tingkat Owner.
      const budiTry = await (
        await as('budi@antasena.id')
      )
        .post(`${API}/payments/${pay.id}/approve`)
        .expect(403);
      expect(body(budiTry).error?.code).toBe('APPROVAL_STEP');

      // Owner melihatnya di antrean "menunggu saya" dan badge.
      const rina = await as('rina@antasena.id');
      const mine = body<{ id: string; approval: unknown }[]>(
        await rina.get(`${API}/invoices?awaiting=me`).expect(200),
      ).data;
      expect(mine.map((i) => i.id)).toContain(id);
      expect(mine.find((i) => i.id === id)?.approval).toMatchObject({
        step: 2,
        name: 'Persetujuan Owner',
      });
      const badges = body<{ payments: number }>(
        await rina.get(`${API}/dashboard/badges`).expect(200),
      ).data;
      expect(badges.payments).toBeGreaterThanOrEqual(1);
      const inbox = await prisma.notification.findMany({
        where: {
          user: { email: 'rina@antasena.id' },
          title: { startsWith: 'Persetujuan pembayaran' },
        },
      });
      expect(inbox.length).toBeGreaterThanOrEqual(1);

      const done = body<InvoiceDetail>(
        await rina.post(`${API}/payments/${pay.id}/approve`).expect(200),
      ).data;
      expect(done.status).toBe('PAID');
      expect(done.payments[0].steps[1]).toMatchObject({
        status: 'APPROVED',
        decidedBy: 'Rina Susanti',
      });
      const logs = await prisma.auditLog.findMany({
        where: { entityId: id },
        orderBy: { at: 'asc' },
        select: { action: true },
      });
      expect(logs.map((l) => l.action)).toEqual(
        expect.arrayContaining([
          'Catat pembayaran tunai',
          'Verifikasi pembayaran',
        ]),
      );
    });

    it('satu orang tidak boleh menyetujui dua tingkat', async () => {
      await setPolicy([
        {
          name: 'Tingkat 1',
          roleIds: [roles.SUPERADMIN, roles.STAFF],
          minAmount: 0,
        },
        {
          name: 'Tingkat 2',
          roleIds: [roles.SUPERADMIN, roles.OWNER],
          minAmount: 0,
        },
      ]);
      const d = await payCash('admin@antasena.id', cldInvoice);
      const pay = d.payments[0];
      expect(pay.waiting?.step).toBe(2);
      const same = await (
        await admin()
      )
        .post(`${API}/payments/${pay.id}/approve`)
        .expect(403);
      expect(body(same).error?.code).toBe('SAME_APPROVER');
      const ok = body<InvoiceDetail>(
        await (
          await as('rina@antasena.id')
        )
          .post(`${API}/payments/${pay.id}/approve`)
          .expect(200),
      ).data;
      expect(ok.status).toBe('PAID');
    });

    it('Owner menolak di tingkat 2 → invoice kembali belum dibayar', async () => {
      await setPolicy([
        { name: 'Verifikasi staff', roleIds: [roles.STAFF], minAmount: 0 },
        { name: 'Persetujuan Owner', roleIds: [roles.OWNER], minAmount: 0 },
      ]);
      const id = openInvoices[1];
      const d = await payCash('budi@antasena.id', id);
      const res = body<InvoiceDetail>(
        await (
          await as('rina@antasena.id')
        )
          .post(`${API}/payments/${d.payments[0].id}/reject`)
          .send({ reason: 'Nominal tunai tidak sesuai setoran' })
          .expect(200),
      ).data;
      expect(['UNPAID', 'OVERDUE']).toContain(res.status);
      expect(res.payments[0].steps[1]).toMatchObject({
        status: 'REJECTED',
        decidedBy: 'Rina Susanti',
      });
    });

    it('tingkat dengan batas nominal hanya berlaku untuk pembayaran besar', async () => {
      await setPolicy([
        { name: 'Verifikasi staff', roleIds: [roles.STAFF], minAmount: 0 },
        {
          name: 'Persetujuan Owner',
          roleIds: [roles.OWNER],
          minAmount: 900_000_000,
        },
      ]);
      const d = await payCash('budi@antasena.id', openInvoices[2]);
      expect(d.status).toBe('PAID');
      expect(d.payments[0].steps).toHaveLength(1);
    });
  });
});

/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { MailService } from '../src/mail/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

interface Body {
  data?: any;
  meta?: { total: number };
  error?: { code: string; details?: unknown };
}
const body = (res: request.Response) => res.body as Body;
const PASSWORD = 'demo1234';

// Membutuhkan PostgreSQL & object storage (docker compose up -d) atau service di CI.
// Database di-seed ulang di awal agar hasil test bisa diulang.
describe('API (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let mail: MailService;
  const agents: Record<string, ReturnType<typeof request.agent>> = {};

  const login = async (who: string) => {
    if (agents[who]) return agents[who];
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/v1/auth/login')
      .send({ email: `${who}@antasena.id`, password: PASSWORD })
      .expect(200);
    agents[who] = agent;
    return agent;
  };
  const userId = async (who: string) =>
    (
      await prisma.user.findUniqueOrThrow({
        where: { email: `${who}@antasena.id` },
      })
    ).id;
  const propertyId = async (code: string) =>
    (await prisma.property.findUniqueOrThrow({ where: { code } })).id;

  beforeAll(async () => {
    execSync('npx ts-node prisma/seed.ts', { stdio: 'ignore' });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    mail = app.get(MailService);
  }, 120_000);

  afterAll(async () => {
    await app.close();
  });

  describe('dasar', () => {
    it('GET /health → 200 tanpa login, format { data }', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/health')
        .expect(200);
      expect(body(res).data).toMatchObject({ status: 'ok', database: 'up' });
    });

    it('rute tidak dikenal → 404 { error }', async () => {
      const res = await (
        await login('admin')
      )
        .get('/api/v1/tidak-ada')
        .expect(404);
      expect(body(res).error?.code).toBe('NOT_FOUND');
    });
  });

  describe('S1-01 login & sesi', () => {
    it('tanpa sesi → 401 UNAUTHENTICATED', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .expect(401);
      expect(body(res).error?.code).toBe('UNAUTHENTICATED');
    });

    it('password salah → 401 INVALID_CREDENTIALS (pesan sama dengan email tak dikenal)', async () => {
      const a = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'budi@antasena.id', password: 'salah123' })
        .expect(401);
      const b = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'tidakada@antasena.id', password: 'salah123' })
        .expect(401);
      expect(body(a).error?.code).toBe('INVALID_CREDENTIALS');
      expect(body(a).error).toEqual(body(b).error);
    });

    it('login benar → cookie httpOnly at/rt/sid dan profil dengan properti', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: ' Andi@Antasena.id ', password: PASSWORD })
        .expect(200);
      const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
      expect(cookies.find((c) => c.startsWith('at='))).toMatch(/HttpOnly/);
      expect(cookies.find((c) => c.startsWith('rt='))).toMatch(
        /Path=\/api\/v1\/auth/,
      );
      expect(cookies.some((c) => c.startsWith('sid='))).toBe(true);
      expect(body(res).data).toMatchObject({ role: 'STAFF', name: 'Andi' });
      expect(body(res).data.properties).toHaveLength(2);
      expect(JSON.stringify(body(res).data)).not.toMatch(/passwordHash/);
    });

    it('refresh merotasi token; token lama dipakai ulang → semua sesi dicabut', async () => {
      const agent = request.agent(app.getHttpServer());
      const first = await agent
        .post('/api/v1/auth/login')
        .send({ email: 'lia@antasena.id', password: PASSWORD })
        .expect(200);
      const oldRt = ([] as string[])
        .concat(first.headers['set-cookie'] ?? [])
        .find((c) => c.startsWith('rt='))!
        .split(';')[0];
      await agent.post('/api/v1/auth/refresh').expect(200);
      await agent.get('/api/v1/auth/me').expect(200);

      const reuse = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .set('Cookie', oldRt)
        .expect(401);
      expect(body(reuse).error?.code).toBe('SESSION_REVOKED');
      // Token hasil rotasi ikut dicabut.
      await agent.post('/api/v1/auth/refresh').expect(401);
    });

    it('logout → sesi tidak bisa di-refresh lagi', async () => {
      const agent = request.agent(app.getHttpServer());
      await agent
        .post('/api/v1/auth/login')
        .send({ email: 'lia@antasena.id', password: PASSWORD })
        .expect(200);
      await agent.post('/api/v1/auth/logout').expect(204);
      await agent.post('/api/v1/auth/refresh').expect(401);
    });
  });

  describe('S1-02 otorisasi per properti', () => {
    it('Staff tanpa users.manage → 403 FORBIDDEN', async () => {
      const res = await (await login('budi')).get('/api/v1/users').expect(403);
      expect(body(res).error?.code).toBe('FORBIDDEN');
    });

    it('GET /properties hanya properti yang ditugaskan', async () => {
      const budi = await (
        await login('budi')
      )
        .get('/api/v1/properties')
        .expect(200);
      expect(body(budi).data.map((p: { code: string }) => p.code)).toEqual([
        'BGR',
      ]);
      const rina = await (
        await login('rina')
      )
        .get('/api/v1/properties')
        .expect(200);
      expect(body(rina).data).toHaveLength(2);
    });

    it('unggah file wajib login', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/files/presign')
        .send({})
        .expect(401);
      const res = await (
        await login('budi')
      )
        .post('/api/v1/files/presign')
        .send({
          purpose: 'ktp',
          fileName: 'ktp.pdf',
          contentType: 'application/pdf',
          size: 1000,
        })
        .expect(422);
      expect(body(res).error?.code).toBe('FILE_REJECTED');
    });
  });

  describe('S1-03/04/05 pengguna, penugasan, batas izin', () => {
    it('tambah pengguna dengan password langsung → bisa login tanpa email undangan', async () => {
      const admin = await login('admin');
      const sentBefore = mail.outbox.length;
      const weak = await admin
        .post('/api/v1/users')
        .send({
          name: 'Sinta',
          email: 'sinta@antasena.id',
          role: 'STAFF',
          password: 'rahasiaku',
        })
        .expect(422);
      expect(body(weak).error?.code).toBe('VALIDATION_FAILED');

      const res = await admin
        .post('/api/v1/users')
        .send({
          name: 'Sinta',
          email: 'sinta@antasena.id',
          role: 'STAFF',
          password: 'rahasia99',
        })
        .expect(201);
      expect(body(res).data).toMatchObject({ activated: true, isActive: true });
      expect(body(res).data).not.toHaveProperty('passwordHash');
      expect(mail.outbox.length).toBe(sentBefore);

      const dup = await admin
        .post('/api/v1/users')
        .send({
          name: 'Sinta 2',
          email: 'SINTA@antasena.id',
          role: 'STAFF',
          password: 'rahasia99',
        })
        .expect(409);
      expect(body(dup).error?.code).toBe('EMAIL_TAKEN');

      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'sinta@antasena.id', password: 'rahasia99' })
        .expect(200);
    });

    it('tidak bisa menonaktifkan akun sendiri', async () => {
      const res = await (
        await login('admin')
      )
        .patch(`/api/v1/users/${await userId('admin')}`)
        .send({ isActive: false })
        .expect(422);
      expect(body(res).error?.code).toBe('SELF_LOCKOUT');
    });

    it('penugasan melebihi batas izin → 422 PERMISSION_ABOVE_CEILING', async () => {
      const admin = await login('admin');
      await admin
        .put('/api/v1/roles/staff/ceiling')
        .send({ permissions: ['room.status', 'ticket.handle', 'checkin'] })
        .expect(200);

      const res = await admin
        .put(`/api/v1/users/${await userId('andi')}/assignments`)
        .send({
          assignments: [
            {
              propertyId: await propertyId('BGR'),
              permissions: ['room.status', 'payment.verify'],
            },
          ],
        })
        .expect(422);
      expect(body(res).error?.code).toBe('PERMISSION_ABOVE_CEILING');
    });

    it('menurunkan batas memangkas izin staff yang sudah ada', async () => {
      const budi = await prisma.staffAssignment.findFirstOrThrow({
        where: { userId: await userId('budi') },
      });
      expect([...budi.permissions].sort()).toEqual([
        'checkin',
        'room.status',
        'ticket.handle',
      ]);
      const ceiling = await (
        await login('admin')
      )
        .get('/api/v1/roles/staff/ceiling')
        .expect(200);
      expect(body(ceiling).data.available).toHaveLength(9);
    });

    it('penugasan berlaku seketika tanpa login ulang', async () => {
      const admin = await login('admin');
      const andi = await login('andi');
      await admin
        .put(`/api/v1/users/${await userId('andi')}/assignments`)
        .send({
          assignments: [
            {
              propertyId: await propertyId('CLD'),
              permissions: ['room.status'],
            },
          ],
        })
        .expect(200);
      const me = await andi.get('/api/v1/auth/me').expect(200);
      expect(
        body(me).data.properties.map((p: { code: string }) => p.code),
      ).toEqual(['CLD']);
    });

    it('akun dinonaktifkan → request berikutnya 401 ACCOUNT_INACTIVE', async () => {
      const andi = await login('andi');
      await (
        await login('admin')
      )
        .patch(`/api/v1/users/${await userId('andi')}`)
        .send({ isActive: false })
        .expect(200);
      const res = await andi.get('/api/v1/auth/me').expect(401);
      expect(body(res).error?.code).toBe('ACCOUNT_INACTIVE');
    });
  });

  describe('S1-06 persetujuan', () => {
    const approvalId = async (number: string) =>
      (await prisma.approvalRequest.findUniqueOrThrow({ where: { number } }))
        .id;

    it('Staff tanpa izin approve → 403', async () => {
      await (await login('budi')).get('/api/v1/approvals').expect(403);
    });

    it('daftar & ringkasan untuk Owner', async () => {
      const rina = await login('rina');
      const list = await rina
        .get('/api/v1/approvals?status=PENDING')
        .expect(200);
      expect(body(list).meta?.total).toBe(4);
      const sum = await rina.get('/api/v1/approvals/summary').expect(200);
      expect(body(sum).data.pending).toBe(4);
    });

    it('tidak bisa memutus permintaan sendiri → 403 SELF_APPROVAL', async () => {
      const res = await (
        await login('admin')
      )
        .post(`/api/v1/approvals/${await approvalId('AP-029')}/decide`)
        .send({ decision: 'APPROVED' })
        .expect(403);
      expect(body(res).error?.code).toBe('SELF_APPROVAL');
    });

    it('menolak wajib alasan', async () => {
      await (
        await login('rina')
      )
        .post(`/api/v1/approvals/${await approvalId('AP-028')}/decide`)
        .send({ decision: 'REJECTED' })
        .expect(422);
    });

    it('Owner menyetujui → status, audit, notifikasi; diputus ulang → 409', async () => {
      const rina = await login('rina');
      const id = await approvalId('AP-031');
      const res = await rina
        .post(`/api/v1/approvals/${id}/decide`)
        .send({ decision: 'APPROVED', note: 'OK' })
        .expect(200);
      expect(body(res).data).toMatchObject({
        status: 'APPROVED',
        decidedBy: { name: 'Rina Susanti' },
      });

      const notif = await prisma.notification.findFirst({
        where: { userId: await userId('budi'), title: { contains: 'AP-031' } },
      });
      expect(notif).not.toBeNull();
      const log = await prisma.auditLog.findFirst({
        where: { entityId: id, action: 'Setujui permintaan' },
      });
      expect(log?.actorLabel).toBe('Rina Susanti (Owner)');

      const again = await rina
        .post(`/api/v1/approvals/${id}/decide`)
        .send({ decision: 'REJECTED', note: 'x' })
        .expect(409);
      expect(body(again).error?.code).toBe('ALREADY_DECIDED');
    });
  });

  describe('S1-07 audit log', () => {
    it('Owner melihat audit log, Staff tidak', async () => {
      const res = await (
        await login('rina')
      )
        .get('/api/v1/audit-logs?q=Setujui')
        .expect(200);
      expect(body(res).meta?.total).toBeGreaterThanOrEqual(1);
      await (await login('budi')).get('/api/v1/audit-logs').expect(403);
    });

    it('audit log tidak bisa diubah atau dihapus (append-only)', async () => {
      await expect(prisma.$executeRaw`DELETE FROM audit_logs`).rejects.toThrow(
        /append-only|audit/i,
      );
      await expect(
        prisma.$executeRaw`UPDATE audit_logs SET summary = 'x'`,
      ).rejects.toThrow(/append-only|audit/i);
    });

    it('audit tidak menyimpan hash password', async () => {
      const logs = await prisma.auditLog.findMany({
        where: { entity: 'User' },
      });
      expect(JSON.stringify(logs)).not.toMatch(/\$argon2/);
    });
  });
});

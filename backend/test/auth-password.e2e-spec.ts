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
  error?: { code: string; message: string };
}
const body = (res: request.Response) => res.body as Body;

jest.setTimeout(60_000);

// Login dengan password (tanpa undangan email / OTP WhatsApp), lupa password lewat email,
// dan akses portal penghuni dengan password yang dikirim lewat email.
describe('Password & akses portal (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let mail: MailService;

  const http = () => request(app.getHttpServer());
  const staff = async (who: string) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/v1/auth/login')
      .send({ email: `${who}@antasena.id`, password: 'demo1234' })
      .expect(200);
    return agent;
  };
  const lastMailTo = (to: string) =>
    [...mail.outbox].reverse().find((m) => m.to === to);
  const tokenIn = (text: string) => /token=([\w-]+)/.exec(text)![1];
  const passwordIn = (text: string) => /Password : (\S+)/.exec(text)![1];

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

  describe('pengelola', () => {
    it('Super Admin mengganti password pengguna langsung; sesi lama dicabut', async () => {
      const admin = await staff('admin');
      const lia = await staff('lia');
      const liaId = (
        await prisma.user.findUniqueOrThrow({
          where: { email: 'lia@antasena.id' },
        })
      ).id;
      await admin
        .put(`/api/v1/users/${liaId}/password`)
        .send({ password: 'pendek' })
        .expect(422);
      await admin
        .put(`/api/v1/users/${liaId}/password`)
        .send({ password: 'LiaBaru2027' })
        .expect(200);
      // Sesi lama tidak bisa diperpanjang.
      await lia.post('/api/v1/auth/refresh').expect(401);
      await http()
        .post('/api/v1/auth/login')
        .send({ email: 'lia@antasena.id', password: 'demo1234' })
        .expect(401);
      await http()
        .post('/api/v1/auth/login')
        .send({ email: 'lia@antasena.id', password: 'LiaBaru2027' })
        .expect(200);
    });

    it('hanya Super Admin yang bisa mengganti password pengguna', async () => {
      const rina = await staff('rina');
      const budiId = (
        await prisma.user.findUniqueOrThrow({
          where: { email: 'budi@antasena.id' },
        })
      ).id;
      await rina
        .put(`/api/v1/users/${budiId}/password`)
        .send({ password: 'BudiBaru2027' })
        .expect(403);
    });

    it('lupa password → tautan email → password baru bisa dipakai', async () => {
      const res = await http()
        .post('/api/v1/auth/password/forgot')
        .send({ email: ' Andi@Antasena.id ' })
        .expect(200);
      expect(body(res).data).toEqual({ sent: true });
      const sent = lastMailTo('andi@antasena.id')!;
      expect(sent.subject).toContain('Atur ulang password');

      const set = await http()
        .post('/api/v1/auth/password')
        .send({ token: tokenIn(sent.text), password: 'AndiBaru2027' })
        .expect(200);
      expect(body(set).data).toEqual({
        email: 'andi@antasena.id',
        audience: 'staff',
      });
      await http()
        .post('/api/v1/auth/login')
        .send({ email: 'andi@antasena.id', password: 'AndiBaru2027' })
        .expect(200);
    });

    it('email tidak terdaftar → respons sama, tidak ada email terkirim', async () => {
      const before = mail.outbox.length;
      const res = await http()
        .post('/api/v1/auth/password/forgot')
        .send({ email: 'tidak-ada@contoh.id' })
        .expect(200);
      expect(body(res).data).toEqual({ sent: true });
      expect(mail.outbox.length).toBe(before);
    });
  });

  describe('penghuni', () => {
    it('login portal dengan email + password demo (seed)', async () => {
      const agent = request.agent(app.getHttpServer());
      const res = await agent
        .post('/api/v1/auth/tenant/login')
        .send({ email: 'JOHN@penghuni.id', password: 'demo1234' })
        .expect(200);
      expect(body(res).data).toMatchObject({ name: 'John', role: 'TENANT' });
      await agent.get('/api/v1/portal/me').expect(200);

      const wrong = await http()
        .post('/api/v1/auth/tenant/login')
        .send({ email: 'john@penghuni.id', password: 'salah1234' })
        .expect(401);
      expect(body(wrong).error?.code).toBe('INVALID_CREDENTIALS');
      // Akun pengelola tidak bisa dipakai di login penghuni.
      await http()
        .post('/api/v1/auth/tenant/login')
        .send({ email: 'admin@antasena.id', password: 'demo1234' })
        .expect(401);
    });

    it('login gabungan /auth/login: penghuni masuk lewat form yang sama dengan pengelola', async () => {
      const agent = request.agent(app.getHttpServer());
      const res = await agent
        .post('/api/v1/auth/login')
        .send({ email: 'john@penghuni.id', password: 'demo1234' })
        .expect(200);
      expect(body(res).data).toMatchObject({ name: 'John', role: 'TENANT' });
      await agent.get('/api/v1/portal/me').expect(200);

      const wrong = await http()
        .post('/api/v1/auth/login')
        .send({ email: 'john@penghuni.id', password: 'salah1234' })
        .expect(401);
      expect(body(wrong).error?.code).toBe('INVALID_CREDENTIALS');

      const admin = await http()
        .post('/api/v1/auth/login')
        .send({ email: 'admin@antasena.id', password: 'demo1234' })
        .expect(200);
      expect(body(admin).data).not.toMatchObject({ role: 'TENANT' });
    });

    it('isi email penghuni → password awal dikirim ke email itu → bisa login', async () => {
      const dimas = await prisma.tenant.findUniqueOrThrow({
        where: { phone: '085700001182' },
      });
      const admin = await staff('admin');
      const taken = await admin
        .patch(`/api/v1/tenants/${dimas.id}`)
        .send({ email: 'john@penghuni.id' })
        .expect(409);
      expect(body(taken).error?.code).toBe('EMAIL_TAKEN');

      const res = await admin
        .patch(`/api/v1/tenants/${dimas.id}`)
        .send({ email: 'Dimas@Gmail.com' })
        .expect(200);
      expect(body(res).data).toMatchObject({ portalPasswordSent: true });
      const sent = lastMailTo('dimas@gmail.com')!;
      expect(sent.subject).toBe('Akun portal penghuni Antasena Smart Kost');
      const first = passwordIn(sent.text);

      await http()
        .post('/api/v1/auth/tenant/login')
        .send({ email: 'dimas@gmail.com', password: first })
        .expect(200);

      const detail = await admin.get(`/api/v1/tenants/${dimas.id}`).expect(200);
      expect(body(detail).data).toMatchObject({
        email: 'dimas@gmail.com',
        portalAccess: true,
      });

      // Kirim ulang: password lama tidak berlaku lagi.
      await admin
        .post(`/api/v1/tenants/${dimas.id}/portal-password`)
        .expect(200);
      const second = passwordIn(lastMailTo('dimas@gmail.com')!.text);
      expect(second).not.toBe(first);
      await http()
        .post('/api/v1/auth/tenant/login')
        .send({ email: 'dimas@gmail.com', password: first })
        .expect(401);
      await http()
        .post('/api/v1/auth/tenant/login')
        .send({ email: 'dimas@gmail.com', password: second })
        .expect(200);
    });

    it('penghuni lupa password → tautan email → password baru', async () => {
      await http()
        .post('/api/v1/auth/password/forgot')
        .send({ email: 'dimas@gmail.com' })
        .expect(200);
      const sent = lastMailTo('dimas@gmail.com')!;
      expect(sent.subject).toContain('Atur ulang password');
      const res = await http()
        .post('/api/v1/auth/password')
        .send({ token: tokenIn(sent.text), password: 'DimasKost2027' })
        .expect(200);
      expect(body(res).data).toEqual({
        email: 'dimas@gmail.com',
        audience: 'tenant',
      });
      await http()
        .post('/api/v1/auth/tenant/login')
        .send({ email: 'dimas@gmail.com', password: 'DimasKost2027' })
        .expect(200);
    });

    it('Super Admin melihat akun penghuni dan mengganti password-nya langsung', async () => {
      const admin = await staff('admin');
      const list = await admin.get('/api/v1/tenant-accounts').expect(200);
      const dimas = (
        body(list).data as {
          id: string;
          email: string;
          room: { propertyCode: string } | null;
        }[]
      ).find((t) => t.email === 'dimas@gmail.com')!;
      expect(dimas).toMatchObject({ hasPassword: true, canLogin: true });
      expect(typeof dimas.room?.propertyCode).toBe('string');
      expect(dimas).not.toHaveProperty('passwordHash');

      await admin
        .put(`/api/v1/tenant-accounts/${dimas.id}/password`)
        .send({ password: 'pendek' })
        .expect(422);
      await admin
        .put(`/api/v1/tenant-accounts/${dimas.id}/password`)
        .send({ password: 'ManualAdmin27' })
        .expect(200);
      await http()
        .post('/api/v1/auth/tenant/login')
        .send({ email: 'dimas@gmail.com', password: 'DimasKost2027' })
        .expect(401);
      await http()
        .post('/api/v1/auth/tenant/login')
        .send({ email: 'dimas@gmail.com', password: 'ManualAdmin27' })
        .expect(200);

      // Hanya Super Admin (users.manage).
      const rina = await staff('rina');
      await rina.get('/api/v1/tenant-accounts').expect(403);
      await rina
        .put(`/api/v1/tenant-accounts/${dimas.id}/password`)
        .send({ password: 'ManualRina27' })
        .expect(403);
    });

    it('mengosongkan email mencabut akses portal', async () => {
      const dimas = await prisma.tenant.findUniqueOrThrow({
        where: { phone: '085700001182' },
      });
      const admin = await staff('admin');
      await admin
        .patch(`/api/v1/tenants/${dimas.id}`)
        .send({ email: null })
        .expect(200);
      await http()
        .post('/api/v1/auth/tenant/login')
        .send({ email: 'dimas@gmail.com', password: 'DimasKost2027' })
        .expect(401);
      const res = await admin
        .post(`/api/v1/tenants/${dimas.id}/portal-password`)
        .expect(422);
      expect(body(res).error?.code).toBe('EMAIL_REQUIRED');
    });
  });
});

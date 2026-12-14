/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { addDays } from '../src/billing/billing-rules';
import { InvoicesService } from '../src/billing/invoices.service';
import { jakartaDate } from '../src/common/time/jakarta';
import { NotificationsService } from '../src/notifications/notifications.service';
import {
  PushService,
  type PushPayload,
  type PushTarget,
} from '../src/notifications/push.service';
import { WaProvider, type WaMessage } from '../src/notifications/wa-provider';
import { PrismaService } from '../src/prisma/prisma.service';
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

/** Penyedia WA palsu: mencatat pesan dan bisa dibuat gagal. */
class FakeWa extends WaProvider {
  readonly name = 'fake';
  sent: WaMessage[] = [];
  failNext = 0;
  send(m: WaMessage) {
    if (this.failNext > 0) {
      this.failNext--;
      return Promise.reject(new Error('HTTP 503 gateway sibuk'));
    }
    this.sent.push(m);
    return Promise.resolve();
  }
}

/** Push palsu: aktif, mencatat kiriman; endpoint berawalan "gone" dianggap kedaluwarsa. */
class FakePush {
  readonly enabled = true;
  readonly publicKey = 'BTestPublicKey';
  sent: { target: PushTarget; payload: PushPayload }[] = [];
  send(target: PushTarget, payload: PushPayload) {
    if (target.endpoint.includes('/gone/'))
      return Promise.resolve('gone' as const);
    this.sent.push({ target, payload });
    return Promise.resolve('ok' as const);
  }
}

// Job tagihan untuk semua kontrak + dispatcher bisa lebih dari 5 detik.
jest.setTimeout(60_000);

const JOHN = '081200004410';
const DIMAS = '085700001182';

// Sprint 7: login OTP penghuni, portal, notifikasi in-app/push/WA.
describe('Portal penghuni & notifikasi (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let notifications: NotificationsService;
  let invoices: InvoicesService;
  const wa = new FakeWa();
  const push = new FakePush();
  const staff: Record<string, ReturnType<typeof request.agent>> = {};
  const today = jakartaDate();

  const as = async (who: string) => {
    if (staff[who]) return staff[who];
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/v1/auth/login')
      .send({ email: `${who}@antasena.id`, password: 'demo1234' })
      .expect(200);
    return (staff[who] = agent);
  };
  const otp = (phone: string) =>
    request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ phone });
  /**
   * Login penghuni lewat OTP (kode dari respons development). Sesi disimpan per nomor; riwayat OTP
   * nomor itu dihapus dulu agar batas 3 kali kirim per jam tidak mengganggu skenario lain.
   */
  const tenants: Record<string, ReturnType<typeof request.agent>> = {};
  const tenant = async (phone: string) => {
    if (tenants[phone]) return tenants[phone];
    await prisma.otpCode.deleteMany({ where: { phone } });
    const agent = request.agent(app.getHttpServer());
    const res = await agent
      .post('/api/v1/auth/otp/request')
      .send({ phone })
      .expect(200);
    await agent
      .post('/api/v1/auth/otp/verify')
      .send({ phone, code: body(res).data.devCode })
      .expect(200);
    return (tenants[phone] = agent);
  };
  const file = async () =>
    (
      await prisma.file.create({
        data: {
          key: `test/payment_proof/${randomUUID()}.jpg`,
          originalName: 'bukti.jpg',
          contentType: 'image/jpeg',
          size: 1000,
          purpose: 'payment_proof',
          uploadedAt: new Date(),
        },
      })
    ).id;
  const userId = async (who: string) =>
    (
      await prisma.user.findUniqueOrThrow({
        where: { email: `${who}@antasena.id` },
      })
    ).id;

  beforeAll(async () => {
    execSync('npx ts-node prisma/seed.ts', { stdio: 'ignore' });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(WaProvider)
      .useValue(wa)
      .overrideProvider(PushService)
      .useValue(push)
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    notifications = app.get(NotificationsService);
    invoices = app.get(InvoicesService);
  }, 120_000);

  afterAll(async () => {
    await app.close();
  });

  describe('S7-01 login OTP', () => {
    it('nomor penghuni aktif menerima kode lewat WA; kode benar membuka sesi penghuni', async () => {
      const res = await otp(JOHN).expect(200);
      const code = body(res).data.devCode;
      expect(code).toMatch(/^\d{6}$/);
      expect(body(res).data.expiresIn).toBe(300);
      const msg = wa.sent.at(-1)!;
      expect(msg).toMatchObject({ to: JOHN, template: 'otp' });
      expect(msg.text).toContain(code);
      // Kode tidak pernah disimpan.
      const log = await prisma.notification.findFirstOrThrow({
        where: { template: 'otp', recipient: JOHN },
        orderBy: { createdAt: 'desc' },
      });
      expect(log.body).not.toContain(code);
      expect(log.sentAt).not.toBeNull();

      const agent = request.agent(app.getHttpServer());
      const ok = await agent
        .post('/api/v1/auth/otp/verify')
        .send({ phone: '+62 812-0000-4410', code })
        .expect(200);
      expect(body(ok).data).toMatchObject({ role: 'TENANT', name: 'John' });
      const me = await agent.get('/api/v1/auth/me').expect(200);
      expect(body(me).data.role).toBe('TENANT');
      // Kode sekali pakai.
      const again = await request(app.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .send({ phone: JOHN, code })
        .expect(401);
      expect(body(again).error?.code).toBe('OTP_INVALID');
    });

    it('nomor tidak terdaftar mendapat respons yang sama tanpa pesan terkirim', async () => {
      const before = wa.sent.length;
      const res = await otp('081299990000').expect(200);
      expect(body(res).data).toEqual({ sent: true, expiresIn: 300 });
      expect(wa.sent.length).toBe(before);
    });

    it('kode salah mengurangi sisa percobaan; 5 kali salah membatalkan kode', async () => {
      const res = await otp(DIMAS).expect(200);
      const code = body(res).data.devCode;
      const wrong = code === '000000' ? '111111' : '000000';
      const first = await request(app.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .send({ phone: DIMAS, code: wrong })
        .expect(401);
      expect(body(first).error).toMatchObject({
        code: 'OTP_INVALID',
        details: { remaining: 4 },
      });
      for (let i = 0; i < 4; i++)
        await request(app.getHttpServer())
          .post('/api/v1/auth/otp/verify')
          .send({ phone: DIMAS, code: wrong })
          .expect(401);
      // Kode benar pun tidak berlaku lagi.
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .send({ phone: DIMAS, code })
        .expect(401);
    });

    it('kode kedaluwarsa setelah 5 menit', async () => {
      const res = await otp(DIMAS).expect(200);
      await prisma.otpCode.updateMany({
        where: { phone: DIMAS, usedAt: null },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      const r = await request(app.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .send({ phone: DIMAS, code: body(res).data.devCode })
        .expect(401);
      expect(body(r).error?.code).toBe('OTP_EXPIRED');
    });

    it('maksimal 3 kali kirim per jam per nomor, juga untuk nomor tidak terdaftar', async () => {
      // DIMAS sudah 2 kali di atas.
      await otp(DIMAS).expect(200);
      const spam = await otp(DIMAS).expect(429);
      expect(body(spam).error?.code).toBe('OTP_RATE_LIMITED');
      expect(body(spam).error?.details.retryAfter).toBeGreaterThan(0);
      for (let i = 0; i < 3; i++) await otp('081299991111').expect(200);
      expect(body(await otp('081299991111').expect(429)).error?.code).toBe(
        'OTP_RATE_LIMITED',
      );
    });

    it('WA gagal → 503 dan bisa dicoba lagi', async () => {
      wa.failNext = 1;
      const r = await otp('081300007720').expect(503); // Sari (CLD)
      expect(body(r).error?.code).toBe('OTP_SEND_FAILED');
      await otp('081300007720').expect(200);
    });

    it('token penghuni ditolak di endpoint pengelola dan sebaliknya', async () => {
      const john = await tenant(JOHN);
      expect(
        body(await john.get('/api/v1/invoices').expect(403)).error?.code,
      ).toBe('FORBIDDEN');
      await john.get('/api/v1/dashboard').expect(403);
      await (await as('budi')).get('/api/v1/portal/me').expect(403);
      await request(app.getHttpServer()).get('/api/v1/portal/me').expect(401);
    });

    it('penghuni yang di-blacklist kehilangan akses seketika', async () => {
      const t = await prisma.tenant.findUniqueOrThrow({
        where: { phone: '081300007720' },
      });
      const sari = await tenant('081300007720');
      await sari.get('/api/v1/portal/me').expect(200);
      await prisma.tenant.update({
        where: { id: t.id },
        data: { status: 'BLACKLISTED' },
      });
      expect(
        body(await sari.get('/api/v1/portal/me').expect(401)).error?.code,
      ).toBe('ACCOUNT_INACTIVE');
      await prisma.tenant.update({
        where: { id: t.id },
        data: { status: t.status },
      });
    });
  });

  describe('S7-03 beranda & kontrak', () => {
    it('beranda hanya berisi data penghuni yang login', async () => {
      const john = await tenant(JOHN);
      const me = body(await john.get('/api/v1/portal/me').expect(200)).data;
      expect(me.tenant.name).toBe('John');
      expect(me.contract).toMatchObject({
        status: 'RUNNING',
        room: { number: '101' },
        property: { code: 'BGR' },
      });
      expect(me.notifications.items.length).toBeGreaterThan(0);
      const johnId = (
        await prisma.tenant.findUniqueOrThrow({ where: { phone: JOHN } })
      ).id;
      const mine = await prisma.invoice.count({
        where: { contract: { tenantId: johnId }, status: { not: 'CANCELLED' } },
      });
      const list = body(
        await john.get('/api/v1/portal/invoices').expect(200),
      ).data;
      expect(list.items).toHaveLength(mine);
      expect(list.items.every((i: any) => i.room === '101')).toBe(true);
      // Rekening dari pengaturan properti (T-24).
      const s = await prisma.propertySetting.findFirstOrThrow({
        where: { property: { code: 'BGR' } },
      });
      expect(list.bank?.accountNo ?? null).toBe(s.accountNo);
    });

    it('PDF kontrak bisa diunduh dan tercatat di audit', async () => {
      const john = await tenant(JOHN);
      const res = await john
        .get('/api/v1/portal/contract/pdf')
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(res.headers['content-type']).toContain('application/pdf');
      expect((res.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
      const log = await prisma.auditLog.findFirstOrThrow({
        where: { action: 'Unduh PDF kontrak' },
        orderBy: { at: 'desc' },
      });
      expect(log.actorLabel).toBe('John (Penghuni)');
    });

    it('invoice penghuni lain dijawab 404', async () => {
      const john = await tenant(JOHN);
      const other = await prisma.invoice.findFirstOrThrow({
        where: { contract: { tenant: { phone: { not: JOHN } } } },
      });
      await john.get(`/api/v1/portal/invoices/${other.id}/receipt`).expect(404);
      await john
        .post(`/api/v1/portal/invoices/${other.id}/proof`)
        .send({ proofFileId: await file() })
        .expect(404);
    });
  });

  describe('S7-04 bayar dari portal sampai diverifikasi', () => {
    let phone: string;
    let invoiceId: string;

    beforeAll(async () => {
      // Penghuni BGR dengan kontrak berjalan dan invoice terbuka.
      const inv = await prisma.invoice.findFirstOrThrow({
        where: {
          status: { in: ['UNPAID', 'OVERDUE'] },
          kind: 'REGULAR',
          contract: {
            status: 'RUNNING',
            tenant: { status: 'ACTIVE' },
            room: { property: { code: 'BGR' } },
          },
        },
        include: { contract: { include: { tenant: true } } },
      });
      phone = inv.contract.tenant.phone;
      invoiceId = inv.id;
    });

    it('unggah bukti → Pending, staff properti diberi tahu (in-app + push), staff properti lain tidak', async () => {
      const t = await tenant(phone);
      await (
        await as('budi')
      )
        .post('/api/v1/push/subscribe')
        .send({
          endpoint: 'https://push.example.com/budi-laptop',
          keys: { p256dh: 'p'.repeat(20), auth: 'a'.repeat(16) },
        })
        .expect(200);
      // Presign portal tanpa `purpose` = bukti transfer; video hanya untuk lampiran laporan (S8-01).
      const pre = await t
        .post('/api/v1/portal/files/presign')
        .send({ fileName: 'ktp.jpg', contentType: 'video/mp4', size: 1000 })
        .expect(422);
      expect(body(pre).error?.code).toBe('FILE_REJECTED');
      const ktp = await t
        .post('/api/v1/portal/files/presign')
        .send({
          purpose: 'ktp',
          fileName: 'ktp.jpg',
          contentType: 'image/jpeg',
          size: 1000,
        })
        .expect(422);
      expect(body(ktp).error?.code).toBe('VALIDATION_FAILED');

      const res = await t
        .post(`/api/v1/portal/invoices/${invoiceId}/proof`)
        .send({ proofFileId: await file() })
        .expect(200);
      const item = body(res).data.items.find((i: any) => i.id === invoiceId);
      expect(item).toMatchObject({ status: 'PENDING', canPay: false });
      expect(item.lastPayment).toMatchObject({
        status: 'PENDING',
        method: 'TRANSFER',
      });
      const budi = await userId('budi');
      const lia = await userId('lia');
      const inApp = await prisma.notification.findMany({
        where: { link: `/tagihan?i=${invoiceId}`, channel: 'IN_APP' },
      });
      expect(inApp.map((n) => n.userId)).toContain(budi);
      expect(inApp.map((n) => n.userId)).not.toContain(lia);
      const pushRow = await prisma.notification.findFirstOrThrow({
        where: {
          userId: budi,
          channel: 'PUSH',
          link: `/tagihan?i=${invoiceId}`,
        },
      });
      await notifications.dispatchOne(pushRow.id);
      expect(push.sent.at(-1)).toMatchObject({
        target: { endpoint: 'https://push.example.com/budi-laptop' },
        payload: { url: `/tagihan?i=${invoiceId}` },
      });
      // Lonceng staff.
      const bell = body(
        await (
          await as('budi')
        )
          .get('/api/v1/notifications/unread-count')
          .expect(200),
      ).data;
      expect(bell.count).toBeGreaterThan(0);
      // Bukti kedua ditolak selama masih Pending.
      await t
        .post(`/api/v1/portal/invoices/${invoiceId}/proof`)
        .send({ proofFileId: await file() })
        .expect(409);
    });

    it('ditolak → WA ke penghuni; unggah ulang lalu disetujui → WA + kuitansi di portal', async () => {
      const budi = await as('budi');
      const pending = await prisma.payment.findFirstOrThrow({
        where: { invoiceId, status: 'PENDING' },
      });
      await budi
        .post(`/api/v1/payments/${pending.id}/reject`)
        .send({ reason: 'Nominal tidak sesuai' })
        .expect(200);
      const tenantId = (
        await prisma.tenant.findUniqueOrThrow({ where: { phone } })
      ).id;
      const rejected = await prisma.notification.findFirstOrThrow({
        where: { tenantId, template: 'payment_rejected' },
      });
      expect(rejected.body).toContain('Nominal tidak sesuai');
      expect(rejected.recipient).toBe(phone);

      const t = await tenant(phone);
      await t
        .post(`/api/v1/portal/invoices/${invoiceId}/proof`)
        .send({ proofFileId: await file() })
        .expect(200);
      const again = await prisma.payment.findFirstOrThrow({
        where: { invoiceId, status: 'PENDING' },
      });
      await budi.post(`/api/v1/payments/${again.id}/approve`).expect(200);
      await prisma.notification.findFirstOrThrow({
        where: { tenantId, template: 'payment_approved' },
      });
      await prisma.notification.findFirstOrThrow({
        where: { tenantId, channel: 'IN_APP', title: 'Pembayaran diterima' },
      });
      const r = await t
        .get(`/api/v1/portal/invoices/${invoiceId}/receipt`)
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect((r.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
    });
  });

  describe('S7-05 ajukan perpanjangan', () => {
    it('pengajuan masuk ke staff properti dan tampil di daftar kontrak; tidak bisa dobel', async () => {
      const john = await tenant(JOHN);
      const res = await john
        .post('/api/v1/portal/contract/renewal')
        .send({ months: 6, note: 'Masih kuliah' })
        .expect(200);
      expect(body(res).data).toMatchObject({
        canRequestRenewal: false,
        renewalRequest: { months: 6, note: 'Masih kuliah' },
      });
      const dup = await john
        .post('/api/v1/portal/contract/renewal')
        .send({ months: 6 })
        .expect(409);
      expect(body(dup).error?.code).toBe('RENEWAL_REQUESTED');
      await john
        .post('/api/v1/portal/contract/renewal')
        .send({ months: 7 })
        .expect(422);

      const contract = await prisma.contract.findFirstOrThrow({
        where: { tenant: { phone: JOHN }, status: 'RUNNING' },
      });
      await prisma.notification.findFirstOrThrow({
        where: {
          userId: await userId('budi'),
          link: `/booking?k=${contract.id}`,
        },
      });
      const list = body(
        await (
          await as('budi')
        )
          .get('/api/v1/contracts?status=RUNNING&pageSize=100')
          .expect(200),
      ).data;
      expect(
        list.find((c: any) => c.id === contract.id).renewalRequestMonths,
      ).toBe(6);
    });
  });

  describe('S7-06 lonceng & push', () => {
    it('daftar, tandai dibaca, dan tandai semua; notifikasi milik orang lain 404', async () => {
      const john = await tenant(JOHN);
      const list = body(
        await john.get('/api/v1/notifications?unread=true').expect(200),
      );
      expect(list.meta.total).toBeGreaterThan(0);
      const first = list.data[0];
      const after = body(
        await john.post(`/api/v1/notifications/${first.id}/read`).expect(200),
      ).data;
      expect(after.count).toBe(list.meta.total - 1);
      const staffNote = await prisma.notification.findFirstOrThrow({
        where: { userId: { not: null }, channel: 'IN_APP' },
      });
      await john.post(`/api/v1/notifications/${staffNote.id}/read`).expect(404);
      await john.post('/api/v1/notifications/read-all').expect(200);
      expect(
        body(await john.get('/api/v1/notifications/unread-count')).data.count,
      ).toBe(0);
    });

    it('approval baru → push ke Owner; langganan kedaluwarsa dihapus', async () => {
      const rina = await as('rina');
      await rina
        .post('/api/v1/push/subscribe')
        .send({
          endpoint: 'https://push.example.com/gone/rina-hp',
          keys: { p256dh: 'p'.repeat(20), auth: 'a'.repeat(16) },
        })
        .expect(200);
      expect(body(await rina.get('/api/v1/push/key').expect(200)).data).toEqual(
        { enabled: true, publicKey: 'BTestPublicKey' },
      );
      // Staff mengajukan hapus denda → approval baru.
      const busy = (
        await prisma.approvalRequest.findMany({
          where: { subjectType: 'Invoice', status: 'PENDING' },
          select: { subjectId: true },
        })
      ).map((r) => r.subjectId);
      const inv = await prisma.invoice.findFirstOrThrow({
        where: {
          id: { notIn: busy },
          status: 'OVERDUE',
          lateFeeWaived: 0,
          lines: { some: { type: 'LATE_FEE' } },
          contract: { room: { property: { code: 'BGR' } } },
        },
        orderBy: { number: 'asc' },
      });
      const fee = await prisma.invoiceLine.findFirstOrThrow({
        where: { invoiceId: inv.id, type: 'LATE_FEE' },
      });
      await (
        await as('budi')
      )
        .post(`/api/v1/invoices/${inv.id}/waive-late-fee`)
        .send({ amount: fee.amount, reason: 'Tenant sakit' })
        .expect(200);
      const row = await prisma.notification.findFirstOrThrow({
        where: {
          userId: await userId('rina'),
          channel: 'PUSH',
          title: { startsWith: 'Persetujuan baru' },
        },
      });
      await notifications.dispatchOne(row.id);
      expect(
        await prisma.pushSubscription.count({
          where: { endpoint: { contains: '/gone/' } },
        }),
      ).toBe(0);
    });
  });

  describe('S7-02 + S7-07 outbox WA terjadwal', () => {
    it('pengiriman gagal dicoba ulang dengan jeda, lalu terkirim', async () => {
      const row = await prisma.notification.findFirstOrThrow({
        where: { channel: 'WHATSAPP', sentAt: null, template: { not: 'otp' } },
      });
      wa.failNext = 1;
      expect(await notifications.dispatchOne(row.id)).toBe('failed');
      const failed = await prisma.notification.findUniqueOrThrow({
        where: { id: row.id },
      });
      expect(failed).toMatchObject({ attempts: 1, sentAt: null });
      expect(failed.error).toContain('503');
      expect(failed.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now());
      // Belum waktunya: dilewati.
      expect(await notifications.dispatchOne(row.id)).toBe('skipped');
      await prisma.notification.update({
        where: { id: row.id },
        data: { nextAttemptAt: new Date(Date.now() - 1000) },
      });
      expect(await notifications.dispatchOne(row.id)).toBe('sent');
      expect(wa.sent.at(-1)!.text).toBe(row.body);
    });

    it('invoice terbit dan Overdue mengirim WA ke penghuni; dispatcher mengirim semuanya', async () => {
      const before = await prisma.invoice.count();
      const issued = await invoices.issueDue(addDays(today, 20));
      expect(issued).toBeGreaterThan(0);
      expect(await prisma.invoice.count()).toBe(before + issued);
      expect(
        await prisma.notification.count({
          where: { template: 'invoice_issued' },
        }),
      ).toBe(issued);

      const unpaid = await prisma.invoice.findFirstOrThrow({
        where: { status: 'UNPAID', kind: 'REGULAR', lateFeeWaived: 0 },
        orderBy: { dueDate: 'asc' },
      });
      await invoices.refreshOverdue(
        addDays(unpaid.dueDate.toISOString().slice(0, 10), 1),
      );
      await prisma.notification.findFirstOrThrow({
        where: {
          template: 'invoice_overdue',
          body: { contains: unpaid.number },
        },
      });

      await notifications.dispatch(500);
      expect(
        await prisma.notification.count({
          where: { channel: 'WHATSAPP', sentAt: null, attempts: 0 },
        }),
      ).toBe(0);
    });
    it('H-1 jatuh tempo: satu pengingat per invoice walau job berjalan dua kali', async () => {
      const inv = await prisma.invoice.findFirstOrThrow({
        where: { status: 'UNPAID', kind: 'REGULAR' },
      });
      const eve = addDays(inv.dueDate.toISOString().slice(0, 10), -1);
      await invoices.remindDue(eve);
      await invoices.remindDue(eve);
      const rows = await prisma.notification.findMany({
        where: {
          template: 'invoice_due_tomorrow',
          body: { contains: inv.number },
        },
      });
      expect(rows).toHaveLength(1);
    });
  });
});

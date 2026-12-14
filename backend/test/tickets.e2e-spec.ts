/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { NotificationsService } from '../src/notifications/notifications.service';
import { WaProvider, type WaMessage } from '../src/notifications/wa-provider';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { TicketsService } from '../src/tickets/tickets.service';

interface Body {
  data?: any;
  meta?: any;
  error?: { code: string; message: string; details?: any };
}
const body = (res: request.Response) => res.body as Body;

class FakeWa extends WaProvider {
  readonly name = 'fake';
  sent: WaMessage[] = [];
  send(m: WaMessage) {
    this.sent.push(m);
    return Promise.resolve();
  }
}

jest.setTimeout(60_000);

const JOHN = '081200004410'; // BGR 101, kontrak berjalan
const API = '/api/v1';

// Sprint 8: keluhan (S8-01 – S8-04), sinkron offline (S8-05.2), riwayat tenant (S8-06), IDOR (S8-07).
describe('Keluhan, sinkron offline & riwayat tenant (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let tickets: TicketsService;
  const wa = new FakeWa();
  const agents: Record<string, ReturnType<typeof request.agent>> = {};

  const as = async (who: string) => {
    if (agents[who]) return agents[who];
    const agent = request.agent(app.getHttpServer());
    await agent
      .post(`${API}/auth/login`)
      .send({ email: `${who}@antasena.id`, password: 'demo1234' })
      .expect(200);
    return (agents[who] = agent);
  };
  const tenant = async (phone: string) => {
    if (agents[phone]) return agents[phone];
    await prisma.otpCode.deleteMany({ where: { phone } });
    const agent = request.agent(app.getHttpServer());
    const res = await agent
      .post(`${API}/auth/otp/request`)
      .send({ phone })
      .expect(200);
    await agent
      .post(`${API}/auth/otp/verify`)
      .send({ phone, code: body(res).data.devCode })
      .expect(200);
    return (agents[phone] = agent);
  };
  const file = async (purpose: string, contentType = 'image/jpeg') =>
    (
      await prisma.file.create({
        data: {
          key: `test/${purpose}/${randomUUID()}`,
          originalName: contentType.startsWith('video') ? 'bocor.mp4' : 'a.jpg',
          contentType,
          size: contentType.startsWith('video') ? 30 * 1024 * 1024 : 1000,
          purpose,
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
  const inApp = (who: string, since: Date) =>
    userId(who).then((id) =>
      prisma.notification.findMany({
        where: { userId: id, channel: 'IN_APP', createdAt: { gte: since } },
      }),
    );
  const report = {
    category: 'WATER',
    priority: 'HIGH',
    title: 'Keran wastafel bocor',
    detail: 'Air menetes terus dari keran wastafel sejak pagi.',
    visitWindow: 'Hari ini 16.00–18.00',
    allowEnter: true,
  };

  beforeAll(async () => {
    execSync('npx ts-node prisma/seed.ts', { stdio: 'ignore' });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(WaProvider)
      .useValue(wa)
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    tickets = app.get(TicketsService);
  }, 120_000);

  afterAll(async () => {
    await app.close();
  });

  let ticketId = '';

  describe('S8-01 laporan dari portal', () => {
    it('penghuni melapor dengan foto + video; SLA dari urgensi; staff ticket.handle diberi tahu', async () => {
      const john = await tenant(JOHN);
      const since = new Date();
      const attachmentIds = [
        await file('ticket_attachment'),
        await file('ticket_attachment', 'video/mp4'),
      ];
      const res = await john
        .post(`${API}/portal/tickets`)
        .send({ ...report, attachmentIds })
        .expect(201);
      const t = body(res).data;
      ticketId = t.id;
      expect(t).toMatchObject({
        number: 'TK-0143',
        status: 'NEW',
        priority: 'HIGH',
        room: '101',
        attachmentIds,
        canRate: false,
      });
      expect(t.updates).toHaveLength(1);
      expect(t.updates[0]).toMatchObject({ kind: 'TENANT', by: 'John' });
      const row = await prisma.ticket.findUniqueOrThrow({
        where: { id: t.id },
      });
      expect(row.slaDueAt.getTime() - row.createdAt.getTime()).toBe(
        24 * 3_600_000,
      );
      // Budi & Andi punya ticket.handle di Bogor; Lia (Ciledug) dan Owner tidak.
      expect((await inApp('budi', since)).map((n) => n.title)).toContain(
        'Keluhan baru TK-0143',
      );
      expect(await inApp('andi', since)).toHaveLength(1);
      expect(await inApp('lia', since)).toHaveLength(0);
      expect(await inApp('rina', since)).toHaveLength(0);

      const list = body(
        await john.get(`${API}/portal/tickets`).expect(200),
      ).data;
      expect(list.room).toEqual({
        number: '101',
        property: 'Kost Living Bogor',
      });
      expect(list.items[0].id).toBe(t.id);
      expect(list.items.every((i: any) => i.room === '101')).toBe(true);
    });

    it('validasi: detail < 10 karakter, lampiran bukan ticket_attachment, video > 50 MB', async () => {
      const john = await tenant(JOHN);
      const short = await john
        .post(`${API}/portal/tickets`)
        .send({ ...report, detail: 'bocor' })
        .expect(422);
      expect(body(short).error?.code).toBe('VALIDATION_FAILED');
      const wrong = await john
        .post(`${API}/portal/tickets`)
        .send({ ...report, attachmentIds: [await file('payment_proof')] })
        .expect(422);
      expect(body(wrong).error?.code).toBe('FILE_INVALID');
      const big = await john
        .post(`${API}/portal/files/presign`)
        .send({
          purpose: 'ticket_attachment',
          fileName: 'besar.mp4',
          contentType: 'video/mp4',
          size: 60 * 1024 * 1024,
        })
        .expect(422);
      expect(body(big).error?.code).toBe('VALIDATION_FAILED');
      const pdf = await john
        .post(`${API}/portal/files/presign`)
        .send({
          purpose: 'ticket_attachment',
          fileName: 'a.pdf',
          contentType: 'application/pdf',
          size: 1000,
        })
        .expect(422);
      expect(body(pdf).error?.code).toBe('FILE_REJECTED');
    });

    it('penghuni yang belum check-in tidak bisa melapor', async () => {
      const k = await prisma.contract.findFirstOrThrow({
        where: {
          status: 'ACTIVE',
          tenant: { contracts: { none: { status: 'RUNNING' } } },
        },
        include: { tenant: true },
      });
      const res = await (
        await tenant(k.tenant.phone)
      )
        .post(`${API}/portal/tickets`)
        .send(report)
        .expect(409);
      expect(body(res).error?.code).toBe('NOT_CHECKED_IN');
    });
  });

  describe('S8-02 penanganan staff', () => {
    it('daftar & KPI mengikuti cakupan; tiket properti lain = 404', async () => {
      const budi = await as('budi');
      const list = body(
        await budi.get(`${API}/tickets?status=ALL`).expect(200),
      );
      expect(list.data.every((t: any) => t.property.code === 'BGR')).toBe(true);
      // Darurat/Tinggi dulu.
      const active = body(await budi.get(`${API}/tickets`).expect(200)).data;
      expect(active[0].priority).toBe('HIGH');

      const sum = body(
        await (await as('rina')).get(`${API}/tickets/summary`).expect(200),
      ).data;
      expect(sum.counts.ALL).toBe(5);
      expect(sum.counts.NEW).toBe(2);
      expect(sum.emergencyActive).toBe(1);
      expect(sum.slaBreached).toBeGreaterThanOrEqual(3); // tiket contoh 6–9 Des sudah lewat SLA
      expect(sum.rating).toEqual({ average: 5, count: 1 });
      expect(sum.latest[0].priority).toBe('EMERGENCY');

      await (await as('lia')).get(`${API}/tickets/${ticketId}`).expect(404);
      const lia = body(
        await (await as('lia')).get(`${API}/tickets?status=ALL`).expect(200),
      ).data;
      expect(lia.every((t: any) => t.property.code === 'CLD')).toBe(true);
    });

    it('Owner mode lihat: detail boleh, mengubah ditolak', async () => {
      const rina = await as('rina');
      const d = body(
        await rina.get(`${API}/tickets/${ticketId}`).expect(200),
      ).data;
      expect(d).toMatchObject({ canHandle: false, statusTargets: [] });
      await rina
        .patch(`${API}/tickets/${ticketId}`)
        .send({ status: 'IN_PROGRESS' })
        .expect(403);
    });

    it('BR-20: petugas hanya staff ticket.handle di properti tiket; penugasan pertama Baru → Diproses', async () => {
      const budi = await as('budi');
      const detail = body(
        await budi.get(`${API}/tickets/${ticketId}`).expect(200),
      ).data;
      expect(detail.assignees.map((a: any) => a.name).sort()).toEqual([
        'Andi',
        'Budi',
      ]);
      const bad = await budi
        .patch(`${API}/tickets/${ticketId}`)
        .send({ assigneeId: await userId('lia') })
        .expect(422);
      expect(body(bad).error?.code).toBe('ASSIGNEE_INVALID');
      const owner = await budi
        .patch(`${API}/tickets/${ticketId}`)
        .send({ assigneeId: await userId('rina') })
        .expect(422);
      expect(body(owner).error?.code).toBe('ASSIGNEE_INVALID');

      const since = new Date();
      const res = await budi
        .patch(`${API}/tickets/${ticketId}`)
        .send({
          assigneeId: await userId('andi'),
          note: 'Teknisi datang pukul 16.00',
        })
        .expect(200);
      expect(body(res).data).toMatchObject({
        status: 'IN_PROGRESS',
        assignee: { name: 'Andi' },
      });
      expect(body(res).data.updates.at(-1).text).toBe(
        'Ditugaskan ke Andi. Status → Diproses. Teknisi datang pukul 16.00',
      );
      expect((await inApp('andi', since)).map((n) => n.title)).toEqual([
        'Tugas keluhan TK-0143',
      ]);
      // Penghuni: in-app + WhatsApp lewat outbox (status berubah).
      await app.get(NotificationsService).dispatch();
      expect(wa.sent.at(-1)).toMatchObject({
        to: JOHN,
        template: 'ticket_update',
      });
      expect(wa.sent.at(-1)?.text).toContain('Diproses');

      const closed = await budi
        .patch(`${API}/tickets/${ticketId}`)
        .send({ status: 'CLOSED' })
        .expect(422);
      expect(body(closed).error?.code).toBe('INVALID_TRANSITION');
      const empty = await budi
        .patch(`${API}/tickets/${ticketId}`)
        .send({})
        .expect(422);
      expect(body(empty).error?.code).toBe('NOTHING_TO_UPDATE');
    });

    it('catatan staff terlihat di timeline penghuni', async () => {
      await (
        await as('andi')
      )
        .post(`${API}/tickets/${ticketId}/updates`)
        .send({ text: 'Seal keran perlu diganti, besok pagi.' })
        .expect(200);
      const t = body(
        await (
          await tenant(JOHN)
        )
          .get(`${API}/portal/tickets/${ticketId}`)
          .expect(200),
      ).data;
      expect(t.updates.at(-1)).toMatchObject({
        kind: 'STAFF',
        by: 'Andi',
        text: 'Seal keran perlu diganti, besok pagi.',
      });
      const n = await prisma.notification.findFirstOrThrow({
        where: { tenant: { phone: JOHN }, channel: 'IN_APP' },
        orderBy: { createdAt: 'desc' },
      });
      expect(n).toMatchObject({
        title: 'Balasan untuk laporan TK-0143',
        link: `/portal/laporan?t=${ticketId}`,
      });
    });

    it('lampiran hanya bisa dibuka lewat tiketnya', async () => {
      const t = await prisma.ticket.findUniqueOrThrow({
        where: { id: ticketId },
      });
      const other = await file('ticket_attachment');
      await (
        await as('budi')
      )
        .get(`${API}/tickets/${ticketId}/attachments/${other}/url`)
        .expect(404);
      await (
        await as('lia')
      )
        .get(`${API}/tickets/${ticketId}/attachments/${t.photoIds[0]}/url`)
        .expect(404);
      const dimas = await tenant('085700001182');
      await dimas
        .get(
          `${API}/portal/tickets/${ticketId}/attachments/${t.photoIds[0]}/url`,
        )
        .expect(404);
      await dimas.get(`${API}/portal/tickets/${ticketId}`).expect(404);
    });
  });

  describe('S8-03 rating, buka kembali & tutup otomatis', () => {
    it('Selesai → "Masih bermasalah" → Diproses (SLA baru) → Selesai → nilai menutup tiket', async () => {
      const budi = await as('budi');
      const john = await tenant(JOHN);
      const early = await john
        .post(`${API}/portal/tickets/${ticketId}/rating`)
        .send({ rating: 4 })
        .expect(409);
      expect(body(early).error?.code).toBe('TICKET_NOT_RESOLVED');

      await budi
        .patch(`${API}/tickets/${ticketId}`)
        .send({ status: 'RESOLVED', note: 'Seal diganti.' })
        .expect(200);
      let t = body(
        await john.get(`${API}/portal/tickets/${ticketId}`).expect(200),
      ).data;
      expect(t).toMatchObject({ status: 'RESOLVED', canRate: true });

      const before = await prisma.ticket.findUniqueOrThrow({
        where: { id: ticketId },
      });
      t = body(
        await john
          .post(`${API}/portal/tickets/${ticketId}/reopen`)
          .send({ reason: 'Masih menetes sedikit di malam hari.' })
          .expect(200),
      ).data;
      expect(t.status).toBe('IN_PROGRESS');
      const after = await prisma.ticket.findUniqueOrThrow({
        where: { id: ticketId },
      });
      expect(after.resolvedAt).toBeNull();
      expect(after.slaDueAt.getTime()).toBeGreaterThan(
        before.slaDueAt.getTime(),
      );

      await budi
        .patch(`${API}/tickets/${ticketId}`)
        .send({ status: 'RESOLVED' })
        .expect(200);
      t = body(
        await john
          .post(`${API}/portal/tickets/${ticketId}/rating`)
          .send({ rating: 4, comment: 'Cepat, terima kasih.' })
          .expect(200),
      ).data;
      expect(t).toMatchObject({ status: 'CLOSED', rating: 4, canRate: false });
      expect(t.updates.at(-1).text).toBe(
        'Dikonfirmasi selesai, nilai 4/5. Cepat, terima kasih.',
      );
      const locked = await budi
        .patch(`${API}/tickets/${ticketId}`)
        .send({ note: 'x' })
        .expect(409);
      expect(body(locked).error?.code).toBe('TICKET_CLOSED');
      const again = await john
        .post(`${API}/portal/tickets/${ticketId}/reopen`)
        .send({ reason: 'Bocor lagi sekarang.' })
        .expect(409);
      expect(body(again).error?.code).toBe('TICKET_NOT_RESOLVED');
    });

    it('tiket Selesai tanpa respons N hari ditutup otomatis', async () => {
      const t = await prisma.ticket.findFirstOrThrow({
        where: { number: 'TK-0138' },
      });
      const old = new Date(
        Date.now() - (tickets.autoCloseDays + 1) * 86_400_000,
      );
      await prisma.ticket.update({
        where: { id: t.id },
        data: { status: 'RESOLVED', resolvedAt: old },
      });
      expect(await tickets.autoClose()).toBe(1);
      expect(await tickets.autoClose()).toBe(0);
      const row = await prisma.ticket.findUniqueOrThrow({
        where: { id: t.id },
        include: { updates: { orderBy: { at: 'desc' }, take: 1 } },
      });
      expect(row.status).toBe('CLOSED');
      expect(row.rating).toBeNull();
      expect(row.updates[0]).toMatchObject({
        byName: 'Sistem',
        statusChange: 'CLOSED',
      });
    });
  });

  describe('S8-04 SLA, eskalasi & status kamar', () => {
    it('SLA terlewat → eskalasi sekali ke PIC, Owner, dan petugas', async () => {
      const t = await prisma.ticket.findFirstOrThrow({
        where: { number: 'TK-0142' }, // BGR, Diproses, petugas Andi
      });
      await prisma.ticket.updateMany({ data: { slaEscalatedAt: new Date() } });
      await prisma.ticket.update({
        where: { id: t.id },
        data: { slaEscalatedAt: null, slaDueAt: new Date(Date.now() - 60_000) },
      });
      await prisma.user.update({
        where: { email: 'rina@antasena.id' },
        data: { phone: '081100001111' },
      });
      const since = new Date();
      expect(await tickets.escalate()).toBe(1);
      expect(await tickets.escalate()).toBe(0);
      for (const who of ['budi', 'rina', 'andi'])
        expect((await inApp(who, since)).map((n) => n.title)).toEqual([
          'SLA terlewat · TK-0142',
        ]);
      expect(await inApp('lia', since)).toHaveLength(0);
      const waRow = await prisma.notification.findFirstOrThrow({
        where: { channel: 'WHATSAPP', template: 'ticket_sla_breached' },
      });
      expect(waRow.recipient).toBe('081100001111');

      const d = body(
        await (await as('budi')).get(`${API}/tickets/${t.id}`).expect(200),
      ).data;
      expect(d.slaBreached).toBe(true);
      expect(d.updates.at(-1).kind).toBe('SYSTEM');
    });

    it('"Jadikan Maintenance" dari tiket: alasan berisi nomor tiket; izin room.status wajib', async () => {
      // Kamar 205 (TK-0142) sudah Maintenance di data contoh.
      const old = await prisma.ticket.findFirstOrThrow({
        where: { number: 'TK-0142' },
      });
      const dup = await (
        await as('andi')
      )
        .post(`${API}/tickets/${old.id}/maintenance`)
        .send({})
        .expect(409);
      expect(body(dup).error?.code).toBe('ROOM_ALREADY_MAINTENANCE');

      const created = body(
        await (
          await tenant(JOHN)
        )
          .post(`${API}/portal/tickets`)
          .send({ ...report, category: 'AC', title: 'AC tidak dingin' })
          .expect(201),
      ).data;
      const t = await prisma.ticket.findUniqueOrThrow({
        where: { id: created.id },
        include: { room: true },
      });
      expect(t.room.status).toBe('OCCUPIED');
      // Owner tidak punya ticket.handle/room.status.
      await (
        await as('rina')
      )
        .post(`${API}/tickets/${t.id}/maintenance`)
        .send({})
        .expect(403);
      const d = body(
        await (
          await as('andi')
        )
          .post(`${API}/tickets/${t.id}/maintenance`)
          .send({ note: 'Ganti kompresor' })
          .expect(200),
      ).data;
      expect(d.room).toMatchObject({ status: 'MAINTENANCE' });
      expect(d.canMaintenance).toBe(false);
      expect(d.updates.at(-1).text).toBe(
        'Kamar 101 sementara berstatus Maintenance. Ganti kompresor',
      );
      const h = await prisma.roomStatusHistory.findFirstOrThrow({
        where: { roomId: t.roomId },
        orderBy: { at: 'desc' },
      });
      expect(h).toMatchObject({ from: 'OCCUPIED', to: 'MAINTENANCE' });
      expect(h.reason).toBe(
        `Tiket ${t.number}: AC tidak dingin — Ganti kompresor`,
      );
    });
  });

  describe('S8-05.2 idempotensi check-in', () => {
    it('dua kiriman bersamaan dengan kunci sama → satu inspeksi, keduanya sukses', async () => {
      const k = await prisma.contract.findFirstOrThrow({
        where: {
          status: 'ACTIVE',
          room: { number: '204', property: { code: 'CLD' } },
        },
      });
      const lia = await as('lia');
      const form = body(
        await lia.get(`${API}/contracts/${k.id}/checkin`).expect(200),
      ).data;
      expect(form.requirements.every((r: any) => r.ok)).toBe(true);
      const items = form.items.map((name: string) => ({
        name,
        condition: 'GOOD',
      }));
      const photoIds = await Promise.all(
        [1, 2, 3].map(() => file('inspection_photo')),
      );
      const key = randomUUID();
      const send = () =>
        lia
          .post(`${API}/contracts/${k.id}/checkin`)
          .send({ items, photoIds, idempotencyKey: key });
      const [a, b] = await Promise.all([send(), send()]);
      expect([a.status, b.status]).toEqual([200, 200]);
      expect(body(a).data.inspection.id).toBe(body(b).data.inspection.id);
      expect(
        await prisma.inspection.count({ where: { contractId: k.id } }),
      ).toBe(1);

      // Kunci yang sama untuk kontrak lain ditolak, bukan dianggap sukses.
      const other = await prisma.contract.findFirstOrThrow({
        where: { id: { not: k.id }, room: { property: { code: 'CLD' } } },
      });
      const reused = await lia
        .post(`${API}/contracts/${other.id}/checkin`)
        .send({ items, photoIds, idempotencyKey: key })
        .expect(409);
      expect(body(reused).error?.code).toBe('IDEMPOTENCY_KEY_REUSED');
    });
  });

  describe('S8-06 riwayat tenant', () => {
    it('timeline kontrak, check-in, pembayaran, dan keluhan; properti lain = 404', async () => {
      const john = await prisma.tenant.findUniqueOrThrow({
        where: { phone: JOHN },
      });
      const h = body(
        await (
          await as('budi')
        )
          .get(`${API}/tenants/${john.id}/history`)
          .expect(200),
      ).data;
      const types = new Set(h.events.map((e: any) => e.type));
      for (const t of ['CONTRACT', 'PAYMENT', 'TICKET'])
        expect(types).toContain(t);
      expect(h.summary.tickets).toBe(3);
      expect(h.summary.rooms).toEqual(['BGR-101']);
      const at = h.events.map((e: any) => Date.parse(e.at));
      expect(at).toEqual([...at].sort((x, y) => y - x));
      await (
        await as('lia')
      )
        .get(`${API}/tenants/${john.id}/history`)
        .expect(404);
      // Token penghuni tidak bisa memakai endpoint pengelola.
      await (
        await tenant(JOHN)
      )
        .get(`${API}/tenants/${john.id}/history`)
        .expect(403);
    });
  });

  describe('S8-07 IDOR lintas properti & penghuni', () => {
    it('GET /files/:id/url: file privat hanya untuk staff properti pemilik data', async () => {
      const bgrTicket = await prisma.ticket.findFirstOrThrow({
        where: { property: { code: 'BGR' }, photoIds: { isEmpty: false } },
      });
      const attachment = bgrTicket.photoIds[0];
      await (await as('lia')).get(`${API}/files/${attachment}/url`).expect(404);
      await (
        await as('budi')
      )
        .get(`${API}/files/${attachment}/url`)
        .expect(200);
      await (
        await as('rina')
      )
        .get(`${API}/files/${attachment}/url`)
        .expect(200);

      const payment = await prisma.payment.findFirstOrThrow({
        where: {
          invoice: { contract: { room: { property: { code: 'BGR' } } } },
        },
      });
      const proofFileId = await file('payment_proof');
      await prisma.payment.update({
        where: { id: payment.id },
        data: { proofFileId },
      });
      await (
        await as('lia')
      )
        .get(`${API}/files/${proofFileId}/url`)
        .expect(404);
      await (
        await as('budi')
      )
        .get(`${API}/files/${proofFileId}/url`)
        .expect(200);
      // File yang belum dilampirkan ke data mana pun hanya untuk pengunggahnya.
      const orphan = await file('approval_attachment');
      await (await as('budi')).get(`${API}/files/${orphan}/url`).expect(404);
    });

    it('staff tidak bisa mengubah tiket properti lain; penghuni tidak bisa memakai endpoint staff', async () => {
      const cld = await prisma.ticket.findFirstOrThrow({
        where: { property: { code: 'CLD' } },
      });
      await (
        await as('budi')
      )
        .patch(`${API}/tickets/${cld.id}`)
        .send({ note: 'coba' })
        .expect(404);
      await (
        await as('budi')
      )
        .post(`${API}/tickets/${cld.id}/maintenance`)
        .send({})
        .expect(404);
      const john = await tenant(JOHN);
      await john.get(`${API}/tickets`).expect(403);
      await john.get(`${API}/tickets/${cld.id}`).expect(403);
      await john
        .post(`${API}/portal/tickets/${cld.id}/rating`)
        .send({ rating: 5 })
        .expect(404);
    });
  });
});

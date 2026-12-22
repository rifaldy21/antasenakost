import { INestApplication } from '@nestjs/common';
import * as argon2 from 'argon2';
import { PDFDocument } from 'pdf-lib';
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

/** PNG 1×1 piksel: cukup untuk menguji simpan & unduh gambar QRIS. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

interface PortalInvoices {
  items: { id: string; canPay: boolean; total: number }[];
  qris: { propertyCode: string } | null;
}

jest.setTimeout(60_000);

// Pembayaran tagihan lewat QRIS merchant properti (selain transfer bank).
describe('QRIS (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: ReturnType<typeof request.agent>;
  let john: ReturnType<typeof request.agent>;
  let bgrId: string;

  /** Unggah lewat presigned POST ke storage sungguhan, lalu konfirmasi. */
  const upload = async (
    agent: ReturnType<typeof request.agent>,
    purpose: string,
    path = `${API}/files`,
  ) => {
    const pre = await agent
      .post(`${path}/presign`)
      .send({
        purpose,
        fileName: 'qris.png',
        contentType: 'image/png',
        size: PNG.length,
      })
      .expect(201);
    const { fileId, url, fields } = body<{
      fileId: string;
      url: string;
      fields: Record<string, string>;
    }>(pre).data;
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    form.append('file', new Blob([PNG], { type: 'image/png' }), 'qris.png');
    const res = await fetch(url, { method: 'POST', body: form });
    expect(res.ok).toBe(true);
    const ok = await agent.post(`${path}/${fileId}/confirm`);
    expect(ok.status).toBeLessThan(300);
    return fileId;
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
    bgrId = (
      await prisma.property.findUniqueOrThrow({ where: { code: 'BGR' } })
    ).id;
    admin = request.agent(app.getHttpServer());
    await admin
      .post(`${API}/auth/login`)
      .send({ email: 'admin@antasena.id', password: 'demo1234' })
      .expect(200);
    // Penghuni BGR dengan kontrak berjalan dan invoice terbuka, diberi akun portal.
    const open = await prisma.invoice.findFirstOrThrow({
      where: {
        status: { in: ['UNPAID', 'OVERDUE'] },
        kind: 'REGULAR',
        contract: {
          status: 'RUNNING',
          tenant: { status: 'ACTIVE' },
          room: { property: { code: 'BGR' } },
        },
      },
      select: { contract: { select: { tenantId: true } } },
    });
    await prisma.tenant.update({
      where: { id: open.contract.tenantId },
      data: {
        email: 'qris@penghuni.id',
        passwordHash: await argon2.hash('demo1234'),
      },
    });
    john = request.agent(app.getHttpServer());
    await john
      .post(`${API}/auth/tenant/login`)
      .send({ email: 'qris@penghuni.id', password: 'demo1234' })
      .expect(200);
  }, 120_000);

  afterAll(async () => {
    await app.close();
  });

  it('seed memasang QRIS contoh yang bisa diunduh; tanpa QRIS → portal tidak menawarkan QRIS', async () => {
    const seeded = await john.get(`${API}/portal/invoices`).expect(200);
    expect(body<PortalInvoices>(seeded).data.qris).toMatchObject({
      propertyCode: 'BGR',
    });
    const img = await john.get(`${API}/portal/qris`).expect(200);
    expect(img.headers['content-type']).toBe('image/png');

    await admin
      .put(`${API}/properties/${bgrId}/settings`)
      .send({ qrisFileId: null })
      .expect(200);
    const res = await john.get(`${API}/portal/invoices`).expect(200);
    expect(body<PortalInvoices>(res).data.qris).toBeNull();
    await john.get(`${API}/portal/qris`).expect(404);
  });

  it('admin mengunggah QRIS di pengaturan properti; file lain ditolak', async () => {
    const photo = await upload(admin, 'property_photo');
    const bad = await admin
      .put(`${API}/properties/${bgrId}/settings`)
      .send({ qrisFileId: photo })
      .expect(422);
    expect(body(bad).error?.code).toBe('FILE_INVALID');

    const qris = await upload(admin, 'qris');
    const res = await admin
      .put(`${API}/properties/${bgrId}/settings`)
      .send({ qrisFileId: qris })
      .expect(200);
    expect(body<{ qrisFileId: string }>(res).data.qrisFileId).toBe(qris);
  });

  it('penghuni melihat & mengunduh QRIS, lalu mengirim bukti bayar QRIS', async () => {
    const res = await john.get(`${API}/portal/invoices`).expect(200);
    const d = body<PortalInvoices>(res).data;
    expect(d.qris).toMatchObject({ propertyCode: 'BGR' });

    const img = await john
      .get(`${API}/portal/qris`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.headers['content-disposition']).toContain('QRIS-BGR.png');
    expect(Buffer.compare(img.body as Buffer, PNG)).toBe(0);

    const inv = d.items.find((i) => i.canPay)!;
    const proof = await upload(john, 'payment_proof', `${API}/portal/files`);
    await john
      .post(`${API}/portal/invoices/${inv.id}/proof`)
      .send({ proofFileId: proof, method: 'GOPAY' })
      .expect(422);
    await john
      .post(`${API}/portal/invoices/${inv.id}/proof`)
      .send({ proofFileId: proof, method: 'QRIS' })
      .expect(200);
    const pay = await prisma.payment.findFirstOrThrow({
      where: { invoiceId: inv.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(pay).toMatchObject({ method: 'QRIS', status: 'PENDING' });

    // Staff melihat metode QRIS saat verifikasi.
    const detail = await admin.get(`${API}/invoices/${inv.id}`).expect(200);
    expect(JSON.stringify(body(detail).data)).toContain('"method":"QRIS"');

    // Setelah disetujui, kuitansi yang diunduh memuat halaman lampiran bukti bayar.
    await admin.post(`${API}/payments/${pay.id}/approve`).expect(200);
    const pdf = await john
      .get(`${API}/portal/invoices/${inv.id}/receipt`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const receipt = await PDFDocument.load(pdf.body as Buffer);
    expect(receipt.getPageCount()).toBe(2);
  });

  it('menolak file palsu (isi bukan gambar) dan menghapusnya dari storage', async () => {
    // Skrip/exe yang diganti nama menjadi .png: tipe & ukuran lolos presign, isi ditolak saat konfirmasi.
    const fake = Buffer.from('MZ\x90\x00<script>alert(1)</script>', 'latin1');
    for (const [agent, path] of [
      [admin, `${API}/files`],
      [john, `${API}/portal/files`],
    ] as const) {
      const pre = await agent
        .post(`${path}/presign`)
        .send({
          purpose: 'payment_proof',
          fileName: 'bukti.png',
          contentType: 'image/png',
          size: fake.length,
        })
        .expect(201);
      const { fileId, url, fields } = body<{
        fileId: string;
        url: string;
        fields: Record<string, string>;
      }>(pre).data;
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) form.append(k, v);
      form.append('file', new Blob([fake], { type: 'image/png' }), 'bukti.png');
      expect((await fetch(url, { method: 'POST', body: form })).ok).toBe(true);
      const res = await agent.post(`${path}/${fileId}/confirm`).expect(422);
      expect(JSON.stringify(res.body)).toContain('FILE_REJECTED');
      const row = await prisma.file.findUniqueOrThrow({
        where: { id: fileId },
      });
      expect(row.uploadedAt).toBeNull();
      // Objek sudah dihapus: konfirmasi ulang = belum terunggah.
      await agent.post(`${path}/${fileId}/confirm`).expect(409);
    }
  });

  it('QRIS dihapus → portal kembali hanya transfer', async () => {
    await admin
      .put(`${API}/properties/${bgrId}/settings`)
      .send({ qrisFileId: null })
      .expect(200);
    const res = await john.get(`${API}/portal/invoices`).expect(200);
    expect(body<PortalInvoices>(res).data.qris).toBeNull();
  });
});

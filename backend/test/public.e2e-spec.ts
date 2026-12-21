/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execSync } from 'node:child_process';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/setup-app';

// Halaman publik /kost: katalog properti & kamar untuk calon penghuni, tanpa login dan tanpa harga.
describe('Katalog publik (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    execSync('npx ts-node prisma/seed.ts', { stdio: 'ignore' });
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
  }, 120_000);

  afterAll(async () => {
    await app.close();
  });

  it('bisa dibuka tanpa login, dengan WhatsApp admin per properti', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/public/properties')
      .expect(200);
    const data = res.body.data as any[];
    expect(data.map((p) => p.code)).toEqual(['BGR', 'CLD']);
    expect(data[0].contact.whatsapp).toBe('6281211180018');
    expect(data[1].contact.whatsapp).toBe('6281277720007');
    const std = data[0].roomTypes[0];
    expect(std.name).toBe('Standard');
    expect(std.total).toBe(30);
    expect(data[0].availableRooms).toBe(std.available);
    expect(Array.isArray(std.photos)).toBe(true);
    expect(Array.isArray(data[0].photos)).toBe(true);
  });

  it('tidak membocorkan harga, status mentah, meter, atau penghuni', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/public/properties')
      .expect(200);
    const text = JSON.stringify(res.body);
    for (const key of [
      'monthlyPrice',
      'dailyPrice',
      'defaultMonthly',
      'defaultDaily',
      'meterNo',
      'status',
      'tenant',
      'settings',
      'bankName',
      'photoIds',
      'key',
    ])
      expect(text).not.toContain(`"${key}"`);
  });
});

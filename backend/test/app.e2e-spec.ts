import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/setup-app';

interface Body {
  data?: Record<string, unknown>;
  error?: { code: string; details?: unknown };
}
const body = (res: request.Response) => res.body as Body;

// Membutuhkan PostgreSQL & object storage (docker compose up -d) atau service di CI.
describe('API (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health → 200 dengan format { data }', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);
    expect(body(res).data).toMatchObject({ status: 'ok', database: 'up' });
  });

  it('rute tidak dikenal → 404 dengan format { error }', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/tidak-ada')
      .expect(404);
    expect(body(res).error?.code).toBe('NOT_FOUND');
  });

  it('POST /api/v1/files/presign dengan body salah → 422 VALIDATION_FAILED', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/files/presign')
      .send({ purpose: 'ktp' })
      .expect(422);
    expect(body(res).error?.code).toBe('VALIDATION_FAILED');
    expect(Array.isArray(body(res).error?.details)).toBe(true);
  });

  it('POST /api/v1/files/presign dengan tipe terlarang → 422 FILE_REJECTED', async () => {
    const res = await request(app.getHttpServer())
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

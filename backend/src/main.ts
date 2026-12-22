import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import type { Env } from './config/env';
import { setupApp } from './setup-app';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  setupApp(app);
  const config = app.get(ConfigService<Env, true>);
  const port = config.get('PORT', { infer: true });
  if (
    config.get('NODE_ENV', { infer: true }) === 'production' &&
    config.get('TRUST_PROXY', { infer: true }) === 0
  )
    Logger.warn(
      'TRUST_PROXY=0 di produksi. Bila API di belakang Nginx/load balancer, isi TRUST_PROXY=1: ' +
        'tanpa itu semua pengunjung terlihat ber-IP sama dan rate limit/penguncian login berlaku untuk semua orang.',
      'Security',
    );
  await app.listen(port);
  Logger.log(
    `API berjalan di http://localhost:${port}/api/v1 · dokumentasi http://localhost:${port}/docs`,
    'Bootstrap',
  );
}
void bootstrap();

/**
 * Ekspor spesifikasi OpenAPI ke backend/openapi.json (S0-05.3).
 * Frontend memakai file ini untuk generate tipe: npm run api:types (di root).
 */
import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppModule } from '../src/app.module';

async function run() {
  const app = await NestFactory.create(AppModule, {
    logger: ['error'],
    preview: true,
    abortOnError: false,
  });
  // Mode preview tidak membuat instance provider; cukup samakan prefix & versi dengan setup-app.ts.
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  const config = new DocumentBuilder()
    .setTitle('Antasena Smart Kost API')
    .setVersion('1')
    .addBearerAuth()
    .build();
  const doc = SwaggerModule.createDocument(app, config);
  const out = join(__dirname, '..', 'openapi.json');
  writeFileSync(out, JSON.stringify(doc, null, 2) + '\n');
  console.log(
    `OpenAPI ditulis ke ${out} (${Object.keys(doc.paths).length} path)`,
  );
  await app.close();
}
void run();

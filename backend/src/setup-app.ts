import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { HttpExceptionFilter } from './common/http/http-exception.filter';
import { ResponseInterceptor } from './common/http/response.interceptor';
import type { Env } from './config/env';

/** Konfigurasi global aplikasi. Dipakai main.ts dan test e2e agar perilakunya sama. */
export function setupApp(app: INestApplication) {
  const config = app.get(ConfigService<Env, true>);

  const proxies = config.get('TRUST_PROXY', { infer: true });
  if (proxies)
    (
      app.getHttpAdapter().getInstance() as {
        set: (k: string, v: number) => void;
      }
    ).set('trust proxy', proxies);
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: config.get('CORS_ORIGINS', { infer: true }),
    credentials: true,
  });
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new ResponseInterceptor());
  app.enableShutdownHooks();

  if (config.get('NODE_ENV', { infer: true }) !== 'production') {
    const doc = new DocumentBuilder()
      .setTitle('Antasena Smart Kost API')
      .setDescription(
        'REST API sistem Smart Kost. Konvensi: docs/api-conventions.md',
      )
      .setVersion('1')
      .addBearerAuth()
      .build();
    SwaggerModule.setup(
      'docs',
      app,
      () => SwaggerModule.createDocument(app, doc),
      { jsonDocumentUrl: 'docs/openapi.json' },
    );
  }
}

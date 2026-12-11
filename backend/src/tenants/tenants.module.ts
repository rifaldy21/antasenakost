import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PiiCipher } from '../common/crypto/pii';
import type { Env } from '../config/env';
import { TenantsController } from './tenants.controller';
import { TenantsService } from './tenants.service';

@Module({
  controllers: [TenantsController],
  providers: [
    TenantsService,
    {
      provide: PiiCipher,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new PiiCipher(
          config.get('PII_ENCRYPTION_KEY', { infer: true }),
          config.get('PII_HASH_KEY', { infer: true }),
        ),
    },
  ],
  exports: [TenantsService, PiiCipher],
})
export class TenantsModule {}

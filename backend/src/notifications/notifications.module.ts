import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import {
  NotificationsController,
  PushController,
} from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { PushService } from './push.service';
import { HttpWaProvider, LogWaProvider, WaProvider } from './wa-provider';

/** Global: modul domain (tagihan, approval, kontrak, auth) membuat notifikasi di transaksinya sendiri. */
@Global()
@Module({
  controllers: [NotificationsController, PushController],
  providers: [
    NotificationsService,
    PushService,
    {
      provide: WaProvider,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        config.get('WA_PROVIDER', { infer: true }) === 'http'
          ? new HttpWaProvider(
              config.get('WA_API_URL', { infer: true }),
              config.get('WA_API_TOKEN', { infer: true }),
            )
          : new LogWaProvider(),
    },
  ],
  exports: [NotificationsService, WaProvider],
})
export class NotificationsModule {}

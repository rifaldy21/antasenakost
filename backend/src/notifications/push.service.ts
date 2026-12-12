import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as webpush from 'web-push';
import type { Env } from '../config/env';

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

/** Web Push dengan VAPID (S7-06). Nonaktif bila kunci VAPID tidak diisi. */
@Injectable()
export class PushService {
  readonly publicKey: string | null;
  private readonly details: webpush.RequestOptions['vapidDetails'] | null;

  constructor(config: ConfigService<Env, true>) {
    const pub = config.get('VAPID_PUBLIC_KEY', { infer: true });
    const priv = config.get('VAPID_PRIVATE_KEY', { infer: true });
    this.publicKey = pub || null;
    this.details =
      pub && priv
        ? {
            subject: config.get('VAPID_SUBJECT', { infer: true }),
            publicKey: pub,
            privateKey: priv,
          }
        : null;
  }

  get enabled() {
    return !!this.details;
  }

  /** 'gone' = langganan sudah tidak berlaku (hapus). Error lain dilempar untuk dicoba ulang. */
  async send(target: PushTarget, payload: PushPayload): Promise<'ok' | 'gone'> {
    if (!this.details) throw new Error('Web Push belum dikonfigurasi.');
    try {
      await webpush.sendNotification(
        {
          endpoint: target.endpoint,
          keys: { p256dh: target.p256dh, auth: target.auth },
        },
        JSON.stringify(payload),
        { vapidDetails: this.details, TTL: 24 * 3600, timeout: 10_000 },
      );
      return 'ok';
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) return 'gone';
      throw e;
    }
  }
}

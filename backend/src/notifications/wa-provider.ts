import { Logger } from '@nestjs/common';
import { maskPhone, waNumber, type WaTemplate } from './templates';

export interface WaMessage {
  /** Nomor format 08… (disimpan di tenants.phone). */
  to: string;
  template: WaTemplate;
  params: Record<string, string>;
  text: string;
}

/** Adapter penyedia WhatsApp (Q-10). Melempar error bila gagal agar outbox mencoba ulang. */
export abstract class WaProvider {
  abstract readonly name: string;
  abstract send(m: WaMessage): Promise<void>;
}

/** Development: pesan hanya ditulis ke log. */
export class LogWaProvider extends WaProvider {
  readonly name = 'log';
  private readonly logger = new Logger('WhatsApp');

  send(m: WaMessage) {
    this.logger.log(`→ ${maskPhone(m.to)} [${m.template}] ${m.text}`);
    return Promise.resolve();
  }
}

/**
 * Penyedia generik: POST JSON ke WA_API_URL. Bila penyedia terpilih (Q-10) butuh format lain,
 * buat subclass baru di sini; pemanggil tidak berubah.
 */
export class HttpWaProvider extends WaProvider {
  readonly name = 'http';

  constructor(
    private readonly url: string,
    private readonly token: string,
  ) {
    super();
  }

  async send(m: WaMessage) {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.token}`,
      },
      body: JSON.stringify({
        to: waNumber(m.to),
        template: m.template,
        params: m.params,
        text: m.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status} ${body.slice(0, 200)}`.trim());
    }
  }
}

import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import type { Env } from '../config/env';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/**
 * Pengirim email. Lokal: Mailpit (http://localhost:8025). Tanpa SMTP_HOST, email hanya dicatat di log.
 * Mode test: email disimpan di `outbox` agar bisa diperiksa e2e.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport?: Transporter;
  private readonly from: string;
  private readonly isTest: boolean;
  readonly outbox: Mail[] = [];

  constructor(config: ConfigService<Env, true>) {
    this.from = config.get('SMTP_FROM', { infer: true });
    this.isTest = config.get('NODE_ENV', { infer: true }) === 'test';
    const host = config.get('SMTP_HOST', { infer: true });
    const user = config.get('SMTP_USER', { infer: true });
    if (host && !this.isTest) {
      this.transport = createTransport({
        host,
        port: config.get('SMTP_PORT', { infer: true }),
        secure: config.get('SMTP_SECURE', { infer: true }),
        auth: user
          ? { user, pass: config.get('SMTP_PASS', { infer: true }) }
          : undefined,
      });
    }
  }

  async send(mail: Mail) {
    if (this.isTest) {
      this.outbox.push(mail);
      return;
    }
    if (!this.transport) {
      this.logger.warn(
        `SMTP belum diatur. Email ke ${mail.to}: ${mail.subject}\n${mail.text}`,
      );
      return;
    }
    try {
      await this.transport.sendMail({ from: this.from, ...mail });
    } catch (e) {
      // Kegagalan kirim email tidak boleh membatalkan transaksi bisnis; Super Admin bisa kirim ulang.
      this.logger.error(
        `Gagal mengirim email ke ${mail.to}: ${(e as Error).message}`,
      );
    }
  }
}

@Global()
@Module({ providers: [MailService], exports: [MailService] })
export class MailModule {}

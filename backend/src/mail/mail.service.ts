import {
  Global,
  Injectable,
  Logger,
  Module,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import type { Env } from '../config/env';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** Hasil kirim: `ok: false` berarti email TIDAK sampai ke server SMTP (alasan di `error`). */
export type MailResult = { ok: true } | { ok: false; error: string };

/** Pesan galat SMTP yang bisa dipahami pengelola. */
function explain(e: unknown): string {
  const err = e as { code?: string; responseCode?: number; message?: string };
  if (err.code === 'EAUTH' || err.responseCode === 535)
    return 'login SMTP ditolak (periksa SMTP_USER dan App Password Gmail)';
  if (
    err.code === 'ETIMEDOUT' ||
    err.code === 'ECONNECTION' ||
    err.code === 'ESOCKET' ||
    err.code === 'ECONNREFUSED'
  )
    return 'tidak bisa terhubung ke server SMTP (periksa SMTP_HOST/SMTP_PORT, atau port 587/465 diblokir penyedia VPS)';
  if (err.code === 'EENVELOPE') return 'alamat email penerima ditolak';
  return err.message ?? 'galat tidak dikenal';
}

/**
 * Pengirim email. Lokal: Mailpit (http://localhost:8025). Tanpa SMTP_HOST, email hanya dicatat di log.
 * Mode test: email disimpan di `outbox` agar bisa diperiksa e2e.
 */
@Injectable()
export class MailService implements OnApplicationBootstrap {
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
    const port = config.get('SMTP_PORT', { infer: true });
    if (host && !this.isTest) {
      this.transport = createTransport({
        host,
        port,
        // Port 465 selalu SSL langsung; salah set SMTP_SECURE di sini membuat koneksi menggantung.
        secure: config.get('SMTP_SECURE', { infer: true }) || port === 465,
        auth: user
          ? {
              user,
              // App Password Gmail sering disalin dengan spasi ("abcd efgh ...").
              pass: config
                .get('SMTP_PASS', { infer: true })
                ?.replace(/\s+/g, ''),
            }
          : undefined,
        // Port diblokir → gagal cepat, bukan menggantung 2 menit.
        connectionTimeout: 15_000,
        greetingTimeout: 15_000,
        socketTimeout: 30_000,
      });
    }
  }

  /** Cek koneksi & login SMTP saat API start, agar salah konfigurasi langsung terlihat di log. */
  onApplicationBootstrap() {
    if (this.isTest) return;
    if (!this.transport) {
      this.logger.warn(
        'SMTP_HOST belum diatur: email (password portal, reset password) TIDAK dikirim, hanya dicatat di log.',
      );
      return;
    }
    this.transport.verify().then(
      () => this.logger.log('SMTP siap: koneksi dan login berhasil.'),
      (e) => this.logger.error(`SMTP tidak siap: ${explain(e)}`),
    );
  }

  async send(mail: Mail): Promise<MailResult> {
    if (this.isTest) {
      this.outbox.push(mail);
      return { ok: true };
    }
    if (!this.transport) {
      this.logger.warn(
        `SMTP belum diatur. Email ke ${mail.to}: ${mail.subject}\n${mail.text}`,
      );
      return { ok: false, error: 'SMTP belum diatur di server' };
    }
    try {
      await this.transport.sendMail({ from: this.from, ...mail });
      return { ok: true };
    } catch (e) {
      // Kegagalan kirim email tidak boleh membatalkan transaksi bisnis; pengelola bisa kirim ulang.
      const error = explain(e);
      this.logger.error(
        `Gagal mengirim email ke ${mail.to}: ${error} (${(e as Error).message})`,
      );
      return { ok: false, error };
    }
  }
}

@Global()
@Module({ providers: [MailService], exports: [MailService] })
export class MailModule {}

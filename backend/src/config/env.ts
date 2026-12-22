import { z } from 'zod';

const base64Key = z
  .string()
  .refine(
    (v) => Buffer.from(v, 'base64').length === 32,
    'harus 32 byte dalam base64',
  );

/** Skema environment. Aplikasi menolak start bila ada yang tidak valid (S0-02.3). */
export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    /**
     * Jumlah reverse proxy di depan API (load balancer, Nginx). Wajib diisi di produksi agar
     * `req.ip` = IP klien asli: dipakai batas login per IP dan kolom IP audit log (S8-07).
     */
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((v) =>
        v
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),

    DATABASE_URL: z.string().url(),

    PII_ENCRYPTION_KEY: base64Key,
    PII_HASH_KEY: base64Key,

    S3_ENDPOINT: z.string().url().optional(),
    /**
     * Alamat storage dari sisi server (mis. http://storage:8333 di Docker). Opsional: bila kosong
     * dipakai S3_ENDPOINT. URL untuk browser selalu memakai S3_ENDPOINT (alamat publik).
     */
    S3_INTERNAL_ENDPOINT: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.string().url().optional(),
    ),
    S3_REGION: z.string().default('ap-southeast-3'),
    S3_BUCKET: z.string().min(3),
    S3_ACCESS_KEY: z.string().min(1),
    S3_SECRET_KEY: z.string().min(1),
    S3_FORCE_PATH_STYLE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),

    // Sesi (S1-01). JWT_SECRET juga dipakai middleware frontend untuk memverifikasi token.
    JWT_SECRET: z.string().min(32, 'minimal 32 karakter'),
    ACCESS_TOKEN_TTL_MIN: z.coerce.number().int().positive().default(15),
    SESSION_TTL_HOURS: z.coerce.number().int().positive().default(8),
    /** Kosongkan di lokal. Produksi: ".antasena.id" agar cookie terbaca app. dan api. */
    COOKIE_DOMAIN: z.string().optional(),
    LOGIN_MAX_FAILURES: z.coerce.number().int().positive().default(5),
    /**
     * Batas request per IP per menit untuk semua endpoint (anti-flood / brute force).
     * Endpoint login & reset password dibatasi lebih ketat (lihat AUTH_THROTTLE). Nonaktif saat NODE_ENV=test.
     */
    THROTTLE_PER_MIN: z.coerce.number().int().positive().default(600),

    /** URL frontend, untuk tautan di email undangan/reset password. */
    APP_URL: z.string().url().default('http://localhost:3000'),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().positive().default(1025),
    SMTP_FROM: z.string().default('Antasena Smart Kost <no-reply@antasena.id>'),
    /** Akun email pengirim (mis. Gmail + App Password). Kosongkan untuk Mailpit lokal. */
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    /** true untuk port 465 (SSL). Port 587 memakai STARTTLS (false). */
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),

    /** Q-04 (menunggu keputusan Owner): apakah Super Admin boleh menyetujui permintaan. */
    APPROVAL_ALLOW_SUPERADMIN: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),

    /**
     * WhatsApp (S7-02, Q-10 menunggu keputusan penyedia).
     * `log`: pesan hanya ditulis ke log (development). Di luar production, kode OTP juga dikembalikan di respons.
     * `http`: POST JSON {to, template, params, text} ke WA_API_URL dengan Bearer WA_API_TOKEN.
     */
    WA_PROVIDER: z.enum(['log', 'http']).default('log'),
    WA_API_URL: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.string().url().optional(),
    ),
    WA_API_TOKEN: z.string().optional(),

    /** Web Push (S7-06). Kosong = push nonaktif. Buat dengan `npx web-push generate-vapid-keys`. */
    VAPID_PUBLIC_KEY: z.string().optional(),
    VAPID_PRIVATE_KEY: z.string().optional(),
    VAPID_SUBJECT: z.string().default('mailto:admin@antasena.id'),

    /** Q-15 menunggu Owner: tiket Selesai tanpa respons penghuni ditutup otomatis setelah N hari (BR-21). */
    TICKET_AUTO_CLOSE_DAYS: z.coerce.number().int().min(1).max(60).default(3),
  })
  .superRefine((e, ctx) => {
    if (e.WA_PROVIDER === 'http' && (!e.WA_API_URL || !e.WA_API_TOKEN))
      ctx.addIssue({
        code: 'custom',
        path: ['WA_API_URL'],
        message: 'WA_API_URL dan WA_API_TOKEN wajib bila WA_PROVIDER=http',
      });
    if (!!e.VAPID_PUBLIC_KEY !== !!e.VAPID_PRIVATE_KEY)
      ctx.addIssue({
        code: 'custom',
        path: ['VAPID_PRIVATE_KEY'],
        message:
          'VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY harus diisi berpasangan',
      });
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Konfigurasi environment tidak valid:\n${issues}`);
  }
  return parsed.data;
}

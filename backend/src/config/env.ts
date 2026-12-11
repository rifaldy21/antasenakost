import { z } from 'zod';

const base64Key = z
  .string()
  .refine(
    (v) => Buffer.from(v, 'base64').length === 32,
    'harus 32 byte dalam base64',
  );

/** Skema environment. Aplikasi menolak start bila ada yang tidak valid (S0-02.3). */
export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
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

  /** URL frontend, untuk tautan di email undangan/reset password. */
  APP_URL: z.string().url().default('http://localhost:3000'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_FROM: z.string().default('Antasena Smart Kost <no-reply@antasena.id>'),

  /** Q-04 (menunggu keputusan Owner): apakah Super Admin boleh menyetujui permintaan. */
  APPROVAL_ALLOW_SUPERADMIN: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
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

import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { AppException } from '../common/http/http-exception.filter';
import type { Env } from '../config/env';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUserLoader, PORTAL_CONTRACT_STATUSES } from './auth-user.loader';
import type { AuthUser } from './auth-user';
import type { CookieConfig } from './cookies';
import type { TenantPrincipal } from './decorators';
import type { AccessTokenPayload } from './guards';
import { LoginLimiter } from './login-limiter';
import {
  newOtpCode,
  OTP_MAX_ATTEMPTS,
  OTP_MAX_SENDS,
  OTP_MAX_SENDS_PER_IP,
  OTP_SEND_WINDOW_MS,
  OTP_TTL_MS,
  otpHash,
  otpMatches,
  otpRetryAfter,
} from './otp-rules';

export const sha256 = (v: string) =>
  createHash('sha256').update(v).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

export interface Session {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

export interface TenantSession {
  tenant: TenantPrincipal;
  accessToken: string;
  refreshToken: string;
}

const PASSWORD_TOKEN_TTL_H = { INVITE: 72, RESET: 2 } as const;

@Injectable()
export class AuthService {
  private readonly limiter: LoginLimiter;
  /** Waktu permintaan OTP per IP (memori; satu instance). */
  private readonly otpByIp = new Map<string, Date[]>();
  private readonly otpSecret: string;
  /** Development dengan WA_PROVIDER=log: kode OTP ikut dikembalikan agar bisa login tanpa WA. */
  private readonly otpEcho: boolean;
  /** Hash tiruan agar waktu respons sama walau email tidak terdaftar (cegah enumerasi akun). */
  private readonly dummyHash = argon2.hash('tidak-dipakai-' + newToken());
  readonly cookieConfig: CookieConfig;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly loader: AuthUserLoader,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    config: ConfigService<Env, true>,
  ) {
    this.otpSecret = config.get('JWT_SECRET', { infer: true });
    this.otpEcho =
      config.get('NODE_ENV', { infer: true }) !== 'production' &&
      config.get('WA_PROVIDER', { infer: true }) === 'log';
    this.limiter = new LoginLimiter(
      config.get('LOGIN_MAX_FAILURES', { infer: true }),
    );
    this.cookieConfig = {
      domain: config.get('COOKIE_DOMAIN', { infer: true }),
      secure: config.get('NODE_ENV', { infer: true }) === 'production',
      accessTtlMs: config.get('ACCESS_TOKEN_TTL_MIN', { infer: true }) * 60_000,
      sessionTtlMs:
        config.get('SESSION_TTL_HOURS', { infer: true }) * 3_600_000,
    };
  }

  async login(email: string, password: string, ip: string): Promise<Session> {
    const locked = this.limiter.lockedMinutes(email, ip);
    if (locked)
      throw new AppException(
        429,
        'LOGIN_LOCKED',
        `Terlalu banyak percobaan gagal. Coba lagi dalam ${locked} menit.`,
      );

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true, isActive: true },
    });
    const ok = await argon2.verify(
      user?.passwordHash ?? (await this.dummyHash),
      password,
    );
    if (!user || !user.passwordHash || !ok) {
      this.limiter.fail(email, ip);
      throw new AppException(
        401,
        'INVALID_CREDENTIALS',
        'Email atau password salah.',
      );
    }
    if (!user.isActive)
      throw new AppException(
        403,
        'ACCOUNT_INACTIVE',
        'Akun tidak aktif. Hubungi Super Admin.',
      );

    this.limiter.succeed(email);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    return this.issue(user.id);
  }

  // ─── Login penghuni dengan OTP WhatsApp (S7-01) ───

  /**
   * Respons sama untuk nomor terdaftar maupun tidak (cegah enumerasi). Nomor tidak terdaftar
   * tetap dicatat agar batas kirim berlaku sama, tetapi tidak ada pesan yang dikirim.
   */
  async requestOtp(phone: string, ip: string) {
    const now = new Date();
    const ipRecent = (this.otpByIp.get(ip) ?? []).filter(
      (t) => now.getTime() - t.getTime() < OTP_SEND_WINDOW_MS,
    );
    const recent = await this.prisma.otpCode.findMany({
      where: {
        phone,
        createdAt: { gt: new Date(now.getTime() - OTP_SEND_WINDOW_MS) },
      },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    });
    const wait = Math.max(
      otpRetryAfter(
        recent.map((r) => r.createdAt),
        OTP_MAX_SENDS,
        now,
      ),
      otpRetryAfter(ipRecent, OTP_MAX_SENDS_PER_IP, now),
    );
    if (wait)
      throw new AppException(
        429,
        'OTP_RATE_LIMITED',
        `Kode sudah dikirim ${OTP_MAX_SENDS} kali. Coba lagi dalam ${Math.ceil(wait / 60)} menit.`,
        { retryAfter: wait },
      );
    this.otpByIp.set(ip, [...ipRecent, now]);

    const tenant = await this.prisma.tenant.findFirst({
      where: {
        phone,
        status: { not: 'BLACKLISTED' },
        contracts: { some: { status: { in: [...PORTAL_CONTRACT_STATUSES] } } },
      },
      select: { id: true },
    });
    const code = newOtpCode();
    // Kode sebelumnya tidak berlaku lagi.
    await this.prisma.otpCode.updateMany({
      where: { phone, usedAt: null },
      data: { usedAt: now },
    });
    await this.prisma.otpCode.create({
      data: {
        phone,
        codeHash: tenant
          ? otpHash(this.otpSecret, phone, code)
          : otpHash(this.otpSecret, phone, newToken()),
        expiresAt: new Date(now.getTime() + OTP_TTL_MS),
      },
    });
    if (tenant) await this.notifications.sendOtp(tenant.id, phone, code);
    return {
      sent: true,
      expiresIn: OTP_TTL_MS / 1000,
      ...(this.otpEcho && tenant ? { devCode: code } : {}),
    };
  }

  async verifyOtp(phone: string, code: string): Promise<TenantSession> {
    const row = await this.prisma.otpCode.findFirst({
      where: { phone },
      orderBy: { createdAt: 'desc' },
    });
    const invalid = (remaining?: number) =>
      new AppException(
        401,
        'OTP_INVALID',
        remaining
          ? `Kode salah. Sisa ${remaining} kali percobaan.`
          : 'Kode salah atau sudah tidak berlaku. Minta kode baru.',
        remaining ? { remaining } : undefined,
      );
    if (!row || row.usedAt || row.attempts >= OTP_MAX_ATTEMPTS) throw invalid();
    if (row.expiresAt < new Date())
      throw new AppException(
        401,
        'OTP_EXPIRED',
        'Kode sudah kedaluwarsa. Minta kode baru.',
      );
    if (!otpMatches(row.codeHash, otpHash(this.otpSecret, phone, code))) {
      const attempts = row.attempts + 1;
      await this.prisma.otpCode.update({
        where: { id: row.id },
        data: {
          attempts,
          ...(attempts >= OTP_MAX_ATTEMPTS ? { usedAt: new Date() } : {}),
        },
      });
      throw invalid(OTP_MAX_ATTEMPTS - attempts);
    }
    await this.prisma.otpCode.update({
      where: { id: row.id },
      data: { usedAt: new Date() },
    });
    const tenant = await this.prisma.tenant.findFirst({
      where: { phone },
      select: { id: true },
    });
    if (!tenant) throw invalid();
    const session = await this.issueTenant(tenant.id);
    await this.audit.record({
      actor: { id: null, label: session.tenant.label },
      action: 'Login portal',
      entity: 'Tenant',
      entityId: tenant.id,
      summary: `${session.tenant.name} masuk ke portal penghuni`,
    });
    return session;
  }

  /** Tukar refresh token dengan sesi baru (rotasi). Token lama yang dipakai ulang = indikasi dicuri → cabut semua sesi. */
  async refresh(
    refreshToken: string | undefined,
  ): Promise<Session | TenantSession> {
    if (!refreshToken)
      throw new AppException(
        401,
        'UNAUTHENTICATED',
        'Silakan masuk terlebih dahulu.',
      );
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
    });
    if (!row || (!row.userId && !row.tenantId))
      throw new AppException(
        401,
        'SESSION_EXPIRED',
        'Sesi berakhir. Silakan masuk kembali.',
      );
    if (row.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: row.userId
          ? { userId: row.userId, revokedAt: null }
          : { tenantId: row.tenantId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new AppException(
        401,
        'SESSION_REVOKED',
        'Sesi tidak valid. Silakan masuk kembali.',
      );
    }
    if (row.expiresAt < new Date())
      throw new AppException(
        401,
        'SESSION_EXPIRED',
        'Sesi berakhir. Silakan masuk kembali.',
      );
    await this.prisma.refreshToken.update({
      where: { id: row.id },
      data: { revokedAt: new Date() },
    });
    return row.userId
      ? this.issue(row.userId)
      : this.issueTenant(row.tenantId!);
  }

  async logout(refreshToken: string | undefined) {
    if (!refreshToken) return;
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  revokeAll(
    userId: string,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    return db.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Buat token undangan/reset; kembalikan token mentah untuk dikirim lewat email. */
  async createPasswordToken(
    userId: string,
    purpose: keyof typeof PASSWORD_TOKEN_TTL_H,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const token = newToken();
    // Token lama yang belum dipakai otomatis tidak berlaku.
    await db.passwordToken.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: new Date() },
    });
    await db.passwordToken.create({
      data: {
        userId,
        purpose,
        tokenHash: sha256(token),
        expiresAt: new Date(
          Date.now() + PASSWORD_TOKEN_TTL_H[purpose] * 3_600_000,
        ),
      },
    });
    return token;
  }

  async setPassword(token: string, password: string, ip: string) {
    const row = await this.prisma.passwordToken.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: true },
    });
    if (
      !row ||
      row.usedAt ||
      row.expiresAt < new Date() ||
      !row.user.isActive
    ) {
      throw new AppException(
        400,
        'TOKEN_INVALID',
        'Tautan tidak berlaku atau sudah dipakai. Minta tautan baru ke Super Admin.',
      );
    }
    const passwordHash = await argon2.hash(password);
    await this.prisma.$transaction(async (tx) => {
      await tx.passwordToken.update({
        where: { id: row.id },
        data: { usedAt: new Date() },
      });
      await tx.user.update({
        where: { id: row.userId },
        data: { passwordHash },
      });
      await this.revokeAll(row.userId, tx);
      await this.audit.record(
        {
          actor: { id: row.userId, label: `${row.user.name}` },
          action: row.purpose === 'INVITE' ? 'Aktivasi akun' : 'Reset password',
          entity: 'User',
          entityId: row.userId,
          summary: `${row.user.email} mengatur password`,
          ip,
        },
        tx,
      );
    });
    return { email: row.user.email };
  }

  private async issueTenant(tenantId: string): Promise<TenantSession> {
    const tenant = await this.loader.loadTenant(tenantId);
    if (!tenant)
      throw new AppException(
        403,
        'ACCOUNT_INACTIVE',
        'Akses portal berakhir karena tidak ada kontrak aktif. Hubungi pengelola.',
      );
    const payload: AccessTokenPayload & { role: 'TENANT'; name: string } = {
      sub: tenant.id,
      typ: 'tenant',
      role: 'TENANT',
      name: tenant.name,
    };
    const accessToken = await this.jwt.signAsync(payload, {
      expiresIn: Math.floor(this.cookieConfig.accessTtlMs / 1000),
    });
    const refreshToken = newToken();
    await this.prisma.refreshToken.create({
      data: {
        tenantId,
        tokenHash: sha256(refreshToken),
        expiresAt: new Date(Date.now() + this.cookieConfig.sessionTtlMs),
      },
    });
    return { tenant, accessToken, refreshToken };
  }

  private async issue(userId: string): Promise<Session> {
    const user = await this.loader.load(userId);
    if (!user)
      throw new AppException(
        403,
        'ACCOUNT_INACTIVE',
        'Akun tidak aktif. Hubungi Super Admin.',
      );
    const payload: AccessTokenPayload & {
      role: string;
      name: string;
      props: { c: string; p: string[] }[];
    } = {
      sub: user.id,
      typ: 'user',
      // Klaim tambahan hanya untuk tampilan & routing di frontend. API selalu memuat ulang izin dari database.
      role: user.role,
      name: user.name,
      props: user.access.map((a) => ({ c: a.code, p: a.permissions })),
    };
    const accessToken = await this.jwt.signAsync(payload, {
      expiresIn: Math.floor(this.cookieConfig.accessTtlMs / 1000),
    });
    const refreshToken = newToken();
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: sha256(refreshToken),
        expiresAt: new Date(Date.now() + this.cookieConfig.sessionTtlMs),
      },
    });
    return { user, accessToken, refreshToken };
  }
}

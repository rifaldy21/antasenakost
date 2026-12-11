import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import { AppException } from '../common/http/http-exception.filter';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUserLoader } from './auth-user.loader';
import type { AuthUser } from './auth-user';
import type { CookieConfig } from './cookies';
import type { AccessTokenPayload } from './guards';
import { LoginLimiter } from './login-limiter';

export const sha256 = (v: string) =>
  createHash('sha256').update(v).digest('hex');
const newToken = () => randomBytes(32).toString('base64url');

export interface Session {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

const PASSWORD_TOKEN_TTL_H = { INVITE: 72, RESET: 2 } as const;

@Injectable()
export class AuthService {
  private readonly limiter: LoginLimiter;
  /** Hash tiruan agar waktu respons sama walau email tidak terdaftar (cegah enumerasi akun). */
  private readonly dummyHash = argon2.hash('tidak-dipakai-' + newToken());
  readonly cookieConfig: CookieConfig;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly loader: AuthUserLoader,
    private readonly audit: AuditService,
    config: ConfigService<Env, true>,
  ) {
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

  /** Tukar refresh token dengan sesi baru (rotasi). Token lama yang dipakai ulang = indikasi dicuri → cabut semua sesi. */
  async refresh(refreshToken: string | undefined): Promise<Session> {
    if (!refreshToken)
      throw new AppException(
        401,
        'UNAUTHENTICATED',
        'Silakan masuk terlebih dahulu.',
      );
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(refreshToken) },
    });
    if (!row?.userId)
      throw new AppException(
        401,
        'SESSION_EXPIRED',
        'Sesi berakhir. Silakan masuk kembali.',
      );
    if (row.revokedAt) {
      await this.revokeAll(row.userId);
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
    return this.issue(row.userId);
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

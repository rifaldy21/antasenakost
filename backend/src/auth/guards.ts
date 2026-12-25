import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { AppException } from '../common/http/http-exception.filter';
import { AuthUserLoader } from './auth-user.loader';
import { can } from './auth-user';
import { ACCESS_COOKIE } from './cookies';
import {
  AUDIENCE,
  IS_PUBLIC,
  REQUIRED_PERMS,
  type Audience,
} from './decorators';
import type { Permission } from './permissions';
import { canView, REQUIRED_VIEW, type ViewArea } from './view-access';

export interface AccessTokenPayload {
  sub: string;
  /** `user` = pengelola (id users), `tenant` = penghuni (id tenants). */
  typ: 'user' | 'tenant';
}

/** Guard global: semua endpoint wajib login kecuali yang diberi @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly loader: AuthUserLoader,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
        ctx.getHandler(),
        ctx.getClass(),
      ])
    )
      return true;
    const req = ctx.switchToHttp().getRequest<Request>();
    const token = extractToken(req);
    if (!token)
      throw new AppException(
        401,
        'UNAUTHENTICATED',
        'Silakan masuk terlebih dahulu.',
      );
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
    } catch {
      throw new AppException(
        401,
        'SESSION_EXPIRED',
        'Sesi berakhir. Silakan masuk kembali.',
      );
    }
    const audience =
      this.reflector.getAllAndOverride<Audience | undefined>(AUDIENCE, [
        ctx.getHandler(),
        ctx.getClass(),
      ]) ?? 'user';
    if (payload.typ === 'tenant') {
      if (audience === 'user')
        throw new AppException(
          403,
          'FORBIDDEN',
          'Halaman ini khusus pengelola.',
        );
      const tenant = await this.loader.loadTenant(payload.sub);
      if (!tenant)
        throw new AppException(
          401,
          'ACCOUNT_INACTIVE',
          'Akses portal berakhir karena tidak ada kontrak aktif. Hubungi pengelola.',
        );
      req.tenant = tenant;
      return true;
    }
    if (payload.typ !== 'user')
      throw new AppException(401, 'UNAUTHENTICATED', 'Token tidak valid.');
    if (audience === 'tenant')
      throw new AppException(403, 'FORBIDDEN', 'Halaman ini khusus penghuni.');
    const user = await this.loader.load(payload.sub);
    if (!user)
      throw new AppException(
        401,
        'ACCOUNT_INACTIVE',
        'Akun tidak aktif. Hubungi Super Admin.',
      );
    req.user = user;
    return true;
  }
}

/** Guard global kedua: memeriksa @RequirePerm (izin di setidaknya satu properti). */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const targets = [ctx.getHandler(), ctx.getClass()];
    const perms = this.reflector.getAllAndOverride<Permission[] | undefined>(
      REQUIRED_PERMS,
      targets,
    );
    const view = this.reflector.getAllAndOverride<ViewArea | undefined>(
      REQUIRED_VIEW,
      targets,
    );
    if (!perms?.length && !view) return true;
    const user = ctx.switchToHttp().getRequest<Request>().user;
    if (view && (!user || !canView(user, view))) {
      throw new AppException(
        403,
        'FORBIDDEN',
        'Anda tidak memiliki akses ke data ini.',
      );
    }
    if (!perms?.length) return true;
    if (!user || !perms.every((p) => can(user, p))) {
      throw new AppException(
        403,
        'FORBIDDEN',
        'Anda tidak memiliki izin untuk tindakan ini.',
      );
    }
    return true;
  }
}

function extractToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  const cookies = req.cookies as Record<string, string> | undefined;
  return cookies?.[ACCESS_COOKIE];
}

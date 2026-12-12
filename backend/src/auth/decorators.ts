import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthUser } from './auth-user';
import type { Permission } from './permissions';

export const IS_PUBLIC = 'isPublic';
export const REQUIRED_PERMS = 'requiredPerms';
export const AUDIENCE = 'audience';

/** Penghuni yang login lewat OTP WhatsApp (S7-01). */
export interface TenantPrincipal {
  id: string;
  name: string;
  phone: string;
  /** "John (Penghuni)" untuk audit log. */
  label: string;
}

/**
 * Siapa yang boleh memanggil endpoint. Default `user` (pengelola): token penghuni ditolak 403.
 * `tenant`: hanya penghuni (portal). `any`: keduanya (notifikasi, push).
 */
export type Audience = 'user' | 'tenant' | 'any';
export const ForAudience = (a: Audience) => SetMetadata(AUDIENCE, a);

export type Principal =
  | { kind: 'user'; user: AuthUser }
  | { kind: 'tenant'; tenant: TenantPrincipal };

/** Endpoint tanpa login (login, refresh, set password, health). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/**
 * Wajib punya izin di setidaknya satu properti. Pemeriksaan per properti untuk record tertentu
 * dilakukan di service dengan `can(user, perm, propertyId)` / `scopeWhere()`.
 */
export const RequirePerm = (...perms: Permission[]) =>
  SetMetadata(REQUIRED_PERMS, perms);

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => {
    const user = ctx.switchToHttp().getRequest<Request>().user;
    if (!user) throw new Error('CurrentUser dipakai di endpoint @Public()');
    return user;
  },
);

export const CurrentTenant = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): TenantPrincipal => {
    const tenant = ctx.switchToHttp().getRequest<Request>().tenant;
    if (!tenant) throw new Error('CurrentTenant dipakai di luar @ForAudience');
    return tenant;
  },
);

export const CurrentPrincipal = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): Principal => {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (req.user) return { kind: 'user', user: req.user };
    if (req.tenant) return { kind: 'tenant', tenant: req.tenant };
    throw new Error('CurrentPrincipal dipakai di endpoint @Public()');
  },
);

declare module 'express' {
  interface Request {
    user?: AuthUser;
    tenant?: TenantPrincipal;
  }
}

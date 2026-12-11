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

declare module 'express' {
  interface Request {
    user?: AuthUser;
  }
}

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { buildAuthUser, type AuthUser } from './auth-user';
import type { TenantPrincipal } from './decorators';

/** Kontrak yang memberi akses portal: sudah ditandatangani (menunggu check-in) atau berjalan. */
export const PORTAL_CONTRACT_STATUSES = ['ACTIVE', 'RUNNING'] as const;

@Injectable()
export class AuthUserLoader {
  constructor(private readonly prisma: PrismaService) {}

  /** Mengembalikan null bila pengguna tidak ada atau nonaktif. */
  async load(userId: string): Promise<AuthUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        assignments: { select: { propertyId: true, permissions: true } },
        roleDef: { select: { id: true, name: true, permissions: true } },
      },
    });
    if (!user?.isActive) return null;
    const properties = await this.prisma.property.findMany({
      where: {
        isActive: true,
        ...(user.role === 'STAFF'
          ? { id: { in: user.assignments.map((a) => a.propertyId) } }
          : {}),
      },
      select: { id: true, code: true, name: true },
      orderBy: { code: 'asc' },
    });
    return buildAuthUser(user, properties, user.assignments);
  }

  /** Penghuni dengan kontrak aktif dan tidak di-blacklist; selain itu null (akses portal berakhir). */
  async loadTenant(tenantId: string): Promise<TenantPrincipal | null> {
    const t = await this.prisma.tenant.findFirst({
      where: {
        id: tenantId,
        status: { not: 'BLACKLISTED' },
        contracts: { some: { status: { in: [...PORTAL_CONTRACT_STATUSES] } } },
      },
      select: { id: true, fullName: true, phone: true },
    });
    return t
      ? {
          id: t.id,
          name: t.fullName,
          phone: t.phone,
          label: `${t.fullName} (Penghuni)`,
        }
      : null;
  }
}

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { buildAuthUser, type AuthUser } from './auth-user';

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
}

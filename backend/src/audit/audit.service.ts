import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthUser } from '../auth/auth-user';
import { scopeWhere } from '../auth/auth-user';
import { paginate, toSkipTake } from '../common/http/pagination';
import { PrismaService } from '../prisma/prisma.service';
import type { AuditQueryDto } from './audit.dto';

type Db = Prisma.TransactionClient | PrismaService;

export interface AuditEntry {
  actor: Pick<AuthUser, 'id' | 'label'> | { id: null; label: string };
  action: string;
  entity: string;
  entityId?: string;
  summary: string;
  before?: unknown;
  after?: unknown;
  propertyId?: string | null;
  ip?: string;
}

/** Field yang tidak boleh masuk audit log walau ikut di objek before/after. */
const SECRET_KEYS = new Set([
  'passwordHash',
  'tokenHash',
  'nikEncrypted',
  'nikHash',
  'codeHash',
]);

function sanitize(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  return JSON.parse(
    JSON.stringify(value, (k, v: unknown) =>
      SECRET_KEYS.has(k) ? '[disembunyikan]' : v,
    ),
  ) as Prisma.InputJsonValue;
}

/**
 * Pencatat audit log (FR-M11, BR-22). Tabel bersifat append-only (dijaga trigger database).
 * Panggil di dalam transaksi yang sama dengan perubahan data: `audit.record(entry, tx)`.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(e: AuditEntry, db: Db = this.prisma) {
    await db.auditLog.create({
      data: {
        userId: e.actor.id,
        actorLabel: e.actor.label,
        action: e.action,
        entity: e.entity,
        entityId: e.entityId,
        summary: e.summary,
        before: sanitize(e.before),
        after: sanitize(e.after),
        propertyId: e.propertyId ?? undefined,
        ip: e.ip,
      },
    });
  }

  async list(user: AuthUser, q: AuditQueryDto) {
    const scope = scopeWhere(user, q.property, 'audit.view');
    const where: Prisma.AuditLogWhereInput = {
      // Catatan tanpa properti (mis. hak akses) hanya terlihat oleh peran global.
      ...(user.isGlobal && !q.property ? {} : scope),
      ...(q.from || q.to
        ? {
            at: {
              ...(q.from ? { gte: new Date(`${q.from}T00:00:00+07:00`) } : {}),
              ...(q.to
                ? {
                    lt: new Date(
                      new Date(`${q.to}T00:00:00+07:00`).getTime() + 86_400_000,
                    ),
                  }
                : {}),
            },
          }
        : {}),
      ...(q.q
        ? {
            OR: [
              { actorLabel: { contains: q.q, mode: 'insensitive' } },
              { action: { contains: q.q, mode: 'insensitive' } },
              { summary: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { at: 'desc' },
        ...toSkipTake(q),
        select: {
          id: true,
          at: true,
          actorLabel: true,
          action: true,
          entity: true,
          entityId: true,
          summary: true,
          before: true,
          after: true,
          property: { select: { id: true, code: true, name: true } },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return paginate(items, total, q);
  }
}

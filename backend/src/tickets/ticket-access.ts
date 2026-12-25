import type { Prisma } from '@prisma/client';
import { can, scopeWhere, type AuthUser } from '../auth/auth-user';

/**
 * Siapa melihat keluhan apa. Penangan keluhan tanpa izin `ticket.assign` (mis. teknisi)
 * hanya melihat keluhan yang ditugaskan kepadanya.
 */

/** Super Admin & Owner memantau semua keluhan dalam cakupannya. */
export const isMonitor = (user: AuthUser) =>
  user.role === 'SUPERADMIN' || user.role === 'OWNER';

/** Melihat semua keluhan di properti: pemantau atau pemilik izin `ticket.assign`. */
export const seesAllTickets = (user: AuthUser, propertyId: string) =>
  isMonitor(user) || can(user, 'ticket.assign', propertyId);

/**
 * Keluhan yang terlihat pengguna: semua keluhan di properti tempat ia punya `ticket.assign`,
 * ditambah keluhan yang ditugaskan kepadanya (teknisi hanya melihat tugasnya sendiri).
 */
export function visibleTicketsWhere(
  user: AuthUser,
  property?: string,
): Prisma.TicketWhereInput {
  const scope = scopeWhere(user, property);
  if (isMonitor(user)) return scope;
  return {
    AND: [
      scope,
      {
        OR: [
          scopeWhere(user, undefined, 'ticket.assign'),
          { assigneeId: user.id },
        ],
      },
    ],
  };
}

import type { UserRole } from '@prisma/client';

/**
 * Daftar izin, dipindahkan dari lib/roles.ts (frontend) agar backend menjadi sumber kebenaran.
 * Guard otorisasi per properti dibangun di S1-02.
 */
export const PERMISSIONS = [
  'property.manage',
  'room.create',
  'room.status',
  'room.price',
  'tenant.create',
  'tenant.blacklist',
  'tenant.blacklist.request',
  'booking.create',
  'checkin',
  'payment.verify',
  'payment.cancel',
  'payment.cancel.request',
  'ticket.handle',
  'approve',
  'report.revenue',
  'audit.view',
  'users.manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/** Izin staff yang bisa diberikan per properti (Analisis 10.2). */
export const STAFF_PERMISSIONS: Permission[] = [
  'room.status',
  'room.create',
  'tenant.create',
  'tenant.blacklist.request',
  'booking.create',
  'checkin',
  'payment.verify',
  'payment.cancel.request',
  'ticket.handle',
];

/** Izin bawaan peran non-staff, berlaku di semua properti. */
export const ROLE_PERMISSIONS: Record<
  Exclude<UserRole, 'STAFF'>,
  Permission[]
> = {
  SUPERADMIN: [
    'property.manage',
    'room.create',
    'room.status',
    'room.price',
    'tenant.create',
    'tenant.blacklist',
    'booking.create',
    'checkin',
    'payment.verify',
    'payment.cancel',
    'ticket.handle',
    'approve',
    'report.revenue',
    'audit.view',
    'users.manage',
  ],
  OWNER: [
    'room.price',
    'tenant.blacklist',
    'approve',
    'report.revenue',
    'audit.view',
  ],
};

export const isPermission = (v: string): v is Permission =>
  (PERMISSIONS as readonly string[]).includes(v);

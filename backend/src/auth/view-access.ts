import { SetMetadata } from '@nestjs/common';
import { can, type AuthUser } from './auth-user';
import type { Permission } from './permissions';

/**
 * Hak lihat per area data. Pengguna yang tidak punya satu pun izin terkait tidak bisa membaca
 * data area itu, mis. teknisi dengan izin `ticket.handle` saja hanya melihat keluhan,
 * tidak melihat daftar kamar, tenant, kontrak, atau tagihan.
 * Super Admin dan Owner (peran pemantau) selalu boleh melihat semua area dalam cakupannya.
 */
export type ViewArea =
  | 'rooms'
  | 'tenants'
  | 'contracts'
  | 'billing'
  | 'inspections'
  | 'tickets'
  | 'reports';

const PAYMENT: Permission[] = [
  'payment.verify',
  'payment.cancel',
  'payment.cancel.request',
];

/** Izin yang membuka setiap area (cukup salah satu). Selaras dengan NAV_NEED di lib/roles.ts. */
export const VIEW_PERMS: Record<ViewArea, Permission[]> = {
  rooms: [
    'property.manage',
    'room.create',
    'room.status',
    'room.price',
    'booking.create',
    'checkin',
    'tenant.create',
    ...PAYMENT,
  ],
  tenants: [
    'tenant.create',
    'tenant.blacklist',
    'tenant.blacklist.request',
    'booking.create',
    'checkin',
    ...PAYMENT,
  ],
  contracts: [
    'booking.create',
    'checkin',
    'tenant.create',
    'tenant.blacklist',
    'tenant.blacklist.request',
    ...PAYMENT,
  ],
  // `approve`: pemutus persetujuan pembayaran bertingkat membuka invoice & bukti bayar.
  billing: [...PAYMENT, 'approve', 'checkin', 'booking.create'],
  inspections: ['checkin'],
  tickets: ['ticket.handle'],
  reports: ['report.revenue', ...PAYMENT],
};

export function canView(user: AuthUser, area: ViewArea): boolean {
  if (user.role === 'SUPERADMIN' || user.role === 'OWNER') return true;
  return VIEW_PERMS[area].some((p) => can(user, p));
}

export const REQUIRED_VIEW = 'requiredView';

/** Endpoint baca: wajib punya hak lihat area ini (dicek PermissionsGuard). */
export const RequireView = (area: ViewArea) => SetMetadata(REQUIRED_VIEW, area);

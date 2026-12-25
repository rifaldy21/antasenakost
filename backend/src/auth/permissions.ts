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
  'ticket.assign',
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
  'ticket.assign',
];

/** Izin yang bisa dipakai peran PROPERTY (diberikan per properti lewat penugasan). */
export const PROPERTY_PERMISSIONS: Permission[] = STAFF_PERMISSIONS;

/** Label izin untuk layar Peran & hak akses dan audit log. */
export const PERMISSION_LABEL: Record<Permission, string> = {
  'property.manage': 'Kelola properti',
  'room.create': 'Tambah & atur kamar',
  'room.status': 'Ubah status kamar',
  'room.price': 'Ubah harga kamar',
  'tenant.create': 'Daftar & ubah tenant',
  'tenant.blacklist': 'Blacklist tenant',
  'tenant.blacklist.request': 'Ajukan blacklist',
  'booking.create': 'Booking & kontrak',
  checkin: 'Check-in / check-out',
  'payment.verify': 'Catat & verifikasi pembayaran',
  'payment.cancel': 'Batalkan invoice / diskon / credit note',
  'payment.cancel.request': 'Ajukan batal invoice / diskon',
  'ticket.handle': 'Tangani keluhan',
  // Tanpa izin ini, penangan keluhan (mis. teknisi) hanya melihat keluhan yang ditugaskan kepadanya.
  'ticket.assign': 'Tugaskan & lihat semua keluhan',
  approve: 'Memutus persetujuan',
  'report.revenue': 'Laporan pendapatan',
  'audit.view': 'Lihat audit log',
  'users.manage': 'Kelola pengguna & peran',
};

/**
 * Izin bawaan peran global. Super Admin selalu memakai daftar ini (tidak bisa diubah);
 * izin Owner dan peran lain disimpan di tabel roles.
 */
export const ROLE_PERMISSIONS: Record<'SUPERADMIN' | 'OWNER', Permission[]> = {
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
    'ticket.assign',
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

/** Buang nilai yang bukan izin (mis. izin lama yang sudah dihapus dari daftar). */
export const toPermissions = (v: readonly string[]): Permission[] =>
  v.filter(isPermission);

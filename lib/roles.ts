// Konfigurasi peran: menu, cakupan properti, dan hak akses. Dipakai di middleware (server) dan komponen (client).

export type RoleId = 'superadmin' | 'owner' | 'staff' | 'tenant';
export type Perm =
  | 'property.manage' | 'room.status' | 'room.price' | 'tenant.create' | 'tenant.blacklist' | 'tenant.blacklist.request'
  | 'booking.create' | 'checkin' | 'payment.verify' | 'payment.cancel' | 'payment.cancel.request' | 'approve'
  | 'report.revenue' | 'users.manage' | 'audit.view';
export type IconName = 'home' | 'bed' | 'user' | 'bill' | 'more' | 'check' | 'chart' | 'doc' | 'key';

export interface NavItem { href: string; label: string; badge?: string; }
export interface RoleDef {
  id: RoleId; label: string; user: string; initials: string; title: string; email: string;
  scope: string[]; home: string; nav: { name: string; items: NavItem[] }[];
  mobile: { href: string; label: string; icon: IconName }[]; perms: Perm[]; summary: string;
}

export const ROLES: Record<RoleId, RoleDef> = {
  superadmin: {
    id: 'superadmin', label: 'Super Admin', user: 'Admin Antasena', initials: 'AA', title: 'Super Admin · semua properti', email: 'admin@antasena.id',
    scope: ['BGR', 'CLD'], home: '/dashboard', summary: 'Mengatur properti, pengguna, hak akses, dan seluruh data.',
    nav: [
      { name: 'Utama', items: [
        { href: '/dashboard', label: 'Dashboard' }, { href: '/properti', label: 'Properti' }, { href: '/kamar', label: 'Kamar' }, { href: '/tenant', label: 'Tenant' },
        { href: '/booking', label: 'Booking & Kontrak', badge: '4' }, { href: '/checkin', label: 'Check-in / Check-out', badge: '3' }, { href: '/tagihan', label: 'Tagihan & Pembayaran', badge: '2' },
      ] },
      { name: 'Kontrol & Sistem', items: [
        { href: '/persetujuan', label: 'Persetujuan', badge: '4' }, { href: '/laporan', label: 'Laporan' }, { href: '/audit', label: 'Audit Log' }, { href: '/pengaturan', label: 'Pengguna & Akses' },
      ] },
    ],
    mobile: [
      { href: '/dashboard', label: 'Beranda', icon: 'home' }, { href: '/kamar', label: 'Kamar', icon: 'bed' }, { href: '/tagihan', label: 'Tagihan', icon: 'bill' },
      { href: '/persetujuan', label: 'Approval', icon: 'check' }, { href: '/menu', label: 'Lainnya', icon: 'more' },
    ],
    perms: ['property.manage', 'room.status', 'room.price', 'tenant.create', 'tenant.blacklist', 'booking.create', 'checkin', 'payment.verify', 'payment.cancel', 'approve', 'report.revenue', 'users.manage', 'audit.view'],
  },
  owner: {
    id: 'owner', label: 'Owner', user: 'Rina Susanti', initials: 'RS', title: 'Owner · semua properti', email: 'rina@antasena.id',
    scope: ['BGR', 'CLD'], home: '/dashboard', summary: 'Memantau kinerja bisnis dan menyetujui diskon, refund, blacklist, dan harga.',
    nav: [
      { name: 'Ringkasan', items: [{ href: '/dashboard', label: 'Dashboard' }, { href: '/persetujuan', label: 'Persetujuan', badge: '4' }, { href: '/laporan', label: 'Laporan' }] },
      { name: 'Data properti', items: [
        { href: '/properti', label: 'Properti' }, { href: '/kamar', label: 'Kamar' }, { href: '/tenant', label: 'Tenant' }, { href: '/booking', label: 'Kontrak' }, { href: '/tagihan', label: 'Tagihan' },
      ] },
      { name: 'Kontrol', items: [{ href: '/audit', label: 'Audit Log' }] },
    ],
    mobile: [
      { href: '/dashboard', label: 'Beranda', icon: 'home' }, { href: '/persetujuan', label: 'Approval', icon: 'check' }, { href: '/laporan', label: 'Laporan', icon: 'chart' },
      { href: '/tagihan', label: 'Tagihan', icon: 'bill' }, { href: '/menu', label: 'Lainnya', icon: 'more' },
    ],
    perms: ['room.price', 'tenant.blacklist', 'approve', 'report.revenue', 'audit.view'],
  },
  staff: {
    id: 'staff', label: 'Staff', user: 'Budi', initials: 'BD', title: 'Staff · Kost Living Bogor', email: 'budi@antasena.id',
    scope: ['BGR'], home: '/dashboard', summary: 'Mengurus booking, check-in/out, dan pembayaran di properti yang ditugaskan.',
    nav: [
      { name: 'Hari ini', items: [{ href: '/dashboard', label: 'Tugas hari ini' }] },
      { name: 'Operasional', items: [
        { href: '/kamar', label: 'Kamar' }, { href: '/tenant', label: 'Tenant' }, { href: '/booking', label: 'Booking & Kontrak', badge: '2' },
        { href: '/checkin', label: 'Check-in / Check-out', badge: '3' }, { href: '/tagihan', label: 'Tagihan & Pembayaran', badge: '1' },
      ] },
      { name: 'Laporan', items: [{ href: '/laporan', label: 'Laporan operasional' }] },
    ],
    mobile: [
      { href: '/dashboard', label: 'Tugas', icon: 'home' }, { href: '/kamar', label: 'Kamar', icon: 'bed' }, { href: '/checkin', label: 'Check-in', icon: 'key' },
      { href: '/tagihan', label: 'Tagihan', icon: 'bill' }, { href: '/menu', label: 'Lainnya', icon: 'more' },
    ],
    perms: ['room.status', 'tenant.create', 'tenant.blacklist.request', 'booking.create', 'checkin', 'payment.verify', 'payment.cancel.request'],
  },
  tenant: {
    id: 'tenant', label: 'Tenant', user: 'John', initials: 'J', title: 'Penghuni · Kamar 101 Bogor', email: '0812-xxxx-4410',
    scope: ['BGR'], home: '/portal', summary: 'Melihat tagihan, mengunggah bukti bayar, dan membaca kontrak sendiri.',
    nav: [{ name: 'Portal penghuni', items: [{ href: '/portal', label: 'Beranda' }, { href: '/portal/tagihan', label: 'Tagihan' }, { href: '/portal/kontrak', label: 'Kontrak & aturan' }] }],
    mobile: [{ href: '/portal', label: 'Beranda', icon: 'home' }, { href: '/portal/tagihan', label: 'Tagihan', icon: 'bill' }, { href: '/portal/kontrak', label: 'Kontrak', icon: 'doc' }],
    perms: [],
  },
};

export const ROLE_IDS = Object.keys(ROLES) as RoleId[];
export const isRoleId = (v: string): v is RoleId => (ROLE_IDS as string[]).includes(v);
export const can = (role: RoleId, perm: Perm) => ROLES[role].perms.includes(perm);

export function allowed(role: RoleId, path: string) {
  if (path === '/menu') return role !== 'tenant';
  const hrefs = ROLES[role].nav.flatMap((g) => g.items.map((i) => i.href));
  return hrefs.some((h) => path === h || (h !== '/portal' && path.startsWith(h + '/')) || (h === '/portal' && path.startsWith('/portal')));
}

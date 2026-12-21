// Konfigurasi peran: menu, cakupan properti, dan hak akses. Dipakai di middleware (server) dan komponen (client).

export type RoleId = 'superadmin' | 'owner' | 'staff' | 'finance' | 'tenant';
export type Perm =
  | 'property.manage' | 'room.status' | 'room.price' | 'tenant.create' | 'tenant.blacklist' | 'tenant.blacklist.request'
  | 'booking.create' | 'checkin' | 'payment.verify' | 'payment.cancel' | 'payment.cancel.request' | 'approve'
  | 'report.revenue' | 'users.manage' | 'audit.view' | 'room.create' | 'ticket.handle';
export type IconName = 'home' | 'bed' | 'user' | 'bill' | 'more' | 'check' | 'chart' | 'doc' | 'key' | 'tool';

export interface NavItem { href: string; label: string; badge?: string; }
/** Penugasan per properti: izin staff bisa berbeda di tiap properti. */
export interface Assignment { propertyId: string; perms: Perm[]; }
export interface RoleDef {
  id: RoleId; label: string; user: string; initials: string; title: string; email: string;
  scope: string[]; home: string; nav: { name: string; items: NavItem[] }[];
  mobile: { href: string; label: string; icon: IconName }[]; perms: Perm[]; summary: string;
  uid?: string; assign?: Assignment[];
  /** Peran kustom buatan Super Admin (bukan bawaan sistem). */
  custom?: boolean;
}

/** Semua izin staff (dipakai untuk staff penuh di satu properti). */
export const STAFF_FULL: Perm[] = ['room.status', 'room.create', 'tenant.create', 'tenant.blacklist.request', 'booking.create', 'checkin', 'payment.verify', 'payment.cancel.request', 'ticket.handle'];

/** Katalog semua izin (label sama dengan backend). `property` = bisa dipakai peran per properti. */
export const PERM_CATALOG: { perm: Perm; label: string; property: boolean }[] = [
  { perm: 'property.manage', label: 'Kelola properti', property: false },
  { perm: 'room.create', label: 'Tambah & atur kamar', property: true },
  { perm: 'room.status', label: 'Ubah status kamar', property: true },
  { perm: 'room.price', label: 'Ubah harga kamar', property: false },
  { perm: 'tenant.create', label: 'Daftar & ubah tenant', property: true },
  { perm: 'tenant.blacklist', label: 'Blacklist tenant', property: false },
  { perm: 'tenant.blacklist.request', label: 'Ajukan blacklist', property: true },
  { perm: 'booking.create', label: 'Booking & kontrak', property: true },
  { perm: 'checkin', label: 'Check-in / check-out', property: true },
  { perm: 'payment.verify', label: 'Catat & verifikasi pembayaran', property: true },
  { perm: 'payment.cancel', label: 'Batalkan invoice / diskon / credit note', property: false },
  { perm: 'payment.cancel.request', label: 'Ajukan batal invoice / diskon', property: true },
  { perm: 'ticket.handle', label: 'Tangani keluhan', property: true },
  { perm: 'approve', label: 'Memutus persetujuan', property: false },
  { perm: 'report.revenue', label: 'Laporan pendapatan', property: false },
  { perm: 'audit.view', label: 'Lihat audit log', property: false },
  { perm: 'users.manage', label: 'Kelola pengguna & peran', property: false },
];
export const PERM_LABEL = Object.fromEntries(PERM_CATALOG.map((x) => [x.perm, x.label])) as Record<Perm, string>;

/** Label izin staff untuk layar Pengguna & Akses. */
export const STAFF_PERM_LABELS: { perm: Perm; label: string }[] = [
  { perm: 'room.status', label: 'Ubah status kamar' }, { perm: 'room.create', label: 'Tambah kamar' }, { perm: 'tenant.create', label: 'Daftar tenant' },
  { perm: 'booking.create', label: 'Booking & kontrak' }, { perm: 'checkin', label: 'Check-in / out' }, { perm: 'payment.verify', label: 'Verifikasi bayar' },
  { perm: 'ticket.handle', label: 'Tangani keluhan' }, { perm: 'tenant.blacklist.request', label: 'Ajukan blacklist' }, { perm: 'payment.cancel.request', label: 'Ajukan batal invoice' },
];

export const ROLES: Record<RoleId, RoleDef> = {
  superadmin: {
    id: 'superadmin', label: 'Super Admin', user: 'Admin Antasena', initials: 'AA', title: 'Super Admin · semua properti', email: 'admin@antasena.id',
    scope: ['BGR', 'CLD'], home: '/dashboard', summary: 'Mengatur properti, pengguna, hak akses, dan seluruh data.',
    nav: [
      { name: 'Utama', items: [
        { href: '/dashboard', label: 'Dashboard' }, { href: '/properti', label: 'Properti' }, { href: '/kamar', label: 'Kamar' }, { href: '/tenant', label: 'Tenant' },
        { href: '/booking', label: 'Booking & Kontrak', badge: '4' }, { href: '/checkin', label: 'Check-in / Check-out', badge: '3' }, { href: '/tagihan', label: 'Tagihan & Pembayaran', badge: '2' },
        { href: '/keluhan', label: 'Keluhan penghuni' },
      ] },
      { name: 'Kontrol & Sistem', items: [
        { href: '/persetujuan', label: 'Persetujuan', badge: '4' }, { href: '/laporan', label: 'Laporan' }, { href: '/audit', label: 'Audit Log' }, { href: '/pengaturan', label: 'Pengguna & Akses' },
      ] },
    ],
    mobile: [
      { href: '/dashboard', label: 'Beranda', icon: 'home' }, { href: '/kamar', label: 'Kamar', icon: 'bed' }, { href: '/tagihan', label: 'Tagihan', icon: 'bill' },
      { href: '/persetujuan', label: 'Approval', icon: 'check' }, { href: '/menu', label: 'Lainnya', icon: 'more' },
    ],
    perms: ['property.manage', 'room.status', 'room.price', 'tenant.create', 'tenant.blacklist', 'booking.create', 'checkin', 'payment.verify', 'payment.cancel', 'approve', 'report.revenue', 'users.manage', 'audit.view', 'room.create', 'ticket.handle'],
  },
  owner: {
    id: 'owner', label: 'Owner', user: 'Rina Susanti', initials: 'RS', title: 'Owner · semua properti', email: 'rina@antasena.id',
    scope: ['BGR', 'CLD'], home: '/dashboard', summary: 'Memantau kinerja bisnis dan menyetujui diskon, refund, blacklist, dan harga.',
    nav: [
      { name: 'Ringkasan', items: [{ href: '/dashboard', label: 'Dashboard' }, { href: '/persetujuan', label: 'Persetujuan', badge: '4' }, { href: '/laporan', label: 'Laporan' }] },
      { name: 'Data properti', items: [
        { href: '/properti', label: 'Properti' }, { href: '/kamar', label: 'Kamar' }, { href: '/tenant', label: 'Tenant' }, { href: '/booking', label: 'Kontrak' }, { href: '/tagihan', label: 'Tagihan', badge: '1' },
      ] },
      { name: 'Kontrol', items: [{ href: '/keluhan', label: 'Keluhan penghuni' }, { href: '/audit', label: 'Audit Log' }] },
    ],
    mobile: [
      { href: '/dashboard', label: 'Beranda', icon: 'home' }, { href: '/persetujuan', label: 'Approval', icon: 'check' }, { href: '/laporan', label: 'Laporan', icon: 'chart' },
      { href: '/tagihan', label: 'Tagihan', icon: 'bill' }, { href: '/menu', label: 'Lainnya', icon: 'more' },
    ],
    perms: ['room.price', 'tenant.blacklist', 'approve', 'report.revenue', 'audit.view'],
  },
  staff: {
    id: 'staff', label: 'Staff', user: 'Budi', initials: 'BD', title: 'Staff · properti yang ditugaskan', email: 'budi@antasena.id',
    scope: ['BGR'], home: '/dashboard', summary: 'Mengurus booking, check-in/out, dan pembayaran di properti yang ditugaskan.',
    nav: [
      { name: 'Hari ini', items: [{ href: '/dashboard', label: 'Tugas hari ini' }] },
      { name: 'Operasional', items: [
        { href: '/kamar', label: 'Kamar' }, { href: '/tenant', label: 'Tenant' }, { href: '/booking', label: 'Booking & Kontrak', badge: '2' },
        { href: '/checkin', label: 'Check-in / Check-out', badge: '3' }, { href: '/tagihan', label: 'Tagihan & Pembayaran', badge: '1' },
        { href: '/keluhan', label: 'Keluhan penghuni' },
      ] },
      { name: 'Laporan', items: [{ href: '/laporan', label: 'Laporan operasional' }] },
    ],
    mobile: [
      { href: '/dashboard', label: 'Tugas', icon: 'home' }, { href: '/kamar', label: 'Kamar', icon: 'bed' }, { href: '/keluhan', label: 'Keluhan', icon: 'tool' },
      { href: '/tagihan', label: 'Tagihan', icon: 'bill' }, { href: '/menu', label: 'Lainnya', icon: 'more' },
    ],
    perms: STAFF_FULL,
  },
  finance: {
    id: 'finance', label: 'Finance', user: 'Fina Aulia', initials: 'FA', title: 'Finance · semua properti', email: 'fina@antasena.id', custom: true,
    scope: ['BGR', 'CLD'], home: '/dashboard', summary: 'Contoh peran kustom: mencatat & memverifikasi pembayaran dan melihat laporan keuangan.',
    nav: [
      { name: 'Keuangan', items: [{ href: '/dashboard', label: 'Dashboard' }, { href: '/tagihan', label: 'Tagihan & Pembayaran', badge: '1' }, { href: '/laporan', label: 'Laporan' }] },
      { name: 'Kontrol', items: [{ href: '/audit', label: 'Audit Log' }] },
    ],
    mobile: [
      { href: '/dashboard', label: 'Beranda', icon: 'home' }, { href: '/tagihan', label: 'Tagihan', icon: 'bill' }, { href: '/laporan', label: 'Laporan', icon: 'chart' }, { href: '/menu', label: 'Lainnya', icon: 'more' },
    ],
    perms: ['payment.verify', 'report.revenue', 'audit.view'],
  },
  tenant: {
    id: 'tenant', label: 'Tenant', user: 'John', initials: 'J', title: 'Penghuni · Kamar 101 Bogor', email: 'john@contoh.id',
    scope: ['BGR'], home: '/portal', summary: 'Melihat tagihan, membayar lewat transfer atau QRIS, dan melaporkan kerusakan kamar.',
    nav: [{ name: 'Portal penghuni', items: [{ href: '/portal', label: 'Beranda' }, { href: '/portal/tagihan', label: 'Tagihan' }, { href: '/portal/laporan', label: 'Lapor kerusakan' }, { href: '/portal/kontrak', label: 'Kontrak & aturan' }] }],
    mobile: [{ href: '/portal', label: 'Beranda', icon: 'home' }, { href: '/portal/tagihan', label: 'Tagihan', icon: 'bill' }, { href: '/portal/laporan', label: 'Lapor', icon: 'tool' }, { href: '/portal/kontrak', label: 'Kontrak', icon: 'doc' }],
    perms: [],
  },
};

export const ROLE_IDS = Object.keys(ROLES) as RoleId[];
export const isRoleId = (v: string): v is RoleId => (ROLE_IDS as string[]).includes(v);

/** Akun demo. Staff punya penugasan per properti dengan izin masing-masing. */
export interface Account { uid: string; role: RoleId; user: string; initials: string; title: string; email: string; assign?: Assignment[]; }
export const ACCOUNTS: Account[] = [
  { uid: 'admin', role: 'superadmin', user: 'Admin Antasena', initials: 'AA', title: 'Super Admin · semua properti', email: 'admin@antasena.id' },
  { uid: 'rina', role: 'owner', user: 'Rina Susanti', initials: 'RS', title: 'Owner · semua properti', email: 'rina@antasena.id' },
  { uid: 'budi', role: 'staff', user: 'Budi', initials: 'BD', title: 'Staff · Kost Living Bogor', email: 'budi@antasena.id', assign: [{ propertyId: 'BGR', perms: STAFF_FULL }] },
  { uid: 'lia', role: 'staff', user: 'Lia', initials: 'LI', title: 'Staff · Kost Living Ciledug', email: 'lia@antasena.id', assign: [{ propertyId: 'CLD', perms: STAFF_FULL }] },
  { uid: 'andi', role: 'staff', user: 'Andi', initials: 'AN', title: 'Staff teknisi · Bogor & Ciledug', email: 'andi@antasena.id', assign: [
    { propertyId: 'BGR', perms: ['room.status', 'checkin', 'ticket.handle'] },
    { propertyId: 'CLD', perms: ['room.status', 'ticket.handle'] },
  ] },
  { uid: 'fina', role: 'finance', user: 'Fina Aulia', initials: 'FA', title: 'Finance · semua properti', email: 'fina@antasena.id' },
  { uid: 'john', role: 'tenant', user: 'John', initials: 'J', title: 'Penghuni · Kamar 101 Bogor', email: 'john@contoh.id' },
];
export const accountsOf = (role: RoleId) => ACCOUNTS.filter((a) => a.role === role);

/** Gabungkan definisi peran dengan akun yang login. Cakupan properti mengikuti penugasan. */
export function resolveDef(role: RoleId, uid?: string): RoleDef {
  const base = ROLES[role];
  const acc = ACCOUNTS.find((a) => a.uid === uid && a.role === role) ?? accountsOf(role)[0];
  const assign = acc?.assign ?? base.scope.map((p) => ({ propertyId: p, perms: base.perms }));
  return { ...base, ...(acc ? { user: acc.user, initials: acc.initials, title: acc.title, email: acc.email, uid: acc.uid } : {}), assign, scope: assign.map((a) => a.propertyId) };
}

/** Cek izin. Dengan propertyId: izin di properti itu. Tanpa propertyId: dimiliki di salah satu properti. */
export function canDo(def: RoleDef, perm: Perm, propertyId?: string) {
  const assign = def.assign ?? [];
  if (propertyId) return assign.some((a) => a.propertyId === propertyId && a.perms.includes(perm));
  return assign.some((a) => a.perms.includes(perm));
}
export const can = (role: RoleId, perm: Perm) => ROLES[role].perms.includes(perm);

/** Halaman yang butuh izin khusus di luar menu. */
const ROUTE_PERMS: Record<string, Perm> = { '/properti/baru': 'property.manage', '/kamar/baru': 'room.create', '/kamar/atur': 'room.create' };
/** Halaman berparameter: [pola, izin]. */
const ROUTE_PATTERNS: [RegExp, Perm][] = [[/^\/kamar\/[^/]+\/ubah$/, 'room.create'], [/^\/properti\/[^/]+\/ubah$/, 'property.manage']];

export function allowed(role: RoleId, path: string) {
  if (path === '/menu') return role !== 'tenant';
  const need = ROUTE_PERMS[path] ?? ROUTE_PATTERNS.find(([re]) => re.test(path))?.[1];
  if (need && !can(role, need)) return false;
  const hrefs = ROLES[role].nav.flatMap((g) => g.items.map((i) => i.href));
  return hrefs.some((h) => path === h || (h !== '/portal' && path.startsWith(h + '/')) || (h === '/portal' && path.startsWith('/portal')));
}

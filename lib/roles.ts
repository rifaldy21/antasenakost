// Konfigurasi peran: menu, cakupan properti, dan hak akses. Dipakai di middleware (server) dan komponen (client).

/** `custom` = peran kustom buatan Super Admin yang berlaku di semua properti. */
export type RoleId = 'superadmin' | 'owner' | 'staff' | 'custom' | 'tenant';
export type Perm =
  | 'property.manage' | 'room.status' | 'room.price' | 'tenant.create' | 'tenant.blacklist' | 'tenant.blacklist.request'
  | 'booking.create' | 'checkin' | 'payment.verify' | 'payment.cancel' | 'payment.cancel.request' | 'approve'
  | 'report.revenue' | 'users.manage' | 'audit.view' | 'room.create' | 'ticket.handle' | 'ticket.assign';
export type IconName = 'home' | 'bed' | 'user' | 'bill' | 'more' | 'check' | 'chart' | 'doc' | 'key' | 'tool';

/** Badge menu: angka diambil dari API (GET /dashboard/badges), bukan angka tetap. */
export type NavBadge = 'approvals' | 'bookings' | 'inspections' | 'payments' | 'tickets';
export interface NavItem { href: string; label: string; badge?: NavBadge; }
/** Penugasan per properti: izin staff bisa berbeda di tiap properti. */
export interface Assignment { propertyId: string; perms: Perm[]; }
export interface RoleDef {
  id: RoleId; label: string; user: string; initials: string; title: string; email: string;
  scope: string[]; home: string; nav: { name: string; items: NavItem[] }[];
  mobile: { href: string; label: string; icon: IconName }[]; perms: Perm[]; summary: string;
  uid?: string; assign?: Assignment[];
  /** Izin peran global (Super Admin, Owner, peran kustom global): berlaku di semua properti. */
  global?: Perm[];
}

/** Semua izin staff (dipakai untuk staff penuh di satu properti). */
export const STAFF_FULL: Perm[] = ['room.status', 'room.create', 'tenant.create', 'tenant.blacklist.request', 'booking.create', 'checkin', 'payment.verify', 'payment.cancel.request', 'ticket.handle', 'ticket.assign'];

/** Label izin staff untuk layar Pengguna & Akses. */
export const STAFF_PERM_LABELS: { perm: Perm; label: string }[] = [
  { perm: 'room.status', label: 'Ubah status kamar' }, { perm: 'room.create', label: 'Tambah kamar' }, { perm: 'tenant.create', label: 'Daftar tenant' },
  { perm: 'booking.create', label: 'Booking & kontrak' }, { perm: 'checkin', label: 'Check-in / out' }, { perm: 'payment.verify', label: 'Verifikasi bayar' },
  { perm: 'ticket.handle', label: 'Tangani keluhan' }, { perm: 'ticket.assign', label: 'Tugaskan & lihat semua keluhan' }, { perm: 'tenant.blacklist.request', label: 'Ajukan blacklist' }, { perm: 'payment.cancel.request', label: 'Ajukan batal invoice' },
];

export const ROLES: Record<RoleId, RoleDef> = {
  superadmin: {
    id: 'superadmin', label: 'Super Admin', user: 'Admin Antasena', initials: 'AA', title: 'Super Admin · semua properti', email: 'admin@antasena.id',
    scope: ['BGR', 'CLD'], home: '/dashboard', summary: 'Mengatur properti, pengguna, hak akses, dan seluruh data.',
    nav: [
      { name: 'Utama', items: [
        { href: '/dashboard', label: 'Dashboard' }, { href: '/properti', label: 'Properti' }, { href: '/kamar', label: 'Kamar' }, { href: '/tenant', label: 'Tenant' },
        { href: '/booking', label: 'Booking & Kontrak', badge: 'bookings' }, { href: '/checkin', label: 'Check-in / Check-out', badge: 'inspections' }, { href: '/tagihan', label: 'Tagihan & Pembayaran', badge: 'payments' },
        { href: '/keluhan', label: 'Keluhan penghuni', badge: 'tickets' },
      ] },
      { name: 'Kontrol & Sistem', items: [
        { href: '/persetujuan', label: 'Persetujuan', badge: 'approvals' }, { href: '/laporan', label: 'Laporan' }, { href: '/audit', label: 'Audit Log' }, { href: '/pengaturan', label: 'Pengguna & Akses' },
      ] },
    ],
    mobile: [
      { href: '/dashboard', label: 'Beranda', icon: 'home' }, { href: '/kamar', label: 'Kamar', icon: 'bed' }, { href: '/tagihan', label: 'Tagihan', icon: 'bill' },
      { href: '/persetujuan', label: 'Approval', icon: 'check' }, { href: '/menu', label: 'Lainnya', icon: 'more' },
    ],
    perms: ['property.manage', 'room.status', 'room.price', 'tenant.create', 'tenant.blacklist', 'booking.create', 'checkin', 'payment.verify', 'payment.cancel', 'approve', 'report.revenue', 'users.manage', 'audit.view', 'room.create', 'ticket.handle', 'ticket.assign'],
  },
  owner: {
    id: 'owner', label: 'Owner', user: 'Rina Susanti', initials: 'RS', title: 'Owner · semua properti', email: 'rina@antasena.id',
    scope: ['BGR', 'CLD'], home: '/dashboard', summary: 'Memantau kinerja bisnis dan menyetujui diskon, refund, blacklist, dan harga.',
    nav: [
      { name: 'Ringkasan', items: [{ href: '/dashboard', label: 'Dashboard' }, { href: '/persetujuan', label: 'Persetujuan', badge: 'approvals' }, { href: '/laporan', label: 'Laporan' }] },
      { name: 'Data properti', items: [
        { href: '/properti', label: 'Properti' }, { href: '/kamar', label: 'Kamar' }, { href: '/tenant', label: 'Tenant' }, { href: '/booking', label: 'Kontrak' }, { href: '/tagihan', label: 'Tagihan', badge: 'payments' },
      ] },
      { name: 'Kontrol', items: [{ href: '/keluhan', label: 'Keluhan penghuni', badge: 'tickets' }, { href: '/audit', label: 'Audit Log' }] },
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
        { href: '/kamar', label: 'Kamar' }, { href: '/tenant', label: 'Tenant' }, { href: '/booking', label: 'Booking & Kontrak', badge: 'bookings' },
        { href: '/checkin', label: 'Check-in / Check-out', badge: 'inspections' }, { href: '/tagihan', label: 'Tagihan & Pembayaran', badge: 'payments' },
        { href: '/keluhan', label: 'Keluhan penghuni', badge: 'tickets' },
      ] },
      { name: 'Laporan', items: [{ href: '/laporan', label: 'Laporan operasional' }] },
    ],
    mobile: [
      { href: '/dashboard', label: 'Tugas', icon: 'home' }, { href: '/kamar', label: 'Kamar', icon: 'bed' }, { href: '/keluhan', label: 'Keluhan', icon: 'tool' },
      { href: '/tagihan', label: 'Tagihan', icon: 'bill' }, { href: '/menu', label: 'Lainnya', icon: 'more' },
    ],
    perms: STAFF_FULL,
  },
  // Menu peran kustom disaring dari izin pengguna saat login (lihat navFor).
  custom: {
    id: 'custom', label: 'Peran kustom', user: '', initials: '', title: 'Semua properti', email: '',
    scope: [], home: '/dashboard', summary: 'Peran buatan Super Admin; menu mengikuti izin perannya.',
    nav: [], mobile: [], perms: [],
  },
  tenant: {
    id: 'tenant', label: 'Tenant', user: 'Penghuni', initials: 'P', title: 'Penghuni', email: '',
    scope: [], home: '/portal', summary: 'Melihat tagihan, mengunggah bukti bayar, dan melaporkan kerusakan kamar.',
    nav: [{ name: 'Portal penghuni', items: [{ href: '/portal', label: 'Beranda' }, { href: '/portal/tagihan', label: 'Tagihan' }, { href: '/portal/laporan', label: 'Lapor kerusakan' }, { href: '/portal/kontrak', label: 'Kontrak & aturan' }] }],
    mobile: [{ href: '/portal', label: 'Beranda', icon: 'home' }, { href: '/portal/tagihan', label: 'Tagihan', icon: 'bill' }, { href: '/portal/laporan', label: 'Lapor', icon: 'tool' }, { href: '/portal/kontrak', label: 'Kontrak', icon: 'doc' }],
    perms: [],
  },
};

export const ROLE_IDS = Object.keys(ROLES) as RoleId[];
export const isRoleId = (v: string): v is RoleId => (ROLE_IDS as string[]).includes(v);

/** Akun demo untuk mengisi form login di development (password seed: demo1234). */
export const DEMO_LOGINS: { email: string; label: string }[] = [
  { email: 'admin@antasena.id', label: 'Super Admin' },
  { email: 'rina@antasena.id', label: 'Owner · Rina' },
  { email: 'budi@antasena.id', label: 'Staff · Budi (Bogor)' },
  { email: 'lia@antasena.id', label: 'Staff · Lia (Ciledug)' },
  { email: 'andi@antasena.id', label: 'Staff · Andi (teknisi)' },
];

/** Peran dari API (enum UserRole) → id peran di frontend. */
export type ApiRole = 'SUPERADMIN' | 'OWNER' | 'STAFF' | 'CUSTOM_GLOBAL';
export const ROLE_OF: Record<ApiRole, RoleId> = { SUPERADMIN: 'superadmin', OWNER: 'owner', STAFF: 'staff', CUSTOM_GLOBAL: 'custom' };

/** Sesi yang sudah diverifikasi (klaim JWT). Penugasan memakai kode properti (BGR/CLD). */
export interface SessionInfo { uid?: string; role: RoleId; name: string; email?: string; assign: Assignment[]; /** Nama peran, mis. "Finance". */ roleName?: string; /** Izin peran global. */ global?: Perm[]; }

/**
 * Izin yang membuka setiap menu (cukup salah satu). Menu tanpa entri (Dashboard) selalu tampil.
 * Dipakai untuk peran yang menunya mengikuti izin: staff/peran per properti dan peran kustom global.
 * Selaras dengan hak lihat data di backend (backend/src/auth/view-access.ts).
 */
const NAV_NEED: Record<string, Perm[]> = {
  '/properti': ['property.manage'],
  '/kamar': ['room.create', 'room.status', 'room.price'],
  '/tenant': ['tenant.create', 'tenant.blacklist', 'tenant.blacklist.request'],
  '/booking': ['booking.create'],
  '/checkin': ['checkin'],
  '/tagihan': ['payment.verify', 'payment.cancel', 'payment.cancel.request', 'approve'],
  '/keluhan': ['ticket.handle'],
  '/persetujuan': ['approve'],
  '/laporan': ['report.revenue', 'payment.verify', 'payment.cancel', 'payment.cancel.request'],
  '/audit': ['audit.view'],
  '/pengaturan': ['users.manage'],
};

const navAllowed = (href: string, perms: Perm[]) => !NAV_NEED[href] || NAV_NEED[href]!.some((p) => perms.includes(p));

/** Menu lengkap untuk peran kustom global. */
const FULL_NAV: { name: string; items: NavItem[] }[] = [
  { name: 'Utama', items: [
    { href: '/dashboard', label: 'Dashboard' }, { href: '/properti', label: 'Properti' }, { href: '/kamar', label: 'Kamar' }, { href: '/tenant', label: 'Tenant' },
    { href: '/booking', label: 'Booking & Kontrak', badge: 'bookings' }, { href: '/checkin', label: 'Check-in / Check-out', badge: 'inspections' },
    { href: '/tagihan', label: 'Tagihan & Pembayaran', badge: 'payments' }, { href: '/keluhan', label: 'Keluhan penghuni', badge: 'tickets' },
  ] },
  { name: 'Kontrol & Sistem', items: [
    { href: '/persetujuan', label: 'Persetujuan', badge: 'approvals' }, { href: '/laporan', label: 'Laporan' },
    { href: '/audit', label: 'Audit Log' }, { href: '/pengaturan', label: 'Pengguna & Akses' },
  ] },
];

/** Kandidat menu bawah (ponsel), urut prioritas; diambil 4 pertama yang diizinkan + Lainnya. */
const MOBILE_CANDIDATES: RoleDef['mobile'] = [
  { href: '/dashboard', label: 'Beranda', icon: 'home' },
  { href: '/keluhan', label: 'Keluhan', icon: 'tool' },
  { href: '/tagihan', label: 'Tagihan', icon: 'bill' },
  { href: '/persetujuan', label: 'Approval', icon: 'check' },
  { href: '/kamar', label: 'Kamar', icon: 'bed' },
  { href: '/booking', label: 'Booking', icon: 'doc' },
  { href: '/tenant', label: 'Tenant', icon: 'user' },
  { href: '/checkin', label: 'Check-in', icon: 'key' },
  { href: '/laporan', label: 'Laporan', icon: 'chart' },
];

/** Saring menu sesuai izin; menu bawah ikut menu yang tersisa. */
function navFor(base: RoleDef['nav'], perms: Perm[]): Pick<RoleDef, 'nav' | 'mobile'> {
  const nav = base
    .map((g) => ({ name: g.name, items: g.items.filter((i) => navAllowed(i.href, perms)) }))
    .filter((g) => g.items.length);
  const hrefs = new Set(nav.flatMap((g) => g.items.map((i) => i.href)));
  const mobile = [...MOBILE_CANDIDATES.filter((m) => hrefs.has(m.href)).slice(0, 4), { href: '/menu', label: 'Lainnya', icon: 'more' as const }];
  return { nav, mobile };
}

const PROPERTY_SHORT: Record<string, string> = { BGR: 'Bogor', CLD: 'Ciledug' };
const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';

/** Definisi peran untuk pengguna yang login: menu dari peran, cakupan & izin dari penugasan. */
export function defFromSession(s: SessionInfo): RoleDef {
  const base = ROLES[s.role];
  if (s.role === 'tenant') return { ...base, uid: s.uid, user: s.name, initials: initialsOf(s.name), title: 'Penghuni', email: s.email ?? '', assign: [] };
  const roleName = s.roleName ?? base.label;
  const title = s.role === 'staff'
    ? `${roleName} · ${s.assign.map((a) => PROPERTY_SHORT[a.propertyId] ?? a.propertyId).join(' & ') || 'belum ditugaskan'}`
    : s.role === 'custom' ? `${roleName} · semua properti` : base.title;
  const perms = s.global ?? [...new Set(s.assign.flatMap((a) => a.perms))];
  // Staff/peran per properti dan peran kustom: menu hanya yang izinnya dimiliki.
  const extra = s.role === 'custom' ? { ...navFor(FULL_NAV, perms), label: roleName, perms }
    : s.role === 'staff' ? { ...navFor(base.nav, perms), perms } : {};
  return { ...base, ...extra, uid: s.uid, user: s.name, initials: initialsOf(s.name), title, email: s.email ?? '', assign: s.assign, global: s.global, scope: s.assign.map((a) => a.propertyId) };
}

/**
 * Cek izin. Peran global: izin perannya berlaku di semua properti (sama dengan backend), sehingga
 * Super Admin tetap bisa menambah properti pertama di database yang masih kosong.
 * Peran per properti: dengan propertyId, izin di properti itu; tanpa propertyId, di salah satu properti.
 */
export function canDo(def: RoleDef, perm: Perm, propertyId?: string) {
  if (def.global) return def.global.includes(perm);
  const assign = def.assign ?? [];
  if (propertyId) return assign.some((a) => a.propertyId === propertyId && a.perms.includes(perm));
  return assign.some((a) => a.perms.includes(perm));
}

/** Properti dalam cakupan pengguna. Peran global: semua properti (juga yang dibuat setelah login). */
export const inScope = (def: Pick<RoleDef, 'global' | 'scope'>, code: string) => !!def.global || def.scope.includes(code);

/** Halaman yang butuh izin khusus di luar menu. */
const ROUTE_PERMS: Record<string, Perm> = { '/properti/baru': 'property.manage', '/kamar/baru': 'room.create', '/kamar/atur': 'room.create' };

export function allowed(def: RoleDef, path: string) {
  if (path === '/menu') return def.id !== 'tenant';
  const need = ROUTE_PERMS[path] ?? (/^\/properti\/[^/]+\/ubah$/.test(path) ? 'property.manage' : /^\/kamar\/[^/]+\/ubah$/.test(path) ? 'room.create' : undefined);
  if (need && !canDo(def, need)) return false;
  const hrefs = def.nav.flatMap((g) => g.items.map((i) => i.href));
  return hrefs.some((h) => path === h || (h !== '/portal' && path.startsWith(h + '/')) || (h === '/portal' && path.startsWith('/portal')));
}

/** Hanya izinkan tujuan internal untuk ?next= (cegah open redirect). */
export const safeNext = (v: string | null | undefined) => (v && v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') ? v : '/');

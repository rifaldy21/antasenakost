'use client';
import { useSyncExternalStore } from 'react';
import { ACCOUNTS, PERM_CATALOG, ROLES, STAFF_FULL, type Perm, type RoleId } from './roles';
import { tenants } from './data';

/**
 * Penyimpanan sementara di browser untuk mockup Pengguna & Akses: peran (CRUD), pengguna,
 * akun penghuni, dan alur persetujuan pembayaran bertingkat. Perubahan langsung terlihat di
 * halaman lain (mis. Tagihan) sampai halaman dimuat ulang. Di sistem nyata data berasal dari REST API.
 */
export type RoleScope = 'GLOBAL' | 'PROPERTY';
export interface RoleRow { id: string; system?: RoleId; name: string; description: string; scope: RoleScope; perms: Perm[] }
export interface UserRow { uid: string; name: string; email: string; roleId: string; active: boolean }
export interface TenantAccount { id: string; name: string; email: string; room: string; propertyId: string; lastLogin: string }
export interface ApprovalLevel { name: string; roleIds: string[]; minAmount: number }
export interface ApprovalPolicy { levels: ApprovalLevel[]; distinct: boolean }

export const MAX_LEVELS = 5;
const ALL_PERMS = PERM_CATALOG.map((x) => x.perm);

const SEED_ROLES: RoleRow[] = [
  { id: 'superadmin', system: 'superadmin', name: 'Super Admin', description: 'Akses penuh ke semua properti, pengguna, dan pengaturan.', scope: 'GLOBAL', perms: ALL_PERMS },
  { id: 'owner', system: 'owner', name: 'Owner', description: ROLES.owner.summary, scope: 'GLOBAL', perms: ROLES.owner.perms },
  { id: 'staff', system: 'staff', name: 'Staff', description: 'Operasional harian di properti yang ditugaskan.', scope: 'PROPERTY', perms: STAFF_FULL },
  { id: 'finance', name: 'Finance', description: 'Mencatat & memverifikasi pembayaran, melihat laporan keuangan.', scope: 'GLOBAL', perms: ROLES.finance.perms },
];
const roleOfAccount = (r: RoleId) => (r === 'finance' ? 'finance' : r);

interface State {
  roles: RoleRow[];
  users: UserRow[];
  tenantAccounts: TenantAccount[];
  policy: ApprovalPolicy;
}
let state: State = {
  roles: SEED_ROLES,
  users: ACCOUNTS.filter((a) => a.role !== 'tenant').map((a) => ({ uid: a.uid, name: a.user, email: a.email, roleId: roleOfAccount(a.role), active: true })),
  tenantAccounts: tenants
    .filter((t) => t.status === 'Active' || t.status === 'Reserved')
    .map((t, i) => ({ id: t.id, name: t.name, email: `${t.name.split(' ')[0].toLowerCase()}@contoh.id`, room: t.room, propertyId: t.propertyId, lastLogin: i % 3 === 2 ? '—' : `${20 - i}-12-2026` })),
  policy: {
    distinct: true,
    levels: [
      { name: 'Verifikasi bukti bayar', roleIds: ['superadmin', 'staff', 'finance'], minAmount: 0 },
      { name: 'Persetujuan Owner', roleIds: ['owner'], minAmount: 0 },
    ],
  },
};
const subs = new Set<() => void>();
const set = (fn: (s: State) => State) => { state = fn(state); subs.forEach((f) => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export const useAccessStore = () => useSyncExternalStore(subscribe, () => state, () => state);

// ─── Peran ───────────────────────────────────────────────────────────────────

export const usersOfRole = (roleId: string) => state.users.filter((u) => u.roleId === roleId).length;
export const roleName = (roleId: string) => state.roles.find((r) => r.id === roleId)?.name ?? roleId;
export const inPolicy = (roleId: string) => state.policy.levels.some((l) => l.roleIds.includes(roleId));

/** Izin yang tidak boleh dipakai cakupan ini (izin global di peran per properti). */
export const outsideScope = (scope: RoleScope, perms: Perm[]) =>
  scope === 'PROPERTY' ? perms.filter((p) => !PERM_CATALOG.find((x) => x.perm === p)?.property) : [];

export function roleProblem(v: { name: string; scope: RoleScope; perms: Perm[] }, exceptId?: string) {
  const name = v.name.trim();
  if (name.length < 2 || name.length > 40) return 'Nama peran 2–40 karakter.';
  if (state.roles.some((r) => r.id !== exceptId && r.name.toLowerCase() === name.toLowerCase())) return `Nama peran "${name}" sudah dipakai.`;
  if (!v.perms.length) return 'Pilih minimal satu izin.';
  const bad = outsideScope(v.scope, v.perms);
  if (bad.length) return `Izin berikut hanya untuk peran semua properti: ${bad.join(', ')}.`;
  return null;
}

export function createRole(v: Omit<RoleRow, 'id' | 'system'>) {
  const id = 'role-' + Date.now().toString(36);
  set((s) => ({ ...s, roles: [...s.roles, { ...v, name: v.name.trim(), id }] }));
  return id;
}

export function updateRole(id: string, v: Omit<RoleRow, 'id' | 'system'>) {
  set((s) => ({ ...s, roles: s.roles.map((r) => (r.id === id ? { ...r, ...v, name: r.system ? r.name : v.name.trim() } : r)) }));
}

/** Alasan peran tidak bisa dihapus, atau null bila boleh. */
export function deleteBlock(r: RoleRow) {
  if (r.system) return 'Peran bawaan tidak bisa dihapus.';
  const n = usersOfRole(r.id);
  if (n) return `Masih dipakai ${n} pengguna. Pindahkan dulu ke peran lain.`;
  if (inPolicy(r.id)) return 'Masih dipakai di alur persetujuan pembayaran.';
  return null;
}

export function deleteRole(id: string) {
  set((s) => ({ ...s, roles: s.roles.filter((r) => r.id !== id) }));
}

// ─── Pengguna & akun penghuni ─────────────────────────────────────────────────

export function addUser(u: Omit<UserRow, 'uid' | 'active'>) {
  set((s) => ({ ...s, users: [...s.users, { ...u, uid: 'u-' + Date.now().toString(36), active: true }] }));
}
export function setUserRole(uid: string, roleId: string) {
  set((s) => ({ ...s, users: s.users.map((u) => (u.uid === uid ? { ...u, roleId } : u)) }));
}
export function setUserActive(uid: string, active: boolean) {
  set((s) => ({ ...s, users: s.users.map((u) => (u.uid === uid ? { ...u, active } : u)) }));
}
export const emailTaken = (email: string) => state.users.some((u) => u.email.toLowerCase() === email.trim().toLowerCase());

// ─── Persetujuan pembayaran bertingkat ────────────────────────────────────────

/** Masalah susunan tingkat (sama dengan aturan backend), atau daftar kosong bila valid. */
export function policyProblems(p: ApprovalPolicy) {
  const out: string[] = [];
  if (!p.levels.length) out.push('Minimal satu tingkat persetujuan.');
  if (p.levels.length > MAX_LEVELS) out.push(`Maksimal ${MAX_LEVELS} tingkat.`);
  if (p.levels[0] && p.levels[0].minAmount !== 0) out.push('Tingkat 1 harus berlaku untuk semua nominal (minimal Rp 0).');
  p.levels.forEach((l, i) => {
    if (l.name.trim().length < 2) out.push(`Tingkat ${i + 1}: nama minimal 2 karakter.`);
    if (!l.roleIds.length) out.push(`Tingkat ${i + 1}: pilih minimal satu peran.`);
    if (i > 0 && l.minAmount < p.levels[i - 1].minAmount) out.push(`Tingkat ${i + 1}: nominal minimal tidak boleh lebih kecil dari tingkat sebelumnya.`);
  });
  const names = p.levels.map((l) => l.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) out.push('Nama tingkat tidak boleh sama.');
  return out;
}

export function setPolicy(p: ApprovalPolicy) {
  set((s) => ({ ...s, policy: { distinct: p.distinct, levels: p.levels.map((l) => ({ ...l, name: l.name.trim() })) } }));
}

/** Tingkat yang berlaku untuk nominal ini (tingkat dengan minAmount di atas nominal dilewati). */
export const levelsFor = (policy: ApprovalPolicy, amount: number) => policy.levels.filter((l) => amount >= l.minAmount);

export interface Decision { step: number; uid: string; by: string; at: string }

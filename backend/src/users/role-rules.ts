import type { RoleScope, UserRole } from '@prisma/client';
import {
  PERMISSION_LABEL,
  PERMISSIONS,
  PROPERTY_PERMISSIONS,
  type Permission,
} from '../auth/permissions';

/** Urutan tampil peran bawaan; peran kustom menyusul urut nama. */
export const SYSTEM_ROLE_ORDER: UserRole[] = ['SUPERADMIN', 'OWNER', 'STAFF'];

/** Jenis akses pengguna yang memakai peran ini. */
export function roleKind(role: {
  key: UserRole | null;
  scope: RoleScope;
}): UserRole {
  return role.key ?? (role.scope === 'GLOBAL' ? 'CUSTOM_GLOBAL' : 'STAFF');
}

/** Izin yang boleh dipilih untuk cakupan peran. */
export function allowedPermissions(scope: RoleScope): readonly Permission[] {
  return scope === 'GLOBAL' ? PERMISSIONS : PROPERTY_PERMISSIONS;
}

/** Izin di luar cakupan peran; kosong bila semua sah. */
export function permissionsOutsideScope(
  scope: RoleScope,
  permissions: readonly string[],
): string[] {
  const allowed = allowedPermissions(scope) as readonly string[];
  return permissions.filter((p) => !allowed.includes(p));
}

/** Katalog izin untuk layar Peran & hak akses. */
export const PERMISSION_CATALOG = PERMISSIONS.map((key) => ({
  key,
  label: PERMISSION_LABEL[key],
  /** Izin per properti bisa dipakai peran PROPERTY maupun GLOBAL. */
  scopes: PROPERTY_PERMISSIONS.includes(key)
    ? ['GLOBAL', 'PROPERTY']
    : ['GLOBAL'],
}));

/** Pengurutan daftar peran: bawaan dulu (Super Admin, Owner, Staff), lalu nama. */
export function compareRoles(
  a: { key: UserRole | null; name: string },
  b: { key: UserRole | null; name: string },
): number {
  const ia = a.key ? SYSTEM_ROLE_ORDER.indexOf(a.key) : 99;
  const ib = b.key ? SYSTEM_ROLE_ORDER.indexOf(b.key) : 99;
  return ia - ib || a.name.localeCompare(b.name, 'id');
}

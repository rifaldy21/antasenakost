import type { UserRole } from '@prisma/client';
import {
  ROLE_PERMISSIONS,
  STAFF_PERMISSIONS,
  toPermissions,
  type Permission,
} from './permissions';

/** Penugasan efektif pengguna di satu properti. */
export interface PropertyAccess {
  propertyId: string;
  code: string;
  name: string;
  permissions: Permission[];
}

/**
 * Pengguna yang sedang login, dimuat ulang dari database di setiap request (JwtAuthGuard),
 * sehingga perubahan izin, peran, dan penonaktifan akun berlaku seketika.
 */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  /** Jenis akses (SUPERADMIN / OWNER / STAFF / CUSTOM_GLOBAL). */
  role: UserRole;
  roleId: string;
  /** Nama peran, mis. "Staff" atau peran kustom "Finance". */
  roleName: string;
  /** "Budi (Staff)" — dipakai di audit log dan riwayat. */
  label: string;
  /** Peran global: izin berlaku di semua properti. */
  isGlobal: boolean;
  /** Izin peran. Untuk peran per properti ini batas atasnya; izin efektif ada di `access`. */
  permissions: Permission[];
  access: PropertyAccess[];
}

export const ROLE_LABEL: Record<UserRole, string> = {
  SUPERADMIN: 'Super Admin',
  OWNER: 'Owner',
  STAFF: 'Staff',
  CUSTOM_GLOBAL: 'Peran kustom',
};

/** Peran yang dimuat bersama pengguna. */
export interface RoleInfo {
  id: string;
  name: string;
  permissions: string[];
}

/** Izin efektif sebuah peran: Super Admin selalu penuh, sisanya dari database. */
export function rolePermissions(
  kind: UserRole,
  stored: string[],
): Permission[] {
  return kind === 'SUPERADMIN'
    ? ROLE_PERMISSIONS.SUPERADMIN
    : toPermissions(stored);
}

/** Peran bawaan sesuai jenis, untuk pemanggil yang belum memuat peran (mis. unit test). */
const defaultRole = (kind: UserRole): RoleInfo => ({
  id: kind,
  name: ROLE_LABEL[kind],
  permissions:
    kind === 'SUPERADMIN' || kind === 'OWNER'
      ? ROLE_PERMISSIONS[kind]
      : kind === 'STAFF'
        ? STAFF_PERMISSIONS
        : [],
});

export function buildAuthUser(
  user: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    roleDef?: RoleInfo;
  },
  properties: { id: string; code: string; name: string }[],
  assignments: { propertyId: string; permissions: string[] }[],
): AuthUser {
  const role = user.roleDef ?? defaultRole(user.role);
  const isGlobal = user.role !== 'STAFF';
  const permissions = rolePermissions(user.role, role.permissions);
  const access: PropertyAccess[] = isGlobal
    ? properties.map((p) => ({
        propertyId: p.id,
        code: p.code,
        name: p.name,
        permissions,
      }))
    : assignments.flatMap((a) => {
        const p = properties.find((x) => x.id === a.propertyId);
        // Izin penugasan tidak pernah melebihi izin perannya.
        return p
          ? [
              {
                propertyId: p.id,
                code: p.code,
                name: p.name,
                permissions: toPermissions(a.permissions).filter((x) =>
                  permissions.includes(x),
                ),
              },
            ]
          : [];
      });
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    roleId: role.id,
    roleName: role.name,
    label: `${user.name} (${role.name})`,
    isGlobal,
    permissions,
    access,
  };
}

/**
 * Cek izin (BR-19).
 * - Dengan propertyId: izin di properti tersebut.
 * - Tanpa propertyId: dimiliki di setidaknya satu properti (untuk akses menu/endpoint daftar).
 */
export function can(
  user: AuthUser,
  perm: Permission,
  propertyId?: string | null,
): boolean {
  if (user.isGlobal) return user.permissions.includes(perm);
  return user.access.some(
    (a) =>
      (!propertyId || a.propertyId === propertyId) &&
      a.permissions.includes(perm),
  );
}

/** Properti yang boleh dilihat. `null` = semua properti (peran global). */
export function propertyScope(user: AuthUser): string[] | null {
  return user.isGlobal ? null : user.access.map((a) => a.propertyId);
}

/** Properti tempat pengguna memiliki izin tertentu. `null` = semua. */
export function propertiesWith(
  user: AuthUser,
  perm: Permission,
): string[] | null {
  if (user.isGlobal) return can(user, perm) ? null : [];
  return user.access
    .filter((a) => a.permissions.includes(perm))
    .map((a) => a.propertyId);
}

/** Klausa Prisma `where` untuk membatasi data ke cakupan properti (dan filter ?property= opsional). */
export function scopeWhere(
  user: AuthUser,
  requested?: string,
  perm?: Permission,
): { propertyId?: string | { in: string[] } } {
  const allowed = perm ? propertiesWith(user, perm) : propertyScope(user);
  if (requested)
    return {
      propertyId:
        allowed === null || allowed.includes(requested)
          ? requested
          : { in: [] },
    };
  return allowed === null ? {} : { propertyId: { in: allowed } };
}

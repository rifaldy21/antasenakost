import type { UserRole } from '@prisma/client';
import { ROLE_PERMISSIONS, type Permission } from './permissions';

/** Penugasan efektif pengguna di satu properti. */
export interface PropertyAccess {
  propertyId: string;
  code: string;
  name: string;
  permissions: Permission[];
}

/**
 * Pengguna yang sedang login, dimuat ulang dari database di setiap request (JwtAuthGuard),
 * sehingga perubahan izin dan penonaktifan akun berlaku seketika.
 */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  /** "Budi (Staff)" — dipakai di audit log dan riwayat. */
  label: string;
  /** Super Admin & Owner: izin berlaku di semua properti. */
  isGlobal: boolean;
  access: PropertyAccess[];
}

export const ROLE_LABEL: Record<UserRole, string> = {
  SUPERADMIN: 'Super Admin',
  OWNER: 'Owner',
  STAFF: 'Staff',
};

export function buildAuthUser(
  user: { id: string; name: string; email: string; role: UserRole },
  properties: { id: string; code: string; name: string }[],
  assignments: { propertyId: string; permissions: string[] }[],
): AuthUser {
  const isGlobal = user.role !== 'STAFF';
  const access: PropertyAccess[] = isGlobal
    ? properties.map((p) => ({
        propertyId: p.id,
        code: p.code,
        name: p.name,
        permissions: ROLE_PERMISSIONS[user.role as Exclude<UserRole, 'STAFF'>],
      }))
    : assignments.flatMap((a) => {
        const p = properties.find((x) => x.id === a.propertyId);
        return p
          ? [
              {
                propertyId: p.id,
                code: p.code,
                name: p.name,
                permissions: a.permissions as Permission[],
              },
            ]
          : [];
      });
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    label: `${user.name} (${ROLE_LABEL[user.role]})`,
    isGlobal,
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
  if (user.isGlobal)
    return ROLE_PERMISSIONS[user.role as Exclude<UserRole, 'STAFF'>].includes(
      perm,
    );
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

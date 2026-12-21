import { Injectable } from '@nestjs/common';
import type { Prisma, Role, UserRole } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { rolePermissions, type AuthUser } from '../auth/auth-user';
import {
  PERMISSION_LABEL,
  STAFF_PERMISSIONS,
  type Permission,
} from '../auth/permissions';
import { AppException } from '../common/http/http-exception.filter';
import { PrismaService } from '../prisma/prisma.service';
import {
  compareRoles,
  PERMISSION_CATALOG,
  permissionsOutsideScope,
  roleKind,
} from './role-rules';
import type { CreateRoleDto, UpdateRoleDto } from './roles.dto';

type Tx = Prisma.TransactionClient;

/** Bentuk respons satu peran. */
const present = (r: Role & { _count: { users: number } }) => ({
  id: r.id,
  key: r.key,
  name: r.name,
  description: r.description,
  scope: r.scope,
  permissions: rolePermissions(r.key ?? 'STAFF', r.permissions),
  /** Peran bawaan tidak bisa dihapus; Super Admin juga tidak bisa diubah izinnya. */
  isSystem: r.key !== null,
  locked: r.key === 'SUPERADMIN',
  userCount: r._count.users,
});

const labels = (perms: readonly string[]) =>
  perms.map((p) => PERMISSION_LABEL[p as Permission] ?? p).join(', ');

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const rows = await this.prisma.role.findMany({
      include: { _count: { select: { users: true } } },
    });
    return {
      roles: rows.sort(compareRoles).map(present),
      permissions: PERMISSION_CATALOG,
    };
  }

  async get(id: string, db: Tx | PrismaService = this.prisma) {
    const role = await db.role.findUnique({
      where: { id },
      include: { _count: { select: { users: true } } },
    });
    if (!role)
      throw new AppException(404, 'NOT_FOUND', 'Peran tidak ditemukan.');
    return role;
  }

  async byKey(key: UserRole) {
    const role = await this.prisma.role.findUnique({
      where: { key },
      include: { _count: { select: { users: true } } },
    });
    if (!role)
      throw new AppException(404, 'NOT_FOUND', 'Peran bawaan tidak ditemukan.');
    return role;
  }

  async create(actor: AuthUser, dto: CreateRoleDto, ip?: string) {
    this.assertScope(dto.scope, dto.permissions);
    await this.assertNameFree(dto.name);
    return this.prisma.$transaction(async (tx) => {
      const role = await tx.role.create({
        data: {
          name: dto.name,
          description: dto.description ?? null,
          scope: dto.scope,
          permissions: dto.permissions,
        },
        include: { _count: { select: { users: true } } },
      });
      await this.audit.record(
        {
          actor,
          action: 'Tambah peran',
          entity: 'Role',
          entityId: role.id,
          summary: `${role.name} · ${scopeText(role.scope)} · ${labels(role.permissions) || 'tanpa izin'}`,
          after: present(role),
          ip,
        },
        tx,
      );
      return present(role);
    });
  }

  /**
   * Ubah peran. Izin yang dicabut dari peran PROPERTY ikut dicabut dari penugasan semua
   * penggunanya. Perubahan berlaku seketika karena izin dimuat ulang di setiap request.
   */
  async update(actor: AuthUser, id: string, dto: UpdateRoleDto, ip?: string) {
    const before = await this.get(id);
    if (before.key === 'SUPERADMIN' && (dto.permissions || dto.scope))
      throw new AppException(
        422,
        'ROLE_LOCKED',
        'Izin Super Admin selalu penuh dan tidak bisa diubah.',
      );
    if (before.key && dto.name !== undefined && dto.name !== before.name)
      throw new AppException(
        422,
        'ROLE_LOCKED',
        'Nama peran bawaan tidak bisa diubah.',
      );
    if (dto.scope && dto.scope !== before.scope) {
      if (before.key)
        throw new AppException(
          422,
          'ROLE_LOCKED',
          'Cakupan peran bawaan tidak bisa diubah.',
        );
      if (before._count.users)
        throw new AppException(
          409,
          'ROLE_IN_USE',
          `Cakupan tidak bisa diubah karena peran dipakai ${before._count.users} pengguna. Pindahkan penggunanya ke peran lain dulu.`,
        );
    }
    const scope = dto.scope ?? before.scope;
    const permissions = dto.permissions ?? (before.permissions as Permission[]);
    this.assertScope(scope, permissions);
    if (dto.name && dto.name !== before.name)
      await this.assertNameFree(dto.name);

    const removed = before.permissions.filter(
      (p) => !permissions.includes(p as Permission),
    );
    return this.prisma.$transaction(async (tx) => {
      const role = await tx.role.update({
        where: { id },
        data: {
          name: dto.name,
          description: dto.description,
          scope,
          permissions,
        },
        include: { _count: { select: { users: true } } },
      });
      const trimmed =
        scope === 'PROPERTY' && removed.length
          ? await this.trimAssignments(tx, id, permissions)
          : 0;
      await this.audit.record(
        {
          actor,
          action: 'Ubah peran',
          entity: 'Role',
          entityId: id,
          summary: removed.length
            ? `${role.name}: dicabut ${labels(removed)}${trimmed ? ` (${trimmed} penugasan disesuaikan)` : ''}`
            : `${role.name}: ${labels(permissions) || 'tanpa izin'}`,
          before: present(before),
          after: present(role),
          ip,
        },
        tx,
      );
      return { ...present(role), trimmedAssignments: trimmed };
    });
  }

  async remove(actor: AuthUser, id: string, ip?: string) {
    const role = await this.get(id);
    if (role.key)
      throw new AppException(
        422,
        'ROLE_LOCKED',
        'Peran bawaan tidak bisa dihapus.',
      );
    if (role._count.users)
      throw new AppException(
        409,
        'ROLE_IN_USE',
        `Peran masih dipakai ${role._count.users} pengguna. Pindahkan penggunanya ke peran lain dulu.`,
      );
    const policy = await this.prisma.paymentApprovalPolicy.findUnique({
      where: { id: 1 },
    });
    const inPolicy = (
      (policy?.levels ?? []) as unknown as { roleIds?: string[] }[]
    ).some((l) => l.roleIds?.includes(id));
    const pendingSteps = await this.prisma.paymentApprovalStep.count({
      where: { status: 'PENDING', roleIds: { has: id } },
    });
    if (inPolicy || pendingSteps)
      throw new AppException(
        409,
        'ROLE_IN_APPROVAL',
        inPolicy
          ? 'Peran ini dipakai di tingkat persetujuan pembayaran. Keluarkan dulu dari pengaturan persetujuan.'
          : `Peran ini masih menunggu memutus ${pendingSteps} tahap persetujuan pembayaran.`,
      );
    await this.prisma.$transaction(async (tx) => {
      await tx.role.delete({ where: { id } });
      await this.audit.record(
        {
          actor,
          action: 'Hapus peran',
          entity: 'Role',
          entityId: id,
          summary: role.name,
          before: present(role),
          ip,
        },
        tx,
      );
    });
    return { deleted: true };
  }

  // ─── Kompatibilitas: batas izin Staff = izin peran Staff (S1-05) ───

  async staffCeiling() {
    const staff = await this.byKey('STAFF');
    return {
      permissions: rolePermissions('STAFF', staff.permissions),
      available: STAFF_PERMISSIONS,
    };
  }

  async setStaffCeiling(
    actor: AuthUser,
    permissions: Permission[],
    ip?: string,
  ) {
    const staff = await this.byKey('STAFF');
    const r = await this.update(actor, staff.id, { permissions }, ip);
    return {
      permissions: r.permissions,
      trimmedAssignments: r.trimmedAssignments,
    };
  }

  /** Jenis akses untuk pengguna yang diberi peran ini. */
  kindOf(role: Pick<Role, 'key' | 'scope'>) {
    return roleKind(role);
  }

  private async trimAssignments(tx: Tx, roleId: string, keep: string[]) {
    const rows = await tx.staffAssignment.findMany({
      where: { user: { roleId } },
    });
    let n = 0;
    for (const r of rows) {
      const next = r.permissions.filter((p) => keep.includes(p));
      if (next.length === r.permissions.length) continue;
      await tx.staffAssignment.update({
        where: {
          userId_propertyId: { userId: r.userId, propertyId: r.propertyId },
        },
        data: { permissions: next },
      });
      n++;
    }
    return n;
  }

  private assertScope(scope: Role['scope'], permissions: readonly string[]) {
    const outside = permissionsOutsideScope(scope, permissions);
    if (outside.length)
      throw new AppException(
        422,
        'PERMISSION_OUT_OF_SCOPE',
        `Izin berikut hanya untuk peran yang berlaku di semua properti: ${labels(outside)}.`,
        { permissions: outside },
      );
  }

  private async assertNameFree(name: string) {
    const taken = await this.prisma.role.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
      select: { id: true },
    });
    if (taken)
      throw new AppException(
        409,
        'ROLE_NAME_TAKEN',
        `Peran "${name}" sudah ada.`,
      );
  }
}

const scopeText = (s: Role['scope']) =>
  s === 'GLOBAL' ? 'semua properti' : 'per properti';

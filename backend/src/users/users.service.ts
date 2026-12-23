import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { AuditService } from '../audit/audit.service';
import { PORTAL_CONTRACT_STATUSES } from '../auth/auth-user.loader';
import { rolePermissions, type AuthUser } from '../auth/auth-user';
import { AuthService } from '../auth/auth.service';
import { PERMISSION_LABEL, type Permission } from '../auth/permissions';
import { AppException } from '../common/http/http-exception.filter';
import { PrismaService } from '../prisma/prisma.service';
import { RolesService } from './roles.service';
import type {
  CreateUserDto,
  SetAssignmentsDto,
  UpdateUserDto,
} from './users.dto';

const USER_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  roleId: true,
  roleDef: { select: { name: true, scope: true } },
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  passwordHash: true,
  assignments: {
    select: {
      propertyId: true,
      permissions: true,
      property: { select: { code: true, name: true } },
    },
  },
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof USER_SELECT }>;

/** Bentuk respons: tanpa hash password, dengan status aktivasi. */
const present = ({ passwordHash, assignments, roleDef, ...u }: UserRow) => ({
  ...u,
  roleName: roleDef.name,
  /** GLOBAL = semua properti; PROPERTY = sesuai penugasan. */
  roleScope: roleDef.scope,
  activated: passwordHash !== null,
  assignments: assignments.map((a) => ({
    propertyId: a.propertyId,
    code: a.property.code,
    name: a.property.name,
    permissions: a.permissions,
  })),
});

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    private readonly roles: RolesService,
  ) {}

  async list() {
    const rows = await this.prisma.user.findMany({
      select: USER_SELECT,
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });
    return rows.map(present);
  }

  async create(actor: AuthUser, dto: CreateUserDto, ip?: string) {
    const exists = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (exists)
      throw new AppException(
        409,
        'EMAIL_TAKEN',
        `Email ${dto.email} sudah dipakai.`,
      );
    const role = await this.resolveRole(dto);
    const passwordHash = await argon2.hash(dto.password);
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: dto.name,
          email: dto.email,
          phone: dto.phone,
          passwordHash,
          roleId: role.id,
          role: this.roles.kindOf(role),
        },
        select: USER_SELECT,
      });
      await this.audit.record(
        {
          actor,
          action: 'Tambah pengguna',
          entity: 'User',
          entityId: user.id,
          summary: `${user.name} · ${user.roleDef.name} · ${user.email}`,
          after: present(user),
          ip,
        },
        tx,
      );
      return present(user);
    });
  }

  // ─── Akun portal penghuni (dikelola Super Admin di Pengguna & Akses) ───

  /** Penghuni yang punya email login portal, beserta kamar aktif dan status aksesnya. */
  async listTenantAccounts() {
    const rows = await this.prisma.tenant.findMany({
      where: { email: { not: null } },
      orderBy: { fullName: 'asc' },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        status: true,
        passwordHash: true,
        contracts: {
          where: { status: { in: [...PORTAL_CONTRACT_STATUSES] } },
          orderBy: { startDate: 'desc' },
          take: 1,
          select: {
            room: {
              select: {
                number: true,
                property: { select: { code: true, name: true } },
              },
            },
          },
        },
        refreshTokens: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { createdAt: true },
        },
      },
    });
    return rows.map(({ passwordHash, contracts, refreshTokens, ...t }) => {
      const room = contracts[0]?.room;
      return {
        ...t,
        email: t.email!,
        hasPassword: passwordHash !== null,
        /** Portal hanya bisa dipakai selama kontrak berjalan dan tidak di-blacklist. */
        canLogin: passwordHash !== null && !!room && t.status !== 'BLACKLISTED',
        room: room
          ? {
              number: room.number,
              propertyCode: room.property.code,
              propertyName: room.property.name,
            }
          : null,
        lastLoginAt: refreshTokens[0]?.createdAt ?? null,
      };
    });
  }

  /** Super Admin mengisi password portal penghuni secara langsung; sesi lamanya dicabut. */
  async setTenantPassword(
    actor: AuthUser,
    tenantId: string,
    password: string,
    ip?: string,
  ) {
    const t = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        fullName: true,
        email: true,
        status: true,
        propertyId: true,
      },
    });
    if (!t)
      throw new AppException(404, 'NOT_FOUND', 'Penghuni tidak ditemukan.');
    if (!t.email)
      throw new AppException(
        422,
        'EMAIL_REQUIRED',
        'Isi email penghuni terlebih dahulu (menu Tenant → Edit data).',
      );
    if (t.status === 'BLACKLISTED')
      throw new AppException(
        422,
        'TENANT_BLACKLISTED',
        'Penghuni di daftar hitam tidak bisa mengakses portal.',
      );
    const passwordHash = await argon2.hash(password);
    await this.prisma.$transaction(async (tx) => {
      await tx.tenant.update({
        where: { id: tenantId },
        data: { passwordHash },
      });
      await tx.refreshToken.updateMany({
        where: { tenantId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.audit.record(
        {
          actor,
          action: 'Ubah password portal penghuni',
          entity: 'Tenant',
          entityId: tenantId,
          summary: `${t.fullName} · ${t.email}`,
          propertyId: t.propertyId,
          ip,
        },
        tx,
      );
    });
    return { updated: true };
  }

  /** Super Admin mengganti password pengguna secara langsung; semua sesi lama dicabut. */
  async setPassword(
    actor: AuthUser,
    id: string,
    password: string,
    ip?: string,
  ) {
    const user = await this.get(id);
    const passwordHash = await argon2.hash(password);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { passwordHash } });
      await this.auth.revokeAll(id, tx);
      await this.audit.record(
        {
          actor,
          action: 'Ubah password pengguna',
          entity: 'User',
          entityId: id,
          summary: user.email,
          ip,
        },
        tx,
      );
    });
    return { updated: true };
  }

  async update(actor: AuthUser, id: string, dto: UpdateUserDto, ip?: string) {
    const before = await this.get(id);
    const role = dto.roleId || dto.role ? await this.resolveRole(dto) : null;
    const roleChanged = !!role && role.id !== before.roleId;
    const kind = role ? this.roles.kindOf(role) : before.role;
    if (id === actor.id && (dto.isActive === false || roleChanged)) {
      throw new AppException(
        422,
        'SELF_LOCKOUT',
        'Anda tidak bisa menonaktifkan akun sendiri atau mengubah peran sendiri.',
      );
    }
    if (
      before.role === 'SUPERADMIN' &&
      (dto.isActive === false || kind !== 'SUPERADMIN')
    ) {
      await this.ensureAnotherSuperadmin(id);
    }
    const after = await this.prisma.$transaction(async (tx) => {
      // Peran global → penugasan tidak relevan lagi; peran per properti lain → izin dipangkas
      // ke batas peran barunya. Peran berubah atau nonaktif → semua sesi dicabut.
      if (roleChanged && kind !== 'STAFF')
        await tx.staffAssignment.deleteMany({ where: { userId: id } });
      if (roleChanged && kind === 'STAFF') {
        const keep = rolePermissions(kind, role.permissions);
        const rows = await tx.staffAssignment.findMany({
          where: { userId: id },
        });
        for (const r of rows)
          await tx.staffAssignment.update({
            where: {
              userId_propertyId: { userId: id, propertyId: r.propertyId },
            },
            data: {
              permissions: r.permissions.filter((p) =>
                keep.includes(p as Permission),
              ),
            },
          });
      }
      const after = await tx.user.update({
        where: { id },
        data: {
          name: dto.name,
          phone: dto.phone,
          isActive: dto.isActive,
          ...(role ? { roleId: role.id, role: kind } : {}),
        },
        select: USER_SELECT,
      });
      if (dto.isActive === false || roleChanged)
        await this.auth.revokeAll(id, tx);
      const action =
        dto.isActive === false
          ? 'Nonaktifkan pengguna'
          : dto.isActive === true && !before.isActive
            ? 'Aktifkan pengguna'
            : roleChanged
              ? 'Ubah peran pengguna'
              : 'Ubah pengguna';
      await this.audit.record(
        {
          actor,
          action,
          entity: 'User',
          entityId: id,
          summary: roleChanged
            ? `${after.name}: ${before.roleDef.name} → ${after.roleDef.name}`
            : after.name,
          before: present(before),
          after: present(after),
          ip,
        },
        tx,
      );
      return after;
    });
    return present(after);
  }

  async resendPasswordLink(actor: AuthUser, id: string, ip?: string) {
    const user = await this.get(id);
    if (!user.isActive)
      throw new AppException(
        422,
        'ACCOUNT_INACTIVE',
        'Aktifkan akun terlebih dahulu.',
      );
    const purpose = user.passwordHash ? 'RESET' : 'INVITE';
    const token = await this.prisma.$transaction(async (tx) => {
      const token = await this.auth.createPasswordToken(
        { userId: id },
        purpose,
        tx,
      );
      await this.audit.record(
        {
          actor,
          action:
            purpose === 'RESET'
              ? 'Kirim reset password'
              : 'Kirim ulang undangan',
          entity: 'User',
          entityId: id,
          summary: user.email,
          ip,
        },
        tx,
      );
      return token;
    });
    const mail = await this.auth.sendPasswordLink(
      user.email,
      user.name,
      token,
      purpose,
    );
    if (!mail.ok)
      throw new AppException(
        422,
        'MAIL_FAILED',
        `Email ke ${user.email} gagal dikirim: ${mail.error}. Periksa pengaturan SMTP di server.`,
      );
    return { sent: true, purpose };
  }

  /** S1-04: ganti seluruh penugasan. Izin tidak boleh melebihi izin peran pengguna (S1-05). */
  async setAssignments(
    actor: AuthUser,
    id: string,
    dto: SetAssignmentsDto,
    ip?: string,
  ) {
    const user = await this.get(id);
    if (user.role !== 'STAFF')
      throw new AppException(
        422,
        'NOT_STAFF',
        'Penugasan per properti hanya untuk peran yang berlaku per properti.',
      );
    const ids = dto.assignments.map((a) => a.propertyId);
    if (new Set(ids).size !== ids.length)
      throw new AppException(
        422,
        'DUPLICATE_PROPERTY',
        'Satu properti hanya boleh muncul sekali.',
      );
    const found = await this.prisma.property.count({
      where: { id: { in: ids } },
    });
    if (found !== ids.length)
      throw new AppException(
        422,
        'PROPERTY_NOT_FOUND',
        'Ada properti yang tidak ditemukan.',
      );
    const role = await this.roles.get(user.roleId);
    const ceiling = rolePermissions(role.key ?? 'STAFF', role.permissions);
    const above = [
      ...new Set(
        dto.assignments.flatMap((a) =>
          a.permissions.filter((p) => !ceiling.includes(p)),
        ),
      ),
    ];
    if (above.length) {
      throw new AppException(
        422,
        'PERMISSION_ABOVE_CEILING',
        `Izin melebihi batas peran ${role.name}: ${above.map((p) => PERMISSION_LABEL[p]).join(', ')}.`,
        { permissions: above },
      );
    }

    const after = await this.prisma.$transaction(async (tx) => {
      await tx.staffAssignment.deleteMany({ where: { userId: id } });
      if (dto.assignments.length)
        await tx.staffAssignment.createMany({
          data: dto.assignments.map((a) => ({ userId: id, ...a })),
        });
      const after = await tx.user.findUniqueOrThrow({
        where: { id },
        select: USER_SELECT,
      });
      await this.audit.record(
        {
          actor,
          action: 'Ubah penugasan staff',
          entity: 'StaffAssignment',
          entityId: id,
          summary: `${user.name}: ${
            present(after)
              .assignments.map(
                (a) => `${a.code} (${a.permissions.length} izin)`,
              )
              .join(', ') || 'tanpa penugasan'
          }`,
          before: present(user).assignments,
          after: present(after).assignments,
          ip,
        },
        tx,
      );
      return after;
    });
    return present(after);
  }

  private async get(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: USER_SELECT,
    });
    if (!user)
      throw new AppException(404, 'NOT_FOUND', 'Pengguna tidak ditemukan.');
    return user;
  }

  /** Peran dari roleId, atau dari kunci peran bawaan (kompatibilitas API lama). */
  private async resolveRole(dto: { roleId?: string; role?: string }) {
    const role = dto.roleId
      ? await this.prisma.role.findUnique({ where: { id: dto.roleId } })
      : dto.role
        ? await this.prisma.role.findUnique({
            where: { key: dto.role as 'SUPERADMIN' | 'OWNER' | 'STAFF' },
          })
        : null;
    if (!role)
      throw new AppException(
        422,
        dto.roleId || dto.role ? 'ROLE_NOT_FOUND' : 'ROLE_REQUIRED',
        dto.roleId || dto.role
          ? 'Peran tidak ditemukan.'
          : 'Pilih peran pengguna.',
      );
    return role;
  }

  private async ensureAnotherSuperadmin(exceptId: string) {
    const others = await this.prisma.user.count({
      where: { role: 'SUPERADMIN', isActive: true, id: { not: exceptId } },
    });
    if (!others)
      throw new AppException(
        422,
        'LAST_SUPERADMIN',
        'Harus ada minimal satu Super Admin aktif.',
      );
  }
}

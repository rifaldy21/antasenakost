import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { ROLE_LABEL, type AuthUser } from '../auth/auth-user';
import { AuthService } from '../auth/auth.service';
import { STAFF_PERMISSIONS, type Permission } from '../auth/permissions';
import { AppException } from '../common/http/http-exception.filter';
import type { Env } from '../config/env';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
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
const present = ({ passwordHash, assignments, ...u }: UserRow) => ({
  ...u,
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
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    private readonly mail: MailService,
    config: ConfigService<Env, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
  }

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
    const { user, token } = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: dto, select: USER_SELECT });
      const token = await this.auth.createPasswordToken(user.id, 'INVITE', tx);
      await this.audit.record(
        {
          actor,
          action: 'Tambah pengguna',
          entity: 'User',
          entityId: user.id,
          summary: `${user.name} · ${ROLE_LABEL[user.role]} · ${user.email}`,
          after: present(user),
          ip,
        },
        tx,
      );
      return { user, token };
    });
    await this.sendPasswordLink(user.email, user.name, token, 'INVITE');
    return present(user);
  }

  async update(actor: AuthUser, id: string, dto: UpdateUserDto, ip?: string) {
    const before = await this.get(id);
    if (
      id === actor.id &&
      (dto.isActive === false || (dto.role && dto.role !== before.role))
    ) {
      throw new AppException(
        422,
        'SELF_LOCKOUT',
        'Anda tidak bisa menonaktifkan akun sendiri atau mengubah peran sendiri.',
      );
    }
    if (
      before.role === 'SUPERADMIN' &&
      (dto.isActive === false || (dto.role && dto.role !== 'SUPERADMIN'))
    ) {
      await this.ensureAnotherSuperadmin(id);
    }
    const after = await this.prisma.$transaction(async (tx) => {
      const after = await tx.user.update({
        where: { id },
        data: dto,
        select: USER_SELECT,
      });
      // Peran berubah dari Staff → penugasan tidak relevan lagi. Nonaktif → semua sesi dicabut.
      if (before.role === 'STAFF' && after.role !== 'STAFF')
        await tx.staffAssignment.deleteMany({ where: { userId: id } });
      if (dto.isActive === false || (dto.role && dto.role !== before.role))
        await this.auth.revokeAll(id, tx);
      const action =
        dto.isActive === false
          ? 'Nonaktifkan pengguna'
          : dto.isActive === true && !before.isActive
            ? 'Aktifkan pengguna'
            : 'Ubah pengguna';
      await this.audit.record(
        {
          actor,
          action,
          entity: 'User',
          entityId: id,
          summary: after.name,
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
      const token = await this.auth.createPasswordToken(id, purpose, tx);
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
    await this.sendPasswordLink(user.email, user.name, token, purpose);
    return { sent: true, purpose };
  }

  /** S1-04: ganti seluruh penugasan staff. Izin tidak boleh melebihi batas peran Staff (S1-05). */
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
        'Penugasan per properti hanya untuk peran Staff.',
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
    const ceiling = await this.getCeiling();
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
        `Izin melebihi batas peran Staff: ${above.join(', ')}.`,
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

  async getCeiling(): Promise<Permission[]> {
    const row = await this.prisma.staffPermissionCeiling.findUnique({
      where: { id: 1 },
    });
    return (row?.permissions as Permission[] | undefined) ?? STAFF_PERMISSIONS;
  }

  /** S1-05: menurunkan batas otomatis mencabut izin yang melebihi batas dari semua staff. */
  async setCeiling(actor: AuthUser, permissions: Permission[], ip?: string) {
    const before = await this.getCeiling();
    const removed = before.filter((p) => !permissions.includes(p));
    return this.prisma.$transaction(async (tx) => {
      await tx.staffPermissionCeiling.upsert({
        where: { id: 1 },
        create: { id: 1, permissions },
        update: { permissions },
      });
      let trimmed = 0;
      if (removed.length) {
        const rows = await tx.staffAssignment.findMany({
          where: { permissions: { hasSome: removed } },
        });
        for (const r of rows) {
          await tx.staffAssignment.update({
            where: {
              userId_propertyId: { userId: r.userId, propertyId: r.propertyId },
            },
            data: {
              permissions: r.permissions.filter((p) =>
                permissions.includes(p as Permission),
              ),
            },
          });
        }
        trimmed = rows.length;
      }
      await this.audit.record(
        {
          actor,
          action: 'Ubah batas izin Staff',
          entity: 'StaffPermissionCeiling',
          summary: removed.length
            ? `Dicabut: ${removed.join(', ')} (${trimmed} penugasan disesuaikan)`
            : `Diizinkan: ${permissions.join(', ')}`,
          before,
          after: permissions,
          ip,
        },
        tx,
      );
      return { permissions, trimmedAssignments: trimmed };
    });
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

  private sendPasswordLink(
    email: string,
    name: string,
    token: string,
    purpose: 'INVITE' | 'RESET',
  ) {
    const link = `${this.appUrl}/set-password?token=${token}`;
    return this.mail.send({
      to: email,
      subject:
        purpose === 'INVITE'
          ? 'Undangan akun Antasena Smart Kost'
          : 'Atur ulang password Antasena Smart Kost',
      text:
        purpose === 'INVITE'
          ? `Halo ${name},\n\nAnda ditambahkan sebagai pengguna Antasena Smart Kost. Buat password Anda lewat tautan berikut (berlaku 72 jam):\n${link}\n\nAbaikan email ini bila Anda tidak merasa didaftarkan.`
          : `Halo ${name},\n\nGunakan tautan berikut untuk mengatur ulang password Anda (berlaku 2 jam):\n${link}\n\nAbaikan email ini bila Anda tidak meminta reset password.`,
    });
  }
}

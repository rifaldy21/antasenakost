import { Injectable, OnModuleInit } from '@nestjs/common';
import { Prisma, type Tenant } from '@prisma/client';
import { ApprovalsService } from '../approvals/approvals.service';
import { AuditService } from '../audit/audit.service';
import { can, propertyScope, type AuthUser } from '../auth/auth-user';
import { PiiCipher } from '../common/crypto/pii';
import { AppException } from '../common/http/http-exception.filter';
import { paginate, toSkipTake } from '../common/http/pagination';
import { BLOCKING_STATUSES } from '../contracts/contract-rules';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  BlacklistDto,
  CreateTenantDto,
  TenantDocument,
  TenantQueryDto,
  UpdateTenantDto,
} from './tenants.dto';

type Tx = Prisma.TransactionClient;

/** Tagihan yang dihitung sebagai tunggakan/berjalan. */
const OPEN_INVOICE = ['UNPAID', 'PENDING', 'OVERDUE'] as const;

const PROPERTY = { select: { id: true, code: true, name: true } } as const;

const LIST_SELECT = {
  id: true,
  fullName: true,
  nikLast4: true,
  phone: true,
  status: true,
  blacklistReason: true,
  blacklistedAt: true,
  createdAt: true,
  property: PROPERTY,
  contracts: {
    where: { status: { in: BLOCKING_STATUSES } },
    orderBy: { startDate: 'desc' },
    take: 1,
    select: {
      id: true,
      number: true,
      status: true,
      startDate: true,
      endDate: true,
      room: { select: { id: true, number: true, property: PROPERTY } },
    },
  },
} satisfies Prisma.TenantSelect;

type ListRow = Prisma.TenantGetPayload<{ select: typeof LIST_SELECT }>;

/** NIK tidak pernah dikirim utuh: cukup 4 digit terakhir (NFR-04). */
export const maskedNik = (last4: string) => `************${last4}`;
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
const label = (t: { fullName: string; nikLast4: string }) =>
  `${t.fullName} · NIK ···${t.nikLast4}`;

/** Tenant (FR-M4): daftar, detail, pendaftaran, cek NIK, edit, blacklist. */
@Injectable()
export class TenantsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalsService,
    private readonly files: FilesService,
    private readonly pii: PiiCipher,
  ) {}

  onModuleInit() {
    // S3-03: blacklist yang diajukan staff dijalankan saat Owner menyetujui (BR-18).
    this.approvals.register('BLACKLIST', {
      onApproved: async (req, tx, actor) => {
        const tenant = await tx.tenant.findUnique({
          where: { id: req.subjectId },
        });
        if (!tenant || tenant.status === 'BLACKLISTED') return;
        await this.applyBlacklist(tx, tenant, req.reason, actor, undefined, {
          approvalNumber: req.number,
          propertyId: req.propertyId,
        });
      },
    });
  }

  // ─── Daftar & detail (S3-01) ───

  async list(user: AuthUser, q: TenantQueryDto) {
    const where: Prisma.TenantWhereInput = {
      AND: [
        this.scopeWhere(user, q.property),
        q.status ? { status: q.status } : {},
        q.q ? this.searchWhere(q.q) : {},
      ],
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.tenant.findMany({
        where,
        select: LIST_SELECT,
        orderBy: [{ fullName: 'asc' }],
        ...toSkipTake(q),
      }),
      this.prisma.tenant.count({ where }),
    ]);
    const outstanding = await this.outstanding(rows.map((r) => r.id));
    return paginate(
      rows.map((r) => this.presentListItem(r, outstanding.get(r.id))),
      total,
      q,
    );
  }

  async get(user: AuthUser, id: string) {
    const t = await this.prisma.tenant.findUnique({
      where: { id },
      select: {
        ...LIST_SELECT,
        emergencyName: true,
        emergencyPhone: true,
        ktpPhotoId: true,
        selfiePhotoId: true,
        updatedAt: true,
      },
    });
    if (!t) throw this.notFound();
    const history = await this.prisma.contract.findMany({
      where: { tenantId: id },
      orderBy: { startDate: 'desc' },
      select: {
        id: true,
        number: true,
        status: true,
        startDate: true,
        endDate: true,
        monthlyRent: true,
        room: { select: { id: true, number: true, property: PROPERTY } },
      },
    });
    const props = this.propertyIds(t, history);
    this.assertVisible(user, props);
    const outstanding = await this.outstanding([id]);
    const pendingBlacklist = await this.prisma.approvalRequest.findFirst({
      where: { type: 'BLACKLIST', subjectId: id, status: 'PENDING' },
      select: { id: true, number: true },
    });
    const { emergencyName, emergencyPhone, ktpPhotoId, selfiePhotoId } = t;
    return {
      ...this.presentListItem(t, outstanding.get(id)),
      emergencyName,
      emergencyPhone,
      hasKtpPhoto: !!ktpPhotoId,
      hasSelfiePhoto: !!selfiePhotoId,
      updatedAt: t.updatedAt,
      contracts: history.map((c) => ({
        ...c,
        startDate: dateOnly(c.startDate),
        endDate: dateOnly(c.endDate),
      })),
      pendingBlacklist,
      canEdit: props.some((p) => can(user, 'tenant.create', p)),
      blacklistMode:
        t.status === 'BLACKLISTED'
          ? null
          : can(user, 'tenant.blacklist')
            ? 'DIRECT'
            : props.some((p) => can(user, 'tenant.blacklist.request', p))
              ? 'REQUEST'
              : null,
    };
  }

  /**
   * URL sementara foto KTP/foto diri. Setiap akses dicatat di audit log (S3-01, NFR-04);
   * endpoint file umum menolak file KTP/selfie milik tenant.
   */
  async documentUrl(
    user: AuthUser,
    id: string,
    kind: TenantDocument,
    ip?: string,
  ) {
    const t = await this.loadWithProps(id);
    this.assertVisible(user, t.props);
    const fileId = kind === 'ktp' ? t.ktpPhotoId : t.selfiePhotoId;
    if (!fileId)
      throw new AppException(
        404,
        'NOT_FOUND',
        kind === 'ktp' ? 'Foto KTP belum ada.' : 'Foto diri belum ada.',
      );
    await this.audit.record({
      actor: user,
      action: kind === 'ktp' ? 'Lihat foto KTP' : 'Lihat foto diri',
      entity: 'Tenant',
      entityId: id,
      summary: label(t),
      propertyId: t.propertyId ?? t.props[0] ?? null,
      ip,
    });
    return this.files.downloadUrl(fileId);
  }

  // ─── Pendaftaran & cek NIK (S3-02) ───

  /** FR-M4-04: cek lintas semua properti. Data yang dikembalikan minimal (tanpa NIK). */
  async checkNik(user: AuthUser, nik: string) {
    if (!can(user, 'tenant.create') && !can(user, 'booking.create'))
      throw new AppException(
        403,
        'FORBIDDEN',
        'Anda tidak memiliki izin untuk tindakan ini.',
      );
    const t = await this.prisma.tenant.findUnique({
      where: { nikHash: this.pii.blindIndex(nik) },
      select: {
        id: true,
        fullName: true,
        phone: true,
        status: true,
        blacklistReason: true,
        propertyId: true,
        contracts: { select: { room: { select: { propertyId: true } } } },
      },
    });
    if (!t) return { registered: false, tenant: null };
    const props = this.propertyIds(t, t.contracts);
    return {
      registered: true,
      tenant: {
        id: t.id,
        fullName: t.fullName,
        phoneMasked: t.phone.slice(0, 4) + '****' + t.phone.slice(-4),
        status: t.status,
        blacklisted: t.status === 'BLACKLISTED',
        blacklistReason: t.blacklistReason,
        inScope: this.isVisible(user, props),
      },
    };
  }

  async create(actor: AuthUser, dto: CreateTenantDto, ip?: string) {
    if (!can(actor, 'tenant.create', dto.propertyId)) throw this.forbidden();
    await this.files.assertAttachable([dto.ktpPhotoId], 'ktp');
    await this.files.assertAttachable([dto.selfiePhotoId], 'selfie');
    const nikHash = this.pii.blindIndex(dto.nik);
    await this.assertUnique(nikHash, dto.phone);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.tenant.create({
          data: {
            propertyId: dto.propertyId,
            fullName: dto.fullName,
            nikEncrypted: this.pii.encrypt(dto.nik),
            nikHash,
            nikLast4: dto.nik.slice(-4),
            phone: dto.phone,
            emergencyName: dto.emergencyName || null,
            emergencyPhone: dto.emergencyPhone || null,
            ktpPhotoId: dto.ktpPhotoId,
            selfiePhotoId: dto.selfiePhotoId,
            createdById: actor.id,
          },
        });
        await this.audit.record(
          {
            actor,
            action: 'Daftarkan tenant',
            entity: 'Tenant',
            entityId: row.id,
            summary: label(row),
            after: this.auditView(row),
            propertyId: dto.propertyId,
            ip,
          },
          tx,
        );
        return { id: row.id };
      });
    } catch (e) {
      throw this.uniqueError(e) ?? e;
    }
  }

  async update(actor: AuthUser, id: string, dto: UpdateTenantDto, ip?: string) {
    const t = await this.loadWithProps(id);
    if (!t.props.some((p) => can(actor, 'tenant.create', p)))
      throw this.forbidden();
    if (dto.ktpPhotoId && dto.ktpPhotoId !== t.ktpPhotoId)
      await this.files.assertAttachable([dto.ktpPhotoId], 'ktp');
    if (dto.selfiePhotoId && dto.selfiePhotoId !== t.selfiePhotoId)
      await this.files.assertAttachable([dto.selfiePhotoId], 'selfie');

    const data: Prisma.TenantUpdateInput = {};
    if (dto.fullName !== undefined) data.fullName = dto.fullName;
    if (dto.phone !== undefined) data.phone = dto.phone;
    if (dto.emergencyName !== undefined)
      data.emergencyName = dto.emergencyName || null;
    if (dto.emergencyPhone !== undefined)
      data.emergencyPhone = dto.emergencyPhone || null;
    if (dto.ktpPhotoId !== undefined) data.ktpPhotoId = dto.ktpPhotoId;
    if (dto.selfiePhotoId !== undefined) data.selfiePhotoId = dto.selfiePhotoId;
    if (dto.nik !== undefined) {
      const nikHash = this.pii.blindIndex(dto.nik);
      if (nikHash !== t.nikHash) {
        data.nikHash = nikHash;
        data.nikEncrypted = this.pii.encrypt(dto.nik);
        data.nikLast4 = dto.nik.slice(-4);
      }
    }
    await this.assertUnique(
      (data.nikHash as string | undefined) ?? null,
      dto.phone && dto.phone !== t.phone ? dto.phone : null,
      id,
    );
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.tenant.update({ where: { id }, data });
        await this.audit.record(
          {
            actor,
            action: 'Ubah data tenant',
            entity: 'Tenant',
            entityId: id,
            summary: label(row),
            before: this.auditView(t),
            after: this.auditView(row),
            propertyId: t.propertyId ?? t.props[0] ?? null,
            ip,
          },
          tx,
        );
        return { id };
      });
    } catch (e) {
      throw this.uniqueError(e) ?? e;
    }
  }

  // ─── Blacklist (S3-03) ───

  async blacklist(actor: AuthUser, id: string, dto: BlacklistDto, ip?: string) {
    const t = await this.loadWithProps(id);
    this.assertVisible(actor, t.props);
    if (t.status === 'BLACKLISTED')
      throw new AppException(
        409,
        'ALREADY_BLACKLISTED',
        `${t.fullName} sudah masuk blacklist.`,
      );

    // Owner/Super Admin: langsung (FR-M4-05).
    if (can(actor, 'tenant.blacklist')) {
      await this.prisma.$transaction((tx) =>
        this.applyBlacklist(tx, t, dto.reason, actor, ip),
      );
      return { status: 'BLACKLISTED' as const, approval: null };
    }

    // Staff: ajukan ke Owner dengan alasan dan bukti (BR-18).
    const propertyId = [t.propertyId, ...t.props].find(
      (p): p is string => !!p && can(actor, 'tenant.blacklist.request', p),
    );
    if (!propertyId) throw this.forbidden();
    const attachments = dto.attachmentIds ?? [];
    if (!attachments.length)
      throw new AppException(
        422,
        'EVIDENCE_REQUIRED',
        'Lampirkan minimal satu bukti untuk pengajuan blacklist.',
      );
    await this.files.assertAttachable(attachments, 'approval_attachment');
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${id}::uuid FOR UPDATE`;
      const pending = await tx.approvalRequest.findFirst({
        where: { type: 'BLACKLIST', subjectId: id, status: 'PENDING' },
      });
      if (pending)
        throw new AppException(
          409,
          'BLACKLIST_PENDING',
          `Pengajuan blacklist ${t.fullName} sudah ada (${pending.number}).`,
        );
      const approval = await this.approvals.create(
        actor,
        {
          type: 'BLACKLIST',
          subjectType: 'Tenant',
          subjectId: id,
          subjectLabel: label(t),
          payload: { tenantId: id },
          reason: dto.reason,
          attachmentIds: attachments,
          propertyId,
        },
        tx,
      );
      return {
        status: 'PENDING_APPROVAL' as const,
        approval: { id: approval.id, number: approval.number },
      };
    });
  }

  private async applyBlacklist(
    tx: Tx,
    t: Tenant,
    reason: string,
    actor: AuthUser,
    ip?: string,
    via?: { approvalNumber: string; propertyId: string },
  ) {
    const row = await tx.tenant.update({
      where: { id: t.id },
      data: {
        status: 'BLACKLISTED',
        blacklistReason: reason,
        blacklistedAt: new Date(),
      },
    });
    await this.audit.record(
      {
        actor,
        action: 'Blacklist tenant',
        entity: 'Tenant',
        entityId: t.id,
        summary: `${label(t)} — ${reason}${via ? ` (${via.approvalNumber})` : ''}`,
        before: { status: t.status },
        after: { status: row.status, reason },
        propertyId: via?.propertyId ?? t.propertyId,
        ip,
      },
      tx,
    );
  }

  // ─── Bantuan ───

  /** Tenant terlihat bila didaftarkan di, atau punya kontrak di, properti dalam cakupan. */
  /** Dipakai pencarian global (S6-06): cakupan pengguna + kata kunci yang sama dengan daftar tenant. */
  searchScope(user: AuthUser, q: string): Prisma.TenantWhereInput {
    return { AND: [this.scopeWhere(user), this.searchWhere(q)] };
  }

  private scopeWhere(
    user: AuthUser,
    property?: string,
  ): Prisma.TenantWhereInput {
    const allowed = propertyScope(user);
    const ids = property
      ? allowed === null || allowed.includes(property)
        ? [property]
        : []
      : allowed;
    if (ids === null) return {};
    return {
      OR: [
        { propertyId: { in: ids } },
        { contracts: { some: { room: { propertyId: { in: ids } } } } },
      ],
    };
  }

  /** Cari nama, no. HP, 4 digit akhir NIK, atau NIK lengkap (lewat blind index, tanpa dekripsi). */
  private searchWhere(q: string): Prisma.TenantWhereInput {
    const text = q.trim();
    const digits = text.replace(/\D/g, '');
    const or: Prisma.TenantWhereInput[] = [
      { fullName: { contains: text, mode: 'insensitive' } },
    ];
    if (digits.length >= 3) {
      const phone = digits.replace(/^62/, '0');
      or.push({ phone: { contains: phone } });
    }
    if (digits.length === 4) or.push({ nikLast4: digits });
    if (digits.length === 16) or.push({ nikHash: this.pii.blindIndex(digits) });
    return { OR: or };
  }

  private async outstanding(tenantIds: string[]) {
    const out = new Map<string, { count: number; total: number }>();
    if (!tenantIds.length) return out;
    const invoices = await this.prisma.invoice.findMany({
      where: {
        status: { in: [...OPEN_INVOICE] },
        contract: { tenantId: { in: tenantIds } },
      },
      select: {
        total: true,
        status: true,
        contract: { select: { tenantId: true } },
      },
    });
    for (const inv of invoices) {
      const cur = out.get(inv.contract.tenantId) ?? { count: 0, total: 0 };
      out.set(inv.contract.tenantId, {
        count: cur.count + 1,
        total: cur.total + inv.total,
      });
    }
    return out;
  }

  private presentListItem(
    r: ListRow,
    bill: { count: number; total: number } | undefined,
  ) {
    const c = r.contracts[0];
    return {
      id: r.id,
      fullName: r.fullName,
      nikMasked: maskedNik(r.nikLast4),
      phone: r.phone,
      status: r.status,
      blacklistReason: r.blacklistReason,
      blacklistedAt: r.blacklistedAt,
      createdAt: r.createdAt,
      property: r.property,
      currentContract: c
        ? {
            id: c.id,
            number: c.number,
            status: c.status,
            startDate: dateOnly(c.startDate),
            endDate: dateOnly(c.endDate),
            room: { id: c.room.id, number: c.room.number },
            property: c.room.property,
          }
        : null,
      outstanding: bill ?? { count: 0, total: 0 },
    };
  }

  private propertyIds(
    t: { propertyId?: string | null; property?: { id: string } | null },
    contracts: { room: { propertyId?: string; property?: { id: string } } }[],
  ): string[] {
    const ids = new Set<string>();
    const own = t.propertyId ?? t.property?.id;
    if (own) ids.add(own);
    for (const c of contracts) {
      const p = c.room.propertyId ?? c.room.property?.id;
      if (p) ids.add(p);
    }
    return [...ids];
  }

  private isVisible(user: AuthUser, props: string[]) {
    const scope = propertyScope(user);
    return scope === null || props.some((p) => scope.includes(p));
  }

  private assertVisible(user: AuthUser, props: string[]) {
    // 404, bukan 403: jangan membocorkan keberadaan tenant di properti lain.
    if (!this.isVisible(user, props)) throw this.notFound();
  }

  private async loadWithProps(id: string) {
    const t = await this.prisma.tenant.findUnique({
      where: { id },
      include: {
        contracts: { select: { room: { select: { propertyId: true } } } },
      },
    });
    if (!t) throw this.notFound();
    const { contracts, ...tenant } = t;
    return { ...tenant, props: this.propertyIds(tenant, contracts) };
  }

  /** Cek unik lebih dulu agar pesan error jelas; constraint database tetap jadi penjaga terakhir. */
  private async assertUnique(
    nikHash: string | null,
    phone: string | null,
    exceptId?: string,
  ) {
    if (nikHash) {
      const dup = await this.prisma.tenant.findUnique({ where: { nikHash } });
      if (dup && dup.id !== exceptId)
        throw new AppException(
          409,
          'NIK_TAKEN',
          `NIK sudah terdaftar atas nama ${dup.fullName}.`,
          { tenantId: dup.id },
        );
    }
    if (phone) {
      const dup = await this.prisma.tenant.findUnique({ where: { phone } });
      if (dup && dup.id !== exceptId)
        throw new AppException(
          409,
          'PHONE_TAKEN',
          'No. HP sudah dipakai tenant lain.',
        );
    }
  }

  private uniqueError(e: unknown) {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === 'P2002'
    ) {
      const target = JSON.stringify(e.meta?.target ?? '');
      return target.includes('nik')
        ? new AppException(409, 'NIK_TAKEN', 'NIK sudah terdaftar.')
        : new AppException(
            409,
            'PHONE_TAKEN',
            'No. HP sudah dipakai tenant lain.',
          );
    }
    return null;
  }

  /** Data tenant untuk audit: tanpa NIK (hanya 4 digit akhir). */
  private auditView(t: Tenant) {
    return {
      fullName: t.fullName,
      nikLast4: t.nikLast4,
      phone: t.phone,
      emergencyName: t.emergencyName,
      emergencyPhone: t.emergencyPhone,
      ktpPhotoId: t.ktpPhotoId,
      selfiePhotoId: t.selfiePhotoId,
    };
  }

  private notFound() {
    return new AppException(404, 'NOT_FOUND', 'Tenant tidak ditemukan.');
  }

  private forbidden() {
    return new AppException(
      403,
      'FORBIDDEN',
      'Anda tidak memiliki izin untuk tindakan ini di properti tenant.',
    );
  }
}

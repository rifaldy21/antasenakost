import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Prisma } from '@prisma/client';
import { ROLE_PERMISSIONS, type Permission } from '../auth/permissions';
import type { Principal } from '../auth/decorators';
import { AppException } from '../common/http/http-exception.filter';
import { paginate, toSkipTake } from '../common/http/pagination';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import type {
  NotificationQueryDto,
  PushSubscribeDto,
} from './notifications.dto';
import { PushService } from './push.service';
import {
  maskPhone,
  nextAttemptAt,
  renderWa,
  type WaTemplate,
} from './templates';
import { WaProvider } from './wa-provider';

type Db = PrismaService | Prisma.TransactionClient;

export interface NotifyMessage {
  title: string;
  body: string;
  /** Halaman tujuan saat notifikasi diklik, mis. "/tagihan?i=<id>". */
  link?: string;
}

export interface NotifyOptions {
  /** Kirim juga Web Push ke perangkat yang berlangganan (default true). */
  push?: boolean;
  /** Notifikasi terjadwal: kunci yang sama tidak dibuat dua kali (per kanal & penerima). */
  dedupeKey?: string;
}

const SELECT = {
  id: true,
  title: true,
  body: true,
  link: true,
  readAt: true,
  createdAt: true,
} satisfies Prisma.NotificationSelect;

/** Kanal yang dikirim dispatcher (IN_APP langsung tersimpan sebagai terkirim). */
const OUTBOX_CHANNELS = ['WHATSAPP', 'PUSH'] as const;
/** Lama klaim saat dikirim, agar dua dispatcher tidak mengirim baris yang sama. */
const CLAIM_MS = 2 * 60_000;

/**
 * Notifikasi (S7-02, S7-06): in-app, Web Push, dan WhatsApp lewat outbox di tabel `notifications`.
 * Pemanggil membuat baris di transaksinya sendiri (ikut batal bila transaksi gagal); job dispatcher
 * tiap menit mengirim baris WHATSAPP/PUSH dengan retry (lihat RETRY_DELAYS_MIN).
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly allowSuperadmin: boolean;
  readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
    private readonly wa: WaProvider,
    config: ConfigService<Env, true>,
  ) {
    this.allowSuperadmin = config.get('APPROVAL_ALLOW_SUPERADMIN', {
      infer: true,
    });
    this.appUrl = config.get('APP_URL', { infer: true }).replace(/\/$/, '');
  }

  // ─── Membuat notifikasi ───

  /**
   * Pengguna aktif yang punya izin `perm` di properti: peran global yang memuat izin itu
   * (Super Admin selalu penuh) + peran per properti yang ditugaskan dengan izin itu.
   */
  async usersWith(db: Db, perm: Permission, propertyId: string) {
    const superadmin =
      ROLE_PERMISSIONS.SUPERADMIN.includes(perm) &&
      !(perm === 'approve' && !this.allowSuperadmin);
    const users = await db.user.findMany({
      where: {
        isActive: true,
        OR: [
          ...(superadmin ? [{ role: 'SUPERADMIN' as const }] : []),
          {
            role: { in: ['OWNER', 'CUSTOM_GLOBAL'] },
            roleDef: { permissions: { has: perm } },
          },
          {
            role: 'STAFF',
            roleDef: { permissions: { has: perm } },
            assignments: { some: { propertyId, permissions: { has: perm } } },
          },
        ],
      },
      select: { id: true },
    });
    return users.map((u) => u.id);
  }

  /** Notifikasi ke pengelola yang punya izin di properti, kecuali pelaku sendiri. */
  async notifyStaff(
    db: Db,
    perm: Permission,
    propertyId: string,
    msg: NotifyMessage,
    opt: NotifyOptions & { exceptUserId?: string | null } = {},
  ) {
    const ids = (await this.usersWith(db, perm, propertyId)).filter(
      (id) => id !== opt.exceptUserId,
    );
    return this.notifyUsers(db, ids, msg, opt);
  }

  /**
   * Notifikasi ke pengelola: in-app + push. Dengan `msg.wa`, juga WhatsApp ke pengguna yang
   * punya no. HP (dipakai untuk eskalasi, S8-04).
   */
  async notifyUsers(
    db: Db,
    userIds: string[],
    msg: NotifyMessage & {
      wa?: { template: WaTemplate; params: Record<string, string> };
    },
    opt: NotifyOptions = {},
  ) {
    if (!userIds.length) return;
    const now = new Date();
    const key = (ch: string, id: string) =>
      opt.dedupeKey ? `${opt.dedupeKey}:${ch}:${id}` : null;
    const { wa, ...base } = msg;
    await db.notification.createMany({
      data: userIds.map((userId) => ({
        userId,
        channel: 'IN_APP' as const,
        ...base,
        sentAt: now,
        dedupeKey: key('IN_APP', userId),
      })),
      skipDuplicates: true,
    });
    if (wa) {
      const phones = await db.user.findMany({
        where: { id: { in: userIds }, phone: { not: null } },
        select: { id: true, phone: true },
      });
      const body = renderWa(wa.template, wa.params);
      await db.notification.createMany({
        data: phones.map((u) => ({
          userId: u.id,
          channel: 'WHATSAPP' as const,
          title: base.title,
          body,
          link: base.link,
          template: wa.template,
          params: wa.params,
          recipient: u.phone,
          nextAttemptAt: now,
          dedupeKey: key('WHATSAPP', u.id),
        })),
        skipDuplicates: true,
      });
    }
    if (opt.push === false || !this.push.enabled) return;
    const subs = await db.pushSubscription.groupBy({
      by: ['userId'],
      where: { userId: { in: userIds } },
      _count: true,
    });
    await db.notification.createMany({
      data: subs.map((s) => ({
        userId: s.userId,
        channel: 'PUSH' as const,
        ...base,
        recipient: `${s._count} perangkat`,
        nextAttemptAt: now,
        dedupeKey: key('PUSH', s.userId!),
      })),
      skipDuplicates: true,
    });
  }

  /** Notifikasi ke penghuni: in-app (portal), WhatsApp bila ada template, dan push. */
  async notifyTenant(
    db: Db,
    tenantId: string,
    msg: NotifyMessage & {
      wa?: { template: WaTemplate; params: Record<string, string> };
    },
    opt: NotifyOptions = {},
  ) {
    const tenant = await db.tenant.findUnique({
      where: { id: tenantId },
      select: { phone: true, _count: { select: { pushSubscriptions: true } } },
    });
    if (!tenant) return;
    const now = new Date();
    const key = (ch: string) =>
      opt.dedupeKey ? `${opt.dedupeKey}:${ch}:${tenantId}` : null;
    const { wa, ...base } = msg;
    const rows: Prisma.NotificationCreateManyInput[] = [
      {
        tenantId,
        channel: 'IN_APP',
        ...base,
        sentAt: now,
        dedupeKey: key('IN_APP'),
      },
    ];
    if (wa)
      rows.push({
        tenantId,
        channel: 'WHATSAPP',
        title: base.title,
        body: renderWa(wa.template, wa.params),
        link: base.link,
        template: wa.template,
        params: wa.params,
        recipient: tenant.phone,
        nextAttemptAt: now,
        dedupeKey: key('WHATSAPP'),
      });
    if (
      opt.push !== false &&
      this.push.enabled &&
      tenant._count.pushSubscriptions
    )
      rows.push({
        tenantId,
        channel: 'PUSH',
        ...base,
        recipient: `${tenant._count.pushSubscriptions} perangkat`,
        nextAttemptAt: now,
        dedupeKey: key('PUSH'),
      });
    await db.notification.createMany({ data: rows, skipDuplicates: true });
  }

  /** URL absolut untuk tautan di pesan WhatsApp. */
  url(path: string) {
    return this.appUrl + path;
  }

  /**
   * OTP dikirim langsung (bukan lewat outbox): kodenya tidak boleh disimpan, dan kode yang
   * terlambat tidak berguna. Log pengiriman disimpan tanpa kode.
   */
  async sendOtp(tenantId: string, phone: string, code: string) {
    const text = renderWa('otp', { code });
    let error: string | null = null;
    try {
      await this.wa.send({
        to: phone,
        template: 'otp',
        params: { code },
        text,
      });
    } catch (e) {
      error = (e as Error).message.slice(0, 500);
      this.logger.warn(`OTP ke ${maskPhone(phone)} gagal: ${error}`);
    }
    await this.prisma.notification.create({
      data: {
        tenantId,
        channel: 'WHATSAPP',
        title: 'Kode masuk',
        body: 'Kode OTP (tidak disimpan)',
        template: 'otp',
        recipient: phone,
        attempts: 1,
        sentAt: error ? null : new Date(),
        error,
      },
    });
    if (error)
      throw new AppException(
        503,
        'OTP_SEND_FAILED',
        'Kode gagal dikirim lewat WhatsApp. Coba lagi beberapa saat lagi.',
      );
  }

  /** Penyedia WA yang aktif (log | http). */
  get waProvider() {
    return this.wa.name;
  }

  // ─── Dispatcher outbox ───

  @Cron(CronExpression.EVERY_MINUTE, { name: 'notification-dispatch' })
  async dispatchJob() {
    const r = await this.dispatch();
    if (r.sent || r.failed)
      this.logger.log(`Notifikasi: ${r.sent} terkirim, ${r.failed} gagal.`);
  }

  async dispatch(limit = 50) {
    const due = await this.prisma.notification.findMany({
      where: {
        channel: { in: [...OUTBOX_CHANNELS] },
        sentAt: null,
        nextAttemptAt: { lte: new Date() },
      },
      orderBy: { nextAttemptAt: 'asc' },
      take: limit,
      select: { id: true },
    });
    const r = { sent: 0, failed: 0 };
    for (const { id } of due) {
      const res = await this.dispatchOne(id);
      if (res === 'sent') r.sent++;
      else if (res === 'failed') r.failed++;
    }
    return r;
  }

  async dispatchOne(id: string): Promise<'sent' | 'failed' | 'skipped'> {
    const now = new Date();
    const claim = await this.prisma.notification.updateMany({
      where: { id, sentAt: null, nextAttemptAt: { lte: now } },
      data: { nextAttemptAt: new Date(now.getTime() + CLAIM_MS) },
    });
    if (!claim.count) return 'skipped';
    const n = await this.prisma.notification.findUniqueOrThrow({
      where: { id },
    });
    try {
      let recipient = n.recipient;
      if (n.channel === 'WHATSAPP') {
        if (!n.recipient || !n.template)
          throw new Error('Data pesan tidak lengkap.');
        await this.wa.send({
          to: n.recipient,
          template: n.template as WaTemplate,
          params: (n.params ?? {}) as Record<string, string>,
          text: n.body,
        });
      } else recipient = await this.sendPush(n);
      await this.prisma.notification.update({
        where: { id },
        data: {
          sentAt: new Date(),
          nextAttemptAt: null,
          attempts: n.attempts + 1,
          error: null,
          recipient,
        },
      });
      return 'sent';
    } catch (e) {
      const attempts = n.attempts + 1;
      await this.prisma.notification.update({
        where: { id },
        data: {
          attempts,
          error: String((e as Error).message ?? e).slice(0, 500),
          nextAttemptAt: nextAttemptAt(attempts),
        },
      });
      return 'failed';
    }
  }

  /** Kirim ke semua perangkat penerima. Gagal hanya bila tidak ada satu pun yang berhasil. */
  private async sendPush(n: {
    userId: string | null;
    tenantId: string | null;
    title: string;
    body: string;
    link: string | null;
    id: string;
  }) {
    const subs = await this.prisma.pushSubscription.findMany({
      where: n.userId ? { userId: n.userId } : { tenantId: n.tenantId },
    });
    let ok = 0;
    let error: Error | null = null;
    for (const s of subs) {
      try {
        const r = await this.push.send(s, {
          title: n.title,
          body: n.body,
          url: n.link ?? (n.tenantId ? '/portal' : '/dashboard'),
          tag: n.id,
        });
        if (r === 'gone')
          await this.prisma.pushSubscription.delete({ where: { id: s.id } });
        else {
          ok++;
          await this.prisma.pushSubscription.update({
            where: { id: s.id },
            data: { lastUsedAt: new Date() },
          });
        }
      } catch (e) {
        error = e instanceof Error ? e : new Error(String(e));
      }
    }
    if (!ok && error) throw error;
    return `${ok} perangkat`;
  }

  // ─── Notifikasi in-app (lonceng) ───

  private owner(p: Principal): Prisma.NotificationWhereInput {
    return p.kind === 'user'
      ? { userId: p.user.id }
      : { tenantId: p.tenant.id };
  }

  async list(p: Principal, q: NotificationQueryDto) {
    const where: Prisma.NotificationWhereInput = {
      ...this.owner(p),
      channel: 'IN_APP',
      ...(q.unread ? { readAt: null } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        select: SELECT,
        ...toSkipTake(q),
      }),
      this.prisma.notification.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  async unreadCount(p: Principal) {
    const count = await this.prisma.notification.count({
      where: { ...this.owner(p), channel: 'IN_APP', readAt: null },
    });
    return { count };
  }

  async read(p: Principal, id: string) {
    const n = await this.prisma.notification.findFirst({
      where: { id, ...this.owner(p), channel: 'IN_APP' },
      select: { id: true, readAt: true },
    });
    if (!n)
      throw new AppException(404, 'NOT_FOUND', 'Notifikasi tidak ditemukan.');
    if (!n.readAt)
      await this.prisma.notification.update({
        where: { id },
        data: { readAt: new Date() },
      });
    return this.unreadCount(p);
  }

  async readAll(p: Principal) {
    await this.prisma.notification.updateMany({
      where: { ...this.owner(p), channel: 'IN_APP', readAt: null },
      data: { readAt: new Date() },
    });
    return { count: 0 };
  }

  // ─── Langganan push ───

  pushKey() {
    return { enabled: this.push.enabled, publicKey: this.push.publicKey };
  }

  async subscribe(p: Principal, dto: PushSubscribeDto, userAgent?: string) {
    if (!this.push.enabled)
      throw new AppException(
        409,
        'PUSH_DISABLED',
        'Notifikasi push belum diaktifkan di server.',
      );
    const owner =
      p.kind === 'user'
        ? { userId: p.user.id, tenantId: null }
        : { userId: null, tenantId: p.tenant.id };
    // Perangkat yang sama berpindah akun: langganan ikut pemilik terakhir.
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: dto.endpoint },
      create: {
        endpoint: dto.endpoint,
        p256dh: dto.keys.p256dh,
        auth: dto.keys.auth,
        userAgent: userAgent?.slice(0, 300),
        ...owner,
      },
      update: {
        p256dh: dto.keys.p256dh,
        auth: dto.keys.auth,
        userAgent: userAgent?.slice(0, 300),
        ...owner,
      },
    });
    return { subscribed: true };
  }

  async unsubscribe(p: Principal, endpoint: string) {
    await this.prisma.pushSubscription.deleteMany({
      where: {
        endpoint,
        ...(p.kind === 'user'
          ? { userId: p.user.id }
          : { tenantId: p.tenant.id }),
      },
    });
    return { subscribed: false };
  }
}

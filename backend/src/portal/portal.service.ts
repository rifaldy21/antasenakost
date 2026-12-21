import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PORTAL_CONTRACT_STATUSES } from '../auth/auth-user.loader';
import type { TenantPrincipal } from '../auth/decorators';
import {
  INVOICE_STATUS_LABEL,
  LINE_LABEL,
  OPEN_STATUSES,
  periodLabel,
} from '../billing/billing-rules';
import { sortLines } from '../billing/invoices.service';
import { AppException } from '../common/http/http-exception.filter';
import { daysBetween, jakartaDate } from '../common/time/jakarta';
import {
  CONTRACT_MONTHS,
  CONTRACT_STATUS_LABEL,
} from '../contracts/contract-rules';
import { FILE_PURPOSES } from '../files/file-rules';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import { PORTAL_PURPOSES } from '../tickets/tickets.dto';
import type { PortalPresignDto } from './portal.dto';

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

const CONTRACT_SELECT = {
  id: true,
  number: true,
  status: true,
  startDate: true,
  endDate: true,
  months: true,
  monthlyRent: true,
  deposit: true,
  dueDay: true,
  lateFeePerDay: true,
  signedAt: true,
  renewalRequestedAt: true,
  renewalRequestMonths: true,
  renewalRequestNote: true,
  renewal: {
    select: {
      number: true,
      status: true,
      startDate: true,
      endDate: true,
      monthlyRent: true,
    },
  },
  room: {
    select: {
      number: true,
      floor: true,
      area: true,
      facilities: true,
      photoIds: true,
      meterType: true,
      roomType: { select: { name: true } },
      property: {
        select: {
          code: true,
          name: true,
          address: true,
          city: true,
          phone: true,
          mapsUrl: true,
          setting: {
            select: {
              checkInTime: true,
              checkOutTime: true,
              bankName: true,
              accountNo: true,
              accountName: true,
              qrisFileId: true,
              waterFlatFee: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.ContractSelect;
type ContractRow = Prisma.ContractGetPayload<{
  select: typeof CONTRACT_SELECT;
}>;

const INVOICE_SELECT = {
  id: true,
  number: true,
  period: true,
  kind: true,
  issueDate: true,
  dueDate: true,
  total: true,
  status: true,
  lateDays: true,
  paidAt: true,
  receiptNo: true,
  lines: { select: { type: true, description: true, amount: true } },
  payments: {
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: {
      status: true,
      method: true,
      rejectReason: true,
      createdAt: true,
      verifiedAt: true,
    },
  },
  contract: {
    select: {
      room: { select: { number: true, property: { select: { name: true } } } },
    },
  },
} satisfies Prisma.InvoiceSelect;
type InvoiceRow = Prisma.InvoiceGetPayload<{ select: typeof INVOICE_SELECT }>;

/**
 * Portal penghuni (S7-03, S7-04, S7-05). Semua query dibatasi `tenantId` penghuni yang login
 * (FR-M13-07); id milik penghuni lain dijawab 404 seperti data yang tidak ada.
 */
@Injectable()
export class PortalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  async me(t: TenantPrincipal) {
    const [contract, invoices, notifications, unread] = await Promise.all([
      this.currentContract(t.id),
      this.prisma.invoice.findMany({
        where: { contract: { tenantId: t.id }, status: { not: 'CANCELLED' } },
        orderBy: [{ dueDate: 'desc' }, { createdAt: 'desc' }],
        take: 24,
        select: INVOICE_SELECT,
      }),
      this.prisma.notification.findMany({
        where: { tenantId: t.id, channel: 'IN_APP' },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          title: true,
          body: true,
          link: true,
          readAt: true,
          createdAt: true,
        },
      }),
      this.prisma.notification.count({
        where: { tenantId: t.id, channel: 'IN_APP', readAt: null },
      }),
    ]);
    const open = invoices
      .filter((i) => OPEN_STATUSES.includes(i.status) || i.status === 'PENDING')
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
    const s = contract?.room.property.setting;
    return {
      tenant: { id: t.id, name: t.name, phone: t.phone },
      contract: contract ? this.presentContract(contract) : null,
      billing: {
        openCount: open.filter((i) => i.status !== 'PENDING').length,
        openTotal: open
          .filter((i) => i.status !== 'PENDING')
          .reduce((sum, i) => sum + i.total, 0),
        overdueCount: open.filter((i) => i.status === 'OVERDUE').length,
        pendingCount: open.filter((i) => i.status === 'PENDING').length,
        next: open[0] ? this.presentInvoice(open[0]) : null,
        last: invoices[0] ? this.presentInvoice(invoices[0]) : null,
        estimate: contract
          ? {
              rent: contract.monthlyRent,
              meterType: contract.room.meterType,
              waterFlatFee:
                contract.room.meterType === 'POSTPAID'
                  ? (s?.waterFlatFee ?? null)
                  : null,
            }
          : null,
      },
      notifications: { items: notifications, unread },
    };
  }

  /** Kontrak aktif + foto kamar (tautan sementara), agar penghuni bisa melihat kamarnya sebelum check-in. */
  async contract(t: TenantPrincipal) {
    const c = await this.currentContract(t.id);
    if (!c)
      throw new AppException(404, 'NOT_FOUND', 'Tidak ada kontrak aktif.');
    const out = this.presentContract(c);
    return {
      ...out,
      room: { ...out.room, photos: await this.roomPhotos(c.room.photoIds) },
    };
  }

  /** Foto yang hilang dari penyimpanan dilewati, bukan membuat halaman kontrak gagal. */
  private async roomPhotos(ids: string[]) {
    const urls = await Promise.all(
      ids.map((id) =>
        this.files
          .downloadUrl(id)
          .then((r) => ({ id, url: r.url }))
          .catch(() => null),
      ),
    );
    return urls.filter((x): x is { id: string; url: string } => x !== null);
  }

  /** Id kontrak aktif (untuk PDF & pengajuan perpanjangan). */
  async contractId(t: TenantPrincipal) {
    const c = await this.currentContract(t.id);
    if (!c)
      throw new AppException(404, 'NOT_FOUND', 'Tidak ada kontrak aktif.');
    return c.id;
  }

  async invoices(t: TenantPrincipal) {
    const [rows, contract] = await Promise.all([
      this.prisma.invoice.findMany({
        // Invoice batal (termasuk penanda "sudah dibayar sebelum sistem" dari migrasi) disembunyikan.
        where: { contract: { tenantId: t.id }, status: { not: 'CANCELLED' } },
        orderBy: [{ dueDate: 'desc' }, { createdAt: 'desc' }],
        select: INVOICE_SELECT,
      }),
      this.currentContract(t.id),
    ]);
    return {
      items: rows.map((r) => this.presentInvoice(r)),
      bank: contract ? this.bank(contract) : null,
      qris: contract ? this.qrisInfo(contract) : null,
    };
  }

  /** Isi gambar QRIS merchant properti tempat penghuni menyewa. */
  async qris(t: TenantPrincipal) {
    const contract = await this.currentContract(t.id);
    const id = contract?.room.property.setting?.qrisFileId;
    const file = id
      ? await this.files.readObject(id, {
          types: [...FILE_PURPOSES.qris.types],
          maxBytes: FILE_PURPOSES.qris.maxBytes,
          timeoutMs: 5000,
        })
      : null;
    if (!contract || !file)
      throw new AppException(
        404,
        'NOT_FOUND',
        'QRIS belum tersedia. Gunakan transfer bank atau hubungi pengelola.',
      );
    const ext = file.contentType.split('/')[1]?.replace('jpeg', 'jpg') ?? 'png';
    return {
      ...file,
      fileName: `QRIS-${contract.room.property.code}.${ext}`,
    };
  }

  presign(dto: PortalPresignDto) {
    return this.files.presignUpload(dto);
  }

  async confirm(id: string) {
    const f = await this.prisma.file.findUnique({
      where: { id },
      select: { purpose: true, uploadedById: true },
    });
    // Penghuni hanya boleh mengonfirmasi file yang diunggah lewat portal (bukti transfer / lampiran laporan).
    if (
      !f ||
      !(PORTAL_PURPOSES as readonly string[]).includes(f.purpose) ||
      f.uploadedById
    )
      throw new AppException(404, 'NOT_FOUND', 'File tidak ditemukan.');
    const file = await this.files.confirm(id);
    return { id: file.id, uploadedAt: file.uploadedAt };
  }

  // ─── Bantuan ───

  /** Kontrak berjalan; bila belum check-in, kontrak aktif yang paling awal. */
  private async currentContract(tenantId: string) {
    const rows = await this.prisma.contract.findMany({
      where: { tenantId, status: { in: [...PORTAL_CONTRACT_STATUSES] } },
      orderBy: { startDate: 'asc' },
      select: CONTRACT_SELECT,
    });
    return rows.find((c) => c.status === 'RUNNING') ?? rows[0] ?? null;
  }

  private qrisInfo(c: ContractRow) {
    return c.room.property.setting?.qrisFileId
      ? {
          propertyName: c.room.property.name,
          propertyCode: c.room.property.code,
        }
      : null;
  }

  private bank(c: ContractRow) {
    const s = c.room.property.setting;
    return s?.bankName && s.accountNo && s.accountName
      ? { name: s.bankName, accountNo: s.accountNo, accountName: s.accountName }
      : null;
  }

  private presentContract(c: ContractRow) {
    const endDate = dateOnly(c.endDate);
    const renewal =
      c.renewal && c.renewal.status !== 'CANCELLED' ? c.renewal : null;
    const request =
      c.renewalRequestedAt && !renewal
        ? {
            requestedAt: c.renewalRequestedAt,
            months: c.renewalRequestMonths,
            note: c.renewalRequestNote,
          }
        : null;
    const p = c.room.property;
    return {
      id: c.id,
      number: c.number,
      status: c.status,
      statusLabel: CONTRACT_STATUS_LABEL[c.status],
      startDate: dateOnly(c.startDate),
      endDate,
      daysLeft: daysBetween(jakartaDate(), endDate),
      months: c.months,
      monthlyRent: c.monthlyRent,
      deposit: c.deposit,
      dueDay: c.dueDay,
      lateFeePerDay: c.lateFeePerDay,
      room: {
        number: c.room.number,
        floor: c.room.floor,
        type: c.room.roomType.name,
        area: c.room.area,
        facilities: c.room.facilities,
        meterType: c.room.meterType,
      },
      property: {
        code: p.code,
        name: p.name,
        address: p.address,
        city: p.city,
        phone: p.phone,
        mapsUrl: p.mapsUrl,
        checkInTime: p.setting?.checkInTime ?? '14:00',
        checkOutTime: p.setting?.checkOutTime ?? '12:00',
      },
      bank: this.bank(c),
      renewal: renewal
        ? {
            number: renewal.number,
            status: renewal.status,
            statusLabel: CONTRACT_STATUS_LABEL[renewal.status],
            startDate: dateOnly(renewal.startDate),
            endDate: dateOnly(renewal.endDate),
            monthlyRent: renewal.monthlyRent,
          }
        : null,
      renewalRequest: request,
      canRequestRenewal: c.status === 'RUNNING' && !renewal && !request,
      renewalMonths: [...CONTRACT_MONTHS],
    };
  }

  private presentInvoice(r: InvoiceRow) {
    const last = r.payments[0] ?? null;
    return {
      id: r.id,
      number: r.number,
      period: r.period,
      periodLabel: periodLabel(r.period),
      kind: r.kind,
      issueDate: dateOnly(r.issueDate),
      dueDate: dateOnly(r.dueDate),
      total: r.total,
      status: r.status,
      statusLabel: INVOICE_STATUS_LABEL[r.status],
      lateDays: r.lateDays,
      paidAt: r.paidAt,
      receiptNo: r.receiptNo,
      room: r.contract.room.number,
      property: r.contract.room.property.name,
      lines: sortLines(r.lines).map((l) => ({
        type: l.type,
        label: LINE_LABEL[l.type],
        description: l.description,
        amount: l.amount,
      })),
      lastPayment: last,
      canPay: OPEN_STATUSES.includes(r.status),
    };
  }
}

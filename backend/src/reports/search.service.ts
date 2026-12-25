import { Injectable } from '@nestjs/common';
import { propertyScope, type AuthUser } from '../auth/auth-user';
import { canView } from '../auth/view-access';
import { INVOICE_STATUS_LABEL } from '../billing/billing-rules';
import { CONTRACT_STATUS_LABEL } from '../contracts/contract-rules';
import { PrismaService } from '../prisma/prisma.service';
import { TenantsService } from '../tenants/tenants.service';

const LIMIT = 5;
const PROPERTY = { select: { id: true, code: true, name: true } } as const;

/** Pencarian global di topbar (S6-06, T-17): kamar, tenant, kontrak, invoice dalam cakupan pengguna. */
@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantsService,
  ) {}

  async search(user: AuthUser, q: string) {
    const scope = propertyScope(user);
    const inScope = scope === null ? {} : { propertyId: { in: scope } };
    const text = { contains: q, mode: 'insensitive' as const };
    // Hanya area yang boleh dilihat pengguna (mis. teknisi tidak menemukan kamar/tenant).
    const none = Promise.resolve([] as never[]);
    const [rooms, tenants, contracts, invoices] = await Promise.all([
      !canView(user, 'rooms')
        ? none
        : this.prisma.room.findMany({
            where: {
              ...inScope,
              number: { startsWith: q, mode: 'insensitive' },
            },
            select: {
              id: true,
              number: true,
              floor: true,
              status: true,
              property: PROPERTY,
            },
            orderBy: [{ number: 'asc' }],
            take: LIMIT,
          }),
      !canView(user, 'tenants')
        ? none
        : this.prisma.tenant.findMany({
            where: this.tenants.searchScope(user, q),
            select: { id: true, fullName: true, phone: true, status: true },
            orderBy: { fullName: 'asc' },
            take: LIMIT,
          }),
      !canView(user, 'contracts')
        ? none
        : this.prisma.contract.findMany({
            where: { room: inScope, number: text },
            select: {
              id: true,
              number: true,
              status: true,
              tenant: { select: { fullName: true } },
              room: { select: { number: true, property: PROPERTY } },
            },
            orderBy: { createdAt: 'desc' },
            take: LIMIT,
          }),
      !canView(user, 'billing')
        ? none
        : this.prisma.invoice.findMany({
            where: {
              contract: { room: inScope },
              OR: [{ number: text }, { receiptNo: text }],
            },
            select: {
              id: true,
              number: true,
              status: true,
              total: true,
              contract: {
                select: {
                  tenant: { select: { fullName: true } },
                  room: { select: { number: true } },
                },
              },
            },
            orderBy: { dueDate: 'desc' },
            take: LIMIT,
          }),
    ]);
    return {
      q,
      rooms: rooms.map((r) => ({
        ...r,
        href: `/kamar?p=${r.property.code}&r=${r.id}`,
      })),
      tenants: tenants.map((t) => ({ ...t, href: `/tenant?t=${t.id}` })),
      contracts: contracts.map((c) => ({
        id: c.id,
        number: c.number,
        status: c.status,
        statusLabel: CONTRACT_STATUS_LABEL[c.status],
        tenant: c.tenant.fullName,
        room: c.room.number,
        property: c.room.property,
        href: `/booking?k=${c.id}`,
      })),
      invoices: invoices.map((i) => ({
        id: i.id,
        number: i.number,
        status: i.status,
        statusLabel: INVOICE_STATUS_LABEL[i.status],
        total: i.total,
        tenant: i.contract.tenant.fullName,
        room: i.contract.room.number,
        href: `/tagihan?i=${i.id}`,
      })),
    };
  }
}

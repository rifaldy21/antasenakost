// Tipe & hook modul Tenant dan Kontrak (S3). Bentuk mengikuti backend/src/tenants dan backend/src/contracts.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { PropertyRef } from './access';
import { api, apiPage } from './client';

export type ApiTenantStatus = 'RESERVED' | 'ACTIVE' | 'CHECKED_OUT' | 'BLACKLISTED';
export type ContractStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'HOLD' | 'AWAITING_SIGNATURE' | 'ACTIVE' | 'RUNNING' | 'COMPLETED' | 'CANCELLED';

/** Label Badge sama dengan mockup (warna di components/ui.tsx). */
export const TENANT_STATUS_UI: Record<ApiTenantStatus, string> = {
  RESERVED: 'Reserved',
  ACTIVE: 'Active',
  CHECKED_OUT: 'Checked_out',
  BLACKLISTED: 'Blacklisted',
};
export const TENANT_STATUSES = Object.keys(TENANT_STATUS_UI) as ApiTenantStatus[];

export const CONTRACT_STATUS_LABEL: Record<ContractStatus, string> = {
  DRAFT: 'Draft',
  PENDING_APPROVAL: 'Menunggu Approval',
  HOLD: 'Hold',
  AWAITING_SIGNATURE: 'Menunggu TTD',
  ACTIVE: 'Aktif',
  RUNNING: 'Berjalan',
  COMPLETED: 'Selesai',
  CANCELLED: 'Batal',
};
/** Warna badge status kontrak (memakai palet Badge). */
export const CONTRACT_BADGE: Record<ContractStatus, string> = {
  DRAFT: 'Unpaid',
  PENDING_APPROVAL: 'Pending',
  HOLD: 'Reserved',
  AWAITING_SIGNATURE: 'Pending',
  ACTIVE: 'Available',
  RUNNING: 'Active',
  COMPLETED: 'Checked_out',
  CANCELLED: 'Cancelled',
};

export interface TenantItem {
  id: string;
  fullName: string;
  nikMasked: string;
  phone: string;
  /** Email login portal penghuni. */
  email: string | null;
  status: ApiTenantStatus;
  blacklistReason: string | null;
  blacklistedAt: string | null;
  createdAt: string;
  property: PropertyRef | null;
  currentContract: {
    id: string;
    number: string;
    status: ContractStatus;
    startDate: string;
    endDate: string;
    room: { id: string; number: string };
    property: PropertyRef;
  } | null;
  outstanding: { count: number; total: number };
}

export interface TenantDetail extends TenantItem {
  emergencyName: string | null;
  emergencyPhone: string | null;
  hasKtpPhoto: boolean;
  hasSelfiePhoto: boolean;
  /** Sudah punya password portal (dikirim lewat email). */
  portalAccess: boolean;
  updatedAt: string;
  contracts: { id: string; number: string; status: ContractStatus; startDate: string; endDate: string; monthlyRent: number; room: { id: string; number: string; property: PropertyRef } }[];
  pendingBlacklist: { id: string; number: string } | null;
  canEdit: boolean;
  blacklistMode: 'DIRECT' | 'REQUEST' | null;
}

export interface NikCheck {
  registered: boolean;
  tenant: { id: string; fullName: string; phoneMasked: string; status: ApiTenantStatus; blacklisted: boolean; blacklistReason: string | null; inScope: boolean } | null;
}

export interface ContractSummary {
  startDate: string;
  endDate: string;
  months: number;
  monthlyRent: number;
  firstMonthRent: number;
  deposit: number;
  bookingFee: number;
  discount: number;
  payBeforeCheckIn: number;
  contractValue: number;
}

export interface ContractItem {
  id: string;
  number: string;
  status: ContractStatus;
  statusLabel: string;
  startDate: string;
  endDate: string;
  months: number;
  monthlyRent: number;
  deposit: number;
  bookingFee: number;
  firstMonthDiscount: number;
  holdUntil: string | null;
  bookingFeePaidAt: string | null;
  signedAt: string | null;
  createdAt: string;
  daysLeft: number;
  tenant: { id: string; fullName: string; phone: string };
  room: { id: string; number: string };
  property: PropertyRef;
  pendingApproval: { id: string; number: string; type: string } | null;
  /** Kontrak lanjutan (S5-06), bila ada. */
  renewal: { id: string; number: string; status: ContractStatus } | null;
  /** Pengajuan perpanjangan dari portal penghuni (S7-05). */
  renewalRequestedAt: string | null;
  renewalRequestMonths: number | null;
  renewalRequestNote: string | null;
  canManage: boolean;
}

export interface ContractDetail extends Omit<ContractItem, 'tenant' | 'room' | 'pendingApproval'> {
  dueDay: number;
  lateFeePerDay: number;
  bookingFeeMethod: 'TRANSFER' | 'CASH' | null;
  hasBookingFeeProof: boolean;
  hasSignedFile: boolean;
  cancelledReason: string | null;
  tenant: { id: string; fullName: string; phone: string; nikMasked: string; status: ApiTenantStatus };
  room: { id: string; number: string; floor: number; status: string; type: string };
  summary: ContractSummary;
  approval: { id: string; number: string; type: string; status: string; reason: string; decisionNote: string | null } | null;
  invoices: { id: string; number: string; status: 'UNPAID' | 'PENDING' | 'PAID' | 'OVERDUE' | 'CANCELLED'; total: number; dueDate: string }[];
  /** Kontrak sebelumnya bila ini perpanjangan. */
  renewedFrom: { id: string; number: string } | null;
}

export interface ContractPreview {
  room: { id: string; number: string; floor: number; type: string; status: string; property: PropertyRef };
  terms: { startDate: string; months: number; monthlyRent: number; deposit: number; bookingFee: number; discount: number; dueDay: number; lateFeePerDay: number };
  summary: ContractSummary;
  discountCap: number;
  holdHours: number;
  needsApproval: boolean;
  approvalReasons: string[];
  problems: string[];
  conflicts: { number: string; status: ContractStatus; startDate: string; endDate: string }[];
}

export interface TenantQuery {
  q?: string;
  status?: ApiTenantStatus | '';
  property?: string;
  page?: number;
  pageSize?: number;
}

export const useTenants = (q: TenantQuery) =>
  useQuery({ queryKey: ['tenants', q], queryFn: () => apiPage<TenantItem>('/tenants', { query: { ...q } }), placeholderData: keepPreviousData });
export const useTenant = (id: string | undefined) =>
  useQuery({ queryKey: ['tenant', id], queryFn: () => api<TenantDetail>(`/tenants/${id}`), enabled: !!id });
/** S8-06: riwayat tenant sebagai timeline (kontrak, check-in/out, pembayaran, keluhan). */
export type HistoryEventType = 'CONTRACT' | 'SIGNED' | 'CANCELLED' | 'CHECKIN' | 'CHECKOUT' | 'DEPOSIT' | 'PAYMENT' | 'PAYMENT_REJECTED' | 'TICKET';
export interface TenantHistory {
  tenant: { id: string; fullName: string; status: ApiTenantStatus };
  summary: { contracts: number; rooms: string[]; paidTotal: number; tickets: number };
  events: { at: string; type: HistoryEventType; title: string; detail: string; link: string | null; room: string; property: { id: string; code: string; name: string } }[];
}
export const useTenantHistory = (id: string | undefined, enabled = true) =>
  useQuery({ queryKey: ['tenant', id, 'history'], queryFn: () => api<TenantHistory>(`/tenants/${id}/history`), enabled: !!id && enabled });
export const checkNik = (nik: string, signal?: AbortSignal) => api<NikCheck>('/tenants/check-nik', { query: { nik }, signal });

export interface ContractQuery {
  status?: string;
  expiring?: number;
  property?: string;
  tenant?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export const useContracts = (q: ContractQuery, enabled = true) =>
  useQuery({ queryKey: ['contracts', q], queryFn: () => apiPage<ContractItem>('/contracts', { query: { ...q } }), enabled, placeholderData: keepPreviousData });
export const useContract = (id: string | undefined) =>
  useQuery({ queryKey: ['contract', id], queryFn: () => api<ContractDetail>(`/contracts/${id}`), enabled: !!id });

/** Tanggal "YYYY-MM-DD" → "DD-MM-YYYY". */
export const dmy = (iso: string) => iso.slice(0, 10).split('-').reverse().join('-');
export const todayWib = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());

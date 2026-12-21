// Tipe & hook modul Tagihan (S4). Bentuk mengikuti backend/src/billing.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { PropertyRef } from './access';
import { api, apiPage } from './client';

export type ApiInvoiceStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'OVERDUE' | 'CANCELLED';
export type LineType = 'RENT' | 'ELECTRICITY' | 'WATER' | 'LATE_FEE' | 'LATE_FEE_WAIVER' | 'DISCOUNT' | 'DEPOSIT' | 'BOOKING_FEE_CREDIT' | 'SHORTFALL' | 'CREDIT_NOTE' | 'OTHER';

export const INVOICE_TABS: ('ALL' | ApiInvoiceStatus)[] = ['ALL', 'UNPAID', 'PENDING', 'OVERDUE', 'PAID', 'CANCELLED'];
export const INVOICE_TAB_LABEL: Record<'ALL' | ApiInvoiceStatus, string> = {
  ALL: 'Semua',
  UNPAID: 'Unpaid',
  PENDING: 'Pending',
  OVERDUE: 'Overdue',
  PAID: 'Paid',
  CANCELLED: 'Cancelled',
};
/** Warna Badge memakai nama status mockup (components/ui.tsx). */
export const INVOICE_BADGE: Record<ApiInvoiceStatus, string> = {
  UNPAID: 'Unpaid',
  PENDING: 'Pending',
  PAID: 'Paid',
  OVERDUE: 'Overdue',
  CANCELLED: 'Cancelled',
};

export interface InvoiceItem {
  id: string;
  number: string;
  period: string;
  periodLabel: string;
  issueDate: string;
  dueDate: string;
  total: number;
  status: ApiInvoiceStatus;
  statusLabel: string;
  paidAt: string | null;
  lateDays: number;
  receiptNo: string | null;
  /** Tingkat persetujuan yang sedang ditunggu (invoice Pending dengan alur bertingkat). */
  approval: ApprovalProgress | null;
  contract: { id: string; number: string };
  tenant: { id: string; fullName: string };
  room: { id: string; number: string };
  property: PropertyRef;
}

export interface ApprovalProgress { step: number; total: number; name: string }
export interface PaymentStep {
  step: number;
  name: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  roles: string[];
  decidedBy: string | null;
  decidedAt: string | null;
  note: string | null;
}

export interface InvoiceDetail extends InvoiceItem {
  cancelledReason: string | null;
  createdAt: string;
  lines: { id: string; type: LineType; label: string; description: string; amount: number }[];
  lateFee: { days: number; perDay: number; graceDays: number; cap: number | null; fee: number; waived: number };
  payments: {
    id: string;
    method: 'TRANSFER' | 'QRIS' | 'CASH' | 'DEPOSIT';
    amount: number;
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
    rejectReason: string | null;
    hasProof: boolean;
    createdAt: string;
    verifiedAt: string | null;
    verifiedBy: { id: string; name: string } | null;
    createdBy: { id: string; name: string } | null;
    /** Tahap persetujuan bertingkat; kosong untuk pembayaran lama/deposit. */
    steps: PaymentStep[];
    waiting: ApprovalProgress | null;
  }[];
  creditNotes: { id: string; number: string; amount: number; reason: string; createdAt: string; appliedAt: string | null; appliedInvoice: { id: string; number: string } | null }[];
  approvals: { id: string; number: string; type: string; status: string; amount: number | null; reason: string; decisionNote: string | null; createdAt: string }[];
  bank: { name: string; accountNo: string; accountName: string } | null;
  dueDay: number;
  can: { pay: boolean; verify: boolean; adjust: 'direct' | 'request' | null; creditNote: boolean; receipt: boolean };
  /** Alasan pengguna tidak bisa memutus pembayaran yang menunggu (mis. sudah menyetujui tingkat sebelumnya). */
  verifyBlocked: string | null;
}

export type InvoiceCounts = Record<'ALL' | ApiInvoiceStatus, number>;

export interface ScheduleRow { issueDate: string; period: string; periodLabel: string; count: number; dueDates: string[] }

export interface InvoiceQuery {
  status?: string;
  property?: string;
  q?: string;
  period?: string;
  contract?: string;
  tenant?: string;
  /** `me` = hanya yang menunggu persetujuan saya. */
  awaiting?: 'me';
  page?: number;
  pageSize?: number;
}

export const useInvoices = (q: InvoiceQuery) =>
  useQuery({ queryKey: ['invoices', q], queryFn: () => apiPage<InvoiceItem>('/invoices', { query: { ...q } }), placeholderData: keepPreviousData });
export const useInvoiceCounts = (q: Pick<InvoiceQuery, 'property' | 'q' | 'period'>) =>
  useQuery({ queryKey: ['invoices', 'counts', q], queryFn: () => api<InvoiceCounts>('/invoices/counts', { query: { ...q } }), placeholderData: keepPreviousData });
export const useInvoice = (id: string | undefined) =>
  useQuery({ queryKey: ['invoice', id], queryFn: () => api<InvoiceDetail>(`/invoices/${id}`), enabled: !!id });
export const useInvoiceSchedule = (property?: string) =>
  useQuery({ queryKey: ['invoices', 'schedule', property], queryFn: () => api<ScheduleRow[]>('/invoices/schedule', { query: { property } }) });

// ─── Meter (S4-02) ───

export type MeterType = 'TOKEN' | 'POSTPAID' | 'INCLUDED';

export interface MeterRow {
  room: { id: string; number: string; floor: number; meterType: MeterType; meterNo: string | null; status: string };
  tenant: string | null;
  billed: boolean;
  billing: { issueDate: string; dueDate: string } | null;
  prevEndKwh: number | null;
  reading: { period: string; startKwh: number; endKwh: number; amount: number; waterAmount: number; photoId: string | null; createdAt: string } | null;
  invoice: { id: string; number: string; status: ApiInvoiceStatus } | null;
  locked: boolean;
  missing: boolean;
}

export interface MeterSheet {
  property: PropertyRef;
  period: string;
  periodLabel: string;
  electricityTariff: number | null;
  waterFlatFee: number | null;
  missingCount: number;
  nextIssueDate: string | null;
  canRecord: boolean;
  rows: MeterRow[];
}

export const useMeterSheet = (property: string | undefined, period: string) =>
  useQuery({ queryKey: ['meter-sheet', property, period], queryFn: () => api<MeterSheet>('/meter-readings/sheet', { query: { property, period } }), enabled: !!property, placeholderData: keepPreviousData });

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
/** "2701" → "Januari 2027" */
export const periodLabel = (p: string) => `${BULAN[Number(p.slice(2, 4)) - 1]} 20${p.slice(0, 2)}`;
/** Periode YYMM digeser n bulan. */
export function shiftPeriod(p: string, n: number) {
  const total = (2000 + Number(p.slice(0, 2))) * 12 + Number(p.slice(2, 4)) - 1 + n;
  return `${String(Math.floor(total / 12) - 2000).padStart(2, '0')}${String((total % 12) + 1).padStart(2, '0')}`;
}
/** "2026-12-11" → "2612" */
export const periodOf = (iso: string) => iso.slice(2, 4) + iso.slice(5, 7);

// Portal penghuni (S7-03 – S7-05). Semua data milik penghuni yang login (login email + password).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';
import type { NotificationItem } from './notification';

export type InvoiceStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'OVERDUE' | 'CANCELLED';

export interface PortalBank { name: string; accountNo: string; accountName: string }
/** QRIS merchant properti; gambarnya diambil dari GET /portal/qris. */
export interface PortalQris { propertyName: string; propertyCode: string }
export type PortalPayMethod = 'TRANSFER' | 'QRIS';
export interface PortalInvoiceList { items: PortalInvoice[]; bank: PortalBank | null; qris: PortalQris | null }

export interface PortalInvoice {
  id: string;
  number: string;
  period: string;
  periodLabel: string;
  kind: 'REGULAR' | 'SHORTFALL';
  issueDate: string;
  dueDate: string;
  total: number;
  status: InvoiceStatus;
  statusLabel: string;
  lateDays: number;
  paidAt: string | null;
  receiptNo: string | null;
  room: string;
  property: string;
  lines: { type: string; label: string; description: string; amount: number }[];
  lastPayment: { status: 'PENDING' | 'APPROVED' | 'REJECTED'; method: string; rejectReason: string | null; createdAt: string; verifiedAt: string | null } | null;
  canPay: boolean;
}

export interface PortalContract {
  id: string;
  number: string;
  status: 'ACTIVE' | 'RUNNING';
  statusLabel: string;
  startDate: string;
  endDate: string;
  daysLeft: number;
  months: number;
  monthlyRent: number;
  deposit: number;
  dueDay: number;
  lateFeePerDay: number;
  /** `photos` hanya ada di GET /portal/contract (tautan sementara). */
  room: { number: string; floor: number; type: string; area: number; facilities: string[]; meterType: 'TOKEN' | 'POSTPAID' | 'INCLUDED'; photos?: { id: string; url: string }[] };
  property: { code: string; name: string; address: string; city: string; phone: string | null; mapsUrl: string | null; checkInTime: string; checkOutTime: string };
  bank: PortalBank | null;
  renewal: { number: string; status: string; statusLabel: string; startDate: string; endDate: string; monthlyRent: number } | null;
  renewalRequest: { requestedAt: string; months: number | null; note: string | null } | null;
  canRequestRenewal: boolean;
  renewalMonths: number[];
}

export interface PortalMe {
  tenant: { id: string; name: string; phone: string };
  contract: PortalContract | null;
  billing: {
    openCount: number;
    openTotal: number;
    overdueCount: number;
    pendingCount: number;
    next: PortalInvoice | null;
    last: PortalInvoice | null;
    estimate: { rent: number; meterType: string; waterFlatFee: number | null } | null;
  };
  notifications: { items: NotificationItem[]; unread: number };
}

export const usePortalMe = () => useQuery({ queryKey: ['portal', 'me'], queryFn: () => api<PortalMe>('/portal/me') });
export const usePortalContract = () => useQuery({ queryKey: ['portal', 'contract'], queryFn: () => api<PortalContract>('/portal/contract') });
export const usePortalInvoices = () =>
  useQuery({ queryKey: ['portal', 'invoices'], queryFn: () => api<PortalInvoiceList>('/portal/invoices') });

export function useSubmitProof() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, proofFileId, method }: { id: string; proofFileId: string; method: PortalPayMethod }) =>
      api<PortalInvoiceList>(`/portal/invoices/${id}/proof`, { method: 'POST', body: { proofFileId, method } }),
    onSuccess: (data) => {
      qc.setQueryData(['portal', 'invoices'], data);
      void qc.invalidateQueries({ queryKey: ['portal', 'me'] });
    },
  });
}

export function useRequestRenewal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { months: number; note?: string }) => api<PortalContract>('/portal/contract/renewal', { method: 'POST', body }),
    onSuccess: (data) => {
      qc.setQueryData(['portal', 'contract'], data);
      void qc.invalidateQueries({ queryKey: ['portal', 'me'] });
    },
  });
}

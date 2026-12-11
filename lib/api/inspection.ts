// Tipe & hook modul Check-in / Check-out & Perpanjangan (S5). Bentuk mengikuti backend/src/inspections.
import { useQuery } from '@tanstack/react-query';
import type { PropertyRef } from './access';
import type { ApiInvoiceStatus } from './billing';
import { api } from './client';
import type { ContractStatus } from './tenant';

export type ItemCondition = 'GOOD' | 'MINOR_DAMAGE' | 'MAJOR_DAMAGE';
export const CONDITIONS: ItemCondition[] = ['GOOD', 'MINOR_DAMAGE', 'MAJOR_DAMAGE'];
export const CONDITION_LABEL: Record<ItemCondition, string> = {
  GOOD: 'Baik',
  MINOR_DAMAGE: 'Rusak ringan',
  MAJOR_DAMAGE: 'Rusak berat',
};

type ContractRefLite = { id: string; number: string; status: ContractStatus };

export interface ScheduleItem {
  contractId: string;
  number: string;
  kind: 'CHECKIN' | 'CHECKOUT';
  date: string;
  when: 'overdue' | 'today' | 'upcoming';
  tenant: { id: string; fullName: string };
  room: { id: string; number: string };
  property: PropertyRef;
  firstInvoice: { number: string; status: ApiInvoiceStatus } | null;
  renewal: ContractRefLite | null;
  canHandle: boolean;
}

export interface Schedule {
  date: string;
  checkins: ScheduleItem[];
  checkouts: ScheduleItem[];
  counts: { checkinToday: number; checkoutToday: number };
}

export interface InspectionContract {
  id: string;
  number: string;
  status: ContractStatus;
  startDate: string;
  endDate: string;
  tenant: { id: string; fullName: string; phone: string };
  room: { id: string; number: string; floor: number; status: string };
  property: PropertyRef;
  renewal: ContractRefLite | null;
}

export interface InspectionView {
  id: string;
  type: 'CHECKIN' | 'CHECKOUT';
  doneAt: string;
  note: string | null;
  photoCount: number;
  items: { name: string; condition: ItemCondition; conditionLabel: string; damageCost: number; note: string | null }[];
}

export interface CheckinForm {
  contract: InspectionContract;
  requirements: { key: string; label: string; ok: boolean; detail: string }[];
  items: string[];
  minPhotos: number;
  inspection: InspectionView | null;
  canHandle: boolean;
}

export interface RefundPreview {
  deposit: number;
  damageTotal: number;
  arrearsTotal: number;
  creditTotal: number;
  refund: number;
  arrears: { id: string; number: string; status: ApiInvoiceStatus; dueDate: string; total: number }[];
  credits: { id: string; number: string; amount: number }[];
  pendingPayments: number;
  refundApprovalCap: number | null;
  needsApproval: boolean;
}

export interface CheckoutForm {
  contract: InspectionContract;
  items: { name: string; checkinCondition: ItemCondition | null; checkinNote: string | null }[];
  deposit: number;
  preview: RefundPreview | null;
  inspection: InspectionView | null;
  checkinInspectionId: string | null;
  settlement: {
    deposit: number;
    damageTotal: number;
    arrearsTotal: number;
    creditTotal: number;
    refund: number;
    paidAt: string | null;
    refundMethod: 'TRANSFER' | 'CASH' | null;
    approval: { id: string; number: string; status: string; decisionNote: string | null } | null;
    shortfallInvoice: { id: string; number: string; status: ApiInvoiceStatus; total: number; dueDate: string } | null;
    canPayRefund: boolean;
  } | null;
  canHandle: boolean;
}

export interface RenewalTerms {
  renewedFrom: { id: string; number: string; endDate: string };
  startDate: string;
  months: number[];
  monthlyRent: number;
  previousRent: number;
  deposit: number;
  dueDay: number;
  lateFeePerDay: number;
  previews: { months: number; endDate: string; contractValue: number }[];
}

export const useSchedule = (property?: string, days = 7) =>
  useQuery({ queryKey: ['inspections', 'today', property, days], queryFn: () => api<Schedule>('/inspections/today', { query: { property, days } }) });
export const useCheckinForm = (id: string | undefined) =>
  useQuery({ queryKey: ['checkin', id], queryFn: () => api<CheckinForm>(`/contracts/${id}/checkin`), enabled: !!id });
export const useCheckoutForm = (id: string | undefined) =>
  useQuery({ queryKey: ['checkout', id], queryFn: () => api<CheckoutForm>(`/contracts/${id}/checkout`), enabled: !!id });
export const useRenewalTerms = (id: string | undefined) =>
  useQuery({ queryKey: ['renewal', id], queryFn: () => api<RenewalTerms>(`/contracts/${id}/renewal`), enabled: !!id, retry: false });

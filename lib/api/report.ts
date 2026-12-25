// Tipe & hook Dashboard, Laporan, Badge menu, dan Pencarian global (S6). Bentuk mengikuti backend/src/reports.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { PropertyRef } from './access';
import type { ApiInvoiceStatus } from './billing';
import { api } from './client';
import type { ScheduleItem } from './inspection';
import type { ContractStatus } from './tenant';

export type BadgeKey = 'approvals' | 'bookings' | 'inspections' | 'payments' | 'tickets';
export type Badges = Record<BadgeKey | 'notifications', number> & { date: string };

/** Angka badge menu diperbarui tiap menit dan saat jendela kembali aktif. */
export const useBadges = (enabled = true) =>
  useQuery({ queryKey: ['badges'], queryFn: () => api<Badges>('/dashboard/badges'), enabled, refetchInterval: 60_000, staleTime: 30_000 });

export interface StatusCounts { total: number; available: number; reserved: number; occupied: number; maintenance: number; cleaning: number }
export interface AgingItem {
  id: string;
  number: string;
  kind: 'REGULAR' | 'SHORTFALL';
  dueDate: string;
  total: number;
  status: ApiInvoiceStatus;
  statusLabel: string;
  daysLate: number;
  bucket: AgingBucket;
  contractId: string;
  tenant: { id: string; fullName: string; phone: string };
  room: { id: string; number: string };
  property: PropertyRef;
}
export type AgingBucket = 'current' | 'd1_7' | 'd8_30' | 'd31_60' | 'd60';

export interface Dashboard {
  date: string;
  properties: PropertyRef[];
  /** null bila pengguna tidak boleh melihat data kamar (mis. teknisi). */
  occupancy: (StatusCounts & { pct: number }) | null;
  occupancyByProperty: (StatusCounts & { pct: number; property: PropertyRef })[];
  /** null bila pengguna tidak boleh melihat tagihan. */
  arrears: { count: number; amount: number; overdueCount: number; overdueAmount: number; items: AgingItem[] } | null;
  approvals: { count: number; items: { id: string; number: string; type: string; typeLabel: string; subjectLabel: string; amount: number | null; createdAt: string }[] } | null;
  pendingPayments: number | null;
  revenue: { months: { month: string; label: string; total: number }[]; thisMonth: number; target: number | null; targetPct: number | null } | null;
}

export interface Agenda {
  date: string;
  properties: PropertyRef[];
  inspections: ScheduleItem[];
  payments: { id: string; amount: number; method: 'TRANSFER' | 'CASH'; createdAt: string; invoice: { id: string; number: string }; tenant: string; room: string }[];
  bookings: { id: string; number: string; status: ContractStatus; holdUntil: string | null; tenant: string; room: string }[];
  rooms: { id: string; number: string; floor: number; status: 'CLEANING' | 'MAINTENANCE'; updatedAt: string; property: PropertyRef }[];
  counts: { inspections: number; payments: number; bookings: number; attention: number; available: number; overdue: number };
}

export const useDashboard = (property?: string, enabled = true) =>
  useQuery({ queryKey: ['dashboard', property], queryFn: () => api<Dashboard>('/dashboard', { query: { property } }), enabled, placeholderData: keepPreviousData });
export const useAgenda = (property?: string, enabled = true) =>
  useQuery({ queryKey: ['agenda', property], queryFn: () => api<Agenda>('/dashboard/agenda', { query: { property } }), enabled, placeholderData: keepPreviousData });

// ─── Laporan ───

export type RevenueComponent = 'rent' | 'bookingFee' | 'electricity' | 'water' | 'lateFee' | 'other';
export const REVENUE_COLUMNS: { key: RevenueComponent; label: string }[] = [
  { key: 'rent', label: 'Sewa' },
  { key: 'bookingFee', label: 'Booking fee' },
  { key: 'electricity', label: 'Listrik' },
  { key: 'water', label: 'Air' },
  { key: 'lateFee', label: 'Denda' },
  { key: 'other', label: 'Lain-lain' },
];
type RevenueRow = Record<RevenueComponent, number> & { total: number };
export interface RevenueReport {
  from: string;
  to: string;
  properties: PropertyRef[];
  months: (RevenueRow & { month: string; label: string })[];
  byProperty: (RevenueRow & { property: PropertyRef })[];
  total: RevenueRow;
}
export interface OccupancyReport {
  from: string;
  to: string;
  date: string;
  properties: PropertyRef[];
  months: (StatusCounts & { month: string; label: string; source: 'live' | 'snapshot' | null; pct: number | null })[];
  byProperty: (StatusCounts & { pct: number; property: PropertyRef })[];
  total: StatusCounts & { pct: number };
}
export interface AgingReport {
  date: string;
  properties: PropertyRef[];
  items: AgingItem[];
  buckets: { bucket: AgingBucket; label: string; count: number; amount: number }[];
  total: { count: number; amount: number; overdueCount: number; overdueAmount: number };
}
export type ReportKind = 'revenue' | 'occupancy' | 'aging';
export interface ReportQuery { property?: string; from?: string; to?: string }

export const useRevenueReport = (q: ReportQuery, enabled: boolean) =>
  useQuery({ queryKey: ['report', 'revenue', q], queryFn: () => api<RevenueReport>('/reports/revenue', { query: { ...q } }), enabled, placeholderData: keepPreviousData });
export const useOccupancyReport = (q: ReportQuery, enabled: boolean) =>
  useQuery({ queryKey: ['report', 'occupancy', q], queryFn: () => api<OccupancyReport>('/reports/occupancy', { query: { ...q } }), enabled, placeholderData: keepPreviousData });
export const useAgingReport = (q: Pick<ReportQuery, 'property'>, enabled: boolean) =>
  useQuery({ queryKey: ['report', 'aging', q], queryFn: () => api<AgingReport>('/reports/aging', { query: { ...q } }), enabled, placeholderData: keepPreviousData });

// ─── Pencarian ───

export interface SearchResult {
  q: string;
  rooms: { id: string; number: string; floor: number; status: string; property: PropertyRef; href: string }[];
  tenants: { id: string; fullName: string; phone: string; status: string; href: string }[];
  contracts: { id: string; number: string; status: ContractStatus; statusLabel: string; tenant: string; room: string; property: PropertyRef; href: string }[];
  invoices: { id: string; number: string; status: ApiInvoiceStatus; statusLabel: string; total: number; tenant: string; room: string; href: string }[];
}
export const useSearch = (q: string) =>
  useQuery({ queryKey: ['search', q], queryFn: ({ signal }) => api<SearchResult>('/search', { query: { q }, signal }), enabled: q.length >= 2, placeholderData: keepPreviousData, staleTime: 15_000 });

// Keluhan / laporan kerusakan (Sprint 8). Menggantikan lib/tickets.ts (localStorage).
// Bentuk respons mengikuti backend/src/tickets/tickets.service.ts.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiPage } from './client';
import type { PropertyRef } from './access';

export type TicketCategory = 'WATER' | 'AC' | 'ELECTRICITY' | 'INTERNET' | 'FURNITURE' | 'CLEANLINESS' | 'SECURITY' | 'OTHER';
export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'EMERGENCY';
export type TicketStatus = 'NEW' | 'IN_PROGRESS' | 'WAITING_PARTS' | 'RESOLVED' | 'CLOSED';
export type TicketTab = 'ACTIVE' | 'ALL' | TicketStatus;
export type RoomStatusApi = 'AVAILABLE' | 'RESERVED' | 'OCCUPIED' | 'MAINTENANCE' | 'CLEANING';

export const STATUS_LABEL: Record<TicketStatus, string> = {
  NEW: 'Baru',
  IN_PROGRESS: 'Diproses',
  WAITING_PARTS: 'Menunggu suku cadang',
  RESOLVED: 'Selesai',
  CLOSED: 'Ditutup',
};
export const PRIORITY_LABEL: Record<TicketPriority, string> = { EMERGENCY: 'Darurat', HIGH: 'Tinggi', MEDIUM: 'Sedang', LOW: 'Rendah' };
/** Harus sama dengan backend/src/tickets/ticket-rules.ts (FR-M12-02). */
export const SLA_HOURS: Record<TicketPriority, number> = { EMERGENCY: 4, HIGH: 24, MEDIUM: 48, LOW: 72 };

/** Kategori + contoh judul untuk form portal (FR-M12-01). */
export const CATEGORIES: { id: TicketCategory; label: string; hint: string; examples: string[] }[] = [
  { id: 'WATER', label: 'Air', hint: 'Air mati, bocor, keran, toilet', examples: ['Air tidak nyala', 'Keran bocor', 'Toilet mampet', 'Air panas tidak keluar'] },
  { id: 'AC', label: 'AC', hint: 'Tidak dingin, bocor, berisik', examples: ['AC tidak dingin', 'AC menetes air', 'AC berisik', 'Remote AC rusak'] },
  { id: 'ELECTRICITY', label: 'Listrik', hint: 'Lampu, stopkontak, token', examples: ['Lampu kamar mati', 'Stopkontak tidak berfungsi', 'Listrik sering turun'] },
  { id: 'INTERNET', label: 'Internet', hint: 'WiFi lambat atau putus', examples: ['WiFi tidak tersambung', 'Internet sangat lambat'] },
  { id: 'FURNITURE', label: 'Perabot', hint: 'Kasur, lemari, pintu, kunci', examples: ['Kunci pintu macet', 'Engsel lemari lepas', 'Kasur rusak'] },
  { id: 'CLEANLINESS', label: 'Kebersihan', hint: 'Area bersama, sampah, hama', examples: ['Sampah belum diangkut', 'Ada kecoa / semut'] },
  { id: 'SECURITY', label: 'Keamanan', hint: 'CCTV, akses, orang asing', examples: ['Kartu akses tidak terbaca', 'Pintu gerbang rusak'] },
  { id: 'OTHER', label: 'Lainnya', hint: 'Hal lain', examples: [] },
];

export const PRIORITIES: { id: TicketPriority; hint: string }[] = [
  { id: 'LOW', hint: 'Tidak mengganggu aktivitas' },
  { id: 'MEDIUM', hint: 'Mengganggu, masih bisa ditunggu' },
  { id: 'HIGH', hint: 'Sangat mengganggu' },
  { id: 'EMERGENCY', hint: 'Air mati total, korsleting, bocor besar' },
];

export interface TicketUpdate {
  id: string;
  at: string;
  by: string;
  kind: 'TENANT' | 'STAFF' | 'SYSTEM';
  text: string;
  statusChange: TicketStatus | null;
}

export interface TicketItem {
  id: string;
  number: string;
  title: string;
  category: TicketCategory;
  categoryLabel: string;
  priority: TicketPriority;
  priorityLabel: string;
  status: TicketStatus;
  statusLabel: string;
  slaDueAt: string;
  slaBreached: boolean;
  slaEscalatedAt: string | null;
  rating: number | null;
  resolvedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  attachmentCount: number;
  property: PropertyRef;
  room: { id: string; number: string; status: RoomStatusApi };
  tenant: { id: string; fullName: string };
  assignee: { id: string; name: string } | null;
  canHandle: boolean;
  /** Boleh menugaskan petugas (izin ticket.assign). */
  canAssign: boolean;
}

export interface TicketDetail extends TicketItem {
  detail: string;
  visitWindow: string;
  allowEnter: boolean;
  room: TicketItem['room'] & { statusLabel: string };
  attachments: { id: string; originalName: string; contentType: string; size: number }[];
  updates: TicketUpdate[];
  statusTargets: TicketStatus[];
  assignees: { id: string; name: string }[];
  canMaintenance: boolean;
  slaHours: number;
}

export interface TicketSummary {
  counts: Record<TicketTab, number>;
  emergencyActive: number;
  slaBreached: number;
  rating: { average: number | null; count: number };
  latest: TicketItem[];
  slaHours: Record<TicketPriority, number>;
}

export interface PortalTicket {
  id: string;
  number: string;
  title: string;
  detail: string;
  category: TicketCategory;
  categoryLabel: string;
  priority: TicketPriority;
  priorityLabel: string;
  status: TicketStatus;
  statusLabel: string;
  visitWindow: string;
  allowEnter: boolean;
  slaDueAt: string;
  rating: number | null;
  resolvedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  room: string;
  property: string;
  assignee: string | null;
  attachmentIds: string[];
  updates: TicketUpdate[];
  canRate: boolean;
  canReopen: boolean;
}

export interface PortalTickets {
  items: PortalTicket[];
  /** Kamar yang ditempati; null = belum check-in (belum bisa melapor). */
  room: { number: string; property: string } | null;
  slaHours: Record<TicketPriority, number>;
  autoCloseDays: number;
}

export interface CreateTicket {
  category: TicketCategory;
  priority: TicketPriority;
  title: string;
  detail: string;
  visitWindow: string;
  allowEnter: boolean;
  attachmentIds?: string[];
}

// ─── Staff ───

export interface TicketQuery { property?: string; status: TicketTab; q?: string; mine?: boolean; page?: number }

export const useTickets = (q: TicketQuery, enabled = true) =>
  useQuery({
    queryKey: ['tickets', 'list', q],
    queryFn: () => apiPage<TicketItem>('/tickets', { query: { ...q, pageSize: 50, mine: q.mine || undefined } }),
    enabled,
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

export const useTicketSummary = (property?: string, enabled = true) =>
  useQuery({
    queryKey: ['tickets', 'summary', property ?? 'all'],
    queryFn: () => api<TicketSummary>('/tickets/summary', { query: { property } }),
    enabled,
    refetchInterval: 60_000,
  });

/** KPI penyelesaian tugas per petugas (GET /tickets/kpi). */
export interface TicketKpiRow {
  assignee: { id: string; name: string };
  assigned: number;
  resolved: number;
  open: number;
  overdue: number;
  completionPct: number | null;
  avgResolveHours: number | null;
  onTimePct: number | null;
  rating: number | null;
  ratingCount: number;
}
export interface TicketKpi {
  month: string;
  /** ALL = semua petugas (penugas/pemantau); MINE = KPI sendiri (teknisi). */
  scope: 'ALL' | 'MINE';
  rows: TicketKpiRow[];
  total: Omit<TicketKpiRow, 'assignee'>;
}

export const useTicketKpi = (property: string | undefined, month: string, enabled = true) =>
  useQuery({
    queryKey: ['tickets', 'kpi', property ?? 'all', month],
    queryFn: () => api<TicketKpi>('/tickets/kpi', { query: { property, month } }),
    enabled,
    placeholderData: keepPreviousData,
  });

export const useTicket = (id: string | undefined) =>
  useQuery({ queryKey: ['tickets', 'detail', id], queryFn: () => api<TicketDetail>(`/tickets/${id}`), enabled: !!id });

/** Mutasi staff: hasilnya detail terbaru; daftar, KPI, dan badge ikut diperbarui. */
function useTicketMutation<V>(fn: (v: V) => Promise<TicketDetail>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (d) => {
      qc.setQueryData(['tickets', 'detail', d.id], d);
      void qc.invalidateQueries({ queryKey: ['tickets', 'list'] });
      void qc.invalidateQueries({ queryKey: ['tickets', 'summary'] });
      void qc.invalidateQueries({ queryKey: ['badges'] });
      void qc.invalidateQueries({ queryKey: ['rooms'] });
    },
  });
}

export const useUpdateTicket = (id: string) =>
  useTicketMutation((body: { assigneeId?: string | null; status?: TicketStatus; priority?: TicketPriority; note?: string }) =>
    api<TicketDetail>(`/tickets/${id}`, { method: 'PATCH', body }),
  );
export const useTicketNote = (id: string) =>
  useTicketMutation((text: string) => api<TicketDetail>(`/tickets/${id}/updates`, { method: 'POST', body: { text } }));
export const useTicketMaintenance = (id: string) =>
  useTicketMutation((note?: string) => api<TicketDetail>(`/tickets/${id}/maintenance`, { method: 'POST', body: note ? { note } : {} }));

export const ticketAttachmentUrl = (ticketId: string, fileId: string) =>
  api<{ url: string; expiresAt: string }>(`/tickets/${ticketId}/attachments/${fileId}/url`);

// ─── Portal penghuni ───

export const usePortalTickets = () => useQuery({ queryKey: ['portal', 'tickets'], queryFn: () => api<PortalTickets>('/portal/tickets') });

function usePortalTicketMutation<V>(fn: (v: V) => Promise<PortalTicket>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (t) =>
      qc.setQueryData<PortalTickets>(['portal', 'tickets'], (d) =>
        d ? { ...d, items: d.items.some((x) => x.id === t.id) ? d.items.map((x) => (x.id === t.id ? t : x)) : [t, ...d.items] } : d,
      ),
  });
}

export const useCreateTicket = () => usePortalTicketMutation((body: CreateTicket) => api<PortalTicket>('/portal/tickets', { method: 'POST', body }));
export const useRateTicket = () =>
  usePortalTicketMutation(({ id, rating, comment }: { id: string; rating: number; comment?: string }) =>
    api<PortalTicket>(`/portal/tickets/${id}/rating`, { method: 'POST', body: { rating, ...(comment ? { comment } : {}) } }),
  );
export const useReopenTicket = () =>
  usePortalTicketMutation(({ id, reason }: { id: string; reason: string }) => api<PortalTicket>(`/portal/tickets/${id}/reopen`, { method: 'POST', body: { reason } }));

export const portalAttachmentUrl = (ticketId: string, fileId: string) =>
  api<{ url: string; expiresAt: string }>(`/portal/tickets/${ticketId}/attachments/${fileId}/url`);

/** "lewat 3 jam" / "sisa 5 jam" relatif terhadap batas SLA. */
export function slaText(dueIso: string, now = Date.now()) {
  const h = Math.round((Date.parse(dueIso) - now) / 3_600_000);
  if (h < 0) return `lewat ${-h >= 48 ? `${Math.round(-h / 24)} hari` : `${-h} jam`}`;
  return h >= 48 ? `sisa ${Math.round(h / 24)} hari` : `sisa ${Math.max(h, 0)} jam`;
}

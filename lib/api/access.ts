// Tipe respons modul akses (S1): pengguna, penugasan, persetujuan, audit log.
// Bentuknya mengikuti service backend (src/users, src/approvals, src/audit).
import type { ApiRole, Perm } from '@/lib/roles';

export interface PropertyRef { id: string; code: string; name: string }

export interface UserRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: ApiRole;
  roleId: string;
  roleName: string;
  /** GLOBAL = semua properti; PROPERTY = sesuai penugasan. */
  roleScope: RoleScope;
  isActive: boolean;
  activated: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  assignments: { propertyId: string; code: string; name: string; permissions: Perm[] }[];
}

export interface Ceiling { permissions: Perm[]; available: Perm[] }

export type RoleScope = 'GLOBAL' | 'PROPERTY';
export interface RoleRow {
  id: string;
  /** Peran bawaan: SUPERADMIN / OWNER / STAFF; null = peran kustom. */
  key: 'SUPERADMIN' | 'OWNER' | 'STAFF' | null;
  name: string;
  description: string | null;
  scope: RoleScope;
  permissions: Perm[];
  isSystem: boolean;
  /** Super Admin: izin selalu penuh, tidak bisa diubah. */
  locked: boolean;
  userCount: number;
}
export interface PermissionInfo { key: Perm; label: string; scopes: RoleScope[] }
export interface RoleList { roles: RoleRow[]; permissions: PermissionInfo[] }

/** Kebijakan persetujuan pembayaran bertingkat. */
export interface ApprovalLevel { name: string; roleIds: string[]; minAmount: number; roles?: { id: string; name: string }[] }
export interface ApprovalPolicy { levels: ApprovalLevel[]; distinctApprovers: boolean }

export type ApprovalType = 'DISCOUNT' | 'LATE_FEE_WAIVER' | 'DEPOSIT_REFUND' | 'BLACKLIST' | 'PRICE_CHANGE' | 'INVOICE_CANCELLATION' | 'BLACKLIST_BOOKING';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface Approval {
  id: string;
  number: string;
  type: ApprovalType;
  subjectLabel: string;
  amount: number | null;
  reason: string;
  status: ApprovalStatus;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
  property: PropertyRef;
  requestedBy: { id: string; name: string; role: ApiRole };
  decidedBy: { id: string; name: string; role: ApiRole } | null;
  /** Lampiran bukti; dibuka lewat GET /files/:id/url. */
  attachments: { id: string; originalName: string; contentType: string }[];
  canDecide: boolean;
}

export interface AuditRow {
  id: string;
  at: string;
  actorLabel: string;
  action: string;
  entity: string;
  entityId: string | null;
  summary: string;
  before: unknown;
  after: unknown;
  property: PropertyRef | null;
}

export const API_ROLE_LABEL: Record<ApiRole, string> = { SUPERADMIN: 'Super Admin', OWNER: 'Owner', STAFF: 'Staff', CUSTOM_GLOBAL: 'Peran kustom' };

export const APPROVAL_TYPE_LABEL: Record<ApprovalType, string> = {
  DISCOUNT: 'Diskon',
  LATE_FEE_WAIVER: 'Hapus denda',
  DEPOSIT_REFUND: 'Refund deposit',
  BLACKLIST: 'Blacklist',
  PRICE_CHANGE: 'Perubahan harga',
  INVOICE_CANCELLATION: 'Batal tagihan',
  BLACKLIST_BOOKING: 'Booking tenant blacklist',
};

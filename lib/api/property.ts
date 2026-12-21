// Tipe & hook modul Properti dan Kamar (S2). Bentuk mengikuti backend/src/properties dan backend/src/rooms.
import { useQuery } from '@tanstack/react-query';
import type { RoomStatus as UiRoomStatus } from '@/lib/data';
import { api } from './client';

export type ApiRoomStatus = 'AVAILABLE' | 'RESERVED' | 'OCCUPIED' | 'MAINTENANCE' | 'CLEANING';
export type MeterType = 'TOKEN' | 'POSTPAID' | 'INCLUDED';

/** Label tampilan sama dengan mockup (dipakai Badge & warna denah). */
export const STATUS_UI: Record<ApiRoomStatus, UiRoomStatus> = {
  AVAILABLE: 'Available',
  RESERVED: 'Reserved',
  OCCUPIED: 'Occupied',
  MAINTENANCE: 'Maintenance',
  CLEANING: 'Cleaning',
};
export const ROOM_STATUSES = Object.keys(STATUS_UI) as ApiRoomStatus[];

export const METER_LABEL: Record<MeterType, string> = {
  TOKEN: 'Token prabayar',
  POSTPAID: 'Pascabayar (dicatat bulanan)',
  INCLUDED: 'Termasuk sewa',
};

export interface PropertySummary {
  id: string;
  code: string;
  name: string;
  city: string;
  address: string;
  mapsUrl: string | null;
  phone: string | null;
  floors: number;
  roomCapacity: number;
  facilities: string[];
  photoIds: string[];
  isActive: boolean;
  pic: { id: string; name: string } | null;
  checkInTime: string | null;
  checkOutTime: string | null;
  occupancy: { total: number; occupied: number; byStatus: Record<ApiRoomStatus, number> };
}

export interface PropertySettings {
  checkInTime: string;
  checkOutTime: string;
  holdHours: number;
  dueDay: number;
  invoiceLeadDays: number;
  lateFeePerDay: number;
  lateFeeGraceDays: number;
  lateFeeCap: number | null;
  defaultDeposit: number;
  discountCap: number;
  refundApprovalCap: number | null;
  electricityTariff: number | null;
  waterFlatFee: number | null;
  monthlyTarget: number | null;
  bankName: string | null;
  accountNo: string | null;
  accountName: string | null;
  /** Gambar QRIS merchant (file purpose "qris"); null = belum ada. */
  qrisFileId: string | null;
}

/** Field yang diterima PUT /properties/:id/settings. Respons GET berisi kolom lain (propertyId, updatedAt) yang ditolak validasi. */
export const SETTING_KEYS = [
  'checkInTime', 'checkOutTime', 'holdHours', 'dueDay', 'invoiceLeadDays', 'lateFeePerDay', 'lateFeeGraceDays', 'lateFeeCap',
  'defaultDeposit', 'discountCap', 'refundApprovalCap', 'electricityTariff', 'waterFlatFee', 'monthlyTarget', 'bankName', 'accountNo', 'accountName', 'qrisFileId',
] as const satisfies readonly (keyof PropertySettings)[];

/** Ambil hanya field pengaturan yang boleh dikirim ke API. */
export const settingsBody = (s: PropertySettings): PropertySettings =>
  Object.fromEntries(SETTING_KEYS.map((k) => [k, s[k]])) as unknown as PropertySettings;

export interface RoomType {
  id: string;
  propertyId: string;
  name: string;
  defaultArea: number;
  defaultMonthly: number;
  defaultDaily: number;
  _count?: { rooms: number };
}

export interface PropertyDetail extends PropertySummary {
  settings: PropertySettings;
  roomTypes: RoomType[];
}

export interface RoomItem {
  id: string;
  propertyId: string;
  number: string;
  floor: number;
  area: number;
  monthlyPrice: number;
  dailyPrice: number;
  facilities: string[];
  meterType: MeterType;
  meterNo: string | null;
  status: ApiRoomStatus;
  photoIds: string[];
  roomType: { id: string; name: string };
  occupant: { contractId: string; contractNumber: string; status: string; tenantId: string; name: string; startDate: string; endDate: string } | null;
  pendingPrice: { id: string; newMonthly: number; newDaily: number | null; effectiveDate: string; approval: { number: string; status: string } | null } | null;
  allowedTransitions: ApiRoomStatus[];
}

export interface RoomDetail extends RoomItem {
  statusHistory: { id: string; from: ApiRoomStatus; to: ApiRoomStatus; reason: string; at: string; user: string }[];
  priceHistory: {
    id: string;
    oldMonthly: number;
    newMonthly: number;
    effectiveDate: string;
    appliedAt: string | null;
    reason: string | null;
    createdBy: { name: string } | null;
    approval: { number: string; status: string } | null;
    status: 'APPLIED' | 'SCHEDULED' | 'PENDING_APPROVAL' | 'REJECTED' | 'CANCELLED';
  }[];
}

export const useProperties = () => useQuery({ queryKey: ['properties'], queryFn: () => api<PropertySummary[]>('/properties') });
export const useProperty = (id: string | undefined) =>
  useQuery({ queryKey: ['property', id], queryFn: () => api<PropertyDetail>(`/properties/${id}`), enabled: !!id });
export const useRoomTypes = (propertyId: string | undefined) =>
  useQuery({ queryKey: ['room-types', propertyId], queryFn: () => api<RoomType[]>('/room-types', { query: { property: propertyId } }), enabled: !!propertyId });
export const useRooms = (propertyId: string | undefined) =>
  useQuery({ queryKey: ['rooms', propertyId], queryFn: () => api<RoomItem[]>(`/properties/${propertyId}/rooms`), enabled: !!propertyId });
export const useRoom = (id: string | undefined) =>
  useQuery({ queryKey: ['room', id], queryFn: () => api<RoomDetail>(`/rooms/${id}`), enabled: !!id });

/** Angka dari input berformat "1.500.000". */
export const parseRupiah = (v: string) => Number(v.replace(/\D/g, '')) || 0;

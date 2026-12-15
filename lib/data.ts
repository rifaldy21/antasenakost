// Data contoh untuk mockup. Pada sistem nyata data berasal dari REST API (NestJS + PostgreSQL).

export type RoomStatus = 'Available' | 'Reserved' | 'Occupied' | 'Maintenance' | 'Cleaning';
export type TenantStatus = 'Active' | 'Reserved' | 'Checked_out' | 'Blacklisted';
export type InvoiceStatus = 'Unpaid' | 'Pending' | 'Paid' | 'Overdue' | 'Cancelled';
export type Role = 'Super Admin' | 'Owner' | 'Staff';

export interface Property { id: string; name: string; city: string; address: string; pic: string; floors: number; rooms: number; facilities: string[]; checkIn: string; checkOut: string; }
export type MeterType = 'TOKEN' | 'POSTPAID' | 'INCLUDED';
export const METER_LABEL: Record<MeterType, string> = { TOKEN: 'Token prabayar', POSTPAID: 'Pascabayar (dicatat bulanan)', INCLUDED: 'Termasuk sewa' };

/** Tipe kamar per properti: luas & harga default saat menambah kamar. */
export interface RoomType { id: string; propertyId: string; name: string; area: number; monthly: number; daily: number; }
/**
 * `photos` berisi kunci foto contoh (lihat components/room/photos.ts) atau URL gambar.
 * `typeId` menunjuk ke `roomTypes`; `type` adalah nama tipenya (disalin agar mudah ditampilkan).
 */
export interface Room { no: string; propertyId: string; floor: number; typeId: string; type: string; area: number; monthly: number; daily: number; status: RoomStatus; tenant?: string; facilities: string[]; photos: string[]; meter: MeterType; }
export interface Tenant { id: string; name: string; nik: string; phone: string; room: string; propertyId: string; contractEnd: string; status: TenantStatus; bill: string; emergency: string; }
export interface Invoice { no: string; tenant: string; room: string; propertyId: string; due: string; rent: number; electricity: number; water: number; lateFee: number; discount: number; method: string; status: InvoiceStatus; }

export const properties: Property[] = [
  { id: 'BGR', name: 'Kost Living Bogor', city: 'Bogor, Jawa Barat', address: 'Jl. Pajajaran No. 18', pic: 'Budi', floors: 3, rooms: 30, facilities: ['WiFi', 'CCTV', 'Parkir', 'AC'], checkIn: '14.00', checkOut: '12.00' },
  { id: 'CLD', name: 'Kost Living Ciledug', city: 'Tangerang, Banten', address: 'Jl. HOS Cokroaminoto No. 7', pic: 'Lia', floors: 2, rooms: 18, facilities: ['WiFi', 'CCTV', 'Parkir', 'AC'], checkIn: '14.00', checkOut: '12.00' },
];

const plan: Record<string, string[]> = {
  BGR: ['OOOAOOOOOO', 'OOOOMOOOOO', 'OROOOOOOOO'],
  CLD: ['OOOOOOOAO', 'OOORAOOOO'],
};
const code: Record<string, RoomStatus> = { O: 'Occupied', A: 'Available', R: 'Reserved', M: 'Maintenance', C: 'Cleaning' };
const tenantNames = ['John', 'Andi Saputra', 'Melati Ayu', 'Fajar Nugroho', 'Dimas Pratama', 'Putri Amelia', 'Rizky Hidayat', 'Sari Wulandari', 'Gilang R.', 'Bayu Santoso', 'Citra Maharani', 'Yoga Firmansyah', 'Nadia Putri'];

export const roomTypes: RoomType[] = [
  { id: 'BGR-STD', propertyId: 'BGR', name: 'Standard', area: 12, monthly: 1_500_000, daily: 150_000 },
  { id: 'BGR-DLX', propertyId: 'BGR', name: 'Deluxe', area: 16, monthly: 1_800_000, daily: 180_000 },
  { id: 'CLD-STD', propertyId: 'CLD', name: 'Standard', area: 12, monthly: 1_400_000, daily: 140_000 },
  { id: 'CLD-SUP', propertyId: 'CLD', name: 'Superior', area: 14, monthly: 1_600_000, daily: 160_000 },
];

const FAC_STANDARD = ['AC', 'WiFi', 'Kamar mandi dalam', 'Kloset duduk', 'Kasur single', 'Bantal & guling', 'Lemari', 'Meja kerja', 'Kursi'];
const FAC_SUPERIOR = ['AC', 'WiFi', 'Kamar mandi dalam', 'Water heater', 'Kloset duduk', 'Kasur double', 'Bantal & guling', 'Lemari', 'Meja kerja', 'Kursi', 'Jendela luar'];
const FAC_DELUXE = ['AC', 'WiFi', 'Smart TV', 'Kamar mandi dalam', 'Water heater', 'Shower', 'Kloset duduk', 'Kasur queen', 'Bantal & guling', 'Lemari', 'Meja kerja', 'Kursi', 'Cermin', 'Jendela luar'];

/** Tipe kamar contoh: lantai 3 Bogor = Deluxe, lantai 2 Ciledug = Superior, sisanya Standard. */
const typeOf = (pid: string, floor: number) => roomTypes.find((t) => t.id === (pid === 'BGR' ? (floor === 3 ? 'BGR-DLX' : 'BGR-STD') : floor === 2 ? 'CLD-SUP' : 'CLD-STD'))!;
/** Sebagian kamar sengaja belum lengkap (tanpa foto / fasilitas minim) untuk contoh halaman Pengaturan kamar. */
const photosOf = (pid: string, no: string, floor: number): string[] => {
  const n = Number(no) % 100;
  if (pid === 'BGR') return floor === 3 && n > 4 ? [] : n % 2 ? ['kamar', 'lorong', 'eksterior'] : ['kamar', 'eksterior', 'parkir'];
  return floor === 2 && n > 5 ? [] : ['kamar', 'lorong', 'parkir'];
};
const facilitiesOf = (t: RoomType, pid: string, no: string) => {
  if (pid === 'CLD' && Number(no) >= 208) return ['AC', 'WiFi'];
  return t.name === 'Deluxe' ? FAC_DELUXE : t.name === 'Superior' ? FAC_SUPERIOR : FAC_STANDARD;
};

export const rooms: Room[] = Object.entries(plan).flatMap(([pid, floors]) =>
  floors.flatMap((row, f) => row.split('').map((c, i) => {
    const no = String((f + 1) * 100 + i + 1);
    const status = code[c];
    const idx = (f * 10 + i) % tenantNames.length;
    const t = typeOf(pid, f + 1);
    return {
      no, propertyId: pid, floor: f + 1, typeId: t.id, type: t.name, area: t.area,
      monthly: pid === 'BGR' ? 1_500_000 + f * 50_000 : 1_400_000, daily: 150_000, status,
      tenant: status === 'Occupied' ? (no === '101' && pid === 'BGR' ? 'John' : tenantNames[idx]) : undefined,
      facilities: facilitiesOf(t, pid, no), photos: photosOf(pid, no, f + 1), meter: pid === 'BGR' ? 'TOKEN' : 'POSTPAID',
    };
  }))
);

export const tenants: Tenant[] = [
  { id: 'T001', name: 'John', nik: '3271xxxxxxxx0012', phone: '0812-xxxx-4410', room: '101', propertyId: 'BGR', contractEnd: '01-10-2027', status: 'Active', bill: 'Lunas', emergency: 'Maria (istri) · 0813-xxxx-9921' },
  { id: 'T002', name: 'Dimas Pratama', nik: '3201xxxxxxxx2210', phone: '0857-xxxx-1182', room: '205', propertyId: 'BGR', contractEnd: '15-03-2027', status: 'Active', bill: 'Overdue 9 hari', emergency: 'Ibu Siti · 0812-xxxx-3301' },
  { id: 'T003', name: 'Sari Wulandari', nik: '3671xxxxxxxx5521', phone: '0813-xxxx-7720', room: '112', propertyId: 'CLD', contractEnd: '01-06-2027', status: 'Active', bill: 'Overdue 4 hari', emergency: 'Rudi · 0812-xxxx-8810' },
  { id: 'T004', name: 'Rizky Hidayat', nik: '3674xxxxxxxx1190', phone: '0821-xxxx-4471', room: '107', propertyId: 'CLD', contractEnd: '20-12-2026', status: 'Active', bill: 'Lunas', emergency: 'Hana · 0813-xxxx-6612' },
  { id: 'T005', name: 'Nadia Putri', nik: '3201xxxxxxxx7731', phone: '0812-xxxx-5507', room: '302', propertyId: 'BGR', contractEnd: '—', status: 'Reserved', bill: 'Booking fee lunas', emergency: 'Andre · 0815-xxxx-2290' },
  { id: 'T006', name: 'Fajar Nugroho', nik: '3271xxxxxxxx8842', phone: '0819-xxxx-3318', room: '210', propertyId: 'BGR', contractEnd: '01-08-2027', status: 'Active', bill: 'Menunggu verifikasi', emergency: 'Dewi · 0812-xxxx-4473' },
  { id: 'T007', name: 'Ayu Lestari', nik: '3674xxxxxxxx3305', phone: '0838-xxxx-9012', room: '104', propertyId: 'CLD', contractEnd: '30-11-2026', status: 'Checked_out', bill: 'Deposit direfund', emergency: 'Tono · 0812-xxxx-1100' },
  { id: 'T008', name: 'Hendra K.', nik: '3201xxxxxxxx4471', phone: '0812-xxxx-0000', room: '—', propertyId: '—', contractEnd: '—', status: 'Blacklisted', bill: '—', emergency: '—' },
];

export const invoices: Invoice[] = [
  { no: 'INV-BGR-2612-101', tenant: 'John', room: '101', propertyId: 'BGR', due: '01-12-2026', rent: 1_500_000, electricity: 108_000, water: 32_000, lateFee: 0, discount: 0, method: 'Transfer', status: 'Paid' },
  { no: 'INV-BGR-2612-210', tenant: 'Fajar Nugroho', room: '210', propertyId: 'BGR', due: '01-12-2026', rent: 1_600_000, electricity: 123_000, water: 32_000, lateFee: 0, discount: 0, method: 'Transfer', status: 'Pending' },
  { no: 'INV-BGR-2612-205', tenant: 'Dimas Pratama', room: '205', propertyId: 'BGR', due: '01-12-2026', rent: 1_550_000, electricity: 0, water: 0, lateFee: 400_000, discount: 0, method: '—', status: 'Overdue' },
  { no: 'INV-CLD-2612-112', tenant: 'Sari Wulandari', room: '112', propertyId: 'CLD', due: '05-12-2026', rent: 1_400_000, electricity: 100_000, water: 0, lateFee: 200_000, discount: 0, method: '—', status: 'Overdue' },
  { no: 'INV-BGR-2612-301', tenant: 'Andi Saputra', room: '301', propertyId: 'BGR', due: '08-12-2026', rent: 1_550_000, electricity: 0, water: 0, lateFee: 0, discount: 0, method: '—', status: 'Overdue' },
  { no: 'INV-CLD-2612-107', tenant: 'Rizky Hidayat', room: '107', propertyId: 'CLD', due: '01-12-2026', rent: 1_400_000, electricity: 64_000, water: 16_000, lateFee: 0, discount: 0, method: 'Tunai', status: 'Paid' },
  { no: 'INV-BGR-2612-118', tenant: 'Melati Ayu', room: '118', propertyId: 'BGR', due: '10-12-2026', rent: 1_500_000, electricity: 20_000, water: 0, lateFee: 0, discount: 0, method: '—', status: 'Unpaid' },
  { no: 'INV-CLD-2612-109', tenant: 'Gilang R.', room: '109', propertyId: 'CLD', due: '10-12-2026', rent: 1_400_000, electricity: 0, water: 0, lateFee: 0, discount: 10_000, method: 'Transfer', status: 'Pending' },
  { no: 'INV-BGR-2612-224', tenant: 'Putri Amelia', room: '224', propertyId: 'BGR', due: '01-12-2026', rent: 1_550_000, electricity: 60_000, water: 0, lateFee: 0, discount: 0, method: 'Tunai', status: 'Paid' },
];

export const invoiceTotal = (i: Invoice) => i.rent + i.electricity + i.water + i.lateFee - i.discount;

export const revenue = [
  { m: 'Jul', v: 55.1 }, { m: 'Agu', v: 57.4 }, { m: 'Sep', v: 58.0 }, { m: 'Okt', v: 60.3 }, { m: 'Nov', v: 60.6 }, { m: 'Des', v: 64.2 },
];

/** Pendapatan per properti (Rp juta). Jumlah kedua properti = `revenue`. */
export const revenueByProp: Record<string, number[]> = {
  BGR: [34.2, 35.6, 36.0, 37.4, 37.6, 39.8],
  CLD: [20.9, 21.8, 22.0, 22.9, 23.0, 24.4],
};
export const revenueTarget: Record<string, number> = { BGR: 42, CLD: 26 };
export const revenueFor = (ids: string[]) => revenue.map((r, i) => ({ m: r.m, v: Math.round(ids.reduce((s, id) => s + (revenueByProp[id]?.[i] ?? 0), 0) * 10) / 10 }));

export const revenueReport = [
  { month: 'Oktober', rent: 55.8, electricity: 3.2, water: 0.8, lateFee: 0.3, other: 0.2 },
  { month: 'November', rent: 56.1, electricity: 3.2, water: 0.8, lateFee: 0.4, other: 0.1 },
  { month: 'Desember', rent: 59.2, electricity: 3.4, water: 0.9, lateFee: 0.5, other: 0.2 },
];

export const agenda = [
  { t: '09.00', what: 'Check-in Nadia Putri', where: 'Kamar 302 · Bogor', href: '/checkin', propertyId: 'BGR' },
  { t: '13.00', what: 'Check-out Rizky Hidayat', where: 'Kamar 107 · Ciledug', href: '/checkin', propertyId: 'CLD' },
  { t: '15.00', what: 'Verifikasi 2 bukti transfer', where: 'Tagihan Desember · Bogor', href: '/tagihan', propertyId: 'BGR' },
  { t: '16.00', what: 'Check-in tenant baru', where: 'Kamar 118 · Bogor', href: '/checkin', propertyId: 'BGR' },
  { t: '17.00', what: 'Serah terima kunci kamar 109', where: 'Kamar 109 · Ciledug', href: '/checkin', propertyId: 'CLD' },
];

export const users = [
  { name: 'Rina Susanti', role: 'Owner' as Role, property: 'Semua', active: true },
  { name: 'Admin Antasena', role: 'Super Admin' as Role, property: 'Semua', active: true },
  { name: 'Budi', role: 'Staff' as Role, property: 'Bogor', active: true },
  { name: 'Lia', role: 'Staff' as Role, property: 'Ciledug', active: true },
];

export const propName = (id: string) => properties.find((p) => p.id === id)?.name.replace('Kost Living ', '') ?? '—';

export type ApprovalType = 'Diskon' | 'Hapus denda' | 'Refund deposit' | 'Blacklist' | 'Perubahan harga' | 'Pembatalan invoice';
export interface Approval { id: string; type: ApprovalType; subject: string; detail: string; amount?: number; by: string; propertyId: string; at: string; }

export const approvals: Approval[] = [
  { id: 'AP-031', type: 'Hapus denda', subject: 'Dimas Pratama · Kamar 205', detail: 'Tenant sakit dan dirawat 5 hari; minta penghapusan denda keterlambatan Desember.', amount: 250_000, by: 'Budi (Staff)', propertyId: 'BGR', at: '09-12-2026 08.40' },
  { id: 'AP-030', type: 'Diskon', subject: 'Nadia Putri · Kamar 302', detail: 'Diskon bulan pertama untuk kontrak 12 bulan.', amount: 150_000, by: 'Budi (Staff)', propertyId: 'BGR', at: '08-12-2026 16.12' },
  { id: 'AP-029', type: 'Perubahan harga', subject: 'Tipe Standard · Kost Living Ciledug', detail: 'Harga bulanan Rp 1.400.000 → Rp 1.450.000, berlaku 01-02-2027 untuk kontrak baru.', by: 'Admin Antasena', propertyId: 'CLD', at: '08-12-2026 10.05' },
  { id: 'AP-028', type: 'Blacklist', subject: 'Hendra K. · NIK ···4471', detail: 'Merusak fasilitas dan menunggak 3 bulan (2025). Bukti foto dan berita acara terlampir.', by: 'Lia (Staff)', propertyId: 'CLD', at: '07-12-2026 19.30' },
];

export const auditLog = [
  { at: '09-12-2026 09.02', user: 'Budi (Staff)', action: 'Verifikasi pembayaran', target: 'INV-BGR-2612-101 → Paid', propertyId: 'BGR' },
  { at: '09-12-2026 08.40', user: 'Budi (Staff)', action: 'Ajukan hapus denda', target: 'INV-BGR-2612-205 · Rp 250.000', propertyId: 'BGR' },
  { at: '08-12-2026 17.25', user: 'Rina Susanti (Owner)', action: 'Setujui refund deposit', target: 'Ayu Lestari · Rp 1.000.000', propertyId: 'CLD' },
  { at: '08-12-2026 16.12', user: 'Budi (Staff)', action: 'Ubah status kamar', target: 'Kamar 205 → Maintenance (AC rusak)', propertyId: 'BGR' },
  { at: '08-12-2026 10.05', user: 'Admin Antasena (Super Admin)', action: 'Ajukan perubahan harga', target: 'Standard Ciledug → Rp 1.450.000', propertyId: 'CLD' },
  { at: '07-12-2026 14.11', user: 'Admin Antasena (Super Admin)', action: 'Ubah hak akses', target: 'Peran Staff: Tagihan · Ubah = tidak', propertyId: '—' },
  { at: '07-12-2026 09.30', user: 'Lia (Staff)', action: 'Catat pembayaran tunai', target: 'INV-CLD-2612-107 · Rp 1.480.000', propertyId: 'CLD' },
];

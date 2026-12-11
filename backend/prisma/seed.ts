/**
 * Seed data contoh (S0-03.3), setara dengan lib/data.ts & lib/tickets.ts di mockup.
 * Jalankan: npm run db:seed   (atau otomatis lewat `prisma migrate reset`)
 *
 * Penyesuaian terhadap mockup karena nomor kamar di data contoh tidak ada di denah:
 *   - Sari Wulandari  CLD 112 → CLD 106
 *   - Melati Ayu      BGR 118 → BGR 108
 *   - Putri Amelia    BGR 224 → BGR 209
 * Kamar Occupied lain diisi tenant "Penghuni <KODE>-<NO>" agar okupansi & kontrak konsisten.
 * Semua akun pengelola demo memakai password: demo1234 (hanya untuk development).
 */
import {
  PrismaClient,
  type InvoiceStatus,
  type Prisma,
  type RoomStatus,
  type TicketCategory,
  type TicketPriority,
  type TicketStatus,
} from '@prisma/client';
import * as argon2 from 'argon2';
import 'dotenv/config';
import { STAFF_PERMISSIONS, type Permission } from '../src/auth/permissions';
import { PiiCipher } from '../src/common/crypto/pii';

const prisma = new PrismaClient();
const pii = new PiiCipher(
  process.env.PII_ENCRYPTION_KEY!,
  process.env.PII_HASH_KEY!,
);

/** Tanggal kalender untuk kolom @db.Date. */
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
/** "09-12-2026 08.40" (WIB) → Date. */
const wib = (s: string) => {
  const [d, t] = s.split(' ');
  const [dd, mm, yyyy] = d.split('-');
  return new Date(`${yyyy}-${mm}-${dd}T${t.replace('.', ':')}:00+07:00`);
};
const addMonths = (iso: string, n: number) => {
  const d = day(iso);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d;
};

// ─────────────────────────── Fixture ───────────────────────────

const PROPERTIES = [
  {
    code: 'BGR',
    name: 'Kost Living Bogor',
    city: 'Bogor, Jawa Barat',
    address: 'Jl. Pajajaran No. 18',
    floors: 3,
    capacity: 30,
    target: 42_000_000,
    plan: ['OOOAOOOOOO', 'OOOOMOOOOO', 'OROOOOOOOO'],
    base: 1_500_000,
    stepPerFloor: 50_000,
  },
  {
    code: 'CLD',
    name: 'Kost Living Ciledug',
    city: 'Tangerang, Banten',
    address: 'Jl. HOS Cokroaminoto No. 7',
    floors: 2,
    capacity: 18,
    target: 26_000_000,
    plan: ['OOOOOOOAO', 'OOORAOOOO'],
    base: 1_400_000,
    stepPerFloor: 0,
  },
] as const;
const STATUS_CODE: Record<string, RoomStatus> = {
  O: 'OCCUPIED',
  A: 'AVAILABLE',
  R: 'RESERVED',
  M: 'MAINTENANCE',
  C: 'CLEANING',
};
const ROOM_TYPES = [
  { name: 'Standard', area: 12, daily: 150_000 },
  { name: 'Deluxe', area: 16, monthly: 1_900_000, daily: 190_000 },
  { name: 'Suite', area: 20, monthly: 2_400_000, daily: 240_000 },
];
const ROOM_FACILITIES = [
  'AC',
  'Kamar mandi dalam',
  'Kasur + bantal',
  'Meja & kursi',
  'Lemari',
  'WiFi',
];

const USERS = [
  {
    key: 'admin',
    name: 'Admin Antasena',
    email: 'admin@antasena.id',
    role: 'SUPERADMIN',
  },
  {
    key: 'rina',
    name: 'Rina Susanti',
    email: 'rina@antasena.id',
    role: 'OWNER',
  },
  {
    key: 'budi',
    name: 'Budi',
    email: 'budi@antasena.id',
    role: 'STAFF',
    assign: { BGR: STAFF_PERMISSIONS },
  },
  {
    key: 'lia',
    name: 'Lia',
    email: 'lia@antasena.id',
    role: 'STAFF',
    assign: { CLD: STAFF_PERMISSIONS },
  },
  {
    key: 'andi',
    name: 'Andi',
    email: 'andi@antasena.id',
    role: 'STAFF',
    assign: {
      BGR: ['room.status', 'checkin', 'ticket.handle'],
      CLD: ['room.status', 'ticket.handle'],
    },
  },
] as const satisfies readonly {
  key: string;
  name: string;
  email: string;
  role: 'SUPERADMIN' | 'OWNER' | 'STAFF';
  assign?: Partial<Record<'BGR' | 'CLD', readonly Permission[]>>;
}[];

interface NamedTenant {
  key: string;
  name: string;
  nik: string;
  phone: string;
  emergency: [string, string];
  status: 'ACTIVE' | 'RESERVED' | 'CHECKED_OUT' | 'BLACKLISTED';
  /** Properti asal untuk tenant tanpa kontrak. */
  prop?: 'BGR' | 'CLD';
  contract?: {
    prop: 'BGR' | 'CLD';
    room: string;
    start: string;
    months: number;
    rent?: number;
    deposit?: number;
    dueDay?: number;
    discount?: number;
    status: 'RUNNING' | 'ACTIVE' | 'COMPLETED' | 'PENDING_APPROVAL';
  };
  blacklistReason?: string;
}
const TENANTS: NamedTenant[] = [
  {
    key: 'john',
    name: 'John',
    nik: '3271000000000012',
    phone: '081200004410',
    emergency: ['Maria (istri)', '081300009921'],
    status: 'ACTIVE',
    contract: {
      prop: 'BGR',
      room: '101',
      start: '2026-10-01',
      months: 12,
      status: 'RUNNING',
    },
  },
  {
    key: 'dimas',
    name: 'Dimas Pratama',
    nik: '3201000000002210',
    phone: '085700001182',
    emergency: ['Ibu Siti', '081200003301'],
    status: 'ACTIVE',
    contract: {
      prop: 'BGR',
      room: '205',
      start: '2026-03-15',
      months: 12,
      status: 'RUNNING',
    },
  },
  {
    key: 'sari',
    name: 'Sari Wulandari',
    nik: '3671000000005521',
    phone: '081300007720',
    emergency: ['Rudi', '081200008810'],
    status: 'ACTIVE',
    contract: {
      prop: 'CLD',
      room: '106',
      start: '2026-06-01',
      months: 12,
      dueDay: 5,
      status: 'RUNNING',
    },
  },
  {
    key: 'rizky',
    name: 'Rizky Hidayat',
    nik: '3674000000001190',
    phone: '082100004471',
    emergency: ['Hana', '081300006612'],
    status: 'ACTIVE',
    contract: {
      prop: 'CLD',
      room: '107',
      start: '2025-12-20',
      months: 12,
      status: 'RUNNING',
    },
  },
  {
    key: 'nadia',
    name: 'Nadia Putri',
    nik: '3201000000007731',
    phone: '081200005507',
    emergency: ['Andre', '081500002290'],
    status: 'RESERVED',
    // Booking menunggu persetujuan diskon AP-030 (FR-M5-07).
    contract: {
      prop: 'BGR',
      room: '302',
      start: '2026-12-15',
      months: 12,
      deposit: 1_500_000,
      discount: 150_000,
      status: 'PENDING_APPROVAL',
    },
  },
  {
    key: 'fajar',
    name: 'Fajar Nugroho',
    nik: '3271000000008842',
    phone: '081900003318',
    emergency: ['Dewi', '081200004473'],
    status: 'ACTIVE',
    contract: {
      prop: 'BGR',
      room: '210',
      start: '2026-08-01',
      months: 12,
      rent: 1_600_000,
      status: 'RUNNING',
    },
  },
  {
    key: 'ayu',
    name: 'Ayu Lestari',
    nik: '3674000000003305',
    phone: '083800009012',
    emergency: ['Tono', '081200001100'],
    status: 'CHECKED_OUT',
    contract: {
      prop: 'CLD',
      room: '104',
      start: '2025-11-30',
      months: 12,
      status: 'COMPLETED',
    },
  },
  {
    key: 'hendra',
    name: 'Hendra K.',
    nik: '3201000000004471',
    phone: '081200000000',
    emergency: ['—', '—'],
    status: 'BLACKLISTED',
    prop: 'BGR',
    blacklistReason: 'Merusak fasilitas dan menunggak 3 bulan (2025).',
  },
  {
    key: 'rudi',
    name: 'Rudi Hartono',
    nik: '3674000000006620',
    phone: '081200006620',
    emergency: ['Ibu', '081300006620'],
    status: 'CHECKED_OUT',
    prop: 'CLD',
  },
  {
    key: 'andiS',
    name: 'Andi Saputra',
    nik: '3271000000003010',
    phone: '081200003010',
    emergency: ['Rini', '081300003010'],
    status: 'ACTIVE',
    contract: {
      prop: 'BGR',
      room: '301',
      start: '2026-02-08',
      months: 12,
      rent: 1_550_000,
      dueDay: 8,
      status: 'RUNNING',
    },
  },
  {
    key: 'melati',
    name: 'Melati Ayu',
    nik: '3271000000001080',
    phone: '081200001080',
    emergency: ['Ayah', '081300001080'],
    status: 'ACTIVE',
    contract: {
      prop: 'BGR',
      room: '108',
      start: '2026-04-10',
      months: 12,
      dueDay: 10,
      status: 'RUNNING',
    },
  },
  {
    key: 'gilang',
    name: 'Gilang R.',
    nik: '3674000000001090',
    phone: '081200001090',
    emergency: ['Ibu', '081300001090'],
    status: 'ACTIVE',
    contract: {
      prop: 'CLD',
      room: '109',
      start: '2026-05-10',
      months: 12,
      dueDay: 10,
      status: 'RUNNING',
    },
  },
  {
    key: 'putri',
    name: 'Putri Amelia',
    nik: '3271000000002090',
    phone: '081200002090',
    emergency: ['Kakak', '081300002090'],
    status: 'ACTIVE',
    contract: {
      prop: 'BGR',
      room: '209',
      start: '2026-07-01',
      months: 12,
      status: 'RUNNING',
    },
  },
  {
    key: 'bayu',
    name: 'Bayu Santoso',
    nik: '3271000000002030',
    phone: '081200002030',
    emergency: ['Ibu', '081300002030'],
    status: 'ACTIVE',
    contract: {
      prop: 'BGR',
      room: '203',
      start: '2025-12-28',
      months: 12,
      status: 'RUNNING',
    },
  },
  {
    key: 'yoga',
    name: 'Yoga Firmansyah',
    nik: '3271000000003060',
    phone: '081200003060',
    emergency: ['Ibu', '081300003060'],
    status: 'ACTIVE',
    contract: {
      prop: 'BGR',
      room: '306',
      start: '2026-01-05',
      months: 12,
      status: 'RUNNING',
    },
  },
];

const INVOICES: {
  tenant: string;
  due: string;
  rent: number;
  electricity?: number;
  water?: number;
  lateFee?: number;
  discount?: number;
  method?: 'TRANSFER' | 'CASH';
  status: InvoiceStatus;
}[] = [
  {
    tenant: 'john',
    due: '2026-12-01',
    rent: 1_500_000,
    electricity: 108_000,
    water: 32_000,
    method: 'TRANSFER',
    status: 'PAID',
  },
  {
    tenant: 'fajar',
    due: '2026-12-01',
    rent: 1_600_000,
    electricity: 123_000,
    water: 32_000,
    method: 'TRANSFER',
    status: 'PENDING',
  },
  {
    tenant: 'dimas',
    due: '2026-12-01',
    rent: 1_550_000,
    lateFee: 400_000,
    status: 'OVERDUE',
  },
  {
    tenant: 'sari',
    due: '2026-12-05',
    rent: 1_400_000,
    electricity: 100_000,
    lateFee: 200_000,
    status: 'OVERDUE',
  },
  { tenant: 'andiS', due: '2026-12-08', rent: 1_550_000, status: 'OVERDUE' },
  {
    tenant: 'rizky',
    due: '2026-12-01',
    rent: 1_400_000,
    electricity: 64_000,
    water: 16_000,
    method: 'CASH',
    status: 'PAID',
  },
  {
    tenant: 'melati',
    due: '2026-12-10',
    rent: 1_500_000,
    electricity: 20_000,
    status: 'UNPAID',
  },
  {
    tenant: 'gilang',
    due: '2026-12-10',
    rent: 1_400_000,
    discount: 10_000,
    method: 'TRANSFER',
    status: 'PENDING',
  },
  {
    tenant: 'putri',
    due: '2026-12-01',
    rent: 1_550_000,
    electricity: 60_000,
    method: 'CASH',
    status: 'PAID',
  },
];

const TICKETS: {
  number: string;
  prop: 'BGR' | 'CLD';
  room: string;
  tenant: string;
  category: TicketCategory;
  priority: TicketPriority;
  title: string;
  detail: string;
  visit: string;
  allowEnter: boolean;
  status: TicketStatus;
  assignee?: 'andi' | 'lia';
  createdAt: string;
  rating?: number;
  updates: [string, string, string][];
}[] = [
  {
    number: 'TK-0142',
    prop: 'BGR',
    room: '205',
    tenant: 'dimas',
    category: 'AC',
    priority: 'HIGH',
    title: 'AC tidak dingin',
    detail:
      'Sejak kemarin malam AC hanya keluar angin, tidak dingin walau sudah 18°C.',
    visit: 'Hari ini 16.00–18.00',
    allowEnter: true,
    status: 'IN_PROGRESS',
    assignee: 'andi',
    createdAt: '08-12-2026 21.14',
    updates: [
      ['08-12-2026 21.14', 'Dimas Pratama', 'Laporan dibuat.'],
      [
        '09-12-2026 08.05',
        'Budi',
        'Ditugaskan ke Andi (teknisi). Kamar sementara Maintenance.',
      ],
    ],
  },
  {
    number: 'TK-0141',
    prop: 'CLD',
    room: '106',
    tenant: 'sari',
    category: 'WATER',
    priority: 'EMERGENCY',
    title: 'Air tidak nyala',
    detail: 'Air di kamar mandi tidak keluar sama sekali sejak pagi.',
    visit: 'Secepatnya',
    allowEnter: true,
    status: 'NEW',
    createdAt: '09-12-2026 06.40',
    updates: [['09-12-2026 06.40', 'Sari Wulandari', 'Laporan dibuat.']],
  },
  {
    number: 'TK-0138',
    prop: 'CLD',
    room: '107',
    tenant: 'rizky',
    category: 'INTERNET',
    priority: 'MEDIUM',
    title: 'WiFi sering putus',
    detail: 'Sinyal WiFi di lantai 1 putus-putus tiap malam.',
    visit: 'Kapan saja',
    allowEnter: false,
    status: 'WAITING_PARTS',
    assignee: 'lia',
    createdAt: '06-12-2026 20.02',
    updates: [
      ['06-12-2026 20.02', 'Rizky Hidayat', 'Laporan dibuat.'],
      [
        '07-12-2026 10.30',
        'Lia',
        'Access point lantai 1 rusak, unit pengganti dipesan (estimasi 2 hari).',
      ],
    ],
  },
  {
    number: 'TK-0135',
    prop: 'BGR',
    room: '101',
    tenant: 'john',
    category: 'ELECTRICITY',
    priority: 'LOW',
    title: 'Lampu kamar mandi mati',
    detail: 'Lampu kamar mandi berkedip lalu mati.',
    visit: 'Sabtu pagi',
    allowEnter: true,
    status: 'RESOLVED',
    assignee: 'andi',
    createdAt: '02-12-2026 19.20',
    rating: 5,
    updates: [
      ['02-12-2026 19.20', 'John', 'Laporan dibuat.'],
      ['03-12-2026 10.15', 'Andi', 'Lampu LED diganti. Selesai.'],
    ],
  },
];
const SLA_HOURS: Record<TicketPriority, number> = {
  EMERGENCY: 4,
  HIGH: 24,
  MEDIUM: 48,
  LOW: 72,
};

// ─────────────────────────── Eksekusi ───────────────────────────

async function reset() {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Seed tidak boleh dijalankan di produksi.');
  // Urutan dari anak ke induk.
  // Audit log append-only (trigger DB); pengecualian purge hanya berlaku di transaksi ini.
  await prisma.$transaction([
    prisma.$executeRaw`SELECT set_config('app.allow_audit_purge', 'on', true)`,
    prisma.ticketUpdate.deleteMany(),
    prisma.ticket.deleteMany(),
    prisma.notification.deleteMany(),
    prisma.auditLog.deleteMany(),
    prisma.depositSettlement.deleteMany(),
    prisma.priceChange.deleteMany(),
    prisma.approvalRequest.deleteMany(),
    prisma.creditNote.deleteMany(),
    prisma.payment.deleteMany(),
    prisma.invoiceLine.deleteMany(),
    prisma.invoice.deleteMany(),
    prisma.inspectionItem.deleteMany(),
    prisma.inspection.deleteMany(),
    prisma.contract.deleteMany(),
    prisma.meterReading.deleteMany(),
    prisma.roomStatusHistory.deleteMany(),
    prisma.room.deleteMany(),
    prisma.roomType.deleteMany(),
    prisma.propertySetting.deleteMany(),
    prisma.staffAssignment.deleteMany(),
    prisma.refreshToken.deleteMany(),
    prisma.passwordToken.deleteMany(),
    prisma.otpCode.deleteMany(),
    prisma.tenant.deleteMany(),
    prisma.property.deleteMany(),
    prisma.staffPermissionCeiling.deleteMany(),
    prisma.user.deleteMany(),
    prisma.file.deleteMany(),
  ]);
}

async function main() {
  await reset();

  // Pengguna
  const passwordHash = await argon2.hash('demo1234');
  const users: Record<string, { id: string; label: string }> = {};
  for (const u of USERS) {
    const row = await prisma.user.create({
      data: { name: u.name, email: u.email, role: u.role, passwordHash },
    });
    users[u.key] = {
      id: row.id,
      label: `${u.name} (${u.role === 'SUPERADMIN' ? 'Super Admin' : u.role === 'OWNER' ? 'Owner' : 'Staff'})`,
    };
  }
  await prisma.staffPermissionCeiling.create({
    data: { id: 1, permissions: STAFF_PERMISSIONS },
  });

  // Properti, pengaturan, tipe kamar, kamar
  const props: Record<string, string> = {};
  const rooms: Record<
    string,
    { id: string; monthly: number; status: RoomStatus }
  > = {}; // key "BGR-101"
  for (const p of PROPERTIES) {
    const prop = await prisma.property.create({
      data: {
        code: p.code,
        name: p.name,
        city: p.city,
        address: p.address,
        floors: p.floors,
        roomCapacity: p.capacity,
        facilities: ['WiFi', 'CCTV', 'Parkir', 'AC'],
        picUserId: users[p.code === 'BGR' ? 'budi' : 'lia'].id,
        setting: {
          create: {
            monthlyTarget: p.target,
            bankName: 'BCA',
            accountNo: '0000000000',
            accountName: 'PT Antasena Tropical',
          },
        },
      },
    });
    props[p.code] = prop.id;
    const types: Record<string, string> = {};
    for (const t of ROOM_TYPES) {
      const row = await prisma.roomType.create({
        data: {
          propertyId: prop.id,
          name: t.name,
          defaultArea: t.area,
          defaultMonthly: t.monthly ?? p.base,
          defaultDaily: t.daily,
        },
      });
      types[t.name] = row.id;
    }
    for (const [f, row] of p.plan.entries()) {
      for (const [i, c] of [...row].entries()) {
        const number = String((f + 1) * 100 + i + 1);
        const monthly = p.base + f * p.stepPerFloor;
        const r = await prisma.room.create({
          data: {
            propertyId: prop.id,
            roomTypeId: types.Standard,
            number,
            floor: f + 1,
            area: 12,
            monthlyPrice: monthly,
            dailyPrice: 150_000,
            facilities: ROOM_FACILITIES,
            meterType: 'POSTPAID',
            status: STATUS_CODE[c],
          },
        });
        rooms[`${p.code}-${number}`] = {
          id: r.id,
          monthly,
          status: STATUS_CODE[c],
        };
      }
    }
  }

  // Penugasan staff
  for (const u of USERS) {
    if (!('assign' in u)) continue;
    for (const [code, perms] of Object.entries(u.assign)) {
      await prisma.staffAssignment.create({
        data: {
          userId: users[u.key].id,
          propertyId: props[code],
          permissions: [...(perms as readonly Permission[])],
        },
      });
    }
  }

  // Tenant & kontrak bernama
  const tenants: Record<
    string,
    {
      id: string;
      name: string;
      contractId?: string;
      prop?: string;
      room?: string;
    }
  > = {};
  const usedRooms = new Set<string>();
  const createTenant = (t: {
    name: string;
    nik: string;
    phone: string;
    emergency: [string, string];
    status: NamedTenant['status'];
    blacklistReason?: string;
    propertyId: string;
  }) =>
    prisma.tenant.create({
      data: {
        fullName: t.name,
        nikEncrypted: pii.encrypt(t.nik),
        nikHash: pii.blindIndex(t.nik),
        nikLast4: t.nik.slice(-4),
        phone: t.phone,
        emergencyName: t.emergency[0],
        emergencyPhone: t.emergency[1],
        status: t.status,
        propertyId: t.propertyId,
        blacklistReason: t.blacklistReason,
        blacklistedAt:
          t.status === 'BLACKLISTED' ? wib('07-12-2026 19.30') : undefined,
      },
    });
  const createContract = (
    tenantId: string,
    prop: 'BGR' | 'CLD',
    room: string,
    c: {
      start: string;
      months: number;
      rent?: number;
      deposit?: number;
      dueDay?: number;
      discount?: number;
      status: 'RUNNING' | 'ACTIVE' | 'COMPLETED' | 'PENDING_APPROVAL';
    },
  ) => {
    const pending = c.status === 'PENDING_APPROVAL';
    const r = rooms[`${prop}-${room}`];
    if (!r) throw new Error(`Kamar ${prop}-${room} tidak ada`);
    return prisma.contract.create({
      data: {
        number: `KTR-${prop}-${c.start.slice(2, 4)}${c.start.slice(5, 7)}-${room}`,
        tenantId,
        roomId: r.id,
        startDate: day(c.start),
        endDate: addMonths(c.start, c.months),
        months: c.months,
        monthlyRent: c.rent ?? r.monthly,
        deposit: c.deposit ?? 1_000_000,
        bookingFee: 500_000,
        bookingFeePaidAt: pending ? null : day(c.start),
        bookingFeeMethod: pending ? null : 'TRANSFER',
        firstMonthDiscount: c.discount ?? 0,
        dueDay: c.dueDay ?? 1,
        lateFeePerDay: 50_000,
        status: c.status,
        signedAt: pending ? null : day(c.start),
        createdById: users[prop === 'BGR' ? 'budi' : 'lia'].id,
      },
    });
  };
  for (const t of TENANTS) {
    const row = await createTenant({
      ...t,
      propertyId: props[t.contract?.prop ?? t.prop ?? 'BGR'],
    });
    tenants[t.key] = { id: row.id, name: t.name };
    if (t.contract) {
      const k = await createContract(
        row.id,
        t.contract.prop,
        t.contract.room,
        t.contract,
      );
      Object.assign(tenants[t.key], {
        contractId: k.id,
        prop: t.contract.prop,
        room: t.contract.room,
      });
      if (t.contract.status !== 'COMPLETED')
        usedRooms.add(`${t.contract.prop}-${t.contract.room}`);
    }
  }

  // Kamar terisi/reserved lainnya → tenant placeholder
  let n = 0;
  for (const [key, r] of Object.entries(rooms)) {
    if (usedRooms.has(key) || !['OCCUPIED', 'RESERVED'].includes(r.status))
      continue;
    n++;
    const [prop, room] = key.split('-') as ['BGR' | 'CLD', string];
    const reserved = r.status === 'RESERVED';
    const row = await createTenant({
      name: `Penghuni ${key}`,
      nik: `3299${String(n).padStart(12, '0')}`,
      phone: `0899${String(n).padStart(8, '0')}`,
      emergency: ['Keluarga', '0898' + String(n).padStart(8, '0')],
      status: reserved ? 'RESERVED' : 'ACTIVE',
      propertyId: props[prop],
    });
    await createContract(
      row.id,
      prop,
      room,
      reserved
        ? { start: '2027-01-01', months: 6, status: 'ACTIVE' }
        : {
            start: key === 'CLD-104' ? '2026-12-01' : '2026-06-01',
            months: 12,
            status: 'RUNNING',
          },
    );
  }

  // Invoice Desember 2026 + pembayaran
  const invoiceIds: Record<string, string> = {};
  for (const inv of INVOICES) {
    const t = tenants[inv.tenant];
    const lines: Prisma.InvoiceLineCreateWithoutInvoiceInput[] = [
      { type: 'RENT', description: 'Sewa Desember 2026', amount: inv.rent },
    ];
    if (inv.electricity)
      lines.push({
        type: 'ELECTRICITY',
        description: 'Listrik',
        amount: inv.electricity,
      });
    if (inv.water)
      lines.push({ type: 'WATER', description: 'Air', amount: inv.water });
    if (inv.lateFee)
      lines.push({
        type: 'LATE_FEE',
        description: 'Denda keterlambatan',
        amount: inv.lateFee,
      });
    if (inv.discount)
      lines.push({
        type: 'DISCOUNT',
        description: 'Diskon',
        amount: -inv.discount,
      });
    const total = lines.reduce((s, l) => s + l.amount, 0);
    const due = day(inv.due);
    const issue = new Date(due.getTime() - 7 * 86_400_000);
    const verifier = users[t.prop === 'BGR' ? 'budi' : 'lia'].id;
    const row = await prisma.invoice.create({
      data: {
        number: `INV-${t.prop}-2612-${t.room}`,
        contractId: t.contractId!,
        period: '2612',
        issueDate: issue,
        dueDate: due,
        total,
        status: inv.status,
        paidAt: inv.status === 'PAID' ? due : undefined,
        receiptNo:
          inv.status === 'PAID' ? `KWT-${t.prop}-2612-${t.room}` : undefined,
        lines: { create: lines },
        payments: inv.method
          ? {
              create: {
                method: inv.method,
                amount: total,
                status: inv.status === 'PAID' ? 'APPROVED' : 'PENDING',
                verifiedById: inv.status === 'PAID' ? verifier : undefined,
                verifiedAt: inv.status === 'PAID' ? due : undefined,
              },
            }
          : undefined,
      },
    });
    invoiceIds[inv.tenant] = row.id;
  }

  // Permintaan persetujuan
  const standardCld = await prisma.roomType.findFirstOrThrow({
    where: { propertyId: props.CLD, name: 'Standard' },
  });
  await prisma.approvalRequest.createMany({
    data: [
      {
        number: 'AP-031',
        type: 'LATE_FEE_WAIVER',
        subjectType: 'Invoice',
        subjectId: invoiceIds.dimas,
        subjectLabel: 'Dimas Pratama · Kamar 205',
        payload: { amount: 250_000 },
        amount: 250_000,
        reason:
          'Tenant sakit dan dirawat 5 hari; minta penghapusan denda keterlambatan Desember.',
        propertyId: props.BGR,
        requestedById: users.budi.id,
        createdAt: wib('09-12-2026 08.40'),
      },
      {
        number: 'AP-030',
        type: 'DISCOUNT',
        subjectType: 'Contract',
        subjectId: tenants.nadia.contractId!,
        subjectLabel: 'Nadia Putri · Kamar 302',
        payload: {
          contractId: tenants.nadia.contractId!,
          firstMonthDiscount: 150_000,
        },
        amount: 150_000,
        reason: 'Diskon bulan pertama untuk kontrak 12 bulan.',
        propertyId: props.BGR,
        requestedById: users.budi.id,
        createdAt: wib('08-12-2026 16.12'),
      },
      {
        number: 'AP-029',
        type: 'PRICE_CHANGE',
        subjectType: 'RoomType',
        subjectId: standardCld.id,
        subjectLabel: 'Tipe Standard · Kost Living Ciledug',
        payload: {
          roomTypeId: standardCld.id,
          oldMonthly: 1_400_000,
          newMonthly: 1_450_000,
          effectiveDate: '2027-02-01',
        },
        reason:
          'Harga bulanan Rp 1.400.000 → Rp 1.450.000, berlaku 01-02-2027 untuk kontrak baru.',
        propertyId: props.CLD,
        requestedById: users.admin.id,
        createdAt: wib('08-12-2026 10.05'),
      },
      {
        number: 'AP-028',
        type: 'BLACKLIST',
        subjectType: 'Tenant',
        subjectId: tenants.rudi.id,
        subjectLabel: 'Rudi Hartono · NIK ···6620',
        payload: { tenantId: tenants.rudi.id },
        reason:
          'Merusak fasilitas dan menunggak 3 bulan (2025). Bukti foto dan berita acara terlampir.',
        propertyId: props.CLD,
        requestedById: users.lia.id,
        createdAt: wib('07-12-2026 19.30'),
      },
    ],
  });

  // AP-029 mencakup semua kamar tipe Standard di Ciledug (satu approval, banyak kamar).
  const ap029 = await prisma.approvalRequest.findUniqueOrThrow({
    where: { number: 'AP-029' },
  });
  const cldStandard = await prisma.room.findMany({
    where: { propertyId: props.CLD, roomTypeId: standardCld.id },
  });
  await prisma.priceChange.createMany({
    data: cldStandard.map((r) => ({
      roomId: r.id,
      oldMonthly: r.monthlyPrice,
      newMonthly: 1_450_000,
      effectiveDate: new Date('2027-02-01'),
      reason: ap029.reason,
      createdById: users.admin.id,
      approvalId: ap029.id,
    })),
  });

  // Audit log
  const audit = (
    at: string,
    user: keyof typeof users,
    action: string,
    entity: string,
    summary: string,
    prop?: 'BGR' | 'CLD',
  ) => ({
    at: wib(at),
    userId: users[user].id,
    actorLabel: users[user].label,
    action,
    entity,
    summary,
    propertyId: prop ? props[prop] : undefined,
  });
  await prisma.auditLog.createMany({
    data: [
      audit(
        '09-12-2026 09.02',
        'budi',
        'Verifikasi pembayaran',
        'Invoice',
        'INV-BGR-2612-101 → Paid',
        'BGR',
      ),
      audit(
        '09-12-2026 08.40',
        'budi',
        'Ajukan hapus denda',
        'ApprovalRequest',
        'INV-BGR-2612-205 · Rp 250.000',
        'BGR',
      ),
      audit(
        '08-12-2026 17.25',
        'rina',
        'Setujui refund deposit',
        'DepositSettlement',
        'Ayu Lestari · Rp 1.000.000',
        'CLD',
      ),
      audit(
        '08-12-2026 16.12',
        'budi',
        'Ubah status kamar',
        'Room',
        'Kamar 205 → Maintenance (AC rusak)',
        'BGR',
      ),
      audit(
        '08-12-2026 10.05',
        'admin',
        'Ajukan perubahan harga',
        'ApprovalRequest',
        'Standard Ciledug → Rp 1.450.000',
        'CLD',
      ),
      audit(
        '07-12-2026 14.11',
        'admin',
        'Ubah hak akses',
        'StaffPermissionCeiling',
        'Peran Staff: Tagihan · Ubah = tidak',
      ),
      audit(
        '07-12-2026 09.30',
        'lia',
        'Catat pembayaran tunai',
        'Invoice',
        'INV-CLD-2612-107 · Rp 1.480.000',
        'CLD',
      ),
    ],
  });

  // Tiket keluhan
  for (const t of TICKETS) {
    const created = wib(t.createdAt);
    await prisma.ticket.create({
      data: {
        number: t.number,
        propertyId: props[t.prop],
        roomId: rooms[`${t.prop}-${t.room}`].id,
        tenantId: tenants[t.tenant].id,
        category: t.category,
        priority: t.priority,
        title: t.title,
        detail: t.detail,
        visitWindow: t.visit,
        allowEnter: t.allowEnter,
        status: t.status,
        assigneeId: t.assignee ? users[t.assignee].id : undefined,
        slaDueAt: new Date(
          created.getTime() + SLA_HOURS[t.priority] * 3_600_000,
        ),
        rating: t.rating,
        resolvedAt:
          t.status === 'RESOLVED'
            ? wib(t.updates[t.updates.length - 1][0])
            : undefined,
        createdAt: created,
        updates: {
          create: t.updates.map(([at, by, text]) => ({
            at: wib(at),
            byName: by,
            text,
          })),
        },
      },
    });
  }

  const counts = await Promise.all([
    prisma.property.count(),
    prisma.room.count(),
    prisma.tenant.count(),
    prisma.contract.count(),
    prisma.invoice.count(),
    prisma.approvalRequest.count(),
    prisma.ticket.count(),
    prisma.user.count(),
  ]);
  console.log(
    'Seed selesai:',
    Object.fromEntries(
      [
        'properti',
        'kamar',
        'tenant',
        'kontrak',
        'invoice',
        'approval',
        'tiket',
        'pengguna',
      ].map((k, i) => [k, counts[i]]),
    ),
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

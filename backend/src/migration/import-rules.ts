import type { MeterType, RoomStatus } from '@prisma/client';
import { addMonths } from '../contracts/contract-rules';
import { PHONE_RE } from '../tenants/tenants.dto';

/**
 * Aturan impor data migrasi go-live (S6-08.2). Template CSV ada di docs/migrasi/. Fungsi di sini murni
 * (tanpa database) agar validasi bisa diuji dan dijalankan sebagai dry-run sebelum menulis apa pun.
 */

export type Row = Record<string, string>;
export interface ImportError {
  file: string;
  line: number;
  message: string;
}

/** Parser CSV sederhana: BOM, pemisah `;` atau `,` (dideteksi dari header), kutip ganda, baris CRLF. */
export function parseCsv(text: string): Row[] {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const sep =
    (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0)
      ? ';'
      : ',';
  const records: string[][] = [];
  let cur: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      cur.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      cur.push(cell);
      records.push(cur);
      cur = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || cur.length) {
    cur.push(cell);
    records.push(cur);
  }
  const [head, ...rows] = records;
  if (!head) return [];
  const keys = head.map((h) => h.trim().toLowerCase());
  return rows
    .filter((r) => r.some((c) => c.trim() !== ''))
    .map((r) =>
      Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])),
    );
}

/** "Rp 1.500.000" / "1500000" / "1,500,000" → 1500000. Null bila kosong atau bukan angka bulat. */
export function parseAmount(v: string): number | null {
  const s = v.replace(/^rp\.?\s*/i, '').replace(/[.,\s]/g, '');
  return /^-?\d+$/.test(s) ? Number(s) : null;
}

/** "2026-12-01", "01-12-2026", atau "01/12/2026" → "2026-12-01". */
export function parseDate(v: string): string | null {
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  let iso: string | null = null;
  if (m) iso = `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(v);
  if (m) iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if (!iso) return null;
  const d = new Date(iso + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso
    ? iso
    : null;
}

/** "+62 812-3456-7890" → "081234567890"; null bila tidak sesuai aturan no. HP tenant. */
export function parsePhone(v: string): string | null {
  const digits = v.replace(/\D/g, '').replace(/^62/, '0');
  return PHONE_RE.test(digits) ? digits : null;
}

export interface PropertyIn {
  line: number;
  code: string;
  name: string;
  city: string;
  address: string;
  floors: number;
  capacity: number;
  target: number | null;
  bankName: string | null;
  accountNo: string | null;
  accountName: string | null;
}
export interface RoomIn {
  line: number;
  property: string;
  number: string;
  floor: number;
  type: string;
  area: number;
  monthly: number;
  daily: number;
  facilities: string[];
  meterType: MeterType;
  status: RoomStatus;
}
export interface TenantIn {
  line: number;
  nik: string;
  name: string;
  phone: string;
  property: string;
  emergencyName: string | null;
  emergencyPhone: string | null;
}
export interface ContractIn {
  line: number;
  nik: string;
  property: string;
  room: string;
  startDate: string;
  endDate: string;
  months: number;
  rent: number;
  deposit: number;
  dueDay: number;
  lateFeePerDay: number | null;
}
export interface ArrearIn {
  line: number;
  nik: string;
  property: string;
  room: string;
  period: string;
  dueDate: string;
  amount: number;
  note: string;
}

export interface ImportInput {
  properti?: Row[];
  kamar?: Row[];
  tenant?: Row[];
  kontrak?: Row[];
  tunggakan?: Row[];
}

/** Data yang sudah ada di database (untuk cek bentrok & referensi). */
export interface Existing {
  properties: Set<string>;
  rooms: Set<string>; // "BGR-101"
  occupiedRooms: Set<string>;
  niks: Set<string>; // NIK yang sudah terdaftar (dicek lewat blind index oleh pemanggil)
  phones: Set<string>;
}

export interface ImportPlan {
  properties: PropertyIn[];
  rooms: RoomIn[];
  tenants: TenantIn[];
  contracts: ContractIn[];
  arrears: ArrearIn[];
  errors: ImportError[];
}

const METERS: MeterType[] = ['TOKEN', 'POSTPAID', 'INCLUDED'];
const ROOM_STATUSES: RoomStatus[] = ['AVAILABLE', 'MAINTENANCE', 'CLEANING'];
const MAX_MONTHS = 36;

/** Validasi semua file sekaligus; baris data mulai di baris 2 (baris 1 = header). */
export function planImport(
  input: ImportInput,
  existing: Existing,
  today: string,
): ImportPlan {
  const errors: ImportError[] = [];
  const plan: ImportPlan = {
    properties: [],
    rooms: [],
    tenants: [],
    contracts: [],
    arrears: [],
    errors,
  };

  const each = (
    file: keyof ImportInput,
    fn: (r: Row, err: (m: string) => void, line: number) => void,
  ) =>
    (input[file] ?? []).forEach((r, i) =>
      fn(
        r,
        (message) => errors.push({ file: `${file}.csv`, line: i + 2, message }),
        i + 2,
      ),
    );
  const int = (v: string | undefined, min: number, max: number) => {
    const n = parseAmount(v ?? '');
    return n !== null && n >= min && n <= max ? n : null;
  };
  const required = (r: Row, keys: string[], err: (m: string) => void) => {
    const missing = keys.filter((k) => !r[k]);
    if (missing.length) err(`Kolom wajib kosong: ${missing.join(', ')}`);
    return !missing.length;
  };

  // Properti
  const propCodes = new Set(existing.properties);
  each('properti', (r, err, line) => {
    if (
      !required(
        r,
        ['kode', 'nama', 'kota', 'alamat', 'jumlah_lantai', 'kapasitas_kamar'],
        err,
      )
    )
      return;
    const code = r.kode.toUpperCase();
    const floors = int(r.jumlah_lantai, 1, 50);
    const capacity = int(r.kapasitas_kamar, 1, 1000);
    const target = r.target_bulanan ? parseAmount(r.target_bulanan) : null;
    if (!/^[A-Z]{3}$/.test(code))
      return err(`Kode properti "${r.kode}" harus 3 huruf.`);
    if (propCodes.has(code)) return err(`Kode properti ${code} sudah ada.`);
    if (floors === null) return err('Jumlah lantai harus angka 1–50.');
    if (capacity === null) return err('Kapasitas kamar harus angka.');
    if (r.target_bulanan && (target === null || target < 0))
      return err('Target bulanan bukan angka.');
    propCodes.add(code);
    plan.properties.push({
      line,
      code,
      name: r.nama,
      city: r.kota,
      address: r.alamat,
      floors,
      capacity,
      target,
      bankName: r.bank || null,
      accountNo: r.no_rekening || null,
      accountName: r.atas_nama || null,
    });
  });
  const floorsOf = new Map(plan.properties.map((p) => [p.code, p.floors]));

  // Kamar
  const roomKeys = new Set(existing.rooms);
  each('kamar', (r, err, line) => {
    if (
      !required(
        r,
        [
          'kode_properti',
          'nomor',
          'lantai',
          'tipe',
          'luas_m2',
          'harga_bulanan',
        ],
        err,
      )
    )
      return;
    const property = r.kode_properti.toUpperCase();
    const number = r.nomor.toUpperCase();
    const floor = int(r.lantai, 1, 50);
    const area = int(r.luas_m2, 1, 200);
    const monthly = int(r.harga_bulanan, 1, 100_000_000);
    const daily = r.harga_harian ? int(r.harga_harian, 0, 10_000_000) : 0;
    const meter = (r.meter || 'TOKEN').toUpperCase() as MeterType;
    const status = (r.status || 'AVAILABLE').toUpperCase() as RoomStatus;
    if (!propCodes.has(property))
      return err(
        `Properti ${property} tidak ada di properti.csv maupun sistem.`,
      );
    if (!/^\d{3,4}[A-Z]?$/.test(number))
      return err(`Nomor kamar "${r.nomor}" harus 3–4 digit (boleh + 1 huruf).`);
    if (roomKeys.has(`${property}-${number}`))
      return err(`Kamar ${property}-${number} dobel atau sudah ada.`);
    if (floor === null) return err('Lantai harus angka.');
    if (floorsOf.has(property) && floor > floorsOf.get(property)!)
      return err(`Lantai ${floor} melebihi jumlah lantai properti.`);
    if (area === null) return err('Luas harus angka (m²).');
    if (monthly === null) return err('Harga bulanan harus angka > 0.');
    if (daily === null) return err('Harga harian bukan angka.');
    if (!METERS.includes(meter))
      return err(`Meter harus salah satu: ${METERS.join(', ')}.`);
    if (!ROOM_STATUSES.includes(status))
      return err(
        `Status awal harus ${ROOM_STATUSES.join('/')}; kamar terisi diisi otomatis dari kontrak.csv.`,
      );
    roomKeys.add(`${property}-${number}`);
    plan.rooms.push({
      line,
      property,
      number,
      floor,
      type: r.tipe,
      area,
      monthly,
      daily,
      facilities: (r.fasilitas ?? '')
        .split(',')
        .map((f) => f.trim())
        .filter(Boolean),
      meterType: meter,
      status,
    });
  });

  // Tenant
  const niks = new Map<string, TenantIn>();
  const phones = new Set(existing.phones);
  each('tenant', (r, err, line) => {
    if (!required(r, ['nik', 'nama', 'no_hp', 'kode_properti'], err)) return;
    const nik = r.nik.replace(/\D/g, '');
    const phone = parsePhone(r.no_hp);
    const property = r.kode_properti.toUpperCase();
    const ePhone = r.kontak_darurat_hp ? parsePhone(r.kontak_darurat_hp) : null;
    if (nik.length !== 16) return err('NIK harus 16 digit.');
    if (niks.has(nik) || existing.niks.has(nik))
      return err(`NIK …${nik.slice(-4)} dobel atau sudah terdaftar.`);
    if (!phone)
      return err(`No. HP "${r.no_hp}" tidak valid (08…, 10–14 digit).`);
    if (phones.has(phone))
      return err(`No. HP ${phone} dobel atau sudah terdaftar.`);
    if (r.kontak_darurat_hp && !ePhone)
      return err('No. HP kontak darurat tidak valid.');
    if (!propCodes.has(property))
      return err(`Properti ${property} tidak dikenal.`);
    phones.add(phone);
    const t: TenantIn = {
      line,
      nik,
      name: r.nama,
      phone,
      property,
      emergencyName: r.kontak_darurat_nama || null,
      emergencyPhone: ePhone,
    };
    niks.set(nik, t);
    plan.tenants.push(t);
  });

  // Kontrak berjalan
  const contractOf = new Map<string, ContractIn>(); // "nik|BGR-101"
  const byRoom = new Map<string, ContractIn[]>();
  each('kontrak', (r, err, line) => {
    if (
      !required(
        r,
        [
          'nik',
          'kode_properti',
          'nomor_kamar',
          'mulai',
          'durasi_bulan',
          'sewa_bulanan',
          'deposit',
          'tanggal_jatuh_tempo',
        ],
        err,
      )
    )
      return;
    const nik = r.nik.replace(/\D/g, '');
    const property = r.kode_properti.toUpperCase();
    const room = r.nomor_kamar.toUpperCase();
    const key = `${property}-${room}`;
    const startDate = parseDate(r.mulai);
    const months = int(r.durasi_bulan, 1, MAX_MONTHS);
    const rent = int(r.sewa_bulanan, 1, 100_000_000);
    const deposit = int(r.deposit, 0, 100_000_000);
    const dueDay = int(r.tanggal_jatuh_tempo, 1, 28);
    const lateFee = r.denda_per_hari
      ? int(r.denda_per_hari, 0, 10_000_000)
      : null;
    if (!niks.has(nik))
      return err(
        existing.niks.has(nik)
          ? `NIK …${nik.slice(-4)} sudah terdaftar di sistem; buat kontraknya lewat menu Booking.`
          : `NIK …${nik.slice(-4)} tidak ada di tenant.csv.`,
      );
    if (!roomKeys.has(key)) return err(`Kamar ${key} tidak dikenal.`);
    if (existing.occupiedRooms.has(key))
      return err(`Kamar ${key} sudah punya kontrak berjalan di sistem.`);
    if (!startDate)
      return err(`Tanggal mulai "${r.mulai}" tidak valid (DD-MM-YYYY).`);
    if (months === null) return err(`Durasi harus 1–${MAX_MONTHS} bulan.`);
    if (rent === null) return err('Sewa bulanan harus angka > 0.');
    if (deposit === null) return err('Deposit harus angka.');
    if (dueDay === null) return err('Tanggal jatuh tempo harus 1–28.');
    if (r.denda_per_hari && lateFee === null)
      return err('Denda per hari bukan angka.');
    const endDate = addMonths(startDate, months);
    if (startDate > today)
      return err(
        'Kontrak belum mulai; masukkan lewat menu Booking setelah go-live.',
      );
    if (endDate <= today)
      return err(`Kontrak sudah berakhir ${endDate}; tidak perlu dimigrasi.`);
    const overlap = (byRoom.get(key) ?? []).find(
      (c) => c.startDate < endDate && startDate < c.endDate,
    );
    if (overlap)
      return err(
        `Periode bentrok dengan kontrak baris ${overlap.line} di kamar yang sama.`,
      );
    const c: ContractIn = {
      line,
      nik,
      property,
      room,
      startDate,
      endDate,
      months,
      rent,
      deposit,
      dueDay,
      lateFeePerDay: lateFee,
    };
    byRoom.set(key, [...(byRoom.get(key) ?? []), c]);
    contractOf.set(`${nik}|${key}`, c);
    plan.contracts.push(c);
  });

  // Saldo tunggakan
  const periods = new Set<string>();
  each('tunggakan', (r, err, line) => {
    if (
      !required(
        r,
        [
          'nik',
          'kode_properti',
          'nomor_kamar',
          'periode',
          'jatuh_tempo',
          'jumlah',
        ],
        err,
      )
    )
      return;
    const nik = r.nik.replace(/\D/g, '');
    const property = r.kode_properti.toUpperCase();
    const room = r.nomor_kamar.toUpperCase();
    const period = /^(\d{4})-(0[1-9]|1[0-2])$/.test(r.periode)
      ? r.periode
      : null;
    const dueDate = parseDate(r.jatuh_tempo);
    const amount = int(r.jumlah, 1, 1_000_000_000);
    if (!contractOf.has(`${nik}|${property}-${room}`))
      return err(
        `Tidak ada kontrak di kontrak.csv untuk NIK …${nik.slice(-4)} di kamar ${property}-${room}.`,
      );
    if (!period) return err('Periode harus YYYY-MM.');
    if (!dueDate) return err('Jatuh tempo tidak valid.');
    if (amount === null) return err('Jumlah harus angka > 0.');
    const key = `${nik}|${property}-${room}|${period}`;
    if (periods.has(key))
      return err(`Periode ${period} dobel untuk kontrak ini.`);
    periods.add(key);
    plan.arrears.push({
      line,
      nik,
      property,
      room,
      period,
      dueDate,
      amount,
      note: r.keterangan || '',
    });
  });

  return plan;
}

/** Ringkasan untuk ditampilkan sebelum/sesudah impor. */
export function planSummary(p: ImportPlan) {
  return {
    properti: p.properties.length,
    kamar: p.rooms.length,
    tenant: p.tenants.length,
    kontrak: p.contracts.length,
    tunggakan: p.arrears.length,
    nilaiTunggakan: p.arrears.reduce((s, a) => s + a.amount, 0),
    error: p.errors.length,
  };
}

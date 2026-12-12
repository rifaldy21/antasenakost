import {
  parseAmount,
  parseCsv,
  parseDate,
  parsePhone,
  planImport,
  planSummary,
  type Existing,
} from './import-rules';

const csv = (rows: string[][]) =>
  '\uFEFF' + rows.map((r) => r.map((c) => `"${c}"`).join(';')).join('\r\n');
const none = (): Existing => ({
  properties: new Set(),
  rooms: new Set(),
  occupiedRooms: new Set(),
  niks: new Set(),
  phones: new Set(),
});
const TODAY = '2026-12-11';

describe('import-rules', () => {
  it('CSV: BOM, titik koma, kutip, baris kosong diabaikan', () => {
    const rows = parseCsv(
      '\uFEFFKode;Nama\r\n"BGR";"Kost ""Living""; Bogor"\r\n;\r\n',
    );
    expect(rows).toEqual([{ kode: 'BGR', nama: 'Kost "Living"; Bogor' }]);
    expect(parseCsv('a,b\n1,2')).toEqual([{ a: '1', b: '2' }]);
  });

  it('angka, tanggal, dan no. HP format Indonesia', () => {
    expect(parseAmount('Rp 1.500.000')).toBe(1_500_000);
    expect(parseAmount('1,500,000')).toBe(1_500_000);
    expect(parseAmount('satu')).toBeNull();
    expect(parseDate('01-12-2026')).toBe('2026-12-01');
    expect(parseDate('1/2/2026')).toBe('2026-02-01');
    expect(parseDate('2026-02-30')).toBeNull();
    expect(parsePhone('+62 812-3456-7890')).toBe('081234567890');
    expect(parsePhone('12345')).toBeNull();
  });

  it('data lengkap & valid → rencana impor tanpa error', () => {
    const plan = planImport(
      {
        properti: parseCsv(
          csv([
            [
              'kode',
              'nama',
              'kota',
              'alamat',
              'jumlah_lantai',
              'kapasitas_kamar',
              'target_bulanan',
            ],
            [
              'DPK',
              'Kost Living Depok',
              'Depok',
              'Jl. Margonda 1',
              '3',
              '20',
              'Rp 30.000.000',
            ],
          ]),
        ),
        kamar: parseCsv(
          csv([
            [
              'kode_properti',
              'nomor',
              'lantai',
              'tipe',
              'luas_m2',
              'harga_bulanan',
              'meter',
              'fasilitas',
            ],
            [
              'DPK',
              '101',
              '1',
              'Standard',
              '12',
              '1.500.000',
              'POSTPAID',
              'AC, Kasur',
            ],
            ['DPK', '102', '1', 'Standard', '12', '1.500.000', '', ''],
          ]),
        ),
        tenant: parseCsv(
          csv([
            ['nik', 'nama', 'no_hp', 'kode_properti'],
            ['3201010101010001', 'Ani', '0812 1111 2222', 'DPK'],
          ]),
        ),
        kontrak: parseCsv(
          csv([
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
            [
              '3201010101010001',
              'DPK',
              '101',
              '01-06-2026',
              '12',
              '1.500.000',
              '1.000.000',
              '5',
            ],
          ]),
        ),
        tunggakan: parseCsv(
          csv([
            [
              'nik',
              'kode_properti',
              'nomor_kamar',
              'periode',
              'jatuh_tempo',
              'jumlah',
              'keterangan',
            ],
            [
              '3201010101010001',
              'DPK',
              '101',
              '2026-11',
              '05-11-2026',
              '1.500.000',
              'Sewa November',
            ],
          ]),
        ),
      },
      none(),
      TODAY,
    );
    expect(plan.errors).toEqual([]);
    expect(planSummary(plan)).toMatchObject({
      properti: 1,
      kamar: 2,
      tenant: 1,
      kontrak: 1,
      tunggakan: 1,
      nilaiTunggakan: 1_500_000,
    });
    expect(plan.rooms[0]).toMatchObject({
      meterType: 'POSTPAID',
      facilities: ['AC', 'Kasur'],
    });
    expect(plan.rooms[1]).toMatchObject({
      meterType: 'TOKEN',
      status: 'AVAILABLE',
    });
    expect(plan.contracts[0]).toMatchObject({
      endDate: '2027-06-01',
      rent: 1_500_000,
    });
  });

  it('error dilaporkan per file & baris: duplikat, referensi tak dikenal, kontrak berakhir/bentrok', () => {
    const existing = none();
    existing.properties.add('BGR');
    existing.rooms.add('BGR-101');
    existing.phones.add('081211112222');
    const plan = planImport(
      {
        kamar: parseCsv(
          csv([
            [
              'kode_properti',
              'nomor',
              'lantai',
              'tipe',
              'luas_m2',
              'harga_bulanan',
              'status',
            ],
            ['BGR', '101', '1', 'Standard', '12', '1500000', ''],
            ['XYZ', '102', '1', 'Standard', '12', '1500000', ''],
            ['BGR', '103', '1', 'Standard', '12', '1500000', 'OCCUPIED'],
            ['BGR', '104', '1', 'Standard', '12', '1500000', ''],
          ]),
        ),
        tenant: parseCsv(
          csv([
            ['nik', 'nama', 'no_hp', 'kode_properti'],
            ['3201010101010001', 'Ani', '081211112222', 'BGR'],
            ['3201010101010002', 'Budi', '081233334444', 'BGR'],
            ['3201010101010003', 'Cici', '081255556666', 'BGR'],
          ]),
        ),
        kontrak: parseCsv(
          csv([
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
            [
              '3201010101010002',
              'BGR',
              '104',
              '01-01-2025',
              '6',
              '1500000',
              '0',
              '5',
            ],
            [
              '3201010101010002',
              'BGR',
              '104',
              '01-06-2026',
              '12',
              '1500000',
              '0',
              '5',
            ],
            [
              '3201010101010003',
              'BGR',
              '104',
              '01-09-2026',
              '12',
              '1500000',
              '0',
              '5',
            ],
          ]),
        ),
      },
      existing,
      TODAY,
    );
    expect(plan.errors.map((e) => `${e.file}:${e.line}`)).toEqual([
      'kamar.csv:2',
      'kamar.csv:3',
      'kamar.csv:4',
      'tenant.csv:2',
      'kontrak.csv:2',
      'kontrak.csv:4',
    ]);
    expect(plan.errors[4].message).toContain('sudah berakhir');
    expect(plan.errors[5].message).toContain('bentrok dengan kontrak baris 3');
  });
});

import {
  bulkNumbers,
  generateRoomNumbers,
  manualTargets,
  ROOM_NUMBER_RE,
} from './room-rules';

describe('generateRoomNumbers', () => {
  it('format lantai + urut', () => {
    const r = generateRoomNumbers(2, 3, 'FLOOR');
    expect(r.map((x) => x.number)).toEqual([
      '101',
      '102',
      '103',
      '201',
      '202',
      '203',
    ]);
    expect(r[3].floor).toBe(2);
  });

  it('format urut lintas lantai', () => {
    expect(generateRoomNumbers(2, 2, 'SEQ').map((x) => x.number)).toEqual([
      '001',
      '002',
      '003',
      '004',
    ]);
  });

  it('batas 20 lantai × 50 kamar tetap unik dan valid', () => {
    for (const n of ['FLOOR', 'SEQ'] as const) {
      const r = generateRoomNumbers(20, 50, n);
      expect(r).toHaveLength(1000);
      expect(new Set(r.map((x) => x.number)).size).toBe(1000);
      expect(r.every((x) => ROOM_NUMBER_RE.test(x.number))).toBe(true);
    }
    expect(generateRoomNumbers(20, 50, 'FLOOR').at(-1)?.number).toBe('2050');
  });

  it('mode banyak sekaligus', () => {
    expect(bulkNumbers(3, 8, 3)).toEqual(['308', '309', '310']);
  });
});

describe('ROOM_NUMBER_RE', () => {
  it.each(['118', '118A', '1201', '0101'])('menerima %s', (v) =>
    expect(ROOM_NUMBER_RE.test(v)).toBe(true),
  );
  it.each(['18', '11888', '118AB', '118a', 'A118'])('menolak %s', (v) =>
    expect(ROOM_NUMBER_RE.test(v)).toBe(false),
  );
});

describe('manualTargets (Analisis 7.1)', () => {
  it('Occupied tidak bisa langsung Available', () => {
    expect(manualTargets('OCCUPIED', true)).toEqual(['MAINTENANCE']);
  });
  it('Reserved hanya berubah otomatis', () => {
    expect(manualTargets('RESERVED', false)).toEqual([]);
  });
  it('Maintenance kembali sesuai ada tidaknya penghuni', () => {
    expect(manualTargets('MAINTENANCE', true)).toEqual(['OCCUPIED']);
    expect(manualTargets('MAINTENANCE', false)).toEqual(['AVAILABLE']);
  });
  it('Cleaning selesai → Available', () => {
    expect(manualTargets('CLEANING', false)).toContain('AVAILABLE');
  });
});

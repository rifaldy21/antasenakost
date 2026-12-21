import {
  bulkNumbers,
  generateRoomNumbers,
  layoutRooms,
  manualTargets,
  ROOM_NUMBER_RE,
  roomDeleteBlockers,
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
  it.each(['118', '118A', '1201', '0101', 'A1', '1', 'B12C'])(
    'menerima %s',
    (v) => expect(ROOM_NUMBER_RE.test(v)).toBe(true),
  );
  it.each(['', '118888', '11-8', '118a', '1 8'])('menolak %s', (v) =>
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

describe('roomDeleteBlockers', () => {
  const base = {
    number: '301',
    status: 'AVAILABLE' as const,
    contracts: 0,
    meterReadings: 0,
    tickets: 0,
    pendingApprovals: 0,
  };

  it('kamar kosong tanpa riwayat boleh dihapus', () => {
    expect(roomDeleteBlockers(base)).toEqual([]);
    expect(roomDeleteBlockers({ ...base, status: 'MAINTENANCE' })).toEqual([]);
  });

  it('menyebut setiap alasan penolakan', () => {
    expect(
      roomDeleteBlockers({
        ...base,
        status: 'OCCUPIED',
        contracts: 1,
        meterReadings: 2,
        tickets: 1,
        pendingApprovals: 1,
      }),
    ).toEqual([
      'sedang terisi',
      'punya riwayat kontrak/booking',
      'punya catatan meter listrik',
      'punya riwayat keluhan',
      'ada pengajuan yang menunggu persetujuan',
    ]);
    expect(roomDeleteBlockers({ ...base, status: 'RESERVED' })).toEqual([
      'sedang dipesan',
    ]);
  });
});

describe('layoutRooms', () => {
  it('jumlah & nomor bebas per lantai, urut lantai, nomor dinormalkan', () => {
    const r = layoutRooms(
      [
        { floor: 2, numbers: ['201', '205'] },
        { floor: 1, numbers: ['101', ' 102a ', '110'] },
      ],
      3,
    );
    expect(r.errors).toEqual([]);
    expect(r.rooms).toEqual([
      { number: '101', floor: 1 },
      { number: '102A', floor: 1 },
      { number: '110', floor: 1 },
      { number: '201', floor: 2 },
      { number: '205', floor: 2 },
    ]);
  });

  it('menolak lantai di luar batas, nomor salah format, dan nomor ganda', () => {
    const r = layoutRooms(
      [
        { floor: 1, numbers: ['101', 'A-1'] },
        { floor: 2, numbers: ['101'] },
        { floor: 4, numbers: ['401'] },
      ],
      3,
    );
    expect(r.errors).toEqual([
      'Nomor "A-1" di lantai 1 tidak valid (1–5 karakter, huruf atau angka saja).',
      'Nomor 101 dipakai dua kali (lantai 1 dan 2).',
      'Lantai 4 di luar jumlah lantai (1–3).',
    ]);
  });

  it('susunan kosong ditolak', () => {
    expect(layoutRooms([{ floor: 1, numbers: [] }], 2).errors).toEqual([
      'Isi minimal satu kamar.',
    ]);
  });
});

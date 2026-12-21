import {
  summarizeRoomTypes,
  toWhatsAppNumber,
  typePhotoIds,
} from './public-rules';

describe('toWhatsAppNumber', () => {
  it('nomor lokal 08… menjadi 628…', () => {
    expect(toWhatsAppNumber('081234567890')).toBe('6281234567890');
  });
  it('menerima +62 / 62 dan membuang spasi & tanda hubung', () => {
    expect(toWhatsAppNumber('+62 812-3456-7890')).toBe('6281234567890');
    expect(toWhatsAppNumber('6281234567890')).toBe('6281234567890');
  });
  it('null untuk kosong atau format lain', () => {
    expect(toWhatsAppNumber(null)).toBeNull();
    expect(toWhatsAppNumber('')).toBeNull();
    expect(toWhatsAppNumber('12345')).toBeNull();
    expect(toWhatsAppNumber('0812')).toBeNull();
  });
});

describe('summarizeRoomTypes', () => {
  const room = (
    number: string,
    roomTypeId: string,
    status: 'AVAILABLE' | 'OCCUPIED' | 'CLEANING',
    extra: { floor?: number; area?: number; facilities?: string[] } = {},
  ) => ({
    number,
    roomTypeId,
    status,
    floor: extra.floor ?? Number(number[0]),
    area: extra.area ?? 12,
    facilities: extra.facilities ?? ['AC'],
  });

  const types = [
    { id: 'std', name: 'Standard' },
    { id: 'dlx', name: 'Deluxe' },
    { id: 'ste', name: 'Suite' },
  ];

  it('menghitung total & tersedia, urut lantai lalu nomor, tanpa tipe kosong', () => {
    const res = summarizeRoomTypes(types, [
      room('202', 'std', 'OCCUPIED'),
      room('101', 'std', 'AVAILABLE'),
      room('102', 'std', 'CLEANING', { area: 14, facilities: ['AC', 'WiFi'] }),
      room('201', 'dlx', 'AVAILABLE', { area: 16 }),
    ]);
    expect(res.map((t) => t.name)).toEqual(['Standard', 'Deluxe']);
    const std = res[0];
    expect(std.total).toBe(3);
    expect(std.available).toBe(1); // CLEANING belum dihitung tersedia
    expect(std.area).toEqual({ min: 12, max: 14 });
    expect(std.facilities).toEqual(['AC', 'WiFi']);
    expect(std.floors).toEqual([1, 2]);
    expect(std.rooms.map((r) => r.number)).toEqual(['101', '102', '202']);
  });

  it('tidak membawa status mentah atau data lain selain yang publik', () => {
    const [t] = summarizeRoomTypes(types, [room('101', 'std', 'OCCUPIED')]);
    expect(Object.keys(t.rooms[0]).sort()).toEqual([
      'area',
      'available',
      'floor',
      'number',
    ]);
  });
});

describe('typePhotoIds', () => {
  const r = (number: string, roomTypeId: string, photoIds: string[]) => ({
    number,
    roomTypeId,
    floor: Number(number[0]),
    photoIds,
  });
  const rooms = [
    r('201', 'reg', ['c']),
    r('101', 'reg', ['a', 'b']),
    r('102', 'sup', ['x']),
    r('103', 'reg', ['b', 'd']),
  ];

  it('hanya foto kamar bertipe itu, urut lantai & nomor, tanpa duplikat', () => {
    expect(typePhotoIds(rooms, 'reg')).toEqual(['a', 'b', 'd', 'c']);
    expect(typePhotoIds(rooms, 'sup')).toEqual(['x']);
    expect(typePhotoIds(rooms, 'lain')).toEqual([]);
  });

  it('dibatasi jumlahnya', () => {
    expect(typePhotoIds(rooms, 'reg', 2)).toEqual(['a', 'b']);
  });
});

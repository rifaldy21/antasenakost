import { buildAuthUser, can, propertiesWith, scopeWhere } from './auth-user';
import { LoginLimiter } from './login-limiter';

describe('LoginLimiter', () => {
  const t0 = 1_000_000_000;

  it('mengunci setelah 5 kali gagal, terbuka lagi setelah 15 menit', () => {
    const l = new LoginLimiter(5);
    for (let i = 0; i < 4; i++) l.fail('a@x.id', '1.1.1.1', t0 + i);
    expect(l.lockedMinutes('a@x.id', '1.1.1.1', t0 + 10)).toBe(0);
    l.fail('a@x.id', '1.1.1.1', t0 + 5);
    expect(l.lockedMinutes('a@x.id', '1.1.1.1', t0 + 10)).toBe(15);
    expect(l.lockedMinutes('a@x.id', '1.1.1.1', t0 + 15 * 60_000 + 10)).toBe(0);
  });

  it('login berhasil mereset hitungan akun', () => {
    const l = new LoginLimiter(5);
    for (let i = 0; i < 5; i++) l.fail('a@x.id', '1.1.1.1', t0);
    l.succeed('a@x.id');
    expect(l.lockedMinutes('a@x.id', '1.1.1.1', t0)).toBe(0);
  });

  it('IP bersama dikunci di ambang 4× lebih longgar', () => {
    const l = new LoginLimiter(5);
    for (let i = 0; i < 19; i++) l.fail(`u${i}@x.id`, '2.2.2.2', t0);
    expect(l.lockedMinutes('baru@x.id', '2.2.2.2', t0)).toBe(0);
    l.fail('u19@x.id', '2.2.2.2', t0);
    expect(l.lockedMinutes('baru@x.id', '2.2.2.2', t0)).toBeGreaterThan(0);
  });
});

describe('otorisasi per properti', () => {
  const props = [
    { id: 'p-bgr', code: 'BGR', name: 'Bogor' },
    { id: 'p-cld', code: 'CLD', name: 'Ciledug' },
  ];
  const staff = buildAuthUser(
    { id: 'u1', name: 'Andi', email: 'a@x.id', role: 'STAFF' },
    props,
    [
      { propertyId: 'p-bgr', permissions: ['room.status', 'checkin'] },
      { propertyId: 'p-cld', permissions: ['room.status'] },
    ],
  );
  const owner = buildAuthUser(
    { id: 'u2', name: 'Rina', email: 'r@x.id', role: 'OWNER' },
    props,
    [],
  );

  it('staff: izin dicek per properti', () => {
    expect(can(staff, 'checkin', 'p-bgr')).toBe(true);
    expect(can(staff, 'checkin', 'p-cld')).toBe(false);
    expect(can(staff, 'checkin')).toBe(true);
    expect(can(staff, 'approve')).toBe(false);
    expect(staff.label).toBe('Andi (Staff)');
  });

  it('owner: izin peran berlaku di semua properti', () => {
    expect(owner.isGlobal).toBe(true);
    expect(can(owner, 'approve', 'p-cld')).toBe(true);
    expect(can(owner, 'checkin', 'p-bgr')).toBe(false);
    expect(propertiesWith(owner, 'approve')).toBeNull();
    expect(propertiesWith(owner, 'checkin')).toEqual([]);
  });

  it('scopeWhere membatasi filter ?property= ke cakupan', () => {
    expect(scopeWhere(staff, undefined, 'checkin')).toEqual({
      propertyId: { in: ['p-bgr'] },
    });
    expect(scopeWhere(staff, 'p-cld', 'checkin')).toEqual({
      propertyId: { in: [] },
    });
    expect(scopeWhere(staff, 'p-cld')).toEqual({ propertyId: 'p-cld' });
    expect(scopeWhere(owner)).toEqual({});
  });
});

import {
  generatePassword,
  PASSWORD_MIN,
  PASSWORD_RE,
  recentWithin,
} from './password-rules';

describe('generatePassword', () => {
  it('panjang sesuai, berisi huruf dan angka, tanpa karakter mirip', () => {
    for (let i = 0; i < 200; i++) {
      const p = generatePassword();
      expect(p).toHaveLength(10);
      expect(p.length).toBeGreaterThanOrEqual(PASSWORD_MIN);
      expect(PASSWORD_RE.test(p)).toBe(true);
      expect(p).not.toMatch(/[0O1lI]/);
    }
  });

  it('acak', () => {
    const set = new Set(Array.from({ length: 50 }, () => generatePassword()));
    expect(set.size).toBe(50);
  });
});

describe('PASSWORD_RE', () => {
  it.each(['rahasia99', 'A1bcdefg'])('menerima %s', (v) =>
    expect(PASSWORD_RE.test(v)).toBe(true),
  );
  it.each(['rahasiaku', '12345678'])('menolak %s', (v) =>
    expect(PASSWORD_RE.test(v)).toBe(false),
  );
});

describe('recentWithin', () => {
  it('hanya menyisakan waktu dalam jendela', () => {
    const now = new Date('2026-12-21T10:00:00Z');
    const times = [
      new Date('2026-12-21T09:40:00Z'),
      new Date('2026-12-21T09:50:00Z'),
      new Date('2026-12-21T09:59:00Z'),
    ];
    expect(recentWithin(times, now, 15 * 60_000)).toEqual(times.slice(1));
  });
});

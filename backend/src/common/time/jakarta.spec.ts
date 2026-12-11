import { daysBetween, formatDmy, jakartaDate, jakartaPeriod } from './jakarta';

describe('jakarta time', () => {
  it('memakai tanggal WIB walau UTC masih hari sebelumnya', () => {
    // 31 Des 2026 18.00 UTC = 1 Jan 2027 01.00 WIB
    const t = new Date('2026-12-31T18:00:00Z');
    expect(jakartaDate(t)).toBe('2027-01-01');
    expect(jakartaPeriod(t)).toBe('2701');
  });

  it('menghitung selisih hari kalender', () => {
    expect(daysBetween('2026-12-01', '2026-12-10')).toBe(9);
    expect(daysBetween('2026-12-10', '2026-12-01')).toBe(-9);
  });

  it('memformat DD-MM-YYYY', () =>
    expect(formatDmy('2026-12-01')).toBe('01-12-2026'));
});

import {
  addRevenue,
  agingBucket,
  daysPastDue,
  emptyRevenue,
  LINE_COMPONENT,
  lastMonths,
  monthBounds,
  monthLabel,
  monthRange,
  occupancyPct,
  toCsv,
} from './report-rules';

describe('report-rules', () => {
  it('rentang bulan lintas tahun', () => {
    expect(monthRange('2026-11', '2027-02')).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
    expect(monthRange('2027-01', '2026-12')).toEqual([]);
    expect(lastMonths('2026-12-11', 6)).toEqual({
      from: '2026-07',
      to: '2026-12',
    });
    expect(monthLabel('2026-12')).toBe('Desember 2026');
  });

  it('batas bulan memakai WIB', () => {
    const { start, end } = monthBounds('2026-12', '2026-12');
    expect(start.toISOString()).toBe('2026-11-30T17:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-31T17:00:00.000Z');
  });

  it('deposit bukan pendapatan; potongan mengurangi sewa', () => {
    const r = emptyRevenue();
    addRevenue(r, LINE_COMPONENT.RENT, 1_500_000);
    addRevenue(r, LINE_COMPONENT.DISCOUNT, -100_000);
    addRevenue(r, LINE_COMPONENT.DEPOSIT, 1_000_000);
    addRevenue(r, LINE_COMPONENT.LATE_FEE, 150_000);
    addRevenue(r, LINE_COMPONENT.LATE_FEE_WAIVER, -50_000);
    expect(r).toMatchObject({
      rent: 1_400_000,
      lateFee: 100_000,
      total: 1_500_000,
    });
  });

  it('aging: batas 7, 30, 60 hari', () => {
    expect(daysPastDue('2026-12-15', '2026-12-11')).toBe(0);
    expect(agingBucket(0)).toBe('current');
    expect(agingBucket(1)).toBe('d1_7');
    expect(agingBucket(7)).toBe('d1_7');
    expect(agingBucket(8)).toBe('d8_30');
    expect(agingBucket(30)).toBe('d8_30');
    expect(agingBucket(31)).toBe('d31_60');
    expect(agingBucket(60)).toBe('d31_60');
    expect(agingBucket(61)).toBe('d60');
  });

  it('okupansi 1 desimal; tanpa kamar = 0', () => {
    expect(occupancyPct({ occupied: 2, total: 3 })).toBe(66.7);
    expect(occupancyPct({ occupied: 0, total: 0 })).toBe(0);
  });

  it('CSV: BOM, pemisah titik koma, kutip ganda di-escape', () => {
    const csv = toCsv([
      ['Nama', 'Total'],
      ['Kamar "VIP"; lantai 2', 1500000],
    ]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toBe(
      '\uFEFF"Nama";"Total"\r\n"Kamar ""VIP""; lantai 2";"1500000"\r\n',
    );
  });
});

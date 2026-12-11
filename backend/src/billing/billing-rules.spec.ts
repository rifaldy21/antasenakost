import {
  cycles,
  cyclesToIssue,
  dayInMonth,
  firstInvoiceLines,
  invoiceNumber,
  lateDays,
  lateFee,
  lateFeeLines,
  meterCharge,
  nextCycle,
  periodLabel,
  receiptNumber,
  shiftPeriod,
  sumLines,
  unpaidStatus,
} from './billing-rules';

const RULE = { perDay: 50_000, graceDays: 0, cap: null };

describe('billing-rules', () => {
  describe('siklus tagihan (S4-01.4)', () => {
    it('jatuh tempo tanggal 1: bulan pertama jatuh tempo saat mulai, berikutnya tanggal 1', () => {
      const c = cycles({ startDate: '2026-12-01', months: 3, dueDay: 1 });
      expect(c.map((k) => [k.period, k.dueDate, k.start, k.end])).toEqual([
        ['2612', '2026-12-01', '2026-12-01', '2027-01-01'],
        ['2701', '2027-01-01', '2027-01-01', '2027-02-01'],
        ['2702', '2027-02-01', '2027-02-01', '2027-03-01'],
      ]);
    });

    it('jatuh tempo tanggal 10 dengan mulai tanggal 10', () => {
      const c = cycles({ startDate: '2026-04-10', months: 12, dueDay: 10 });
      expect(c[8]).toMatchObject({ period: '2612', dueDate: '2026-12-10' });
      expect(c[11]).toMatchObject({ period: '2703', end: '2027-04-10' });
    });

    it('kontrak berakhir di tengah bulan: tidak ada tagihan untuk bulan berakhirnya', () => {
      const c = cycles({ startDate: '2027-01-15', months: 3, dueDay: 1 });
      expect(c.map((k) => k.period)).toEqual(['2701', '2702', '2703']);
      expect(c[2].end).toBe('2027-04-15');
      expect(c[2].dueDate).toBe('2027-03-01');
    });

    it('mulai akhir bulan dipotong ke akhir bulan pendek, periode tetap unik', () => {
      const c = cycles({ startDate: '2027-01-31', months: 3, dueDay: 31 });
      expect(c.map((k) => [k.start, k.dueDate])).toEqual([
        ['2027-01-31', '2027-01-31'],
        ['2027-02-28', '2027-02-28'],
        ['2027-03-31', '2027-03-31'],
      ]);
      expect(dayInMonth('2028-02-10', 30)).toBe('2028-02-29');
    });

    it('pergantian tahun', () => {
      const c = cycles({ startDate: '2026-11-05', months: 3, dueDay: 5 });
      expect(c.map((k) => k.period)).toEqual(['2611', '2612', '2701']);
      expect(shiftPeriod('2612', 1)).toBe('2701');
      expect(periodLabel('2701')).toBe('Januari 2027');
    });

    it('terbit H-7, tidak menerbitkan bulan pertama, dan tidak mengejar tagihan lama', () => {
      const c = { startDate: '2026-10-01', months: 12, dueDay: 1 };
      expect(cyclesToIssue(c, '2026-12-24', 7)).toEqual([]);
      expect(cyclesToIssue(c, '2026-12-25', 7).map((k) => k.period)).toEqual([
        '2701',
      ]);
      // Server mati 3 hari: masih diterbitkan.
      expect(cyclesToIssue(c, '2027-01-03', 7).map((k) => k.period)).toEqual([
        '2701',
      ]);
      // Kontrak hasil migrasi tanpa riwayat: tagihan bulan lalu tidak diterbitkan.
      expect(cyclesToIssue(c, '2027-01-09', 7)).toEqual([]);
      expect(cyclesToIssue(c, '2026-10-01', 7)).toEqual([]);
      expect(nextCycle(c, '2026-12-11', 7)).toMatchObject({
        period: '2701',
        dueDate: '2027-01-01',
      });
    });
  });

  it('nomor invoice dan kuitansi', () => {
    expect(invoiceNumber('BGR', '2612', '101')).toBe('INV-BGR-2612-101');
    expect(invoiceNumber('BGR', '2612', '101', 2)).toBe('INV-BGR-2612-101-2');
    expect(receiptNumber('INV-CLD-2612-107')).toBe('KWT-CLD-2612-107');
  });

  describe('denda (S4-05.1)', () => {
    it.each([
      ['Dimas, telat 9 hari', '2026-12-01', '2026-12-10', 9, 450_000],
      ['Sari, telat 4 hari', '2026-12-05', '2026-12-09', 4, 200_000],
      ['Andi Saputra, telat 1 hari', '2026-12-08', '2026-12-09', 1, 50_000],
      ['belum lewat jatuh tempo', '2026-12-10', '2026-12-10', 0, 0],
      ['sebelum jatuh tempo', '2026-12-10', '2026-12-03', 0, 0],
    ])('%s', (_, due, asOf, days, fee) => {
      expect(lateDays(due, asOf)).toBe(days);
      expect(lateFee(lateDays(due, asOf), RULE)).toBe(fee);
    });

    it('masa tenggang dan batas maksimal', () => {
      expect(lateFee(9, { ...RULE, graceDays: 3 })).toBe(300_000);
      expect(lateFee(2, { ...RULE, graceDays: 3 })).toBe(0);
      expect(lateFee(9, { ...RULE, cap: 155_000 })).toBe(155_000);
      expect(lateFee(2, { ...RULE, cap: 155_000 })).toBe(100_000);
    });

    it('berhenti saat bukti Pending, lanjut setelah ditolak', () => {
      // Jatuh tempo 1 Des, bukti diunggah 3 Des (hari ke-2), ditolak 6 Des.
      const pause = { from: '2026-12-03', to: '2026-12-06' };
      expect(lateDays('2026-12-01', '2026-12-06', [pause])).toBe(2);
      expect(lateDays('2026-12-01', '2026-12-10', [pause])).toBe(6);
      // Masih menunggu verifikasi: beku sejak hari berikutnya.
      expect(
        lateDays('2026-12-01', '2026-12-10', [
          { from: '2026-12-03', to: null },
        ]),
      ).toBe(2);
      // Diunggah sebelum jatuh tempo dan masih Pending: tidak ada denda.
      expect(
        lateDays('2026-12-01', '2026-12-10', [
          { from: '2026-11-30', to: null },
        ]),
      ).toBe(0);
    });

    it('baris denda dan penghapusan denda tidak melebihi denda', () => {
      const lines = lateFeeLines(9, 450_000, 250_000, RULE);
      expect(lines.map((l) => [l.type, l.amount])).toEqual([
        ['LATE_FEE', 450_000],
        ['LATE_FEE_WAIVER', -250_000],
      ]);
      expect(sumLines(lateFeeLines(2, 100_000, 250_000, RULE))).toBe(0);
      expect(lateFeeLines(0, 0, 0, RULE)).toEqual([]);
    });

    it('T-16: bukti ditolak setelah jatuh tempo → Overdue', () => {
      expect(unpaidStatus('2026-12-01', '2026-12-05')).toBe('OVERDUE');
      expect(unpaidStatus('2026-12-10', '2026-12-05')).toBe('UNPAID');
      expect(unpaidStatus('2026-12-10', '2026-12-10')).toBe('UNPAID');
    });
  });

  it('invoice pertama = sewa − diskon + deposit − booking fee (BR-03)', () => {
    const [cycle] = cycles({ startDate: '2027-01-02', months: 6, dueDay: 1 });
    const lines = firstInvoiceLines(cycle, {
      monthlyRent: 1_500_000,
      firstMonthDiscount: 100_000,
      deposit: 1_500_000,
      bookingFee: 500_000,
      bookingFeePaid: true,
    });
    expect(sumLines(lines)).toBe(2_400_000);
    expect(lines[0].description).toBe('Sewa 02-01-2027 s.d. 01-02-2027');
    const unpaidFee = firstInvoiceLines(cycle, {
      monthlyRent: 1_500_000,
      firstMonthDiscount: 0,
      deposit: 0,
      bookingFee: 0,
      bookingFeePaid: false,
    });
    expect(unpaidFee.map((l) => l.type)).toEqual(['RENT']);
  });

  it('listrik = selisih kWh × tarif; meter mundur ditolak', () => {
    expect(meterCharge(1200, 1272, 1_500)).toEqual({
      usage: 72,
      electricity: 108_000,
    });
    expect(meterCharge(1200, 1200, 1_500)?.electricity).toBe(0);
    expect(meterCharge(1200, 1199, 1_500)).toBeNull();
  });
});

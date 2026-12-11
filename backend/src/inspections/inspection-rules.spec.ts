import {
  calculateRefund,
  checkinRequirements,
  checklistItems,
  checklistMismatch,
  refundNeedsApproval,
  scheduleWhen,
  type CheckinFacts,
} from './inspection-rules';

const READY: CheckinFacts = {
  contractStatus: 'ACTIVE',
  signedAt: '05-12-2026',
  firstInvoice: {
    number: 'INV-BGR-2612-302',
    status: 'PAID',
    total: 2_400_000,
  },
  tenant: {
    hasKtp: true,
    hasSelfie: true,
    emergencyName: 'Ibu',
    emergencyPhone: '0812',
  },
  roomStatus: 'RESERVED',
};

describe('inspection-rules', () => {
  it('checklist dari fasilitas kamar + item dasar, tanpa duplikat (T-11)', () => {
    expect(checklistItems(['AC', 'Lemari', 'ac', ' WiFi '])).toEqual([
      'Pintu & kunci',
      'Dinding & lantai',
      'Lampu & stop kontak',
      'AC',
      'Lemari',
      'WiFi',
    ]);
    const tpl = checklistItems(['AC']);
    expect(checklistMismatch(tpl, [...tpl])).toEqual({
      missing: [],
      unknown: [],
      duplicate: [],
    });
    expect(checklistMismatch(tpl, ['ac', 'Kulkas', 'AC'])).toMatchObject({
      missing: ['Pintu & kunci', 'Dinding & lantai', 'Lampu & stop kontak'],
      unknown: ['Kulkas'],
      duplicate: ['AC'],
    });
  });

  describe('syarat check-in (BR-09)', () => {
    it('semua terpenuhi', () => {
      expect(checkinRequirements(READY).every((r) => r.ok)).toBe(true);
    });
    it('deposit belum lunas / invoice belum terbit', () => {
      const unpaid = checkinRequirements({
        ...READY,
        firstInvoice: { ...READY.firstInvoice!, status: 'UNPAID' },
      });
      expect(unpaid.find((r) => !r.ok)?.key).toBe('first_invoice_paid');
      const none = checkinRequirements({ ...READY, firstInvoice: null });
      expect(none.find((r) => !r.ok)?.detail).toMatch(/belum terbit/);
    });
    it('dokumen tenant, kontrak, dan kamar', () => {
      const r = checkinRequirements({
        ...READY,
        contractStatus: 'AWAITING_SIGNATURE',
        tenant: { ...READY.tenant, hasKtp: false, emergencyPhone: null },
        roomStatus: 'MAINTENANCE',
      });
      expect(r.filter((x) => !x.ok).map((x) => x.key)).toEqual([
        'contract_signed',
        'tenant_documents',
        'room_ready',
      ]);
      expect(r[2].detail).toBe('Belum ada foto KTP, kontak darurat');
    });
  });

  describe('refund deposit (BR-10, S5-04.3)', () => {
    it.each([
      ['positif', 1_500_000, [200_000], [300_000], [], 1_000_000],
      ['nol', 1_000_000, [400_000], [600_000], [], 0],
      ['negatif', 1_000_000, [500_000, 300_000], [1_550_000], [], -1_350_000],
      [
        'credit note tersisa ikut dikembalikan',
        1_000_000,
        [],
        [],
        [100_000],
        1_100_000,
      ],
    ])('%s', (_, deposit, damages, arrears, credits, refund) => {
      expect(
        calculateRefund({ deposit, damages, arrears, credits }).refund,
      ).toBe(refund);
    });
  });

  it('ambang persetujuan refund (BR-11, T-04)', () => {
    expect(refundNeedsApproval(1_000_000, null)).toBe(true);
    expect(refundNeedsApproval(0, null)).toBe(false);
    expect(refundNeedsApproval(-50_000, null)).toBe(false);
    expect(refundNeedsApproval(1_000_000, 1_000_000)).toBe(false);
    expect(refundNeedsApproval(1_000_001, 1_000_000)).toBe(true);
  });

  it('jadwal: terlambat, hari ini, mendatang', () => {
    expect(scheduleWhen('2026-12-10', '2026-12-11')).toBe('late');
    expect(scheduleWhen('2026-12-11', '2026-12-11')).toBe('today');
    expect(scheduleWhen('2026-12-12', '2026-12-11')).toBe('upcoming');
  });
});

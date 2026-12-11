import {
  addMonths,
  calculateContract,
  contractNumber,
  contractProblems,
  discountNeedsApproval,
  type ContractTerms,
} from './contract-rules';

const base: ContractTerms = {
  startDate: '2027-01-01',
  months: 12,
  monthlyRent: 1_500_000,
  deposit: 1_000_000,
  bookingFee: 500_000,
  discount: 0,
};

describe('addMonths', () => {
  it.each([
    ['2027-01-01', 1, '2027-02-01'],
    ['2027-01-15', 12, '2028-01-15'],
    ['2027-01-31', 1, '2027-02-28'],
    ['2028-01-31', 1, '2028-02-29'],
    ['2027-08-31', 3, '2027-11-30'],
    ['2026-11-30', 3, '2027-02-28'],
    ['2026-12-10', 6, '2027-06-10'],
  ])('%s + %i bulan = %s', (from, n, to) => {
    expect(addMonths(from, n)).toBe(to);
  });
});

describe('calculateContract (S3-05.4: tabel kasus BR-03/BR-04)', () => {
  it.each`
    months | rent         | deposit      | fee        | discount   | end             | first        | pay          | value
    ${1}   | ${1_500_000} | ${1_000_000} | ${500_000} | ${0}       | ${'2027-02-01'} | ${1_500_000} | ${2_000_000} | ${1_500_000}
    ${3}   | ${1_500_000} | ${1_000_000} | ${500_000} | ${100_000} | ${'2027-04-01'} | ${1_400_000} | ${1_900_000} | ${4_400_000}
    ${6}   | ${1_900_000} | ${1_500_000} | ${0}       | ${0}       | ${'2027-07-01'} | ${1_900_000} | ${3_400_000} | ${11_400_000}
    ${12}  | ${1_500_000} | ${1_500_000} | ${500_000} | ${150_000} | ${'2028-01-01'} | ${1_350_000} | ${2_350_000} | ${17_850_000}
    ${12}  | ${2_400_000} | ${0}         | ${0}       | ${0}       | ${'2028-01-01'} | ${2_400_000} | ${2_400_000} | ${28_800_000}
  `(
    '$months bln, sewa $rent, deposit $deposit, fee $fee, diskon $discount → bayar $pay, nilai $value',
    ({ months, rent, deposit, fee, discount, end, first, pay, value }) => {
      const s = calculateContract({
        ...base,
        months: months as number,
        monthlyRent: rent as number,
        deposit: deposit as number,
        bookingFee: fee as number,
        discount: discount as number,
      });
      expect(s.endDate).toBe(end);
      expect(s.firstMonthRent).toBe(first);
      expect(s.payBeforeCheckIn).toBe(pay);
      expect(s.contractValue).toBe(value);
    },
  );
});

describe('contractProblems', () => {
  it('valid', () => expect(contractProblems(base)).toEqual([]));
  it('durasi di luar pilihan', () =>
    expect(contractProblems({ ...base, months: 2 })).toHaveLength(1));
  it('diskon melebihi sewa', () =>
    expect(
      contractProblems({ ...base, discount: 1_600_000, bookingFee: 0 }),
    ).toEqual(['Diskon tidak boleh melebihi sewa bulan pertama.']));
  it('booking fee melebihi pembayaran sebelum check-in', () =>
    expect(
      contractProblems({ ...base, deposit: 0, bookingFee: 1_600_000 }),
    ).toHaveLength(1));
});

describe('discountNeedsApproval (BR-05)', () => {
  it('sama dengan batas tidak perlu approval', () =>
    expect(discountNeedsApproval(100_000, 100_000)).toBe(false));
  it('di atas batas perlu approval', () =>
    expect(discountNeedsApproval(100_001, 100_000)).toBe(true));
});

describe('contractNumber', () => {
  it('format KTR-KODE-YYMM-KAMAR', () =>
    expect(contractNumber('BGR', '2027-01-15', '104')).toBe(
      'KTR-BGR-2701-104',
    ));
  it('urutan kedua diberi akhiran', () =>
    expect(contractNumber('CLD', '2027-01-15', '108A', 2)).toBe(
      'KTR-CLD-2701-108A-2',
    ));
});

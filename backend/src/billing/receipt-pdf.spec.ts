import { terbilang } from './receipt-pdf';

describe('terbilang', () => {
  it.each([
    [0, 'nol rupiah'],
    [11, 'sebelas rupiah'],
    [15, 'lima belas rupiah'],
    [100, 'seratus rupiah'],
    [1_000, 'seribu rupiah'],
    [21_500, 'dua puluh satu ribu lima ratus rupiah'],
    [1_480_500, 'satu juta empat ratus delapan puluh ribu lima ratus rupiah'],
    [1_640_000, 'satu juta enam ratus empat puluh ribu rupiah'],
    [111_000_000, 'seratus sebelas juta rupiah'],
  ])('%i', (n, words) => expect(terbilang(n)).toBe(words));
});

import {
  newOtpCode,
  OTP_SEND_WINDOW_MS,
  otpHash,
  otpMatches,
  otpRetryAfter,
} from './otp-rules';

describe('aturan OTP', () => {
  it('kode selalu 6 digit', () => {
    for (let i = 0; i < 200; i++) expect(newOtpCode()).toMatch(/^\d{6}$/);
  });

  it('hash terikat nomor', () => {
    const h = otpHash('rahasia', '081200000001', '123456');
    expect(otpMatches(h, otpHash('rahasia', '081200000001', '123456'))).toBe(
      true,
    );
    expect(otpMatches(h, otpHash('rahasia', '081200000002', '123456'))).toBe(
      false,
    );
    expect(otpMatches(h, otpHash('rahasia', '081200000001', '123457'))).toBe(
      false,
    );
  });

  it('maksimal 3 kali kirim per jam', () => {
    const now = new Date('2027-01-01T10:00:00Z');
    const ago = (min: number) => new Date(now.getTime() - min * 60_000);
    expect(otpRetryAfter([ago(30), ago(10)], 3, now)).toBe(0);
    // Kiriman tertua 50 menit lalu → boleh lagi 10 menit lagi.
    expect(otpRetryAfter([ago(50), ago(20), ago(1)], 3, now)).toBe(600);
    // Yang lebih dari 1 jam tidak dihitung.
    expect(
      otpRetryAfter(
        [new Date(now.getTime() - OTP_SEND_WINDOW_MS - 1), ago(20), ago(1)],
        3,
        now,
      ),
    ).toBe(0);
  });
});

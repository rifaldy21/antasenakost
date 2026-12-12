import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

/** S7-01: kode 6 digit, berlaku 5 menit, maks. 3 kali kirim per nomor per jam, maks. 5 tebakan per kode. */
export const OTP_TTL_MS = 5 * 60_000;
export const OTP_SEND_WINDOW_MS = 60 * 60_000;
export const OTP_MAX_SENDS = 3;
export const OTP_MAX_ATTEMPTS = 5;
/** Batas per IP (lebih longgar: satu IP bisa dipakai beberapa penghuni, mis. WiFi kost). */
export const OTP_MAX_SENDS_PER_IP = 20;

export const newOtpCode = () =>
  String(randomInt(0, 1_000_000)).padStart(6, '0');

/** Hash terikat nomor: kode yang sama untuk nomor lain tidak cocok. */
export const otpHash = (secret: string, phone: string, code: string) =>
  createHmac('sha256', secret).update(`${phone}:${code}`).digest('hex');

export function otpMatches(expectedHash: string, actualHash: string) {
  const a = Buffer.from(expectedHash, 'hex');
  const b = Buffer.from(actualHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Detik sampai boleh kirim lagi (0 = boleh). `sentAt` = waktu kirim dalam jendela 1 jam terakhir,
 * urut naik.
 */
export function otpRetryAfter(
  sentAt: Date[],
  max = OTP_MAX_SENDS,
  now = new Date(),
) {
  const recent = sentAt.filter(
    (t) => now.getTime() - t.getTime() < OTP_SEND_WINDOW_MS,
  );
  if (recent.length < max) return 0;
  const oldest = recent[recent.length - max];
  return Math.ceil(
    (oldest.getTime() + OTP_SEND_WINDOW_MS - now.getTime()) / 1000,
  );
}

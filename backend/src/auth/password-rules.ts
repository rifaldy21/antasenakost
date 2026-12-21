import { randomInt } from 'node:crypto';

/** Password baru: minimal 8 karakter, berisi huruf dan angka. */
export const PASSWORD_MIN = 8;
export const PASSWORD_RE = /(?=.*[A-Za-z])(?=.*\d)/;
export const PASSWORD_MSG = 'Password harus mengandung huruf dan angka.';

/** Tanpa karakter yang mudah tertukar saat dibaca dari email (0/O, 1/l/I). */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz';
const DIGITS = '23456789';

/** Password awal penghuni yang dikirim lewat email: acak, pasti berisi huruf dan angka. */
export function generatePassword(length = 10): string {
  const all = LETTERS + DIGITS;
  for (;;) {
    const p = Array.from({ length }, () => all[randomInt(all.length)]).join('');
    if (PASSWORD_RE.test(p)) return p;
  }
}

/** Batas permintaan "lupa password": per email (diam-diam) dan per IP (429). */
export const RESET_WINDOW_MS = 15 * 60_000;
export const RESET_MAX_PER_EMAIL = 3;
export const RESET_MAX_PER_IP = 10;

/** Waktu permintaan yang masih dalam jendela batas. */
export const recentWithin = (times: Date[], now: Date, windowMs: number) =>
  times.filter((t) => now.getTime() - t.getTime() < windowMs);

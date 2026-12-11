/**
 * Pembatas percobaan login gagal (S1-01): N kali gagal dalam 15 menit mengunci sementara
 * per akun (email) dan per IP. Login berhasil mereset hitungan akun.
 * Disimpan di memori: cukup untuk satu instance. Pindahkan ke Redis saat API diskalakan (S7-02).
 */
const WINDOW_MS = 15 * 60 * 1000;
const IP_FACTOR = 4; // IP kantor bisa dipakai bersama; ambang IP lebih longgar

export class LoginLimiter {
  private readonly failures = new Map<string, number[]>();

  constructor(private readonly maxFailures: number) {}

  /** Sisa menit penguncian, atau 0 bila boleh mencoba. */
  lockedMinutes(email: string, ip: string, now = Date.now()): number {
    const byEmail = this.recent(`e:${email}`, now);
    const byIp = this.recent(`i:${ip}`, now);
    const locked = (list: number[], max: number) =>
      list.length >= max ? list[list.length - max] + WINDOW_MS - now : 0;
    const ms = Math.max(
      locked(byEmail, this.maxFailures),
      locked(byIp, this.maxFailures * IP_FACTOR),
    );
    return ms > 0 ? Math.ceil(ms / 60_000) : 0;
  }

  fail(email: string, ip: string, now = Date.now()) {
    for (const key of [`e:${email}`, `i:${ip}`])
      this.failures.set(key, [...this.recent(key, now), now]);
  }

  succeed(email: string) {
    this.failures.delete(`e:${email}`);
  }

  private recent(key: string, now: number) {
    return (this.failures.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  }
}

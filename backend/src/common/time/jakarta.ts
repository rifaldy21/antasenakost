/**
 * Utilitas tanggal zona WIB (NFR-11). Server boleh berjalan di zona apa pun;
 * semua aturan "hari ini", jatuh tempo, dan denda harian dihitung dalam Asia/Jakarta (UTC+7, tanpa DST).
 */
export const JAKARTA_TZ = 'Asia/Jakarta';
const OFFSET_MS = 7 * 60 * 60 * 1000;

/** Tanggal kalender WIB (YYYY-MM-DD) dari sebuah instant. */
export function jakartaDate(instant: Date = new Date()): string {
  return new Date(instant.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** Periode YYMM WIB, dipakai di nomor invoice (INV-BGR-2612-101). */
export function jakartaPeriod(instant: Date = new Date()): string {
  const d = jakartaDate(instant);
  return d.slice(2, 4) + d.slice(5, 7);
}

/** Selisih hari kalender (b − a) untuk tanggal "YYYY-MM-DD". */
export function daysBetween(a: string, b: string): number {
  return Math.round(
    (Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000,
  );
}

/** Format tampilan DD-MM-YYYY. */
export const formatDmy = (isoDate: string) =>
  `${isoDate.slice(8, 10)}-${isoDate.slice(5, 7)}-${isoDate.slice(0, 4)}`;

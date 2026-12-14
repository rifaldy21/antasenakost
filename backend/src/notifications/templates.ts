/**
 * Template pesan WhatsApp (S7-02.1). Nama & parameter harus sama dengan template yang didaftarkan
 * di penyedia WA (Q-10); teks di sini dipakai adapter `log` dan sebagai fallback adapter `http`.
 */
export const WA_TEMPLATES = {
  otp: {
    label: 'Kode masuk (OTP)',
    params: ['code'],
    text: (p: Params) =>
      `Kode masuk Antasena Smart Kost: ${p.code}. Berlaku 5 menit. Jangan berikan kode ini kepada siapa pun, termasuk pengelola.`,
  },
  invoice_issued: {
    label: 'Invoice terbit',
    params: ['name', 'number', 'period', 'total', 'dueDate', 'link'],
    text: (p: Params) =>
      `Halo ${p.name}, tagihan ${p.period} (${p.number}) sebesar ${p.total} sudah terbit dan jatuh tempo ${p.dueDate}. Lihat rincian dan unggah bukti transfer di ${p.link}`,
  },
  invoice_due_tomorrow: {
    label: 'Pengingat H-1 jatuh tempo',
    params: ['name', 'number', 'total', 'dueDate', 'link'],
    text: (p: Params) =>
      `Halo ${p.name}, tagihan ${p.number} sebesar ${p.total} jatuh tempo besok (${p.dueDate}). Abaikan pesan ini bila sudah membayar. ${p.link}`,
  },
  invoice_overdue: {
    label: 'Invoice terlambat',
    params: ['name', 'number', 'total', 'dueDate', 'link'],
    text: (p: Params) =>
      `Halo ${p.name}, tagihan ${p.number} sebesar ${p.total} sudah lewat jatuh tempo ${p.dueDate}. Denda keterlambatan dihitung per hari sampai lunas. ${p.link}`,
  },
  payment_approved: {
    label: 'Pembayaran diterima',
    params: ['name', 'number', 'total', 'link'],
    text: (p: Params) =>
      `Terima kasih ${p.name}, pembayaran ${p.number} sebesar ${p.total} sudah kami terima. Kuitansi bisa diunduh di ${p.link}`,
  },
  payment_rejected: {
    label: 'Bukti transfer ditolak',
    params: ['name', 'number', 'reason', 'link'],
    text: (p: Params) =>
      `Halo ${p.name}, bukti transfer untuk ${p.number} belum bisa kami terima: ${p.reason}. Silakan unggah ulang di ${p.link}`,
  },
  ticket_update: {
    label: 'Status laporan kerusakan',
    params: ['name', 'number', 'status', 'link'],
    text: (p: Params) =>
      `Halo ${p.name}, keluhan ${p.number} sekarang berstatus ${p.status}. ${p.link}`,
  },
  ticket_sla_breached: {
    label: 'Eskalasi SLA keluhan (ke PIC & Owner)',
    params: ['number', 'priority', 'room', 'status', 'link'],
    text: (p: Params) =>
      `Eskalasi: keluhan ${p.number} (${p.priority}) di kamar ${p.room} melewati batas waktu respons dan masih berstatus ${p.status}. Mohon segera ditindaklanjuti: ${p.link}`,
  },
} as const;

type Params = Record<string, string>;
export type WaTemplate = keyof typeof WA_TEMPLATES;

export const isWaTemplate = (v: string): v is WaTemplate => v in WA_TEMPLATES;

/** Teks pesan; melempar error bila parameter kurang (bug pemanggil, bukan kesalahan pengguna). */
export function renderWa(template: WaTemplate, params: Params): string {
  const t = WA_TEMPLATES[template];
  const missing = t.params.filter((k) => !params[k]);
  if (missing.length)
    throw new Error(
      `Template ${template} kurang parameter: ${missing.join(', ')}`,
    );
  return t.text(params);
}

/** "081234567890" → "6281234567890" (format nomor penyedia WA). */
export const waNumber = (phone: string) => phone.replace(/^0/, '62');

/** "081234567890" → "0812•••••890" untuk log. */
export const maskPhone = (phone: string) =>
  phone.length < 8
    ? '•••'
    : phone.slice(0, 4) + '•'.repeat(phone.length - 7) + phone.slice(-3);

/** Retry outbox: jeda (menit) setelah percobaan ke-n gagal. Setelah habis, berhenti (gagal permanen). */
export const RETRY_DELAYS_MIN = [1, 5, 15, 60] as const;
export const MAX_ATTEMPTS = RETRY_DELAYS_MIN.length + 1;

/** Waktu percobaan berikutnya setelah `attempts` kali gagal; null = berhenti. */
export function nextAttemptAt(attempts: number, now = new Date()) {
  if (attempts >= MAX_ATTEMPTS) return null;
  return new Date(now.getTime() + RETRY_DELAYS_MIN[attempts - 1] * 60_000);
}

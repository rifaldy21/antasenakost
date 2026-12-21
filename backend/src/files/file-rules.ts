import type { FileVisibility } from '@prisma/client';

const MB = 1024 * 1024;
const IMAGE = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];
const PDF = ['application/pdf'];
const VIDEO = ['video/mp4', 'video/quicktime'];

/** Aturan unggah per tujuan file (S0-07). Tambah tujuan baru di sini. */
export const FILE_PURPOSES = {
  ktp: { types: IMAGE, maxBytes: 10 * MB, visibility: 'PRIVATE' },
  selfie: { types: IMAGE, maxBytes: 10 * MB, visibility: 'PRIVATE' },
  payment_proof: {
    types: [...IMAGE, ...PDF],
    maxBytes: 10 * MB,
    visibility: 'PRIVATE',
  },
  contract_signed: {
    types: [...IMAGE, ...PDF],
    maxBytes: 10 * MB,
    visibility: 'PRIVATE',
  },
  approval_attachment: {
    types: [...IMAGE, ...PDF],
    maxBytes: 10 * MB,
    visibility: 'PRIVATE',
  },
  inspection_photo: { types: IMAGE, maxBytes: 10 * MB, visibility: 'INTERNAL' },
  meter_photo: { types: IMAGE, maxBytes: 10 * MB, visibility: 'INTERNAL' },
  room_photo: { types: IMAGE, maxBytes: 10 * MB, visibility: 'INTERNAL' },
  property_photo: { types: IMAGE, maxBytes: 10 * MB, visibility: 'INTERNAL' },
  /** Gambar QRIS merchant properti (PNG/JPG asli, tidak dikompres agar tetap terbaca). */
  qris: { types: IMAGE, maxBytes: 5 * MB, visibility: 'INTERNAL' },
  ticket_attachment: {
    types: [...IMAGE, ...VIDEO],
    maxBytes: 50 * MB,
    visibility: 'PRIVATE',
  },
} as const satisfies Record<
  string,
  { types: readonly string[]; maxBytes: number; visibility: FileVisibility }
>;

export type FilePurpose = keyof typeof FILE_PURPOSES;
export const FILE_PURPOSE_KEYS = Object.keys(FILE_PURPOSES) as FilePurpose[];

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'application/pdf': 'pdf',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
};

/** Validasi; mengembalikan pesan error atau null. */
export function checkUpload(
  purpose: FilePurpose,
  contentType: string,
  size: number,
): string | null {
  const rule = FILE_PURPOSES[purpose];
  if (!(rule.types as readonly string[]).includes(contentType))
    return `Tipe file ${contentType} tidak diizinkan untuk ${purpose}.`;
  if (size <= 0) return 'Ukuran file tidak valid.';
  if (size > rule.maxBytes)
    return `Ukuran file maksimal ${rule.maxBytes / MB} MB.`;
  return null;
}

/** Kunci objek: <purpose>/<yyyy>/<mm>/<uuid>.<ext> — nama asli tidak dipakai agar aman dari path traversal. */
export function objectKey(
  purpose: FilePurpose,
  id: string,
  contentType: string,
  now = new Date(),
): string {
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${purpose}/${yyyy}/${mm}/${id}.${EXT[contentType] ?? 'bin'}`;
}

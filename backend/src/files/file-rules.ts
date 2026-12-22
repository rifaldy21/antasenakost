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

/** Byte awal yang dibaca untuk memeriksa isi file (header PDF boleh muncul di 1 KB pertama). */
export const SNIFF_BYTES = 1024;

const HEIF_BRANDS = new Set([
  'heic',
  'heix',
  'heim',
  'heis',
  'hevc',
  'hevx',
  'hevm',
  'hevs',
  'mif1',
  'msf1',
  'avif',
]);
/** Atom QuickTime lama yang bisa muncul pertama (tanpa kotak `ftyp`). */
const MOV_ATOMS = new Set(['moov', 'mdat', 'wide', 'free', 'skip', 'pnot']);

const ascii = (b: Uint8Array, from: number, to: number) =>
  Buffer.from(b.subarray(from, to)).toString('latin1');
const startsWith = (b: Uint8Array, sig: number[], at = 0) =>
  b.length >= at + sig.length && sig.every((v, i) => b[at + i] === v);

/**
 * Apakah byte awal file benar-benar sesuai tipe yang diajukan (magic bytes).
 * Mencegah file berbahaya (exe, html, skrip) yang hanya diganti nama/tipe menjadi gambar atau PDF.
 */
export function contentMatches(contentType: string, head: Uint8Array): boolean {
  const ftyp = head.length >= 12 && ascii(head, 4, 8) === 'ftyp';
  const brand = ftyp ? ascii(head, 8, 12) : '';
  switch (contentType) {
    case 'image/jpeg':
      return startsWith(head, [0xff, 0xd8, 0xff]);
    case 'image/png':
      return startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/webp':
      return ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'WEBP';
    case 'image/heic':
      return ftyp && HEIF_BRANDS.has(brand);
    case 'application/pdf':
      // Pembaca PDF menerima header di mana saja dalam 1 KB pertama.
      return ascii(head, 0, head.length).includes('%PDF-');
    case 'video/mp4':
    case 'video/quicktime':
      return (
        (ftyp && !HEIF_BRANDS.has(brand)) ||
        (head.length >= 8 && MOV_ATOMS.has(ascii(head, 4, 8)))
      );
    default:
      return false;
  }
}

// Unggah file ke object storage lewat presigned POST (S0-07.2).
// Alur: kompres (gambar) → POST /files/presign → POST langsung ke storage → POST /files/:id/confirm.
import { api, ApiError, type Schemas } from './client';

/** Harus sama dengan backend/src/files/file-rules.ts */
export type FilePurpose =
  | 'ktp'
  | 'selfie'
  | 'payment_proof'
  | 'contract_signed'
  | 'approval_attachment'
  | 'inspection_photo'
  | 'meter_photo'
  | 'room_photo'
  | 'property_photo'
  | 'qris'
  | 'ticket_attachment';

const COMPRESSIBLE = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Perkecil foto dari kamera HP (sering 4–8 MB) menjadi JPEG ±200–600 KB.
 * Sisi terpanjang maks. 1600 px. File non-gambar atau yang gagal diproses dikembalikan apa adanya.
 */
export async function compressImage(file: File, maxSide = 1600, quality = 0.8): Promise<File> {
  if (!COMPRESSIBLE.includes(file.type) || typeof createImageBitmap === 'undefined') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg', lastModified: Date.now() });
  } catch {
    return file;
  }
}

/** POST multipart ke storage dengan laporan progres (fetch belum mendukung progres unggah). */
function postToStorage(url: string, fields: Record<string, string>, file: File, onProgress?: (pct: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    form.append('file', file); // wajib paling akhir
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError(xhr.status, 'UPLOAD_FAILED', 'Unggah ditolak penyimpanan. Periksa tipe dan ukuran file.')));
    xhr.onerror = () => reject(new ApiError(0, 'NETWORK_ERROR', 'Unggah gagal. Periksa koneksi internet Anda.'));
    xhr.send(form);
  });
}

export interface UploadedFile {
  fileId: string;
  name: string;
  size: number;
}

export async function uploadFile(file: File, purpose: FilePurpose, onProgress?: (pct: number) => void): Promise<UploadedFile> {
  // QRIS diunggah apa adanya: kompres JPEG bisa membuat kode QR sulit dipindai.
  const ready = purpose === 'qris' ? file : await compressImage(file);
  const presign = await api<Schemas['PresignUploadResponse']>('/files/presign', {
    method: 'POST',
    body: { purpose, fileName: ready.name, contentType: ready.type, size: ready.size },
  });
  await postToStorage(presign.url, presign.fields, ready, onProgress);
  await api(`/files/${presign.fileId}/confirm`, { method: 'POST' });
  return { fileId: presign.fileId, name: ready.name, size: ready.size };
}

/** URL unduh sementara (5 menit) untuk menampilkan file privat. */
export const fileUrl = (fileId: string) => api<Schemas['FileUrlResponse']>(`/files/${fileId}/url`);

/**
 * Unggah dari portal penghuni lewat endpoint portal: bukti transfer (S7-04) atau foto/video
 * laporan kerusakan (S8-01, maks. 50 MB; video tidak dikompres).
 */
export async function uploadPortalFile(
  file: File,
  purpose: 'payment_proof' | 'ticket_attachment',
  onProgress?: (pct: number) => void,
): Promise<UploadedFile> {
  const ready = await compressImage(file);
  const presign = await api<Schemas['PresignUploadResponse']>('/portal/files/presign', {
    method: 'POST',
    body: { purpose, fileName: ready.name, contentType: ready.type, size: ready.size },
  });
  await postToStorage(presign.url, presign.fields, ready, onProgress);
  await api(`/portal/files/${presign.fileId}/confirm`, { method: 'POST' });
  return { fileId: presign.fileId, name: ready.name, size: ready.size };
}

export const uploadProof = (file: File, onProgress?: (pct: number) => void) => uploadPortalFile(file, 'payment_proof', onProgress);

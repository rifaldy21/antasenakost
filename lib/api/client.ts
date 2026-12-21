// Klien REST API (S0-06). Semua halaman memanggil backend lewat file ini, bukan fetch langsung.
// Konvensi respons: docs/api-conventions.md → sukses { data, meta? }, gagal { error: { code, message, details? } }.
import type { components } from './schema';

export type Schemas = components['schemas'];

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Error dari API dengan kode stabil, mis. VALIDATION_FAILED, FORBIDDEN, ROOM_NOT_AVAILABLE. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
  get isAuth() {
    return this.status === 401;
  }
  get isForbidden() {
    return this.status === 403;
  }
}

type Query = Record<string, string | number | boolean | undefined | null>;
export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  query?: Query;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

/** Dipanggil saat sesi habis (401). Diset sekali oleh QueryProvider untuk mengarahkan ke /login. */
let onUnauthorized: (() => void) | undefined;
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};

function buildUrl(path: string, query?: Query) {
  const url = new URL(API_URL + (path.startsWith('/') ? path : `/${path}`));
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  return url.toString();
}

/** Satu refresh untuk banyak request yang gagal bersamaan. */
let refreshing: Promise<boolean> | null = null;
export function refreshSession(): Promise<boolean> {
  refreshing ??= fetch(buildUrl('/auth/refresh'), { method: 'POST', credentials: 'include', headers: { Accept: 'application/json' } })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** Endpoint yang 401-nya bukan karena token akses habis. */
const NO_REFRESH = ['/auth/login', '/auth/refresh', '/auth/logout', '/auth/password', '/auth/password/forgot', '/auth/tenant/login', '/auth/otp/request', '/auth/otp/verify'];

async function request<T>(path: string, opts: RequestOptions = {}, retried = false): Promise<{ data: T; meta?: PageMeta }> {
  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? 'GET',
      // Token sesi disimpan di cookie httpOnly oleh backend (S1-01), jadi cukup kirim kredensial.
      credentials: 'include',
      headers: { Accept: 'application/json', ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...opts.headers },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, 'NETWORK_ERROR', 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
  }

  const json: unknown = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err = (json as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    const apiErr = new ApiError(res.status, err?.code ?? 'HTTP_' + res.status, err?.message ?? res.statusText, err?.details);
    if (apiErr.isAuth && !NO_REFRESH.includes(path)) {
      // Token akses (15 menit) habis/hilang → perbarui dengan refresh token, lalu ulangi sekali.
      if (!retried && apiErr.code !== 'ACCOUNT_INACTIVE' && (await refreshSession())) return request<T>(path, opts, true);
      onUnauthorized?.();
    }
    throw apiErr;
  }
  return (json ?? { data: null }) as { data: T; meta?: PageMeta };
}

/** Panggil endpoint dan ambil `data` saja. */
export async function api<T>(path: string, opts?: RequestOptions): Promise<T> {
  return (await request<T>(path, opts)).data;
}

/** Panggil endpoint daftar berhalaman; mengembalikan `{ items, meta }`. */
export async function apiPage<T>(path: string, opts?: RequestOptions): Promise<{ items: T[]; meta: PageMeta }> {
  const { data, meta } = await request<T[]>(path, opts);
  return { items: data, meta: meta ?? { page: 1, pageSize: data.length, total: data.length, totalPages: 1 } };
}

/** Pesan yang aman ditampilkan ke pengguna dari error apa pun. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.code === 'VALIDATION_FAILED' && Array.isArray(e.details) && e.details.length) return `${e.message} ${e.details.join('; ')}`;
    if (e.isForbidden) return 'Anda tidak memiliki izin untuk tindakan ini.';
    return e.message;
  }
  return 'Terjadi kesalahan. Coba lagi.';
}

/** Ambil file biner dari API (cookie sesi ikut terkirim), mis. gambar QRIS untuk ditampilkan. */
export async function fetchBlob(path: string, query?: Query): Promise<Blob> {
  const get = () => fetch(buildUrl(path, query), { credentials: 'include' });
  let res = await get().catch(() => null);
  if (res?.status === 401 && (await refreshSession())) res = await get().catch(() => null);
  if (!res) throw new ApiError(0, 'NETWORK_ERROR', 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
  if (!res.ok) {
    const err = ((await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'HTTP_' + res.status, err?.message ?? res.statusText);
  }
  return res.blob();
}

/** Simpan blob sebagai file unduhan. */
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Unduh file biner dari API (mis. PDF kontrak) dengan sesi cookie, lalu simpan di perangkat. */
export async function downloadFile(path: string, fileName: string, query?: Query): Promise<void> {
  saveBlob(await fetchBlob(path, query), fileName);
}

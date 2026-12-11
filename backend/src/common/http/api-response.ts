/**
 * Format respons standar (lihat docs/api-conventions.md).
 *
 * Sukses:  { "data": ..., "meta"?: { page, pageSize, total, totalPages } }
 * Gagal:   { "error": { "code", "message", "details"? , "requestId"? } }
 */
export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccess<T> {
  data: T;
  meta?: PageMeta;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

/** Penanda hasil berhalaman agar interceptor menaruh `meta` di level atas. */
export class Paginated<T> {
  constructor(
    public readonly items: T[],
    public readonly meta: PageMeta,
  ) {}
}

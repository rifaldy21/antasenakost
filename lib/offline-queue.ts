'use client';
// Antrian offline check-in / check-out (S8-05.1, FR-M6-06, FR-PWA-03, NFR-09).
//
// Setiap kiriman disimpan dulu di IndexedDB (checklist + foto sebagai Blob), lalu dikirim:
//   1. foto diunggah satu per satu (fileId disimpan kembali ke antrian → tidak diunggah ulang),
//   2. POST /contracts/:id/checkin|checkout dengan idempotencyKey = id antrian.
// Server idempoten (S8-05.2): kiriman ulang setelah sinyal putus tidak membuat inspeksi ganda.
// Sinkron dicoba saat halaman dibuka, saat kembali online, tiap menit, dan saat service worker
// menerima Background Sync (Chrome/Android). Tanpa jendela aplikasi yang terbuka, antrian dikirim
// saat aplikasi dibuka lagi.
import { useEffect, useState } from 'react';
import { api, ApiError, errorMessage } from './api/client';
import { uploadFile } from './api/upload';

export type InspectionKind = 'checkin' | 'checkout';
export type JobStatus = 'pending' | 'syncing' | 'failed';

export interface QueuedPhoto { name: string; type: string; blob: Blob; fileId?: string }

export interface InspectionJob {
  /** Juga dipakai sebagai idempotencyKey di server. */
  id: string;
  kind: InspectionKind;
  contractId: string;
  /** Teks tampilan, mis. "Check-in kamar 204 · Rudi". */
  label: string;
  /** Isi permintaan tanpa photoIds (items, note). */
  body: Record<string, unknown>;
  photos: QueuedPhoto[];
  createdAt: number;
  status: JobStatus;
  attempts: number;
  /** Pesan untuk pengguna: alasan gagal permanen, atau kendala sementara (mis. sesi habis). */
  error?: string;
  progress?: string;
}

const DB_NAME = 'antasena-offline';
const STORE = 'inspection-jobs';
export const SYNC_TAG = 'inspection-sync';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB tidak tersedia'));
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req ? req.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error ?? new Error('Transaksi IndexedDB dibatalkan'));
    });
  } finally {
    db.close();
  }
}

// ─── Pemberitahuan perubahan antrian (komponen & tab lain) ───

type Listener = () => void;
const listeners = new Set<Listener>();
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('antasena-offline') : null;
channel?.addEventListener('message', () => listeners.forEach((l) => l()));
function changed() {
  listeners.forEach((l) => l());
  channel?.postMessage('changed');
}

export async function listJobs(): Promise<InspectionJob[]> {
  if (typeof indexedDB === 'undefined') return [];
  const all = (await tx<InspectionJob[]>('readonly', (s) => s.getAll())) ?? [];
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

async function putJob(job: InspectionJob) {
  await tx('readwrite', (s) => s.put(job));
  changed();
}

export async function removeJob(id: string) {
  await tx('readwrite', (s) => s.delete(id));
  changed();
}

/** Minta service worker membangunkan aplikasi saat koneksi kembali (bila didukung peramban). */
async function requestBackgroundSync() {
  try {
    const reg = await navigator.serviceWorker?.ready;
    const sync = (reg as ServiceWorkerRegistration & { sync?: { register: (tag: string) => Promise<void> } } | undefined)?.sync;
    await sync?.register(SYNC_TAG);
  } catch {
    /* Background Sync tidak didukung (mis. iOS): cukup sinkron saat online / aplikasi dibuka */
  }
}

// ─── Sinkronisasi ───

/** Error sementara (sinyal, server sibuk, sesi habis) → tetap di antrian; selain itu gagal permanen. */
const isTransient = (e: unknown) =>
  !(e instanceof ApiError) || e.status === 0 || e.status === 401 || e.status === 408 || e.status === 429 || e.status >= 500;

const running = new Map<string, Promise<SyncResult>>();

export type SyncResult<T = unknown> =
  | { state: 'done'; data: T }
  | { state: 'queued'; error?: string }
  | { state: 'failed'; error: string };

async function syncJob(job: InspectionJob): Promise<SyncResult> {
  const save = (p: Partial<InspectionJob>) => putJob((job = { ...job, ...p }));
  try {
    await save({ status: 'syncing', error: undefined });
    for (let i = 0; i < job.photos.length; i++) {
      const p = job.photos[i];
      if (p.fileId) continue;
      await save({ progress: `Mengunggah foto ${i + 1}/${job.photos.length}…` });
      const file = new File([p.blob], p.name, { type: p.type });
      const up = await uploadFile(file, 'inspection_photo');
      const photos = job.photos.map((x, j) => (j === i ? { ...x, fileId: up.fileId } : x));
      await save({ photos });
    }
    await save({ progress: 'Menyimpan…' });
    const data = await api(`/contracts/${job.contractId}/${job.kind}`, {
      method: 'POST',
      body: { ...job.body, photoIds: job.photos.map((p) => p.fileId!), idempotencyKey: job.id },
    });
    await removeJob(job.id);
    return { state: 'done', data };
  } catch (e) {
    if (isTransient(e)) {
      const error = e instanceof ApiError && e.status === 401 ? 'Sesi berakhir. Masuk kembali agar data tersinkron.' : undefined;
      await save({ status: 'pending', attempts: job.attempts + 1, progress: undefined, error });
      return { state: 'queued', error };
    }
    const error = errorMessage(e);
    await save({ status: 'failed', attempts: job.attempts + 1, progress: undefined, error });
    return { state: 'failed', error };
  }
}

function runOnce(job: InspectionJob) {
  let p = running.get(job.id);
  if (!p) {
    p = syncJob(job).finally(() => running.delete(job.id));
    running.set(job.id, p);
  }
  return p;
}

/**
 * Simpan kiriman check-in/out ke antrian lalu langsung coba kirim.
 * `done` = tersimpan di server; `queued` = menunggu sinyal; `failed` = ditolak server (lihat pesan).
 */
export async function submitInspection<T>(job: Omit<InspectionJob, 'createdAt' | 'status' | 'attempts'>): Promise<SyncResult<T>> {
  const full: InspectionJob = { ...job, createdAt: Date.now(), status: 'pending', attempts: 0 };
  await putJob(full);
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    void requestBackgroundSync();
    return { state: 'queued' };
  }
  const r = (await runOnce(full)) as SyncResult<T>;
  if (r.state === 'queued') void requestBackgroundSync();
  return r;
}

/** Kirim semua yang masih menunggu (gagal permanen tidak dicoba ulang otomatis). */
export async function syncAll(includeFailed = false) {
  const jobs = await listJobs();
  const todo = jobs.filter((j) => j.status !== 'failed' || includeFailed);
  for (const j of todo) await runOnce(j);
  return todo.length;
}

export async function retryJob(id: string) {
  const j = (await listJobs()).find((x) => x.id === id);
  return j ? runOnce(j) : null;
}

/** Daftar antrian yang selalu mutakhir. */
export function useOfflineJobs() {
  const [jobs, setJobs] = useState<InspectionJob[]>([]);
  useEffect(() => {
    let alive = true;
    const load = () => void listJobs().then((j) => alive && setJobs(j)).catch(() => undefined);
    load();
    listeners.add(load);
    return () => {
      alive = false;
      listeners.delete(load);
    };
  }, []);
  return jobs;
}

/** Status koneksi perangkat. */
export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

/** Pemicu sinkron otomatis; dipasang sekali di layout aplikasi pengelola. */
export function useAutoSync() {
  useEffect(() => {
    const run = () => {
      if (navigator.onLine) void syncAll().catch(() => undefined);
    };
    run();
    window.addEventListener('online', run);
    const timer = setInterval(run, 60_000);
    const onMessage = (e: MessageEvent<{ type?: string }>) => e.data?.type === 'offline-sync' && run();
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('online', run);
      clearInterval(timer);
      navigator.serviceWorker?.removeEventListener('message', onMessage);
    };
  }, []);
}

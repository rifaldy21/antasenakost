'use client';
// Laporan kerusakan / keluhan penghuni.
// Mockup: disimpan di localStorage agar laporan tenant langsung terlihat oleh staff di peramban yang sama.
// Produksi: ganti dengan API (POST /tickets, PATCH /tickets/:id) + notifikasi push/WhatsApp ke staff properti.
import { useEffect, useState } from 'react';

export type TicketCategory = 'Air' | 'Listrik' | 'AC' | 'Internet' | 'Kebersihan' | 'Perabot' | 'Keamanan' | 'Lainnya';
export type TicketPriority = 'Rendah' | 'Sedang' | 'Tinggi' | 'Darurat';
export type TicketStatus = 'Baru' | 'Diproses' | 'Menunggu suku cadang' | 'Selesai' | 'Ditutup';
export interface TicketUpdate { at: string; by: string; text: string; }
export interface Ticket {
  id: string; propertyId: string; room: string; tenant: string; category: TicketCategory; priority: TicketPriority;
  title: string; detail: string; photos: string[]; visit: string; allowEnter: boolean;
  status: TicketStatus; assignee?: string; createdAt: string; updates: TicketUpdate[]; rating?: number;
}

export const CATEGORIES: { id: TicketCategory; hint: string; examples: string[] }[] = [
  { id: 'Air', hint: 'Air mati, bocor, keran, toilet', examples: ['Air tidak nyala', 'Keran bocor', 'Toilet mampet', 'Air panas tidak keluar'] },
  { id: 'AC', hint: 'Tidak dingin, bocor, berisik', examples: ['AC tidak dingin', 'AC menetes air', 'AC berisik', 'Remote AC rusak'] },
  { id: 'Listrik', hint: 'Lampu, stopkontak, token', examples: ['Lampu kamar mati', 'Stopkontak tidak berfungsi', 'Listrik sering turun'] },
  { id: 'Internet', hint: 'WiFi lambat atau putus', examples: ['WiFi tidak tersambung', 'Internet sangat lambat'] },
  { id: 'Perabot', hint: 'Kasur, lemari, pintu, kunci', examples: ['Kunci pintu macet', 'Engsel lemari lepas', 'Kasur rusak'] },
  { id: 'Kebersihan', hint: 'Area bersama, sampah, hama', examples: ['Sampah belum diangkut', 'Ada kecoa / semut'] },
  { id: 'Keamanan', hint: 'CCTV, akses, orang asing', examples: ['Kartu akses tidak terbaca', 'Pintu gerbang rusak'] },
  { id: 'Lainnya', hint: 'Hal lain', examples: [] },
];

export const SLA_HOURS: Record<TicketPriority, number> = { Darurat: 4, Tinggi: 24, Sedang: 48, Rendah: 72 };
export const STATUSES: TicketStatus[] = ['Baru', 'Diproses', 'Menunggu suku cadang', 'Selesai', 'Ditutup'];

const SEED: Ticket[] = [
  { id: 'TK-0142', propertyId: 'BGR', room: '205', tenant: 'Dimas Pratama', category: 'AC', priority: 'Tinggi', title: 'AC tidak dingin', detail: 'Sejak kemarin malam AC hanya keluar angin, tidak dingin walau sudah 18°C.', photos: [], visit: 'Hari ini 16.00–18.00', allowEnter: true, status: 'Diproses', assignee: 'Andi', createdAt: '08-12-2026 21.14',
    updates: [{ at: '08-12-2026 21.14', by: 'Dimas Pratama', text: 'Laporan dibuat.' }, { at: '09-12-2026 08.05', by: 'Budi', text: 'Ditugaskan ke Andi (teknisi). Kamar sementara Maintenance.' }] },
  { id: 'TK-0141', propertyId: 'CLD', room: '112', tenant: 'Sari Wulandari', category: 'Air', priority: 'Darurat', title: 'Air tidak nyala', detail: 'Air di kamar mandi tidak keluar sama sekali sejak pagi.', photos: [], visit: 'Secepatnya', allowEnter: true, status: 'Baru', createdAt: '09-12-2026 06.40',
    updates: [{ at: '09-12-2026 06.40', by: 'Sari Wulandari', text: 'Laporan dibuat.' }] },
  { id: 'TK-0138', propertyId: 'CLD', room: '107', tenant: 'Rizky Hidayat', category: 'Internet', priority: 'Sedang', title: 'WiFi sering putus', detail: 'Sinyal WiFi di lantai 1 putus-putus tiap malam.', photos: [], visit: 'Kapan saja', allowEnter: false, status: 'Menunggu suku cadang', assignee: 'Lia', createdAt: '06-12-2026 20.02',
    updates: [{ at: '06-12-2026 20.02', by: 'Rizky Hidayat', text: 'Laporan dibuat.' }, { at: '07-12-2026 10.30', by: 'Lia', text: 'Access point lantai 1 rusak, unit pengganti dipesan (estimasi 2 hari).' }] },
  { id: 'TK-0135', propertyId: 'BGR', room: '101', tenant: 'John', category: 'Listrik', priority: 'Rendah', title: 'Lampu kamar mandi mati', detail: 'Lampu kamar mandi berkedip lalu mati.', photos: [], visit: 'Sabtu pagi', allowEnter: true, status: 'Selesai', assignee: 'Andi', createdAt: '02-12-2026 19.20', rating: 5,
    updates: [{ at: '02-12-2026 19.20', by: 'John', text: 'Laporan dibuat.' }, { at: '03-12-2026 10.15', by: 'Andi', text: 'Lampu LED diganti. Selesai.' }] },
];

const KEY = 'antasena.tickets.v1';
export const nowStamp = () => {
  const d = new Date(); const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}.${p(d.getMinutes())}`;
};
const read = (): Ticket[] => { try { const v = localStorage.getItem(KEY); return v ? (JSON.parse(v) as Ticket[]) : SEED; } catch { return SEED; } };
const write = (l: Ticket[]) => { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* penyimpanan tidak tersedia */ } };

export function useTickets() {
  const [list, setList] = useState<Ticket[]>(SEED);
  useEffect(() => {
    setList(read());
    const onStorage = (e: { key: string | null }) => { if (e.key === KEY) setList(read()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const commit = (fn: (l: Ticket[]) => Ticket[]) => setList((l) => { const next = fn(l); write(next); return next; });

  const add = (t: Omit<Ticket, 'id' | 'status' | 'createdAt' | 'updates'>) => {
    const at = nowStamp();
    const id = `TK-${String(143 + Math.floor(Math.random() * 800)).padStart(4, '0')}`;
    commit((l) => [{ ...t, id, status: 'Baru', createdAt: at, updates: [{ at, by: t.tenant, text: 'Laporan dibuat. Notifikasi dikirim ke staff properti.' }] }, ...l]);
    return id;
  };
  const update = (id: string, patch: Partial<Ticket>, by: string, text: string) =>
    commit((l) => l.map((t) => (t.id === id ? { ...t, ...patch, updates: [...t.updates, { at: nowStamp(), by, text }] } : t)));
  const reset = () => commit(() => SEED);
  return { list, add, update, reset };
}

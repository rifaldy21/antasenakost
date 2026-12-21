'use client';
import { useSyncExternalStore } from 'react';
import { rooms as seedRooms, roomTypes as seedTypes, type Room, type RoomType } from './data';

/**
 * Penyimpanan sementara di browser untuk mockup: perubahan kamar & tipe kamar langsung terlihat
 * di halaman lain (denah, booking, pengaturan) sampai halaman dimuat ulang.
 * Di sistem nyata data ini berasal dari REST API.
 */
interface State { rooms: Room[]; types: RoomType[] }
let state: State = { rooms: seedRooms, types: seedTypes };
const subs = new Set<() => void>();
const set = (fn: (s: State) => State) => { state = fn(state); subs.forEach((f) => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export const useRoomStore = () => useSyncExternalStore(subscribe, () => state, () => state);

/** Id kamar unik lintas properti, dipakai di URL (mis. BGR-101). */
export const roomKey = (r: Pick<Room, 'propertyId' | 'no'>) => `${r.propertyId}-${r.no}`;

export function updateRoom(key: string, patch: Partial<Room>) {
  set((s) => {
    const type = patch.typeId ? s.types.find((t) => t.id === patch.typeId) : undefined;
    return { ...s, rooms: s.rooms.map((r) => (roomKey(r) === key ? { ...r, ...patch, ...(type ? { type: type.name } : {}) } : r)) };
  });
}

export function addRoomType(t: Omit<RoomType, 'id'>) {
  const id = `${t.propertyId}-${Date.now().toString(36).toUpperCase()}`;
  set((s) => ({ ...s, types: [...s.types, { ...t, id }] }));
  return id;
}

export function updateRoomType(id: string, patch: Partial<Omit<RoomType, 'id' | 'propertyId'>>) {
  set((s) => ({
    types: s.types.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    rooms: patch.name ? s.rooms.map((r) => (r.typeId === id ? { ...r, type: patch.name! } : r)) : s.rooms,
  }));
}

export function deleteRoomType(id: string) {
  set((s) => ({ ...s, types: s.types.filter((t) => t.id !== id) }));
}

/** Pindahkan kamar ke tipe ini. Harga kamar tidak berubah; luas ikut disamakan bila `applyArea`. */
export function assignRoomType(typeId: string, keys: string[], applyArea: boolean) {
  const type = state.types.find((t) => t.id === typeId);
  if (!type) return { moved: 0, resized: 0 };
  const pick = new Set(keys);
  let moved = 0, resized = 0;
  set((s) => ({
    ...s,
    rooms: s.rooms.map((r) => {
      if (r.propertyId !== type.propertyId) return r;
      const inType = r.typeId === typeId || pick.has(roomKey(r));
      if (!inType) return r;
      if (r.typeId !== typeId) moved++;
      const area = applyArea ? type.area : r.area;
      if (area !== r.area) resized++;
      return { ...r, typeId, type: type.name, area };
    }),
  }));
  return { moved, resized };
}

export function isTypeNameTaken(propertyId: string, name: string, exceptId?: string) {
  const n = name.trim().toLowerCase();
  return state.types.some((t) => t.propertyId === propertyId && t.id !== exceptId && t.name.toLowerCase() === n);
}

/** Kamar yang sedang/pernah dipakai (terisi, dipesan, atau punya penghuni) tidak boleh dihapus. */
export const roomInUse = (r: Room) => r.status === 'Occupied' || r.status === 'Reserved' || !!r.tenant;

/** Hapus kamar permanen. Ditolak semuanya bila ada yang sedang dipakai; mengembalikan nomor yang menghalangi. */
export function deleteRooms(keys: string[]): { deleted: string[]; blocked: string[] } {
  const pick = new Set(keys);
  const target = state.rooms.filter((r) => pick.has(roomKey(r)));
  const blocked = target.filter(roomInUse).map((r) => r.no);
  if (blocked.length) return { deleted: [], blocked };
  set((s) => ({ ...s, rooms: s.rooms.filter((r) => !pick.has(roomKey(r))) }));
  return { deleted: target.map((r) => r.no), blocked: [] };
}

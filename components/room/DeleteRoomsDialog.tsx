'use client';
import { useState } from 'react';
import type { Room } from '@/lib/data';
import { deleteRooms, roomKey } from '@/lib/room-store';
import Modal from '@/components/Modal';

/**
 * Konfirmasi hapus permanen kamar. Mockup: menghapus dari penyimpanan browser.
 * Seperti di sistem nyata, semuanya ditolak bila ada kamar yang sedang dipakai.
 */
export default function DeleteRoomsDialog({ open, rooms, onClose, onDeleted }: { open: boolean; rooms: Room[]; onClose: () => void; onDeleted: (numbers: string[]) => void }) {
  const [blocked, setBlocked] = useState<string[]>([]);
  const close = () => { setBlocked([]); onClose(); };
  const label = rooms.length === 1 ? `kamar ${rooms[0].no}` : `${rooms.length} kamar`;
  const run = () => {
    const r = deleteRooms(rooms.map(roomKey));
    if (r.blocked.length) return setBlocked(r.blocked);
    setBlocked([]);
    onDeleted(r.deleted);
  };
  return (
    <Modal open={open} onClose={close} title={`Hapus ${label}?`}
      footer={<><button type="button" className="btn" onClick={close}>Batal</button><button type="button" className="btn danger" disabled={!rooms.length || blocked.length > 0} onClick={run}>Hapus {label}</button></>}>
      <div className="stack">
        <p style={{ margin: 0 }}>Kamar berikut akan dihapus permanen beserta foto, riwayat status, dan riwayat harganya:</p>
        <ul className="row" style={{ listStyle: 'none', margin: 0, padding: 0, gap: 6 }}>
          {rooms.map((r) => <li key={roomKey(r)} className="chip" style={{ background: 'var(--row)', color: 'var(--ink-2)' }}>{r.no} · lt {r.floor}</li>)}
        </ul>
        <p className="small muted" style={{ margin: 0 }}>
          Hanya kamar yang belum pernah dipakai yang bisa dihapus. Kamar yang punya kontrak, tagihan meter, atau keluhan tetap disimpan untuk laporan; ubah statusnya menjadi Maintenance bila tidak ingin disewakan lagi.
        </p>
        {blocked.length > 0 && (
          <div className="alert red small" role="alert"><span>Tidak ada yang dihapus: kamar {blocked.join(', ')} sedang dipakai (terisi atau dipesan).</span></div>
        )}
      </div>
    </Modal>
  );
}

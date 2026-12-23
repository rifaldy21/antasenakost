'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import Modal from '@/components/Modal';

export interface DeletableRoom { id: string; number: string; floor: number }

/**
 * Konfirmasi hapus permanen kamar (POST /properties/:id/rooms/delete).
 * Backend menolak semuanya bila ada kamar yang sudah dipakai; alasannya ditampilkan per kamar.
 */
export default function DeleteRoomsDialog({ open, propertyId, rooms, onClose, onDeleted }: {
  open: boolean;
  propertyId: string;
  rooms: DeletableRoom[];
  onClose: () => void;
  onDeleted: (numbers: string[]) => void;
}) {
  const qc = useQueryClient();
  const del = useMutation({
    mutationFn: () => api<{ deleted: number; numbers: string[] }>(`/properties/${propertyId}/rooms/delete`, { method: 'POST', body: { roomIds: rooms.map((r) => r.id) } }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['rooms', propertyId] });
      void qc.invalidateQueries({ queryKey: ['property', propertyId] });
      void qc.invalidateQueries({ queryKey: ['properties'] });
      void qc.invalidateQueries({ queryKey: ['room-types', propertyId] });
      onDeleted(r.numbers);
    },
  });
  const details = del.error instanceof ApiError && Array.isArray(del.error.details) ? (del.error.details as string[]) : [];
  const close = () => { del.reset(); onClose(); };
  const label = rooms.length === 1 ? `kamar ${rooms[0].number}` : `${rooms.length} kamar`;

  return (
    <Modal open={open} onClose={close} title={`Hapus ${label}?`}
      footer={
        <>
          <button type="button" className="btn" onClick={close}>Batal</button>
          <button type="button" className="btn danger" disabled={!rooms.length || del.isPending || !!details.length} onClick={() => del.mutate()}>
            {del.isPending ? 'Menghapus…' : `Hapus ${label}`}
          </button>
        </>
      }>
      <div className="stack">
        <p style={{ margin: 0 }}>Kamar berikut akan dihapus permanen beserta foto, riwayat status, dan riwayat harganya:</p>
        <ul className="row" style={{ listStyle: 'none', margin: 0, padding: 0, gap: 6 }}>
          {rooms.map((r) => <li key={r.id} className="chip" style={{ background: 'var(--row)', color: 'var(--ink-2)' }}>{r.number} · lt {r.floor}</li>)}
        </ul>
        <p className="small muted" style={{ margin: 0 }}>
          Hanya kamar yang belum pernah dipakai yang bisa dihapus. Kamar yang punya kontrak, tagihan meter, atau keluhan tetap disimpan untuk laporan; ubah statusnya menjadi Perbaikan bila tidak ingin disewakan lagi.
        </p>
        {del.error ? (
          <div className="alert red small" role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span>{errorMessage(del.error)}</span>
            {details.length > 0 && <ul style={{ margin: 0, paddingLeft: 18 }}>{details.map((d) => <li key={d}>Kamar {d}</li>)}</ul>}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

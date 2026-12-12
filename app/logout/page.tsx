'use client';
import { useEffect } from 'react';
import { api } from '@/lib/api/client';
import { disablePush } from '@/lib/push';

/** Cabut sesi di server (cookie httpOnly hanya bisa dihapus oleh API), lalu kembali ke login. */
export default function Logout() {
  useEffect(() => {
    // Langganan push perangkat ini dilepas dulu (butuh sesi yang masih berlaku).
    void disablePush()
      .catch(() => undefined)
      .then(() => api('/auth/logout', { method: 'POST' }))
      .catch(() => undefined)
      .finally(() => window.location.replace('/login'));
  }, []);
  return <p className="muted" style={{ padding: 32, textAlign: 'center' }} role="status">Keluar…</p>;
}

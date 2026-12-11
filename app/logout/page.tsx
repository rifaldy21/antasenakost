'use client';
import { useEffect } from 'react';
import { api } from '@/lib/api/client';

/** Cabut sesi di server (cookie httpOnly hanya bisa dihapus oleh API), lalu kembali ke login. */
export default function Logout() {
  useEffect(() => {
    document.cookie = 'role=; path=/; max-age=0'; // sesi demo penghuni
    void api('/auth/logout', { method: 'POST' })
      .catch(() => undefined)
      .finally(() => window.location.replace('/login'));
  }, []);
  return <p className="muted" style={{ padding: 32, textAlign: 'center' }} role="status">Keluar…</p>;
}

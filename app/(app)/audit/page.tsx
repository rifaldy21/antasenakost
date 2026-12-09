'use client';
import { useState } from 'react';
import { auditLog } from '@/lib/data';
import { PageHead } from '@/components/ui';
import { useRole } from '@/components/RoleProvider';

export default function Audit() {
  const { def } = useRole();
  const [q, setQ] = useState('');
  const rows = auditLog.filter((r) => (r.propertyId === '—' || def.scope.includes(r.propertyId)) && (r.user + r.action + r.target).toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHead title="Audit log" sub="Jejak perubahan data penting: harga, pembayaran, status kamar, blacklist, dan hak akses. Tidak bisa diubah atau dihapus.">
        <button className="btn" onClick={() => window.print()}>Cetak</button>
      </PageHead>
      <section className="card stack">
        <label className="field" style={{ maxWidth: 360 }}>Cari pengguna, aksi, atau data<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="mis. Budi, harga, INV-" /></label>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Data</th><th>Properti</th></tr></thead>
            <tbody>
              {rows.map((r) => <tr key={r.at + r.action}><td className="small">{r.at}</td><td style={{ fontWeight: 600 }}>{r.user}</td><td>{r.action}</td><td>{r.target}</td><td>{r.propertyId}</td></tr>)}
              {rows.length === 0 && <tr><td colSpan={5} className="muted">Tidak ada catatan yang cocok.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

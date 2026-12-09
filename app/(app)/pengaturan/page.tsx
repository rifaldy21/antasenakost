'use client';
import { useState } from 'react';
import { users } from '@/lib/data';
import { PageHead } from '@/components/ui';

const modules = ['Properti', 'Kamar & harga', 'Tenant', 'Booking & kontrak', 'Check-in / out', 'Tagihan', 'Diskon & hapus denda', 'Laporan'];
const actions = ['Lihat', 'Buat', 'Ubah', 'Hapus', 'Approve'];
const defaults: Record<string, boolean[]> = {
  Properti: [true, false, false, false, false], 'Kamar & harga': [true, false, true, false, false], Tenant: [true, true, true, false, false], 'Booking & kontrak': [true, true, true, false, false],
  'Check-in / out': [true, true, true, false, false], Tagihan: [true, true, false, false, false], 'Diskon & hapus denda': [true, false, false, false, false], Laporan: [true, false, false, false, false],
};

export default function Pengaturan() {
  const [perm, setPerm] = useState(defaults);
  const [saved, setSaved] = useState(false);
  return (
    <>
      <PageHead title="Pengguna & Akses" sub="Hanya Super Admin · setiap perubahan tercatat di audit log">
        <button className="btn primary">+ Tambah pengguna</button>
      </PageHead>
      <section className="grid g2" style={{ alignItems: 'start' }}>
        <div className="card stack">
          <h2>Pengguna</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Nama</th><th>Peran</th><th>Properti</th><th>Status</th></tr></thead>
            <tbody>{users.map((u) => <tr key={u.name}><td style={{ fontWeight: 600 }}>{u.name}</td><td>{u.role}</td><td>{u.property}</td><td>{u.active ? 'Aktif' : 'Nonaktif'}</td></tr>)}</tbody>
          </table></div>
        </div>
        <div className="card stack">
          <h2>Hak akses peran: Staff</h2>
          <div className="table-wrap"><table>
            <thead><tr><th>Modul</th>{actions.map((a) => <th key={a}>{a}</th>)}</tr></thead>
            <tbody>
              {modules.map((m) => (
                <tr key={m}><td>{m}</td>{actions.map((a, i) => (
                  <td key={a}><input type="checkbox" aria-label={`${m}: ${a}`} checked={perm[m][i]} style={{ width: 18, height: 18, accentColor: 'var(--wood)' }}
                    onChange={() => { setSaved(false); setPerm({ ...perm, [m]: perm[m].map((v, j) => (j === i ? !v : v)) }); }} /></td>
                ))}</tr>
              ))}
            </tbody>
          </table></div>
          <div className="row"><button className="btn primary" onClick={() => setSaved(true)}>Simpan hak akses</button>{saved && <span className="small" style={{ color: 'var(--green)' }}>Tersimpan</span>}</div>
        </div>
      </section>
    </>
  );
}

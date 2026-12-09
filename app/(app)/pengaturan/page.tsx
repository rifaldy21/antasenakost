'use client';
import { useState } from 'react';
import { properties } from '@/lib/data';
import { ACCOUNTS, ROLES, STAFF_PERM_LABELS, type Perm } from '@/lib/roles';
import { PageHead } from '@/components/ui';

const modules = ['Properti', 'Kamar & harga', 'Tenant', 'Booking & kontrak', 'Check-in / out', 'Tagihan', 'Diskon & hapus denda', 'Laporan'];
const actions = ['Lihat', 'Buat', 'Ubah', 'Hapus', 'Approve'];
const defaults: Record<string, boolean[]> = {
  Properti: [true, false, false, false, false], 'Kamar & harga': [true, false, true, false, false], Tenant: [true, true, true, false, false], 'Booking & kontrak': [true, true, true, false, false],
  'Check-in / out': [true, true, true, false, false], Tagihan: [true, true, false, false, false], 'Diskon & hapus denda': [true, false, false, false, false], Laporan: [true, false, false, false, false],
};

type Matrix = Record<string, Record<string, Perm[]>>;
const initial: Matrix = Object.fromEntries(ACCOUNTS.filter((a) => a.role === 'staff').map((a) => [a.uid, Object.fromEntries((a.assign ?? []).map((x) => [x.propertyId, [...x.perms]]))]));

export default function Pengaturan() {
  const [matrix, setMatrix] = useState<Matrix>(initial);
  const [msg, setMsg] = useState('');
  const toggleAssign = (uid: string, pid: string) => { setMsg(''); setMatrix((m) => { const u = { ...m[uid] }; if (u[pid]) delete u[pid]; else u[pid] = ['room.status', 'checkin', 'ticket.handle']; return { ...m, [uid]: u }; }); };
  const togglePerm = (uid: string, pid: string, perm: Perm) => { setMsg(''); setMatrix((m) => { const cur = m[uid][pid] ?? []; return { ...m, [uid]: { ...m[uid], [pid]: cur.includes(perm) ? cur.filter((x) => x !== perm) : [...cur, perm] } }; }); };
  const staff = ACCOUNTS.filter((a) => a.role === 'staff');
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
            <tbody>{ACCOUNTS.filter((a) => a.role !== 'tenant').map((a) => <tr key={a.uid}><td style={{ fontWeight: 600 }}>{a.user}</td><td>{ROLES[a.role].label}</td><td>{a.role === 'staff' ? Object.keys(matrix[a.uid] ?? {}).map((pid) => pid === 'BGR' ? 'Bogor' : 'Ciledug').join(', ') || '—' : 'Semua'}</td><td>Aktif</td></tr>)}</tbody>
          </table></div>
        </div>
        <div className="card stack">
          <h2>Batas maksimal peran Staff</h2>
          <p className="small muted" style={{ margin: 0 }}>Izin tertinggi yang boleh diberikan ke staff. Izin per properti diatur di tabel penugasan.</p>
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
      <section className="card stack">
        <div className="row between">
          <div><h2>Penugasan staff per properti</h2><p className="small muted" style={{ margin: 0 }}>Staff hanya melihat dan mengubah data di properti yang dicentang. Izin bisa berbeda di tiap properti.</p></div>
          <button className="btn primary" onClick={() => setMsg('Penugasan disimpan dan tercatat di audit log. Berlaku saat staff login berikutnya.')}>Simpan penugasan</button>
        </div>
        {msg && <div className="alert ok small" role="status">{msg}</div>}
        <div className="table-wrap">
          <table>
            <thead><tr><th>Staff</th><th>Properti</th><th>Ditugaskan</th>{STAFF_PERM_LABELS.map((x) => <th key={x.perm} className="small" style={{ whiteSpace: 'normal', minWidth: 76 }}>{x.label}</th>)}</tr></thead>
            <tbody>
              {staff.flatMap((a) => properties.map((p, i) => {
                const perms = matrix[a.uid]?.[p.id];
                return (
                  <tr key={a.uid + p.id} style={i === 0 ? { borderTop: '2px solid var(--line-2)' } : undefined}>
                    <td style={{ fontWeight: 600 }}>{i === 0 ? a.user : ''}</td>
                    <td>{p.name.replace('Kost Living ', '')}</td>
                    <td><input type="checkbox" aria-label={`${a.user} ditugaskan di ${p.name}`} checked={!!perms} onChange={() => toggleAssign(a.uid, p.id)} style={{ width: 18, height: 18, accentColor: 'var(--wood)' }} /></td>
                    {STAFF_PERM_LABELS.map((x) => (
                      <td key={x.perm}><input type="checkbox" aria-label={`${a.user} · ${p.name} · ${x.label}`} disabled={!perms} checked={!!perms?.includes(x.perm)} onChange={() => togglePerm(a.uid, p.id, x.perm)} style={{ width: 18, height: 18, accentColor: 'var(--wood)' }} /></td>
                    ))}
                  </tr>
                );
              }))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

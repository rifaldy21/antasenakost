'use client';
import { useState } from 'react';
import { propName, tenants, type TenantStatus } from '@/lib/data';
import { Badge, PageHead } from '@/components/ui';
import { useRole } from '@/components/RoleProvider';

const filters: ('Semua' | TenantStatus)[] = ['Semua', 'Active', 'Reserved', 'Checked_out', 'Blacklisted'];

export default function Tenant() {
  const { def, can } = useRole();
  const mine = tenants.filter((t) => def.scope.includes(t.propertyId) || (t.propertyId === '—' && def.scope.length > 1));
  const [msg, setMsg] = useState('');
  const [q, setQ] = useState('');
  const [f, setF] = useState<(typeof filters)[number]>('Semua');
  const [sel, setSel] = useState('T001');
  const [nik, setNik] = useState('');
  const list = mine.filter((t) => (f === 'Semua' || t.status === f) && (t.name + t.nik + t.phone).toLowerCase().includes(q.toLowerCase()));
  const t = mine.find((x) => x.id === sel) ?? mine[0];
  const hit = nik.length >= 4 ? tenants.find((x) => x.nik.endsWith(nik.slice(-4))) : undefined;

  return (
    <>
      <PageHead title="Tenant" sub={`${mine.filter((x) => x.status === 'Active').length} aktif · ${mine.filter((x) => x.status === 'Reserved').length} reserved${def.scope.length === 1 ? ' · Kost Living Bogor' : ''} (data contoh)`}>
        {can('tenant.create') ? <a className="btn primary" href="#daftar">+ Daftarkan tenant</a> : <span className="readonly">Mode lihat · {def.label}</span>}
      </PageHead>
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card span2 stack">
          <div className="row">
            <label className="field" style={{ flex: '1 1 220px' }}>Cari<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nama, NIK, atau no. HP" /></label>
            <label className="field">Status<select value={f} onChange={(e) => setF(e.target.value as typeof f)}>{filters.map((x) => <option key={x}>{x}</option>)}</select></label>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Nama</th><th>Kamar</th><th>Properti</th><th>Kontrak s/d</th><th>Status</th><th>Tagihan</th></tr></thead>
              <tbody>
                {list.map((x) => (
                  <tr key={x.id} className={'click' + (x.id === sel ? ' sel' : '')} onClick={() => setSel(x.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setSel(x.id)}>
                    <td style={{ fontWeight: 600 }}>{x.name}</td><td>{x.room}</td><td>{propName(x.propertyId)}</td><td>{x.contractEnd}</td><td><Badge s={x.status} /></td><td className="small">{x.bill}</td>
                  </tr>
                ))}
                {list.length === 0 && <tr><td colSpan={6} className="muted">Tidak ada tenant yang cocok.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <aside className="card stack" aria-label="Detail tenant">
          <div className="row"><div className="avatar" style={{ width: 52, height: 52, fontSize: 18 }} aria-hidden="true">{t.name[0]}</div><div><h2 style={{ fontSize: 18 }}>{t.name}</h2><div className="small muted">Kamar {t.room} · {propName(t.propertyId)}</div></div></div>
          <dl className="dl">
            <dt>NIK</dt><dd>{t.nik}</dd>
            <dt>No. HP</dt><dd>{t.phone}</dd>
            <dt>Kontak darurat</dt><dd>{t.emergency}</dd>
            <dt>Status</dt><dd><Badge s={t.status} /></dd>
            <dt>Tagihan</dt><dd>{t.bill}</dd>
          </dl>
          <div className="row">
            {can('tenant.create', t.propertyId) && <button className="btn sm">Edit data</button>}
            <button className="btn sm">Riwayat</button>
            {can('tenant.blacklist') && t.status !== 'Blacklisted' && <button className="btn sm danger" onClick={() => setMsg(`${t.name} dimasukkan ke blacklist. Tercatat di audit log.`)}>Blacklist</button>}
            {can('tenant.blacklist.request', t.propertyId) && t.status !== 'Blacklisted' && <button className="btn sm danger" onClick={() => setMsg(`Pengajuan blacklist ${t.name} dikirim ke Owner.`)}>Ajukan blacklist</button>}
          </div>
          {msg && <div className="alert ok small" role="status">{msg}</div>}
        </aside>
      </section>
      {can('tenant.create') && <section id="daftar" className="card stack">
        <h2>Pendaftaran tenant baru</h2>
        <div className="grid g3">
          <label className="field">Nama lengkap<input placeholder="Sesuai KTP" /></label>
          <label className="field">NIK<input inputMode="numeric" maxLength={16} value={nik} onChange={(e) => setNik(e.target.value.replace(/\D/g, ''))} placeholder="16 digit" /></label>
          <label className="field">No. HP<input inputMode="tel" placeholder="08xx" /></label>
          <label className="field">Kontak darurat<input placeholder="Nama · no. HP" /></label>
          <label className="field">Foto KTP<input type="file" accept="image/*" capture="environment" /></label>
          <label className="field">Foto diri<input type="file" accept="image/*" capture="user" /></label>
        </div>
        {hit?.status === 'Blacklisted' && (
          <div className="alert red" role="alert"><b style={{ color: '#991b1b' }}>NIK ini masuk blacklist.</b> Booking hanya bisa dilanjutkan dengan persetujuan Owner.</div>
        )}
        {hit && hit.status !== 'Blacklisted' && <div className="alert ok" role="status">NIK sudah terdaftar atas nama {hit.name}. Gunakan data yang ada.</div>}
        <p className="small muted" style={{ margin: 0 }}>Coba ketik NIK berakhiran 4471 untuk melihat peringatan blacklist. Di HP, kolom foto langsung membuka kamera.</p>
        <div><button className="btn primary">Simpan tenant</button></div>
      </section>}
    </>
  );
}

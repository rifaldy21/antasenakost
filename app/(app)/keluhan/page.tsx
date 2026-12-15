'use client';
import { useState } from 'react';
import { properties } from '@/lib/data';
import { ACCOUNTS } from '@/lib/roles';
import { SLA_HOURS, STATUSES, useTickets, type TicketStatus } from '@/lib/tickets';
import { PageHead } from '@/components/ui';
import { useRole } from '@/components/RoleProvider';
import { PriorityTag, TicketBadge, TicketTimeline } from '@/components/TicketParts';

const TABS: ('Aktif' | TicketStatus | 'Semua')[] = ['Aktif', 'Baru', 'Diproses', 'Menunggu suku cadang', 'Selesai', 'Semua'];
const ORDER = { Darurat: 0, Tinggi: 1, Sedang: 2, Rendah: 3 };

export default function Keluhan() {
  const { def, can } = useRole();
  const { list, update, reset } = useTickets();
  const myProps = properties.filter((p) => def.scope.includes(p.id));
  const [pid, setPid] = useState('all');
  const [tab, setTab] = useState<(typeof TABS)[number]>('Aktif');
  const [sel, setSel] = useState<string | null>(null);
  const [note, setNote] = useState('');

  const scoped = list.filter((t) => def.scope.includes(t.propertyId) && (pid === 'all' || t.propertyId === pid));
  const shown = scoped
    .filter((t) => tab === 'Semua' || (tab === 'Aktif' ? !['Selesai', 'Ditutup'].includes(t.status) : t.status === tab))
    .sort((a, b) => ORDER[a.priority] - ORDER[b.priority]);
  const t = shown.find((x) => x.id === sel) ?? shown[0];
  const handle = !!t && can('ticket.handle', t.propertyId);
  const technicians = t ? ACCOUNTS.filter((a) => a.role === 'staff' && a.assign?.some((x) => x.propertyId === t.propertyId && x.perms.includes('ticket.handle'))) : [];
  const count = (s: (typeof TABS)[number]) => scoped.filter((x) => s === 'Semua' || (s === 'Aktif' ? !['Selesai', 'Ditutup'].includes(x.status) : x.status === s)).length;

  const setStatus = (s: TicketStatus) => { if (!t) return; update(t.id, { status: s }, def.user, note.trim() ? `Status → ${s}. ${note.trim()}` : `Status → ${s}.`); setNote(''); };
  const assign = (name: string) => { if (!t || !name) return; update(t.id, { assignee: name, status: t.status === 'Baru' ? 'Diproses' : t.status }, def.user, `Ditugaskan ke ${name}.`); };
  const addNote = () => { if (!t || !note.trim()) return; update(t.id, {}, def.user, note.trim()); setNote(''); };

  return (
    <>
      <PageHead title="Keluhan penghuni" sub={handle || can('ticket.handle') ? 'Laporan kerusakan dari tenant di properti Anda. Balasan Anda terlihat oleh tenant.' : 'Pantau laporan kerusakan dan kecepatan penanganan staff.'}>
        {myProps.length > 1 && (
          <label className="field" style={{ minWidth: 200 }}>Properti
            <select value={pid} onChange={(e) => { setPid(e.target.value); setSel(null); }}>
              <option value="all">Semua properti</option>
              {myProps.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        {def.id === 'superadmin' && <button className="btn sm" onClick={reset}>Reset data demo</button>}
      </PageHead>

      <section className="grid g4 kpi-grid" aria-label="Ringkasan keluhan">
        <div className="card"><div className="kpi-label">Baru</div><div className="kpi-value" style={{ color: 'var(--red)' }}>{count('Baru')}</div><div className="small muted">belum ditangani</div></div>
        <div className="card"><div className="kpi-label">Sedang dikerjakan</div><div className="kpi-value">{count('Diproses') + count('Menunggu suku cadang')}</div><div className="small muted">termasuk tunggu suku cadang</div></div>
        <div className="card"><div className="kpi-label">Darurat aktif</div><div className="kpi-value">{scoped.filter((x) => x.priority === 'Darurat' && !['Selesai', 'Ditutup'].includes(x.status)).length}</div><div className="small muted">target respons {SLA_HOURS.Darurat} jam</div></div>
        <div className="card"><div className="kpi-label">Kepuasan</div><div className="kpi-value">{(() => { const r = scoped.filter((x) => x.rating); return r.length ? (r.reduce((s, x) => s + (x.rating ?? 0), 0) / r.length).toFixed(1) + ' ★' : '—'; })()}</div><div className="small muted">dari laporan yang ditutup</div></div>
      </section>

      <div className="tabs" role="tablist" aria-label="Status">
        {TABS.map((s) => <button key={s} role="tab" aria-selected={tab === s} className={'tab' + (tab === s ? ' on' : '')} onClick={() => { setTab(s); setSel(null); }}>{s} {count(s)}</button>)}
      </div>

      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card span2 table-wrap">
          <table>
            <thead><tr><th>Laporan</th><th>Kamar</th><th>Urgensi</th><th>Petugas</th><th>Status</th></tr></thead>
            <tbody>
              {shown.map((x) => (
                <tr key={x.id} className={'click' + (t?.id === x.id ? ' sel' : '')} onClick={() => setSel(x.id)}>
                  <td><b>{x.title}</b><div className="small muted">{x.id} · {x.category} · {x.createdAt}</div></td>
                  <td>{x.room} · {x.propertyId === 'BGR' ? 'Bogor' : 'Ciledug'}<div className="small muted">{x.tenant}</div></td>
                  <td><PriorityTag p={x.priority} /></td>
                  <td>{x.assignee ?? <span className="muted">—</span>}</td>
                  <td><TicketBadge s={x.status} /></td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={5} className="muted">Tidak ada laporan di tab ini.</td></tr>}
            </tbody>
          </table>
        </div>

        {t && (
          <aside className="card stack" aria-label="Detail laporan">
            <div className="row between"><h2>{t.title}</h2><TicketBadge s={t.status} /></div>
            <div className="small muted">{t.id} · Kamar {t.room} {t.propertyId === 'BGR' ? 'Bogor' : 'Ciledug'} · {t.tenant}</div>
            <p style={{ margin: 0, lineHeight: 1.6 }}>{t.detail}</p>
            <dl className="dl">
              <dt>Urgensi</dt><dd><PriorityTag p={t.priority} /> · respons ≤ {SLA_HOURS[t.priority]} jam</dd>
              <dt>Kunjungan</dt><dd>{t.visit}</dd>
              <dt>Masuk kamar</dt><dd>{t.allowEnter ? 'Boleh tanpa penghuni' : 'Harus ada penghuni'}</dd>
              {t.photos.length > 0 && <><dt>Lampiran</dt><dd>{t.photos.join(', ')}</dd></>}
            </dl>
            {handle ? (
              <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
                <label className="field">Tugaskan ke
                  <select value={t.assignee ?? ''} onChange={(e) => assign(e.target.value)}>
                    <option value="">Pilih petugas…</option>
                    {technicians.map((a) => <option key={a.uid} value={a.user}>{a.user}</option>)}
                  </select>
                </label>
                <label className="field">Catatan untuk tenant<textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="mis. Teknisi datang pukul 16.00" /></label>
                <div className="row" style={{ gap: 6 }}>
                  <button className="btn sm" onClick={addNote} disabled={!note.trim()}>Kirim catatan</button>
                  {STATUSES.filter((s) => s !== t.status && s !== 'Ditutup' && s !== 'Baru').map((s) => (
                    <button key={s} className={'btn sm' + (s === 'Selesai' ? ' primary' : '')} onClick={() => setStatus(s)}>{s === 'Selesai' ? 'Tandai selesai' : s}</button>
                  ))}
                </div>
              </div>
            ) : <span className="readonly" style={{ alignSelf: 'flex-start' }}>Mode lihat · {def.label}</span>}
            <h2 style={{ marginTop: 4 }}>Riwayat</h2>
            <TicketTimeline t={t} />
          </aside>
        )}
      </section>
    </>
  );
}

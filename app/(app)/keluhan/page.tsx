'use client';
import { Suspense, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { errorMessage } from '@/lib/api/client';
import { useProperties } from '@/lib/api/property';
import {
  PRIORITY_LABEL,
  STATUS_LABEL,
  ticketAttachmentUrl,
  useTicket,
  useTicketMaintenance,
  useTicketNote,
  useTickets,
  useTicketSummary,
  useUpdateTicket,
  type TicketDetail,
  type TicketPriority,
  type TicketTab,
} from '@/lib/api/ticket';
import { dateTimeWib } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { EmptyState, ErrorState, Loading } from '@/components/states';
import PropertyFilter from '@/components/PropertyFilter';
import { useRole } from '@/components/RoleProvider';
import { inScope } from '@/lib/roles';
import { PriorityTag, SlaTag, TicketBadge, TicketTimeline } from '@/components/TicketParts';
import TicketKpi from '@/components/TicketKpi';

const TABS: { id: TicketTab; label: string }[] = [
  { id: 'ACTIVE', label: 'Aktif' },
  { id: 'NEW', label: 'Baru' },
  { id: 'IN_PROGRESS', label: 'Diproses' },
  { id: 'WAITING_PARTS', label: 'Menunggu suku cadang' },
  { id: 'RESOLVED', label: 'Selesai' },
  { id: 'CLOSED', label: 'Ditutup' },
  { id: 'ALL', label: 'Semua' },
];
const ACTIVE = ['NEW', 'IN_PROGRESS', 'WAITING_PARTS'];
const short = (name: string) => name.replace('Kost Living ', '');
const selectStyle = { padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line-2)' } as const;

function Attachments({ t }: { t: TicketDetail }) {
  const [error, setError] = useState('');
  const open = async (fileId: string) => {
    setError('');
    // Jendela dibuka dulu (sinkron dengan klik) agar tidak diblokir peramban, lalu diarahkan ke URL bertanda tangan.
    const win = window.open('', '_blank');
    try {
      const { url } = await ticketAttachmentUrl(t.id, fileId);
      if (win) win.location.href = url;
      else window.location.href = url;
    } catch (e) {
      win?.close();
      setError(errorMessage(e));
    }
  };
  return (
    <span className="stack" style={{ gap: 2 }}>
      {t.attachments.map((f, i) => (
        <button key={f.id} type="button" className="link small" onClick={() => void open(f.id)} style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', color: 'var(--wood)', cursor: 'pointer', textDecoration: 'underline' }}>
          {f.contentType.startsWith('video/') ? 'Video' : 'Foto'} {i + 1} · {(f.size / 1024 / 1024).toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB
        </button>
      ))}
      {error && <span className="small" role="alert" style={{ color: 'var(--red)' }}>{error}</span>}
    </span>
  );
}

/** S8-02/S8-04: detail, penugasan (BR-20), catatan, status, urgensi, jadikan Maintenance. */
function TicketPanel({ id }: { id: string }) {
  const { def } = useRole();
  const q = useTicket(id);
  const update = useUpdateTicket(id);
  const note = useTicketNote(id);
  const maint = useTicketMaintenance(id);
  const [text, setText] = useState('');
  const [maintNote, setMaintNote] = useState('');
  const [askMaint, setAskMaint] = useState(false);

  useEffect(() => {
    setText('');
    setMaintNote('');
    setAskMaint(false);
    update.reset();
    note.reset();
    maint.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (q.isPending) return <aside className="card"><Loading rows={5} /></aside>;
  if (q.error) return <aside className="card"><ErrorState error={q.error} onRetry={() => void q.refetch()} /></aside>;
  const t = q.data;
  const active = ACTIVE.includes(t.status);
  const busy = update.isPending || note.isPending || maint.isPending;
  const error = update.error ?? note.error ?? maint.error;
  const withNote = text.trim() ? { note: text.trim() } : {};
  const done = () => setText('');

  return (
    <aside className="card stack" aria-label="Detail laporan">
      <div className="row between"><h2 style={{ margin: 0 }}>{t.title}</h2><TicketBadge s={t.status} /></div>
      <div className="small muted">{t.number} · Kamar {t.room.number} {short(t.property.name)} · {t.tenant.fullName} · {dateTimeWib(t.createdAt)}</div>
      {t.slaBreached && active && (
        <div className="alert red small" role="status">
          Batas respons {t.slaHours} jam terlewat ({dateTimeWib(t.slaDueAt)}).{t.slaEscalatedAt ? ' Eskalasi sudah dikirim ke PIC dan Owner.' : ''}
        </div>
      )}
      <p style={{ margin: 0, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{t.detail}</p>
      <dl className="dl">
        <dt>Kategori</dt><dd>{t.categoryLabel}</dd>
        <dt>Urgensi</dt><dd><PriorityTag p={t.priority} /> · respons ≤ {t.slaHours} jam <SlaTag due={t.slaDueAt} breached={t.slaBreached} active={active} /></dd>
        <dt>Kunjungan</dt><dd>{t.visitWindow}</dd>
        <dt>Masuk kamar</dt><dd>{t.allowEnter ? 'Boleh tanpa penghuni' : 'Harus ada penghuni'}</dd>
        <dt>Kamar</dt><dd>{t.room.statusLabel}</dd>
        {t.attachments.length > 0 && <><dt>Lampiran</dt><dd><Attachments t={t} /></dd></>}
        {t.rating && <><dt>Nilai</dt><dd>{'★'.repeat(t.rating)}{'☆'.repeat(5 - t.rating)}</dd></>}
      </dl>

      {t.canHandle && t.status !== 'CLOSED' ? (
        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <div className="grid g2">
            {t.canAssign ? (
              <label className="field">Petugas
                <select value={t.assignee?.id ?? ''} disabled={busy} onChange={(e) => update.mutate({ assigneeId: e.target.value || null, ...withNote }, { onSuccess: done })} style={selectStyle}>
                  <option value="">{t.assignee ? 'Lepas penugasan' : 'Pilih petugas…'}</option>
                  {t.assignees.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </label>
            ) : (
              <div className="field">Petugas<b style={{ padding: '8px 0' }}>{t.assignee?.name ?? '—'}</b></div>
            )}
            <label className="field">Urgensi
              <select value={t.priority} disabled={busy} onChange={(e) => update.mutate({ priority: e.target.value as TicketPriority, ...withNote }, { onSuccess: done })} style={selectStyle}>
                {(Object.keys(PRIORITY_LABEL) as TicketPriority[]).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
              </select>
            </label>
          </div>
          {t.canAssign && t.assignees.length === 0 && <span className="small muted">Belum ada pengguna dengan izin &quot;Tangani keluhan&quot; di properti ini. Atur di Pengguna &amp; Akses.</span>}
          <label className="field">Catatan untuk penghuni<textarea rows={2} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder="mis. Teknisi datang pukul 16.00" /></label>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button className="btn sm" disabled={!text.trim() || busy} onClick={() => note.mutate(text.trim(), { onSuccess: done })}>Kirim catatan</button>
            {t.statusTargets.map((s) => (
              <button key={s} className={'btn sm' + (s === 'RESOLVED' ? ' primary' : '')} disabled={busy} onClick={() => update.mutate({ status: s, ...withNote }, { onSuccess: done })}>
                {s === 'RESOLVED' ? 'Tandai selesai' : t.status === 'RESOLVED' ? 'Buka kembali' : STATUS_LABEL[s]}
              </button>
            ))}
          </div>
          <span className="small muted">Catatan dan perubahan status terlihat oleh penghuni. Status Selesai menunggu konfirmasi (nilai) dari penghuni.</span>
          {t.canMaintenance && (
            askMaint ? (
              <div className="stack" style={{ gap: 6, background: 'var(--sand)', padding: 10, borderRadius: 8 }}>
                <b className="small">Jadikan kamar {t.room.number} Maintenance?</b>
                <span className="small muted">Alasan otomatis: &quot;Tiket {t.number}: {t.title}&quot;. Kembalikan status kamar dari halaman Kamar setelah perbaikan.</span>
                <input value={maintNote} maxLength={200} onChange={(e) => setMaintNote(e.target.value)} placeholder="Keterangan tambahan (opsional)" aria-label="Keterangan Maintenance" />
                <div className="row" style={{ gap: 6 }}>
                  <button className="btn sm primary" disabled={busy} onClick={() => maint.mutate(maintNote.trim() || undefined, { onSuccess: () => setAskMaint(false) })}>{maint.isPending ? 'Menyimpan…' : 'Ya, jadikan Maintenance'}</button>
                  <button className="btn sm" onClick={() => setAskMaint(false)}>Batal</button>
                </div>
              </div>
            ) : (
              <div><button className="btn sm" onClick={() => setAskMaint(true)}>Jadikan kamar Maintenance</button></div>
            )
          )}
          {error && <div className="alert red small" role="alert">{errorMessage(error)}</div>}
        </div>
      ) : (
        <span className="readonly" style={{ alignSelf: 'flex-start' }}>Mode lihat · {def.label}</span>
      )}
      <h2 style={{ marginTop: 4 }}>Riwayat</h2>
      <TicketTimeline updates={t.updates} />
    </aside>
  );
}

function Keluhan() {
  const { def, can } = useRole();
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const props = useProperties();
  const code = params.get('p') ?? 'all';
  const sel = code !== 'all' && inScope(def, code) ? code : 'all';
  const propertyId = sel === 'all' ? undefined : props.data?.find((p) => p.code === sel)?.id;
  const ready = sel === 'all' || !!propertyId;
  const options = (props.data ?? []).filter((p) => inScope(def, p.code)).map((p) => ({ id: p.code, name: p.name }));
  const [tab, setTab] = useState<TicketTab>('ACTIVE');
  const [view, setView] = useState<'list' | 'kpi'>('list');
  const [mine, setMine] = useState(false);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const h = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(h);
  }, [search]);

  const summary = useTicketSummary(propertyId, ready);
  const list = useTickets({ property: propertyId, status: tab, mine, q: debounced || undefined }, ready);
  const items = list.data?.items ?? [];
  const selected = params.get('t') ?? undefined;
  const current = selected ?? items[0]?.id;
  const select = (id: string) => {
    const next = new URLSearchParams(params.toString());
    next.set('t', id);
    router.replace(`${path}?${next.toString()}`, { scroll: false });
  };
  const handler = can('ticket.handle');
  // Teknisi = menangani keluhan tanpa izin menugaskan: hanya melihat keluhan yang ditugaskan kepadanya.
  const technician = handler && !can('ticket.assign');
  const showKpi = handler || def.id === 'superadmin' || def.id === 'owner';
  const s = summary.data;
  const count = (k: TicketTab) => s?.counts[k] ?? 0;

  return (
    <>
      <PageHead title={technician ? 'Tugas keluhan saya' : 'Keluhan penghuni'} sub={technician ? 'Keluhan penghuni yang ditugaskan kepada Anda. Balasan Anda terlihat oleh penghuni.' : handler ? 'Laporan kerusakan dari penghuni di properti Anda. Balasan Anda terlihat oleh penghuni.' : 'Pantau laporan kerusakan dan kecepatan penanganan staff.'}>
        {options.length > 0 && <PropertyFilter options={options} value={sel} />}
      </PageHead>

      {showKpi && (
        <div className="tabs" role="tablist" aria-label="Tampilan" style={{ margin: 0 }}>
          <button role="tab" aria-selected={view === 'list'} className={'tab' + (view === 'list' ? ' on' : '')} onClick={() => setView('list')}>{technician ? 'Daftar tugas' : 'Daftar laporan'}</button>
          <button role="tab" aria-selected={view === 'kpi'} className={'tab' + (view === 'kpi' ? ' on' : '')} onClick={() => setView('kpi')}>{technician ? 'Kinerja saya' : 'Kinerja petugas'}</button>
        </div>
      )}
      {view === 'kpi' ? <TicketKpi propertyId={propertyId} enabled={ready} /> : <>

      <section className="grid g4 kpi-grid" aria-label="Ringkasan keluhan">
        <div className="card"><div className="kpi-label">Baru</div><div className="kpi-value" style={{ color: 'var(--red)' }}>{s ? count('NEW') : '…'}</div><div className="small muted">belum ditangani</div></div>
        <div className="card"><div className="kpi-label">Sedang dikerjakan</div><div className="kpi-value">{s ? count('IN_PROGRESS') + count('WAITING_PARTS') : '…'}</div><div className="small muted">termasuk tunggu suku cadang</div></div>
        <div className="card"><div className="kpi-label">Darurat · SLA terlewat</div><div className="kpi-value" style={{ color: s && s.slaBreached > 0 ? 'var(--red)' : undefined }}>{s ? `${s.emergencyActive} · ${s.slaBreached}` : '…'}</div><div className="small muted">target darurat {s?.slaHours.EMERGENCY ?? 4} jam</div></div>
        <div className="card"><div className="kpi-label">Kepuasan</div><div className="kpi-value">{s?.rating.average != null ? `${s.rating.average.toLocaleString('id-ID')} ★` : '—'}</div><div className="small muted">{s ? `dari ${s.rating.count} laporan bernilai` : ''}</div></div>
      </section>
      {summary.error && <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />}

      <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="tabs" role="tablist" aria-label="Status" style={{ margin: 0 }}>
          {TABS.map((x) => <button key={x.id} role="tab" aria-selected={tab === x.id} className={'tab' + (tab === x.id ? ' on' : '')} onClick={() => setTab(x.id)}>{x.label} {s ? count(x.id) : ''}</button>)}
        </div>
        <div className="row" style={{ gap: 8 }}>
          {handler && !technician && <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />Tugas saya</label>}
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nomor, judul, kamar, penghuni" aria-label="Cari laporan" style={{ ...selectStyle, minWidth: 220 }} />
        </div>
      </div>

      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card span2 table-wrap">
          {list.isPending ? <Loading rows={4} /> : list.error ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : (
            <table>
              <thead><tr><th>Laporan</th><th>Kamar</th><th>Urgensi</th><th>Petugas</th><th>Status</th></tr></thead>
              <tbody>
                {items.map((x) => (
                  <tr key={x.id} className={'click' + (current === x.id ? ' sel' : '')} onClick={() => select(x.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && select(x.id)}>
                    <td><b>{x.title}</b><div className="small muted">{x.number} · {x.categoryLabel} · {dateTimeWib(x.createdAt)}{x.attachmentCount ? ` · ${x.attachmentCount} lampiran` : ''}</div></td>
                    <td>{x.room.number} · {short(x.property.name)}<div className="small muted">{x.tenant.fullName}</div></td>
                    <td><PriorityTag p={x.priority} /><div><SlaTag due={x.slaDueAt} breached={x.slaBreached} active={ACTIVE.includes(x.status)} /></div></td>
                    <td>{x.assignee?.name ?? <span className="muted">—</span>}</td>
                    <td><TicketBadge s={x.status} />{x.rating ? <div className="small muted">{'★'.repeat(x.rating)}</div> : null}</td>
                  </tr>
                ))}
                {items.length === 0 && <tr><td colSpan={5}><EmptyState title={technician ? 'Belum ada tugas di tab ini.' : 'Tidak ada laporan di tab ini.'} hint={debounced ? 'Coba kata kunci lain.' : technician ? 'Keluhan yang ditugaskan kepada Anda akan muncul di sini.' : undefined} /></td></tr>}
              </tbody>
            </table>
          )}
          {list.data && list.data.meta.total > items.length && <p className="small muted" style={{ margin: '8px 0 0' }}>Menampilkan {items.length} dari {list.data.meta.total} laporan. Persempit dengan tab atau pencarian.</p>}
        </div>
        {current ? <TicketPanel id={current} /> : <aside className="card"><EmptyState title="Pilih laporan" hint="Detail dan riwayat tampil di sini." /></aside>}
      </section>
      </>}
    </>
  );
}

export default function Page() {
  return <Suspense fallback={<Loading rows={5} />}><Keluhan /></Suspense>;
}

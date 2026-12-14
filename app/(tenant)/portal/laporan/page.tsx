'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { errorMessage } from '@/lib/api/client';
import {
  CATEGORIES,
  PRIORITIES,
  PRIORITY_LABEL,
  portalAttachmentUrl,
  useCreateTicket,
  usePortalTickets,
  useRateTicket,
  useReopenTicket,
  type PortalTicket,
  type TicketCategory,
  type TicketPriority,
} from '@/lib/api/ticket';
import { uploadPortalFile } from '@/lib/api/upload';
import { dateTimeWib } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { EmptyState, ErrorState, Loading } from '@/components/states';
import { TicketBadge, TicketTimeline } from '@/components/TicketParts';

const VISITS = ['Secepatnya', 'Hari ini 16.00–18.00', 'Hari ini 19.00–21.00', 'Besok pagi', 'Sabtu pagi', 'Kapan saja'];
const MAX_FILES = 5;
const MB = 1024 * 1024;
const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,video/mp4,video/quicktime';

type Picked = { key: string; file: File; pct: number; fileId?: string; error?: string };

/** S8-01: form laporan dengan foto/video (maks. 5 file, video ≤ 50 MB). */
function ReportForm({ room, onSent }: { room: { number: string; property: string }; onSent: (t: PortalTicket) => void }) {
  const create = useCreateTicket();
  const [cat, setCat] = useState<TicketCategory>('WATER');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [priority, setPriority] = useState<TicketPriority>('MEDIUM');
  const [visit, setVisit] = useState(VISITS[1]);
  const [allowEnter, setAllowEnter] = useState(true);
  const [files, setFiles] = useState<Picked[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const examples = CATEGORIES.find((c) => c.id === cat)?.examples ?? [];

  const add = (list: FileList | null) => {
    if (!list) return;
    const picked = Array.from(list).map((file) => ({
      key: `${file.name}-${file.size}-${Math.random()}`,
      file,
      pct: 0,
      error: file.size > 50 * MB ? 'Maksimal 50 MB per file.' : undefined,
    }));
    setFiles((f) => [...f, ...picked].slice(0, MAX_FILES));
  };
  const patch = (key: string, p: Partial<Picked>) => setFiles((f) => f.map((x) => (x.key === key ? { ...x, ...p } : x)));

  const submit = async () => {
    if (title.trim().length < 3) return setError('Tulis judul masalah, atau pilih salah satu contoh.');
    if (detail.trim().length < 10) return setError('Jelaskan sedikit lebih detail (minimal 10 karakter).');
    if (files.some((f) => f.error && !f.fileId)) return setError('Hapus file yang gagal atau terlalu besar.');
    setError('');
    setBusy(true);
    try {
      // Unggah dulu (file yang sudah terunggah tidak diunggah ulang bila kiriman diulang).
      const ids: string[] = [];
      for (const f of files) {
        if (f.fileId) { ids.push(f.fileId); continue; }
        const up = await uploadPortalFile(f.file, 'ticket_attachment', (pct) => patch(f.key, { pct })).catch((e) => {
          patch(f.key, { error: errorMessage(e) });
          throw e;
        });
        patch(f.key, { fileId: up.fileId, pct: 100 });
        ids.push(up.fileId);
      }
      const t = await create.mutateAsync({ category: cat, priority, title: title.trim(), detail: detail.trim(), visitWindow: visit, allowEnter, attachmentIds: ids });
      setTitle(''); setDetail(''); setFiles([]);
      onSent(t);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card span2 stack">
      <h2>Apa masalahnya?</h2>
      <div className="grid g4">
        {CATEGORIES.map((c) => (
          <button key={c.id} type="button" className={'role-card' + (cat === c.id ? ' on' : '')} aria-pressed={cat === c.id} onClick={() => { setCat(c.id); setTitle(''); }} style={{ flexDirection: 'column', gap: 2 }}>
            <b>{c.label}</b><span className="small muted">{c.hint}</span>
          </button>
        ))}
      </div>
      {examples.length > 0 && (
        <div className="row" style={{ gap: 6 }}>
          {examples.map((x) => (
            <button key={x} type="button" className="chip" aria-pressed={title === x} onClick={() => setTitle(x)}
              style={{ cursor: 'pointer', border: '1px solid var(--line-2)', background: title === x ? 'var(--wood)' : '#fff', color: title === x ? '#fff' : 'var(--ink)' }}>{x}</button>
          ))}
        </div>
      )}
      <label className="field">Judul *<input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="mis. AC tidak dingin" /></label>
      <label className="field">Detail *<textarea rows={3} value={detail} maxLength={2000} onChange={(e) => setDetail(e.target.value)} placeholder="Sejak kapan, seberapa parah, sudah dicoba apa saja" /></label>
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="small" style={{ fontWeight: 600, color: 'var(--ink-2)', marginBottom: 6 }}>Tingkat urgensi</legend>
        <div className="grid g4">
          {PRIORITIES.map((p) => (
            <button key={p.id} type="button" className={'role-card' + (priority === p.id ? ' on' : '')} aria-pressed={priority === p.id} onClick={() => setPriority(p.id)} style={{ flexDirection: 'column', gap: 2 }}>
              <b style={{ color: p.id === 'EMERGENCY' ? 'var(--red)' : undefined }}>{PRIORITY_LABEL[p.id]}</b><span className="small muted">{p.hint}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <div className="grid g2">
        <label className="field">Waktu kunjungan yang nyaman<select value={visit} onChange={(e) => setVisit(e.target.value)}>{VISITS.map((v) => <option key={v}>{v}</option>)}</select></label>
        <label className="field">Foto / video (opsional, maks. {MAX_FILES})
          <input type="file" accept={ACCEPT} multiple disabled={busy || files.length >= MAX_FILES} onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
        </label>
      </div>
      {files.length > 0 && (
        <ul className="stack" style={{ listStyle: 'none', margin: 0, padding: 0, gap: 4 }} aria-live="polite">
          {files.map((f) => (
            <li key={f.key} className="small row between">
              <span>{f.file.type.startsWith('video/') ? '🎬' : '📷'} {f.file.name} · {(f.file.size / MB).toLocaleString('id-ID', { maximumFractionDigits: 1 })} MB</span>
              <span className="row" style={{ gap: 8 }}>
                {f.error ? <span style={{ color: 'var(--red)' }} role="alert">{f.error}</span> : f.fileId ? <span style={{ color: 'var(--green)' }}>Terunggah ✓</span> : busy ? <span className="muted">{f.pct}%</span> : null}
                {!busy && <button type="button" className="btn sm" aria-label={`Hapus ${f.file.name}`} onClick={() => setFiles((l) => l.filter((x) => x.key !== f.key))}>Hapus</button>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={allowEnter} onChange={(e) => setAllowEnter(e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--wood)' }} />Teknisi boleh masuk kamar saat saya tidak di tempat</label>
      {error && <div className="alert red small" role="alert">{error}</div>}
      <div><button className="btn primary" disabled={busy} onClick={() => void submit()}>{busy ? 'Mengirim…' : 'Kirim laporan'}</button></div>
      <span className="small muted">Laporan diteruskan ke staff {room.property} untuk kamar {room.number}.</span>
    </div>
  );
}

/** S8-03: beri nilai (menutup laporan) atau "Masih bermasalah" (dibuka kembali). */
function Confirm({ t }: { t: PortalTicket }) {
  const rate = useRateTicket();
  const reopen = useReopenTicket();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [why, setWhy] = useState('');
  const [mode, setMode] = useState<'rate' | 'reopen'>('rate');
  const error = rate.error ?? reopen.error;
  return (
    <div className="stack" style={{ gap: 8, background: 'var(--sand)', padding: 10, borderRadius: 8 }}>
      <b className="small">Pengelola menandai laporan ini selesai. Sudah beres?</b>
      {mode === 'rate' ? (
        <>
          <div className="row small" style={{ gap: 4 }} role="radiogroup" aria-label="Nilai penanganan">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} bintang`} className="btn sm" onClick={() => setStars(n)} style={{ color: n <= stars ? '#B45309' : undefined }}>{n <= stars ? '★' : '☆'}</button>
            ))}
          </div>
          <input value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} placeholder="Komentar (opsional)" aria-label="Komentar" />
          <div className="row" style={{ gap: 6 }}>
            <button className="btn sm primary" disabled={!stars || rate.isPending} onClick={() => rate.mutate({ id: t.id, rating: stars, comment: comment.trim() || undefined })}>{rate.isPending ? 'Mengirim…' : 'Kirim nilai & tutup'}</button>
            <button className="btn sm" onClick={() => setMode('reopen')}>Masih bermasalah</button>
          </div>
        </>
      ) : (
        <>
          <textarea rows={2} value={why} maxLength={1000} onChange={(e) => setWhy(e.target.value)} placeholder="Apa yang masih bermasalah?" aria-label="Alasan dibuka kembali" />
          <div className="row" style={{ gap: 6 }}>
            <button className="btn sm primary" disabled={why.trim().length < 5 || reopen.isPending} onClick={() => reopen.mutate({ id: t.id, reason: why.trim() })}>{reopen.isPending ? 'Mengirim…' : 'Buka kembali laporan'}</button>
            <button className="btn sm" onClick={() => setMode('rate')}>Batal</button>
          </div>
        </>
      )}
      {error && <div className="alert red small" role="alert">{errorMessage(error)}</div>}
    </div>
  );
}

function Attachments({ t }: { t: PortalTicket }) {
  const [error, setError] = useState('');
  if (!t.attachmentIds.length) return null;
  const open = async (fileId: string) => {
    const win = window.open('', '_blank');
    try {
      const { url } = await portalAttachmentUrl(t.id, fileId);
      if (win) win.location.href = url;
      else window.location.href = url;
    } catch (e) {
      win?.close();
      setError(errorMessage(e));
    }
  };
  return (
    <div className="row small" style={{ gap: 6, flexWrap: 'wrap' }}>
      Lampiran:
      {t.attachmentIds.map((id, i) => <button key={id} type="button" className="btn sm" onClick={() => void open(id)}>File {i + 1}</button>)}
      {error && <span role="alert" style={{ color: 'var(--red)' }}>{error}</span>}
    </div>
  );
}

function LaporKerusakan() {
  const q = usePortalTickets();
  const params = useSearchParams();
  const [open, setOpen] = useState<string | null>(params.get('t'));
  const [sent, setSent] = useState<PortalTicket | null>(null);
  useEffect(() => {
    const t = params.get('t');
    if (t) setOpen(t);
  }, [params]);

  if (q.isPending) return <><PageHead title="Lapor kerusakan" /><Loading rows={5} /></>;
  if (q.error) return <><PageHead title="Lapor kerusakan" /><ErrorState error={q.error} onRetry={() => void q.refetch()} /></>;
  const d = q.data;
  return (
    <>
      <PageHead title="Lapor kerusakan" sub={d.room ? `Kamar ${d.room.number} · laporan langsung diteruskan ke staff ${d.room.property}` : 'Laporan kerusakan bisa dikirim setelah check-in'} />
      {sent && (
        <div className="alert ok" role="status">
          Laporan {sent.number} terkirim ke staff. Target respons maksimal {d.slaHours[sent.priority]} jam. Pantau statusnya di daftar laporan.
        </div>
      )}
      <section className="grid g3" style={{ alignItems: 'start' }}>
        {d.room ? (
          <ReportForm room={d.room} onSent={(t) => { setSent(t); setOpen(t.id); }} />
        ) : (
          <div className="card span2"><EmptyState title="Belum bisa melapor" hint="Form laporan aktif setelah Anda check-in di kamar. Hubungi pengelola untuk keperluan mendesak." /></div>
        )}
        <aside className="card stack" aria-label="Laporan saya">
          <h2>Laporan saya</h2>
          {d.items.length === 0 && <p className="small muted" style={{ margin: 0 }}>Belum ada laporan.</p>}
          {d.items.map((t) => (
            <div key={t.id} className="stack" style={{ gap: 6, borderBottom: '1px solid var(--row)', paddingBottom: 10 }}>
              <button type="button" onClick={() => setOpen(open === t.id ? null : t.id)} className="row between" aria-expanded={open === t.id} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left' }}>
                <span><b className="small">{t.title}</b><span className="small muted" style={{ display: 'block' }}>{t.number} · {dateTimeWib(t.createdAt)}{t.assignee ? ` · petugas ${t.assignee}` : ''}</span></span>
                <TicketBadge s={t.status} />
              </button>
              {open === t.id && (
                <>
                  <Attachments t={t} />
                  <TicketTimeline updates={t.updates} />
                  {t.canRate && <Confirm t={t} />}
                  {t.status === 'RESOLVED' && <span className="small muted">Tanpa respons, laporan ditutup otomatis {d.autoCloseDays} hari setelah selesai.</span>}
                  {t.rating && <span className="small muted">Nilai Anda: {'★'.repeat(t.rating)}</span>}
                </>
              )}
            </div>
          ))}
        </aside>
      </section>
    </>
  );
}

export default function Page() {
  return <Suspense fallback={<Loading rows={5} />}><LaporKerusakan /></Suspense>;
}

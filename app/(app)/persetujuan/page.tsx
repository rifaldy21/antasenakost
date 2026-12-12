'use client';
import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiPage, api, errorMessage } from '@/lib/api/client';
import { APPROVAL_TYPE_LABEL, type Approval, type ApprovalType } from '@/lib/api/access';
import { dateTimeWib, rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { QueryState } from '@/components/states';

type Tab = 'PENDING' | 'DONE';
const PAGE_SIZE = 20;

/** Lampiran bukti dibuka lewat URL bertanda tangan yang berlaku singkat. */
function Attachments({ list }: { list: Approval['attachments'] }) {
  const [error, setError] = useState('');
  const open = useMutation({
    mutationFn: (id: string) => api<{ url: string }>(`/files/${id}/url`),
    onSuccess: (r) => window.open(r.url, '_blank', 'noopener'),
    onError: (e) => setError(errorMessage(e)),
  });
  if (!list.length) return null;
  return (
    <div className="row small" style={{ gap: 8, flexWrap: 'wrap' }}>
      <span className="muted">Lampiran:</span>
      {list.map((f) => (
        <button key={f.id} className="btn sm" disabled={open.isPending} onClick={() => open.mutate(f.id)}>
          {f.contentType === 'application/pdf' ? 'PDF' : 'Foto'} · {f.originalName}
        </button>
      ))}
      {error && <span role="alert" style={{ color: 'var(--red)' }}>{error}</span>}
    </div>
  );
}
const STATUS_LABEL = { APPROVED: 'Disetujui', REJECTED: 'Ditolak', CANCELLED: 'Dibatalkan', PENDING: 'Menunggu' } as const;

function ApprovalCard({ a }: { a: Approval }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const decide = useMutation({
    mutationFn: (decision: 'APPROVED' | 'REJECTED') => api(`/approvals/${a.id}/decide`, { method: 'POST', body: { decision, note: note.trim() || undefined } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['approvals'] }),
    onError: (e) => setError(errorMessage(e)),
  });
  const reject = () => {
    if (!note.trim()) return setError('Isi alasan penolakan terlebih dahulu.');
    setError('');
    decide.mutate('REJECTED');
  };

  return (
    <article className="card stack" style={{ opacity: a.status === 'PENDING' ? 1 : 0.8 }}>
      <div className="row between">
        <div className="row" style={{ gap: 10 }}>
          <span className="chip" style={{ background: 'var(--sand)', color: 'var(--wood-dark)' }}>{APPROVAL_TYPE_LABEL[a.type]}</span>
          <b>{a.subjectLabel}</b>
        </div>
        <span className="small muted">{a.number} · {dateTimeWib(a.createdAt)}</span>
      </div>
      <p style={{ margin: 0, lineHeight: 1.6 }}>{a.reason}</p>
      <Attachments list={a.attachments} />
      <div className="row small muted" style={{ gap: 18, flexWrap: 'wrap' }}>
        <span>Diajukan oleh <b style={{ color: 'var(--ink)' }}>{a.requestedBy.name}</b></span>
        <span>{a.property.name}</span>
        {a.amount ? <span>Nilai <b style={{ color: 'var(--ink)' }}>{rupiah(a.amount)}</b></span> : null}
      </div>
      {a.status !== 'PENDING' ? (
        <div className={'alert small ' + (a.status === 'APPROVED' ? 'ok' : 'red')} role="status">
          {STATUS_LABEL[a.status]}{a.decidedBy ? ` oleh ${a.decidedBy.name}` : ''}{a.decidedAt ? ` · ${dateTimeWib(a.decidedAt)}` : ''}{a.decisionNote ? ` · Catatan: ${a.decisionNote}` : ''}
        </div>
      ) : a.canDecide ? (
        <>
          <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <label className="field" style={{ flex: '1 1 260px' }}>Catatan (wajib bila menolak)
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Alasan keputusan" />
            </label>
            <button className="btn" disabled={decide.isPending} onClick={reject}>Tolak</button>
            <button className="btn primary" disabled={decide.isPending} onClick={() => { setError(''); decide.mutate('APPROVED'); }}>Setujui</button>
          </div>
          {error && <div className="alert red small" role="alert">{error}</div>}
        </>
      ) : (
        <p className="small muted" style={{ margin: 0 }}>Pengajuan Anda sendiri. Menunggu keputusan penyetuju lain.</p>
      )}
    </article>
  );
}

export default function Persetujuan() {
  const [tab, setTab] = useState<Tab>('PENDING');
  const [type, setType] = useState<ApprovalType | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const filter = { status: tab, type: type || undefined, ...(tab === 'DONE' ? { from: from || undefined, to: to || undefined } : {}), page, pageSize: PAGE_SIZE };
  const query = useQuery({
    queryKey: ['approvals', filter],
    queryFn: () => apiPage<Approval>('/approvals', { query: filter }),
    placeholderData: keepPreviousData,
  });
  const pending = useQuery({
    queryKey: ['approvals', 'pending-count'],
    queryFn: () => apiPage<Approval>('/approvals', { query: { status: 'PENDING', pageSize: 1 } }),
  });
  const switchTab = (t: Tab) => {
    setTab(t);
    setPage(1);
  };
  const meta = query.data?.meta;

  return (
    <>
      <PageHead
        title="Persetujuan"
        sub={`${pending.data ? `${pending.data.meta.total} permintaan menunggu keputusan. ` : ''}Pengaju tidak bisa memutus permintaannya sendiri. Setiap keputusan tercatat di audit log.`}
      />
      <div className="row between" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div className="tabs" role="tablist" style={{ margin: 0 }}>
          <button role="tab" aria-selected={tab === 'PENDING'} className={'tab' + (tab === 'PENDING' ? ' on' : '')} onClick={() => switchTab('PENDING')}>Menunggu{pending.data ? ` ${pending.data.meta.total}` : ''}</button>
          <button role="tab" aria-selected={tab === 'DONE'} className={'tab' + (tab === 'DONE' ? ' on' : '')} onClick={() => switchTab('DONE')}>Riwayat</button>
        </div>
        <div className="row small" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label className="field" style={{ margin: 0 }}>Jenis
            <select value={type} onChange={(e) => { setType(e.target.value as ApprovalType | ''); setPage(1); }}>
              <option value="">Semua jenis</option>
              {(Object.keys(APPROVAL_TYPE_LABEL) as ApprovalType[]).map((t) => <option key={t} value={t}>{APPROVAL_TYPE_LABEL[t]}</option>)}
            </select>
          </label>
          {tab === 'DONE' && (
            <>
              <label className="field" style={{ margin: 0 }}>Diputus dari<input type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /></label>
              <label className="field" style={{ margin: 0 }}>sampai<input type="date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></label>
            </>
          )}
        </div>
      </div>
      <section className="stack">
        <QueryState
          query={{ ...query, data: query.data?.items }}
          empty={{ when: (d) => d.length === 0, title: tab === 'PENDING' ? 'Tidak ada permintaan yang menunggu' : 'Belum ada riwayat keputusan untuk filter ini' }}
        >
          {(list) => list.map((a) => <ApprovalCard key={a.id} a={a} />)}
        </QueryState>
        {meta && meta.totalPages > 1 && (
          <div className="row between small">
            <span className="muted">Halaman {meta.page} dari {meta.totalPages} · {meta.total} permintaan</span>
            <div className="row">
              <button className="btn sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Sebelumnya</button>
              <button className="btn sm" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>Berikutnya</button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

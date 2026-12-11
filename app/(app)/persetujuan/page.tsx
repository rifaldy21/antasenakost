'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiPage, api, errorMessage } from '@/lib/api/client';
import { APPROVAL_TYPE_LABEL, type Approval } from '@/lib/api/access';
import { dateTimeWib, rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { QueryState } from '@/components/states';

type Tab = 'PENDING' | 'DONE';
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
  const query = useQuery({
    queryKey: ['approvals', tab],
    queryFn: () => apiPage<Approval>('/approvals', { query: { status: tab === 'PENDING' ? 'PENDING' : undefined, pageSize: 50 } }),
  });
  const items = tab === 'PENDING' ? query.data?.items : query.data?.items.filter((a) => a.status !== 'PENDING');
  const pending = tab === 'PENDING' ? query.data?.meta.total : undefined;

  return (
    <>
      <PageHead
        title="Persetujuan"
        sub={`${pending !== undefined ? `${pending} permintaan menunggu keputusan. ` : ''}Pengaju tidak bisa memutus permintaannya sendiri. Setiap keputusan tercatat di audit log.`}
      />
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'PENDING'} className={'tab' + (tab === 'PENDING' ? ' on' : '')} onClick={() => setTab('PENDING')}>Menunggu</button>
        <button role="tab" aria-selected={tab === 'DONE'} className={'tab' + (tab === 'DONE' ? ' on' : '')} onClick={() => setTab('DONE')}>Riwayat</button>
      </div>
      <section className="stack">
        <QueryState
          query={{ ...query, data: items }}
          empty={{ when: (d) => d.length === 0, title: tab === 'PENDING' ? 'Tidak ada permintaan yang menunggu' : 'Belum ada riwayat keputusan' }}
        >
          {(list) => list.map((a) => <ApprovalCard key={a.id} a={a} />)}
        </QueryState>
      </section>
    </>
  );
}

'use client';
import { useState } from 'react';
import { approvals } from '@/lib/data';
import { rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { useRole } from '@/components/RoleProvider';

type Decision = 'Disetujui' | 'Ditolak';

export default function Persetujuan() {
  const { def } = useRole();
  const list = approvals.filter((a) => def.scope.includes(a.propertyId));
  const [done, setDone] = useState<Record<string, Decision>>({});
  const [note, setNote] = useState<Record<string, string>>({});
  const open = list.filter((a) => !done[a.id]).length;
  const decide = (id: string, d: Decision) => setDone((x) => ({ ...x, [id]: d }));

  return (
    <>
      <PageHead title="Persetujuan" sub={`${open} permintaan menunggu keputusan ${def.id === 'owner' ? 'Anda' : 'Owner / Super Admin'}. Setiap keputusan tercatat di audit log.`} />
      <section className="stack">
        {list.map((a) => {
          const d = done[a.id];
          return (
            <article key={a.id} className="card stack" style={{ opacity: d ? 0.75 : 1 }}>
              <div className="row between">
                <div className="row" style={{ gap: 10 }}>
                  <span className="chip" style={{ background: 'var(--sand)', color: 'var(--wood-dark)' }}>{a.type}</span>
                  <b>{a.subject}</b>
                </div>
                <span className="small muted">{a.id} · {a.at}</span>
              </div>
              <p style={{ margin: 0, lineHeight: 1.6 }}>{a.detail}</p>
              <div className="row small muted" style={{ gap: 18 }}>
                <span>Diajukan oleh <b style={{ color: 'var(--ink)' }}>{a.by}</b></span>
                <span>Properti {a.propertyId === 'BGR' ? 'Bogor' : 'Ciledug'}</span>
                {a.amount ? <span>Nilai <b style={{ color: 'var(--ink)' }}>{rupiah(a.amount)}</b></span> : null}
              </div>
              {d ? (
                <div className={'alert small ' + (d === 'Disetujui' ? 'ok' : 'red')} role="status">{d}{note[a.id] ? ` · Catatan: ${note[a.id]}` : ''}</div>
              ) : (
                <div className="row" style={{ alignItems: 'flex-end' }}>
                  <label className="field" style={{ flex: '1 1 260px' }}>Catatan (opsional)
                    <input value={note[a.id] ?? ''} onChange={(e) => setNote((x) => ({ ...x, [a.id]: e.target.value }))} placeholder="Alasan keputusan" />
                  </label>
                  <button className="btn" onClick={() => decide(a.id, 'Ditolak')}>Tolak</button>
                  <button className="btn primary" onClick={() => decide(a.id, 'Disetujui')}>Setujui</button>
                </div>
              )}
            </article>
          );
        })}
      </section>
    </>
  );
}

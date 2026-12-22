'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, downloadFile, errorMessage } from '@/lib/api/client';
import { INVOICE_BADGE } from '@/lib/api/billing';
import {
  CONDITION_LABEL,
  CONDITIONS,
  useCheckinForm,
  useCheckoutForm,
  useSchedule,
  type CheckinForm,
  type CheckoutForm,
  type ItemCondition,
  type RefundPreview,
  type ScheduleItem,
} from '@/lib/api/inspection';
import { useProperties } from '@/lib/api/property';
import { dmy } from '@/lib/api/tenant';
import { dateTimeWib, rupiah } from '@/lib/format';
import { Badge, PageHead } from '@/components/ui';
import { EmptyState, ErrorState, Loading } from '@/components/states';
import PropertyFilter from '@/components/PropertyFilter';
import PhotoPicker from '@/components/PhotoPicker';
import { removeJob, submitInspection, useOfflineJobs, useOnline, type InspectionKind, type SyncResult } from '@/lib/offline-queue';
import { useRole } from '@/components/RoleProvider';
import { inScope } from '@/lib/roles';

const short = (name: string) => name.replace('Kost Living ', '');
const WHEN_LABEL = { overdue: 'Terlewat', today: 'Hari ini', upcoming: 'Akan datang' } as const;
const WHEN_STYLE = {
  overdue: { background: '#fee2e2', color: '#991b1b' },
  today: { background: '#dbeafe', color: '#1e40af' },
  upcoming: { background: 'var(--line)', color: 'var(--ink-2)' },
} as const;
const selectStyle = { padding: '8px 10px', borderRadius: 8, border: '1px solid var(--line-2)' } as const;
const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);


/** Kiriman check-in/out untuk kontrak ini yang masih di antrian perangkat (S8-05). */
function useQueued(contractId: string, kind: InspectionKind, onSynced: () => void) {
  const job = useOfflineJobs().find((j) => j.contractId === contractId && j.kind === kind);
  const had = useRef(false);
  useEffect(() => {
    // Antrian terkirim di latar (sinkron otomatis) → muat ulang data dari server.
    if (had.current && !job) onSynced();
    had.current = !!job;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job]);
  return job;
}

function QueuedNotice({ job }: { job: NonNullable<ReturnType<typeof useQueued>> }) {
  const online = useOnline();
  if (job.status === 'failed')
    return <div className="alert red small" role="alert">Kiriman dari perangkat ini ditolak server: {job.error}. Buka &quot;Detail&quot; di bilah sinkron untuk mengirim ulang atau menghapusnya.</div>;
  return (
    <div className="alert small" role="status">
      <b>Tersimpan di perangkat — menunggu sinkron.</b> {job.status === 'syncing' ? job.progress ?? 'Mengirim…' : online ? 'Akan dikirim otomatis.' : 'Akan dikirim otomatis saat sinyal kembali.'}
      {job.error && <span style={{ display: 'block' }}>{job.error}</span>}
      <span className="muted" style={{ display: 'block' }}>Jangan hapus data peramban atau keluar dari aplikasi sebelum tersinkron.</span>
    </div>
  );
}

const asQueuedPhotos = (files: File[]) => files.map((f) => ({ name: f.name, type: f.type, blob: f as Blob }));

function ScheduleList({ title, items, current, onOpen, multi }: { title: string; items: ScheduleItem[]; current?: string; onOpen: (s: ScheduleItem) => void; multi: boolean }) {
  return (
    <div className="stack">
      <h2 style={{ margin: 0 }}>{title}</h2>
      {items.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>Tidak ada jadwal.</p>
      ) : (
        items.map((s) => (
          <button key={s.contractId} onClick={() => onOpen(s)} className="row between small" style={{ textAlign: 'left', background: s.contractId === current ? 'var(--sand)' : 'transparent', border: 0, borderBottom: '1px solid var(--row)', padding: '6px 4px', cursor: 'pointer', borderRadius: 6 }}>
            <span>
              <b>{s.tenant.fullName}</b> · Kamar {s.room.number}
              <br />
              <span className="muted">
                {dmy(s.date)}
                {multi ? ` · ${short(s.property.name)}` : ''}
                {s.firstInvoice && s.firstInvoice.status !== 'PAID' ? ' · invoice pertama belum lunas' : ''}
                {s.renewal ? ` · perpanjangan ${s.renewal.number} belum TTD` : ''}
              </span>
            </span>
            <span className="chip" style={WHEN_STYLE[s.when]}>{WHEN_LABEL[s.when]}</span>
          </button>
        ))
      )}
    </div>
  );
}

function Requirements({ list }: { list: CheckinForm['requirements'] }) {
  return (
    <ul className="small" style={{ listStyle: 'none', margin: 0, padding: 0, lineHeight: 1.9 }}>
      {list.map((r) => (
        <li key={r.key} style={{ color: r.ok ? 'var(--green)' : 'var(--red)' }}>
          {r.ok ? '✓' : '✗'} {r.label}
          {r.detail && <span className="muted"> — {r.detail}</span>}
        </li>
      ))}
    </ul>
  );
}

function PdfButton({ id, name, label = 'Unduh berita acara (PDF)' }: { id: string; name: string; label?: string }) {
  const dl = useMutation({ mutationFn: () => downloadFile(`/inspections/${id}/pdf`, name) });
  return (
    <div className="stack" style={{ gap: 4 }}>
      <div><button className="btn sm" disabled={dl.isPending} onClick={() => dl.mutate()}>{dl.isPending ? 'Membuat PDF…' : label}</button></div>
      {dl.error && <span className="small" role="alert" style={{ color: 'var(--red)' }}>{errorMessage(dl.error)}</span>}
    </div>
  );
}

function InspectionResult({ ins }: { ins: NonNullable<CheckinForm['inspection']> }) {
  return (
    <div className="stack small">
      {ins.items.map((i) => (
        <div key={i.name} className="row between" style={{ borderBottom: '1px solid var(--row)', paddingBottom: 6 }}>
          <span>{i.name}{i.note ? <span className="muted"> · {i.note}</span> : null}</span>
          <span>{i.conditionLabel}{i.damageCost ? ` · ${rupiah(i.damageCost)}` : ''}</span>
        </div>
      ))}
      <span className="muted">{ins.photoCount} foto · {dateTimeWib(ins.doneAt)}{ins.note ? ` · ${ins.note}` : ''}</span>
    </div>
  );
}

/** S5-02/03: checklist dari server, minimal 3 foto, syarat dicek ulang di server saat simpan. */
function CheckinPanel({ id }: { id: string }) {
  const qc = useQueryClient();
  const q = useCheckinForm(id);
  const [cond, setCond] = useState<Record<string, ItemCondition>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [photos, setPhotos] = useState<File[]>([]);
  const [note, setNote] = useState('');
  const [key, setKey] = useState(newKey);
  const [error, setError] = useState('');

  useEffect(() => {
    setCond({});
    setNotes({});
    setPhotos([]);
    setNote('');
    setKey(newKey());
    setError('');
  }, [id]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['checkin', id] });
    void qc.invalidateQueries({ queryKey: ['inspections'] });
    void qc.invalidateQueries({ queryKey: ['rooms'] });
    void qc.invalidateQueries({ queryKey: ['contracts'] });
  };
  const queued = useQueued(id, 'checkin', refresh);

  // S8-05: disimpan dulu di perangkat, lalu dikirim (langsung bila ada sinyal).
  const save = useMutation({
    mutationFn: (f: CheckinForm): Promise<SyncResult<CheckinForm>> =>
      submitInspection<CheckinForm>({
        id: key,
        kind: 'checkin',
        contractId: id,
        label: `Check-in kamar ${f.contract.room.number} · ${f.contract.tenant.fullName}`,
        body: {
          items: f.items.map((name) => ({ name, condition: cond[name] ?? 'GOOD', ...(notes[name]?.trim() ? { note: notes[name].trim() } : {}) })),
          ...(note.trim() ? { note: note.trim() } : {}),
        },
        photos: asQueuedPhotos(photos),
      }),
    onSuccess: (r) => {
      if (r.state === 'done') {
        qc.setQueryData(['checkin', id], r.data);
        refresh();
        setError('');
      } else if (r.state === 'failed') {
        // Ditolak server (mis. syarat belum terpenuhi): perbaiki lalu kirim ulang dengan kunci baru.
        void removeJob(key);
        setKey(newKey());
        setError(r.error);
      }
    },
    onError: (e) => setError(errorMessage(e)),
  });

  if (q.isPending) return <Loading rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const f = q.data;
  const c = f.contract;
  const ready = f.requirements.every((r) => r.ok);

  return (
    <div className="stack">
      <div className="row between">
        <div>
          <h2 style={{ margin: 0 }}>Check-in · Kamar {c.room.number}</h2>
          <div className="small muted">{c.tenant.fullName} · {c.number} · mulai {dmy(c.startDate)}</div>
        </div>
        <Link href={`/booking?k=${c.id}`} className="btn sm">Lihat kontrak</Link>
      </div>
      {queued && !f.inspection ? (
        <QueuedNotice job={queued} />
      ) : f.inspection ? (
        <>
          <div className="alert ok" role="status">Check-in selesai. Kamar {c.room.number} Occupied, kontrak berjalan.</div>
          <InspectionResult ins={f.inspection} />
          <PdfButton id={f.inspection.id} name={`BA-CHECKIN-${c.number}.pdf`} />
        </>
      ) : (
        <>
          <div className="stack" style={{ gap: 6 }}>
            <b className="small">Syarat check-in</b>
            <Requirements list={f.requirements} />
          </div>
          {f.canHandle && (
            <>
              <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
                <b className="small">Checklist kondisi kamar</b>
                {f.items.map((name) => (
                  <div key={name} className="stack" style={{ borderBottom: '1px solid var(--row)', paddingBottom: 8, gap: 6 }}>
                    <div className="row between">
                      <span>{name}</span>
                      <select aria-label={`Kondisi ${name}`} value={cond[name] ?? 'GOOD'} onChange={(e) => setCond({ ...cond, [name]: e.target.value as ItemCondition })} style={selectStyle}>
                        {CONDITIONS.map((k) => <option key={k} value={k}>{CONDITION_LABEL[k]}</option>)}
                      </select>
                    </div>
                    {(cond[name] ?? 'GOOD') !== 'GOOD' && (
                      <input aria-label={`Catatan ${name}`} placeholder="Catatan kerusakan" value={notes[name] ?? ''} onChange={(e) => setNotes({ ...notes, [name]: e.target.value })} maxLength={300} />
                    )}
                  </div>
                ))}
              </div>
              <PhotoPicker key={`in-${id}`} label={`Foto kondisi awal (min. ${f.minPhotos}) — langsung dari kamera HP`} min={f.minPhotos} onChange={setPhotos} />
              <label className="field">Catatan (opsional)<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Mis. kunci diserahkan 2 buah" /></label>
              <div>
                <button className="btn primary" disabled={!ready || photos.length < f.minPhotos || save.isPending} onClick={() => save.mutate(f)}>
                  {save.isPending ? 'Menyimpan…' : 'Selesaikan check-in'}
                </button>
              </div>
              {!ready && <p className="small muted" style={{ margin: 0 }}>Lengkapi syarat di atas sebelum check-in.</p>}
              <p className="small muted" style={{ margin: 0 }}>Setelah disimpan: kontrak Running, kamar Occupied, tenant Active, berita acara PDF tersedia. Sinyal lemah? Data disimpan di perangkat dan dikirim otomatis saat online.</p>
            </>
          )}
        </>
      )}
      {error && <div className="alert red small" role="alert">{error}</div>}
    </div>
  );
}

function RefundSummary({ p }: { p: Pick<RefundPreview, 'deposit' | 'damageTotal' | 'arrearsTotal' | 'creditTotal' | 'refund'> }) {
  return (
    <div className="sum">
      <span>Deposit diterima</span><span>{rupiah(p.deposit)}</span>
      {p.creditTotal > 0 && (<><span className="muted">Credit note belum terpakai</span><span>+ {rupiah(p.creditTotal)}</span></>)}
      <span className="muted">Biaya kerusakan</span><span>− {rupiah(p.damageTotal)}</span>
      <span className="muted">Tunggakan invoice</span><span>− {rupiah(p.arrearsTotal)}</span>
      <span className="total">{p.refund >= 0 ? 'Refund ke tenant' : 'Kekurangan (invoice baru)'}</span>
      <span className="total" style={{ color: p.refund >= 0 ? 'var(--wood)' : 'var(--red)' }}>{rupiah(Math.abs(p.refund))}</span>
    </div>
  );
}

/** Hasil check-out: status refund, approval Owner, invoice kekurangan, pencatatan refund dibayar. */
function SettlementView({ f }: { f: CheckoutForm }) {
  const qc = useQueryClient();
  const s = f.settlement!;
  const [method, setMethod] = useState<'TRANSFER' | 'CASH'>('TRANSFER');
  const pay = useMutation({
    mutationFn: () => api<CheckoutForm>(`/contracts/${f.contract.id}/refund-paid`, { method: 'POST', body: { method } }),
    onSuccess: (d) => qc.setQueryData(['checkout', f.contract.id], d),
  });
  const ap = s.approval;
  return (
    <div className="stack">
      <RefundSummary p={s} />
      {s.refund > 0 && (
        s.paidAt ? (
          <div className="alert ok small" role="status">Refund {rupiah(s.refund)} dibayarkan {s.refundMethod === 'CASH' ? 'tunai' : 'transfer'} · {dateTimeWib(s.paidAt)}</div>
        ) : ap?.status === 'PENDING' ? (
          <div className="alert small">Menunggu persetujuan Owner ({ap.number}). Refund bisa dibayarkan setelah disetujui.</div>
        ) : ap && ap.status !== 'APPROVED' ? (
          <div className="alert red small">Refund ditolak Owner ({ap.number}){ap.decisionNote ? `: ${ap.decisionNote}` : ''}.</div>
        ) : (
          <div className="alert small">{ap ? `Disetujui Owner (${ap.number}). ` : ''}Refund {rupiah(s.refund)} belum dibayarkan.</div>
        )
      )}
      {s.canPayRefund && (
        <div className="row">
          {(['TRANSFER', 'CASH'] as const).map((m) => (
            <label key={m} className="row small" style={{ gap: 6 }}>
              <input type="radio" name={`refund-${f.contract.id}`} checked={method === m} onChange={() => setMethod(m)} /> {m === 'TRANSFER' ? 'Transfer' : 'Tunai'}
            </label>
          ))}
          <button className="btn primary sm" disabled={pay.isPending} onClick={() => pay.mutate()}>{pay.isPending ? 'Menyimpan…' : 'Catat refund dibayar'}</button>
        </div>
      )}
      {pay.error && <div className="alert red small" role="alert">{errorMessage(pay.error)}</div>}
      {s.shortfallInvoice && (
        <div className="alert red small">
          Kekurangan ditagihkan lewat <Link href={`/tagihan?i=${s.shortfallInvoice.id}`}>{s.shortfallInvoice.number}</Link> · {rupiah(s.shortfallInvoice.total)} · jatuh tempo {dmy(s.shortfallInvoice.dueDate)} <Badge s={INVOICE_BADGE[s.shortfallInvoice.status]} />
        </div>
      )}
      {s.refund === 0 && <div className="alert ok small">Deposit habis untuk kerusakan/tunggakan; tidak ada refund.</div>}
    </div>
  );
}

/** S5-04/05: inspeksi akhir dibandingkan kondisi check-in, perhitungan refund dari server. */
function CheckoutPanel({ id }: { id: string }) {
  const qc = useQueryClient();
  const q = useCheckoutForm(id);
  const [cond, setCond] = useState<Record<string, ItemCondition>>({});
  const [cost, setCost] = useState<Record<string, number>>({});
  const [photos, setPhotos] = useState<File[]>([]);
  const [note, setNote] = useState('');
  const [key, setKey] = useState(newKey);
  const [error, setError] = useState('');

  useEffect(() => {
    setCond({});
    setCost({});
    setPhotos([]);
    setNote('');
    setKey(newKey());
    setError('');
  }, [id]);

  const f = q.data;
  const items = useMemo(
    () => (f?.items ?? []).map((i) => ({ name: i.name, condition: cond[i.name] ?? 'GOOD', damageCost: cost[i.name] ?? 0 })),
    [f, cond, cost],
  );
  const [debounced, setDebounced] = useState(items);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(items), 350);
    return () => clearTimeout(t);
  }, [items]);
  const live = !!f && f.contract.status === 'RUNNING' && f.canHandle && !f.settlement;
  const preview = useQuery({
    queryKey: ['checkout-preview', id, debounced],
    queryFn: () => api<RefundPreview>(`/contracts/${id}/checkout/preview`, { method: 'POST', body: { items: debounced } }),
    enabled: live && debounced.length > 0,
    placeholderData: (prev) => prev,
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['checkout', id] });
    void qc.invalidateQueries({ queryKey: ['inspections'] });
    void qc.invalidateQueries({ queryKey: ['rooms'] });
    void qc.invalidateQueries({ queryKey: ['contracts'] });
    void qc.invalidateQueries({ queryKey: ['invoices'] });
  };
  const queued = useQueued(id, 'checkout', refresh);

  const save = useMutation({
    mutationFn: (): Promise<SyncResult<CheckoutForm>> =>
      submitInspection<CheckoutForm>({
        id: key,
        kind: 'checkout',
        contractId: id,
        label: `Check-out kamar ${f!.contract.room.number} · ${f!.contract.tenant.fullName}`,
        body: { items, ...(note.trim() ? { note: note.trim() } : {}) },
        photos: asQueuedPhotos(photos),
      }),
    onSuccess: (r) => {
      if (r.state === 'done') {
        qc.setQueryData(['checkout', id], r.data);
        refresh();
        setError('');
      } else if (r.state === 'failed') {
        void removeJob(key);
        setKey(newKey());
        setError(r.error);
      }
    },
    onError: (e) => setError(errorMessage(e)),
  });

  if (q.isPending) return <Loading rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const c = f!.contract;
  const p = preview.data ?? f!.preview;
  const renewed = c.renewal && (c.renewal.status === 'ACTIVE' || c.renewal.status === 'RUNNING');

  return (
    <div className="stack">
      <div className="row between">
        <div>
          <h2 style={{ margin: 0 }}>Check-out · Kamar {c.room.number}</h2>
          <div className="small muted">{c.tenant.fullName} · {c.number} · berakhir {dmy(c.endDate)}</div>
        </div>
        <Link href={`/booking?k=${c.id}`} className="btn sm">Lihat kontrak</Link>
      </div>

      {queued && !f!.settlement ? (
        <QueuedNotice job={queued} />
      ) : f!.settlement ? (
        <>
          <div className="alert ok" role="status">Check-out selesai. Kamar {c.room.number} menjadi Cleaning.</div>
          {f!.inspection && <InspectionResult ins={f!.inspection} />}
          <SettlementView f={f!} />
          {f!.inspection && <PdfButton id={f!.inspection.id} name={`BA-CHECKOUT-${c.number}.pdf`} />}
        </>
      ) : c.status !== 'RUNNING' ? (
        <div className="alert small">Kontrak berstatus {c.status}; check-out hanya untuk kontrak berjalan.</div>
      ) : renewed ? (
        <div className="alert small">Kontrak sudah diperpanjang ({c.renewal!.number}); tenant tetap tinggal, tidak perlu check-out.</div>
      ) : (
        <section className="grid g2" style={{ alignItems: 'start' }}>
          <div className="stack">
            <b className="small">Inspeksi akhir</b>
            {f!.items.map((i) => (
              <div key={i.name} className="stack" style={{ borderBottom: '1px solid var(--row)', paddingBottom: 8, gap: 6 }}>
                <span>
                  {i.name} <span className="small muted">· awal: {i.checkinCondition ? CONDITION_LABEL[i.checkinCondition] : '—'}{i.checkinNote ? ` (${i.checkinNote})` : ''}</span>
                </span>
                {f!.canHandle && (
                  <div className="row" style={{ gap: 8 }}>
                    <select aria-label={`Kondisi ${i.name}`} value={cond[i.name] ?? 'GOOD'} onChange={(e) => setCond({ ...cond, [i.name]: e.target.value as ItemCondition })} style={selectStyle}>
                      {CONDITIONS.map((k) => <option key={k} value={k}>{CONDITION_LABEL[k]}</option>)}
                    </select>
                    <label className="row small" style={{ gap: 6 }}>Biaya
                      <input inputMode="numeric" aria-label={`Biaya kerusakan ${i.name}`} value={(cost[i.name] ?? 0).toLocaleString('id-ID')} onChange={(e) => setCost({ ...cost, [i.name]: Number(e.target.value.replace(/\D/g, '')) || 0 })} style={{ width: 120, ...selectStyle }} />
                    </label>
                  </div>
                )}
              </div>
            ))}
            {f!.checkinInspectionId ? (
              <PdfButton id={f!.checkinInspectionId} name={`BA-CHECKIN-${c.number}.pdf`} label="Berita acara check-in (PDF)" />
            ) : (
              <p className="small muted" style={{ margin: 0 }}>Tidak ada berita acara check-in (data sebelum sistem); daftar item dari fasilitas kamar.</p>
            )}
          </div>
          <div className="stack">
            <b className="small">Perhitungan refund deposit {preview.isFetching && <span className="muted">· menghitung…</span>}</b>
            {p ? <RefundSummary p={p} /> : <Loading rows={2} />}
            {p && p.arrears.length > 0 && (
              <div className="small stack" style={{ gap: 4 }}>
                {p.arrears.map((a) => (
                  <div key={a.id} className="row between">
                    <Link href={`/tagihan?i=${a.id}`}>{a.number}</Link>
                    <span>{rupiah(a.total)} <Badge s={INVOICE_BADGE[a.status]} /></span>
                  </div>
                ))}
                <span className="muted">{p.refund >= 0 ? 'Tunggakan dilunasi dari deposit.' : 'Tunggakan & kerusakan dipindah ke invoice kekurangan (jatuh tempo 7 hari).'}</span>
              </div>
            )}
            {p && p.pendingPayments > 0 && <div className="alert red small">Ada {p.pendingPayments} bukti transfer menunggu verifikasi. Verifikasi atau tolak dulu di menu Tagihan.</div>}
            {p?.needsApproval && <div className="alert small">Refund {p.refundApprovalCap === null ? 'deposit' : `di atas ${rupiah(p.refundApprovalCap)}`} memerlukan persetujuan Owner sebelum dibayarkan.</div>}
            {c.renewal && <div className="alert small">Perpanjangan {c.renewal.number} belum ditandatangani dan akan dibatalkan.</div>}
            {preview.error && <div className="alert red small" role="alert">{errorMessage(preview.error)}</div>}
            {f!.canHandle && (
              <>
                <PhotoPicker key={`out-${id}`} label="Foto kondisi akhir (opsional)" onChange={setPhotos} />
                <label className="field">Catatan (opsional)<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Mis. kunci dikembalikan" /></label>
                <p className="small muted" style={{ margin: 0 }}>Setelah disimpan: tenant menjadi Checked_out dan kamar menjadi Cleaning.</p>
                <div><button className="btn primary" disabled={save.isPending || !p || p.pendingPayments > 0} onClick={() => save.mutate()}>{save.isPending ? 'Menyimpan…' : 'Selesaikan check-out'}</button></div>
              </>
            )}
          </div>
        </section>
      )}
      {error && <div className="alert red small" role="alert">{error}</div>}
    </div>
  );
}

export default function CheckInOut() {
  const { def } = useRole();
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const props = useProperties();
  const code = params.get('p') ?? 'all';
  const sel = code !== 'all' && inScope(def, code) ? code : 'all';
  const propertyId = sel === 'all' ? undefined : props.data?.find((p) => p.code === sel)?.id;
  const q = useSchedule(propertyId, 7);
  const options = (props.data ?? []).map((p) => ({ id: p.code, name: p.name }));
  const multi = sel === 'all' && options.length > 1;

  const contractId = params.get('c') ?? undefined;
  const kind = params.get('k') === 'out' ? 'out' : 'in';
  const open = (s: ScheduleItem) => {
    const next = new URLSearchParams(params.toString());
    next.set('c', s.contractId);
    next.set('k', s.kind === 'CHECKIN' ? 'in' : 'out');
    router.replace(`${path}?${next.toString()}`, { scroll: false });
  };
  const first = q.data ? q.data.checkins[0] ?? q.data.checkouts[0] : undefined;
  const currentId = contractId ?? first?.contractId;
  const currentKind = contractId ? kind : first?.kind === 'CHECKOUT' ? 'out' : 'in';

  return (
    <>
      <PageHead title="Check-in / Check-out" sub={q.data ? `Hari ini: ${q.data.counts.checkinToday} check-in · ${q.data.counts.checkoutToday} check-out` : undefined}>
        {options.length > 0 && <PropertyFilter options={options} value={sel} />}
      </PageHead>
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <aside className="card stack" aria-label="Jadwal">
          {q.isPending ? <Loading rows={3} /> : q.error ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : (
            <>
              <ScheduleList title="Check-in" items={q.data.checkins} current={currentKind === 'in' ? currentId : undefined} onOpen={open} multi={multi} />
              <ScheduleList title="Check-out" items={q.data.checkouts} current={currentKind === 'out' ? currentId : undefined} onOpen={open} multi={multi} />
              <p className="small muted" style={{ margin: 0 }}>Jadwal 7 hari ke depan dan yang terlewat. Kontrak yang sudah diperpanjang tidak perlu check-out.</p>
            </>
          )}
        </aside>
        <div className="card span2">
          {!currentId ? (
            q.isPending ? <Loading rows={4} /> : <EmptyState title="Tidak ada check-in atau check-out terjadwal." hint="Booking yang aktif muncul di sini mendekati tanggal mulai." />
          ) : currentKind === 'in' ? (
            <CheckinPanel id={currentId} />
          ) : (
            <CheckoutPanel id={currentId} />
          )}
        </div>
      </section>
    </>
  );
}

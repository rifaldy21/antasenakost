'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, downloadFile, errorMessage } from '@/lib/api/client';
import { INVOICE_BADGE, useInvoice, type InvoiceDetail, type PaymentStep } from '@/lib/api/billing';
import { dmy } from '@/lib/api/tenant';
import { dateTimeWib, rupiah } from '@/lib/format';
import { Badge } from '@/components/ui';
import { ErrorState, Loading } from '@/components/states';
import { MoneyInput } from '@/components/property/fields';
import FileUpload from '@/components/FileUpload';
import { useRole } from '@/components/RoleProvider';

const PAY_METHOD_LABEL = { TRANSFER: 'Transfer', QRIS: 'QRIS', CASH: 'Tunai', DEPOSIT: 'Potong deposit' } as const;

type Adjust = 'cancel' | 'waive' | 'discount' | 'credit';
const ADJUST: Record<Adjust, { path: string; direct: string; request: string; done: string; requested: string; amount: boolean }> = {
  cancel: { path: 'cancel', direct: 'Batalkan invoice', request: 'Ajukan batal', done: 'Invoice dibatalkan. Tercatat di audit log.', requested: 'Pengajuan pembatalan dikirim ke Owner.', amount: false },
  waive: { path: 'waive-late-fee', direct: 'Hapus denda', request: 'Ajukan hapus denda', done: 'Denda dikurangi.', requested: 'Pengajuan hapus denda dikirim ke Owner.', amount: true },
  discount: { path: 'discount', direct: 'Beri diskon', request: 'Ajukan diskon', done: 'Diskon diterapkan.', requested: 'Pengajuan diskon dikirim ke Owner.', amount: true },
  credit: { path: 'credit-notes', direct: 'Buat credit note', request: 'Buat credit note', done: 'Credit note dibuat dan diterapkan ke invoice berikutnya bila ada.', requested: '', amount: true },
};
const APPROVAL_LABEL: Record<string, string> = { INVOICE_CANCELLATION: 'Pembatalan', LATE_FEE_WAIVER: 'Hapus denda', DISCOUNT: 'Diskon' };
const PAYMENT_LABEL = { PENDING: 'Menunggu verifikasi', APPROVED: 'Diterima', REJECTED: 'Ditolak' } as const;

const openUrl = (path: string) => api<{ url: string }>(path).then((r) => window.open(r.url, '_blank', 'noopener'));

/** Bukti transfer: gambar ditampilkan langsung, PDF lewat tautan. */
function ProofPreview({ paymentId }: { paymentId: string }) {
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setUrl(undefined);
    setFailed(false);
    api<{ url: string }>(`/payments/${paymentId}/proof`)
      .then((r) => live && setUrl(r.url))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [paymentId]);
  if (failed) return <p className="small muted" style={{ margin: 0 }}>Bukti tidak bisa dimuat.</p>;
  if (!url) return <div style={{ height: 120, borderRadius: 10, background: 'var(--line)' }} aria-busy="true" />;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="small">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="Bukti transfer" style={{ width: '100%', maxHeight: 260, objectFit: 'contain', borderRadius: 10, background: 'var(--line)' }} onError={(e) => ((e.currentTarget.style.display = 'none'))} />
      Buka bukti di tab baru
    </a>
  );
}

/** Detail invoice & aksi pembayaran (S4-03 – S4-08). */
/** Tahap persetujuan bertingkat: selesai, sedang ditunggu, atau ditolak. */
function ApprovalSteps({ steps, compact }: { steps: PaymentStep[]; compact?: boolean }) {
  const current = steps.find((s) => s.status === 'PENDING')?.step;
  return (
    <ol className="approval-steps" style={compact ? { marginTop: 4 } : undefined}>
      {steps.map((s) => {
        const cls = s.status === 'APPROVED' ? 'done' : s.status === 'REJECTED' ? 'rejected' : s.step === current ? 'now' : '';
        return (
          <li key={s.step} className={cls}>
            <span className="dot" aria-hidden>{s.status === 'APPROVED' ? '✓' : s.status === 'REJECTED' ? '✕' : s.step}</span>
            <span>
              <b>{s.name}</b> <span className="muted">· {s.roles.join(' / ')}</span>
              {!compact && (
                <span className="muted" style={{ display: 'block' }}>
                  {s.status === 'APPROVED' ? `Disetujui ${s.decidedBy ?? ''}${s.decidedAt ? ` · ${dateTimeWib(s.decidedAt)}` : ''}`
                    : s.status === 'REJECTED' ? `Ditolak ${s.decidedBy ?? ''}${s.note ? ` — ${s.note}` : ''}`
                      : s.step === current ? 'Menunggu keputusan' : 'Belum dimulai'}
                </span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function InvoicePanel({ id }: { id: string }) {
  const qc = useQueryClient();
  const { can: canRole } = useRole();
  const q = useInvoice(id);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [proof, setProof] = useState<string>();
  const [uploadKey, setUploadKey] = useState(0);
  const [rejectReason, setRejectReason] = useState('');
  const [form, setForm] = useState<Adjust | null>(null);
  const [amount, setAmount] = useState<number | null>(null);
  const [reason, setReason] = useState('');

  useEffect(() => {
    setMsg('');
    setError('');
    setForm(null);
    setRejectReason('');
    setProof(undefined);
  }, [id]);

  const done = (m: string) => (d: InvoiceDetail) => {
    qc.setQueryData(['invoice', id], d);
    void qc.invalidateQueries({ queryKey: ['invoices'] });
    void qc.invalidateQueries({ queryKey: ['tenants'] });
    void qc.invalidateQueries({ queryKey: ['approvals'] });
    setError('');
    setMsg(m);
    setForm(null);
    setReason('');
    setAmount(null);
    setRejectReason('');
    setProof(undefined);
    setUploadKey((k) => k + 1);
  };
  const fail = (e: unknown) => setError(errorMessage(e));
  const pay = useMutation({
    mutationFn: (method: 'CASH' | 'TRANSFER') => api<InvoiceDetail>(`/invoices/${id}/payments`, { method: 'POST', body: method === 'CASH' ? { method } : { method, proofFileId: proof } }),
    onSuccess: (d, method) => {
      const w = d.payments[0]?.waiting;
      done(d.status === 'PAID'
        ? `Pembayaran tunai dicatat. Kuitansi ${d.receiptNo} dibuat.`
        : method === 'CASH'
          ? `Pembayaran tunai dicatat, menunggu ${w ? `${w.name} (tingkat ${w.step} dari ${w.total})` : 'persetujuan'}.`
          : `Bukti transfer tersimpan, menunggu ${w ? w.name : 'verifikasi'}.`)(d);
    },
    onError: fail,
  });
  const verify = useMutation({
    mutationFn: ({ paymentId, ok }: { paymentId: string; ok: boolean }) =>
      api<InvoiceDetail>(`/payments/${paymentId}/${ok ? 'approve' : 'reject'}`, { method: 'POST', body: ok ? undefined : { reason: rejectReason } }),
    onSuccess: (d, v) => {
      const w = d.payments.find((p) => p.id === v.paymentId)?.waiting;
      done(!v.ok
        ? `Bukti ditolak. Invoice kembali ${d.status === 'OVERDUE' ? 'Overdue (sudah lewat jatuh tempo)' : 'Unpaid'}.`
        : d.status === 'PAID'
          ? `Pembayaran disetujui. Kuitansi ${d.receiptNo} dibuat.`
          : `Tingkat Anda disetujui. Menunggu ${w ? `${w.name} (tingkat ${w.step} dari ${w.total})` : 'tingkat berikutnya'}.`)(d);
    },
    onError: fail,
  });
  const adjust = useMutation({
    mutationFn: (kind: Adjust) => api<InvoiceDetail>(`/invoices/${id}/${ADJUST[kind].path}`, { method: 'POST', body: ADJUST[kind].amount ? { amount: amount ?? 0, reason } : { reason } }),
    onSuccess: (d, kind) => done(kind === 'credit' || q.data?.can.adjust === 'direct' ? ADJUST[kind].done : ADJUST[kind].requested)(d),
    onError: fail,
  });
  const receipt = useMutation({ mutationFn: (d: InvoiceDetail) => downloadFile(`/invoices/${d.id}/receipt`, `${d.receiptNo}.pdf`), onError: fail });

  if (q.isPending) return <Loading rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const inv = q.data;
  const pending = inv.payments.find((p) => p.status === 'PENDING');
  const openApprovals = inv.approvals.filter((a) => a.status === 'PENDING');
  const remainingFee = inv.lateFee.fee - inv.lateFee.waived;
  const readOnly = !inv.can.pay && !inv.can.verify && !inv.can.adjust && !inv.can.creditNote;
  const busy = pay.isPending || verify.isPending || adjust.isPending;

  const adjustForm = (kind: Adjust) => {
    const a = ADJUST[kind];
    const label = kind === 'credit' || inv.can.adjust === 'direct' ? a.direct : a.request;
    const valid = reason.trim().length >= 5 && (!a.amount || (amount ?? 0) > 0);
    return (
      <div className="stack" style={{ background: 'var(--cream-2)', borderRadius: 10, padding: 12 }}>
        <b className="small">{label}</b>
        {a.amount && (
          <MoneyInput
            label={kind === 'waive' ? `Nominal (denda tersisa ${rupiah(remainingFee)})` : kind === 'credit' ? 'Nominal koreksi' : 'Nominal diskon'}
            value={amount}
            onChange={setAmount}
          />
        )}
        <label className="field">Alasan<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={kind === 'cancel' ? 'Contoh: invoice terbit dobel' : kind === 'waive' ? 'Contoh: tenant dirawat di rumah sakit' : 'Contoh: kelebihan tagihan listrik'} /></label>
        {kind !== 'credit' && inv.can.adjust === 'request' && <p className="small muted" style={{ margin: 0 }}>Diputus Owner di halaman Persetujuan. Invoice tidak berubah sampai disetujui.</p>}
        <div className="row">
          <button className={'btn sm ' + (kind === 'cancel' ? 'danger' : 'primary')} disabled={!valid || busy} onClick={() => adjust.mutate(kind)}>{adjust.isPending ? 'Menyimpan…' : label}</button>
          <button className="btn sm" onClick={() => setForm(null)}>Kembali</button>
        </div>
      </div>
    );
  };
  const openForm = (kind: Adjust) => {
    setForm(kind);
    setReason('');
    setAmount(kind === 'waive' ? remainingFee : null);
    setMsg('');
    setError('');
  };

  return (
    <div className="stack">
      <div className="row between">
        <h2 style={{ margin: 0 }}>{inv.number}</h2>
        <Badge s={INVOICE_BADGE[inv.status]} />
      </div>
      <div className="small muted">
        {inv.tenant.fullName} · Kamar {inv.room.number} · {inv.periodLabel}
        <br />
        Terbit {dmy(inv.issueDate)} · jatuh tempo <b style={{ color: inv.status === 'OVERDUE' ? 'var(--red)' : undefined }}>{dmy(inv.dueDate)}</b>
      </div>

      <div className="sum">
        {inv.lines.map((l) => (
          <span key={l.id} style={{ display: 'contents' }}>
            <span className="muted" title={l.description}>
              {l.label}
              <br />
              <span className="small">{l.description}</span>
            </span>
            <span style={{ color: l.type === 'LATE_FEE' ? 'var(--red)' : undefined, whiteSpace: 'nowrap' }}>{l.amount < 0 ? `− ${rupiah(-l.amount)}` : rupiah(l.amount)}</span>
          </span>
        ))}
        <span className="total">Total</span>
        <span className="total">{rupiah(inv.total)}</span>
      </div>
      {inv.lateFee.days > 0 && inv.status !== 'PAID' && inv.status !== 'CANCELLED' && (
        <p className="small muted" style={{ margin: 0 }}>
          Terlambat {inv.lateFee.days} hari · denda {rupiah(inv.lateFee.perDay)}/hari{inv.lateFee.graceDays ? `, tenggang ${inv.lateFee.graceDays} hari` : ''}{inv.lateFee.cap ? `, maks. ${rupiah(inv.lateFee.cap)}` : ''}. {inv.status === 'PENDING' ? 'Denda berhenti selama bukti diverifikasi.' : 'Dihitung ulang setiap hari pukul 00.05.'}
        </p>
      )}

      {inv.status === 'CANCELLED' && <div className="alert red small">Dibatalkan: {inv.cancelledReason}</div>}
      {inv.status === 'PAID' && <div className="alert ok small">Lunas {inv.paidAt ? dateTimeWib(inv.paidAt) : ''} · kuitansi {inv.receiptNo}</div>}
      {openApprovals.map((a) => (
        <div key={a.id} className="alert small" role="status">
          <span>
            <b>{a.number}</b> · {APPROVAL_LABEL[a.type] ?? a.type}{a.amount && a.type !== 'INVOICE_CANCELLATION' ? ` ${rupiah(a.amount)}` : ''} menunggu keputusan Owner — {a.reason}
          </span>
        </div>
      ))}

      {readOnly && (
        <div className="stack">
          <span className="readonly" style={{ alignSelf: 'flex-start' }}>Mode lihat</span>
          <p className="small muted" style={{ margin: 0 }}>Diskon, hapus denda, dan pembatalan yang diajukan staff muncul di halaman Persetujuan.</p>
          {canRole('approve') && <Link href="/persetujuan" className="btn sm" style={{ alignSelf: 'flex-start' }}>Buka Persetujuan</Link>}
        </div>
      )}

      {pending && pending.steps.length > 0 && (
        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12, gap: 8 }}>
          <h3 style={{ margin: 0, fontSize: 15 }}>Alur persetujuan {PAY_METHOD_LABEL[pending.method].toLowerCase()} {rupiah(pending.amount)}</h3>
          <ApprovalSteps steps={pending.steps} />
          {!inv.can.verify && <span className="small muted">{inv.verifyBlocked ?? (pending.waiting ? `Menunggu ${pending.waiting.name}. Anda akan bisa memutus bila tingkat Anda tiba.` : '')}</span>}
        </div>
      )}

      {inv.can.verify && pending && (
        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <h3 style={{ margin: 0, fontSize: 15 }}>{pending.waiting && pending.waiting.total > 1 ? `${pending.waiting.name} · tingkat ${pending.waiting.step} dari ${pending.waiting.total}` : `Verifikasi bukti transfer ${rupiah(pending.amount)}`}</h3>
          <span className="small muted">{pending.method === 'CASH' ? 'Dicatat' : 'Diunggah'} {pending.createdBy?.name ?? 'penghuni'} · {dateTimeWib(pending.createdAt)}</span>
          {pending.hasProof && <ProofPreview paymentId={pending.id} />}
          <label className="field">Alasan bila ditolak<input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Contoh: nominal tidak sesuai" /></label>
          <div className="row">
            <button className="btn danger" disabled={busy || rejectReason.trim().length < 5} onClick={() => verify.mutate({ paymentId: pending.id, ok: false })}>Tolak</button>
            <button className="btn primary" style={{ flex: 1 }} disabled={busy} onClick={() => verify.mutate({ paymentId: pending.id, ok: true })}>
              {verify.isPending ? 'Menyimpan…' : pending.waiting && pending.waiting.step < pending.waiting.total ? `Setujui → lanjut tingkat ${pending.waiting.step + 1}` : 'Setujui → Paid'}
            </button>
          </div>
        </div>
      )}

      {inv.can.pay && !form && (
        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <h3 style={{ margin: 0, fontSize: 15 }}>Catat pembayaran {rupiah(inv.total)}</h3>
          {inv.bank && <span className="small muted">Transfer ke {inv.bank.name} {inv.bank.accountNo} a.n. {inv.bank.accountName}</span>}
          <FileUpload key={`proof-${uploadKey}`} label="Bukti transfer (foto/PDF) atas nama tenant" purpose="payment_proof" accept="image/*,application/pdf" capture="environment" onChange={(ids) => setProof(ids[0])} />
          <div className="row">
            <button className="btn" disabled={!proof || busy} onClick={() => pay.mutate('TRANSFER')}>Kirim bukti transfer</button>
            <button
              className="btn primary"
              style={{ flex: 1 }}
              disabled={busy}
              onClick={() => {
                if (window.confirm(`Catat pembayaran tunai ${rupiah(inv.total)} untuk ${inv.number}?`)) pay.mutate('CASH');
              }}
            >
              {pay.isPending ? 'Menyimpan…' : 'Catat bayar tunai'}
            </button>
          </div>
        </div>
      )}

      {inv.can.adjust && (
        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          {form && form !== 'credit' ? (
            adjustForm(form)
          ) : (
            <div className="row" style={{ flexWrap: 'wrap' }}>
              {remainingFee > 0 && <button className="btn sm" onClick={() => openForm('waive')}>{inv.can.adjust === 'direct' ? ADJUST.waive.direct : ADJUST.waive.request}</button>}
              <button className="btn sm" onClick={() => openForm('discount')}>{inv.can.adjust === 'direct' ? ADJUST.discount.direct : ADJUST.discount.request}</button>
              <button className="btn sm danger" onClick={() => openForm('cancel')}>{inv.can.adjust === 'direct' ? ADJUST.cancel.direct : ADJUST.cancel.request}</button>
            </div>
          )}
        </div>
      )}

      {(inv.can.receipt || inv.can.creditNote) && (
        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          {form === 'credit' ? (
            adjustForm('credit')
          ) : (
            <div className="row">
              {inv.can.receipt && <button className="btn" disabled={receipt.isPending} onClick={() => receipt.mutate(inv)}>{receipt.isPending ? 'Membuat PDF…' : 'Cetak kuitansi'}</button>}
              {inv.can.creditNote && <button className="btn" onClick={() => openForm('credit')}>Buat credit note</button>}
            </div>
          )}
          {inv.status === 'PAID' && <p className="small muted" style={{ margin: 0 }}>Invoice lunas tidak bisa diubah. Koreksi dibuat sebagai credit note yang mengurangi invoice berikutnya.</p>}
        </div>
      )}

      {inv.creditNotes.length > 0 && (
        <div className="stack small">
          <b>Credit note</b>
          {inv.creditNotes.map((c) => (
            <span key={c.id}>
              {c.number} · {rupiah(c.amount)} — {c.reason}
              <br />
              <span className="muted">{c.appliedInvoice ? `Diterapkan ke ${c.appliedInvoice.number}` : 'Menunggu invoice berikutnya (atau dikembalikan saat check-out)'}</span>
            </span>
          ))}
        </div>
      )}

      {inv.payments.length > 0 && (
        <div className="stack small">
          <b>Riwayat pembayaran</b>
          {inv.payments.map((p) => (
            <div key={p.id} className="row between" style={{ borderBottom: '1px solid var(--row)', paddingBottom: 6, alignItems: 'flex-start' }}>
              <span>
                {PAY_METHOD_LABEL[p.method]} · {rupiah(p.amount)} · {dateTimeWib(p.createdAt)}
                <br />
                <span className="muted">
                  {PAYMENT_LABEL[p.status]}
                  {p.verifiedBy ? ` oleh ${p.verifiedBy.name}` : ''}
                  {p.rejectReason ? ` — ${p.rejectReason}` : ''}
                </span>
                {p.status !== 'PENDING' && p.steps.length > 1 && <ApprovalSteps steps={p.steps} compact />}
              </span>
              {p.hasProof && <button className="btn sm" onClick={() => void openUrl(`/payments/${p.id}/proof`).catch(fail)}>Bukti</button>}
            </div>
          ))}
        </div>
      )}

      {msg && <div className="alert ok small" role="status">{msg}</div>}
      {error && <div className="alert red small" role="alert">{error}</div>}
      <p className="small muted" style={{ margin: 0 }}>
        Kontrak <Link href={`/booking?k=${inv.contract.id}`}>{inv.contract.number}</Link>
      </p>
    </div>
  );
}

'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, downloadFile, errorMessage } from '@/lib/api/client';
import { INVOICE_BADGE } from '@/lib/api/billing';
import { CONTRACT_BADGE, CONTRACT_STATUS_LABEL, dmy, useContract, type ContractDetail } from '@/lib/api/tenant';
import { dateTimeWib, rupiah } from '@/lib/format';
import { Badge } from '@/components/ui';
import { ErrorState, Loading } from '@/components/states';
import FileUpload from '@/components/FileUpload';

/** Sisa waktu hold, diperbarui setiap 30 detik (T-12). */
export function HoldCountdown({ until }: { until: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const ms = Date.parse(until) - now;
  if (ms <= 0) return <span style={{ color: 'var(--red)', fontWeight: 600 }}>Hold habis — menunggu pembatalan otomatis</span>;
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return (
    <span style={{ fontWeight: 600, color: h < 3 ? 'var(--red)' : undefined }}>
      Sisa {h} j {m} m <span className="small muted">(s/d {dateTimeWib(until)})</span>
    </span>
  );
}

export function ContractSummaryBox({ s }: { s: ContractDetail['summary'] }) {
  return (
    <>
      <div className="sum">
        <span className="muted">Periode</span><span>{s.months} bulan, {dmy(s.startDate)} s/d {dmy(s.endDate)}</span>
        <span className="muted">Sewa bulanan</span><span>{rupiah(s.monthlyRent)}</span>
        <span className="muted">Sewa bulan pertama</span><span>{rupiah(s.firstMonthRent)}{s.discount ? ` (diskon ${rupiah(s.discount)})` : ''}</span>
        <span className="muted">Deposit</span><span>{rupiah(s.deposit)}</span>
        <span className="muted">Booking fee (dipotong)</span><span>− {rupiah(s.bookingFee)}</span>
        <span className="total">Dibayar sebelum check-in</span><span className="total">{rupiah(s.payBeforeCheckIn)}</span>
      </div>
      <p className="small muted" style={{ margin: 0 }}>Nilai kontrak {s.months} bulan: {rupiah(s.contractValue)}</p>
    </>
  );
}

/** Langkah 4 wizard & detail booking berjalan (S3-06, S3-07). */
export default function ContractPanel({ id }: { id: string }) {
  const qc = useQueryClient();
  const q = useContract(id);
  const [method, setMethod] = useState<'TRANSFER' | 'CASH'>('TRANSFER');
  const [proof, setProof] = useState<string>();
  const [signed, setSigned] = useState<string>();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [uploadKey, setUploadKey] = useState(0);

  const after = (m: string) => (c: ContractDetail) => {
    qc.setQueryData(['contract', id], c);
    void qc.invalidateQueries({ queryKey: ['contracts'] });
    void qc.invalidateQueries({ queryKey: ['rooms'] });
    void qc.invalidateQueries({ queryKey: ['tenants'] });
    setError('');
    setMsg(m);
    setUploadKey((k) => k + 1);
  };
  const fail = (e: unknown) => setError(errorMessage(e));
  const payFee = useMutation({
    mutationFn: () => api<ContractDetail>(`/contracts/${id}/pay-fee`, { method: 'POST', body: { method, ...(proof ? { proofFileId: proof } : {}) } }),
    onSuccess: after('Booking fee tercatat. Cetak PDF kontrak untuk ditandatangani tenant.'),
    onError: fail,
  });
  const sign = useMutation({
    mutationFn: () => api<ContractDetail>(`/contracts/${id}/signed`, { method: 'POST', body: { fileId: signed } }),
    onSuccess: after('Kontrak aktif. Kamar Reserved sampai check-in; invoice pertama sudah terbit.'),
    onError: fail,
  });
  const cancel = useMutation({
    mutationFn: () => api<ContractDetail>(`/contracts/${id}/cancel`, { method: 'POST', body: { reason } }),
    onSuccess: (c) => {
      setCancelling(false);
      after('Booking dibatalkan. Kamar kembali Available.')(c);
    },
    onError: fail,
  });
  const pdf = useMutation({ mutationFn: (c: ContractDetail) => downloadFile(`/contracts/${c.id}/pdf`, `${c.number}.pdf`), onError: fail });

  useEffect(() => {
    setMsg('');
    setError('');
    setCancelling(false);
  }, [id]);

  if (q.isPending) return <Loading rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const c = q.data;
  const open = c.status === 'HOLD' || c.status === 'AWAITING_SIGNATURE' || c.status === 'PENDING_APPROVAL';
  const canSign = c.status === 'AWAITING_SIGNATURE' || (c.status === 'HOLD' && c.bookingFee === 0);
  const pdfReady = !['PENDING_APPROVAL', 'CANCELLED', 'DRAFT'].includes(c.status);

  return (
    <div className="stack">
      <div className="row between">
        <div>
          <h2 style={{ margin: 0 }}>{c.number}</h2>
          <div className="small muted">
            {c.tenant.fullName} · Kamar {c.room.number} · {c.property.name}
          </div>
        </div>
        <Badge s={CONTRACT_BADGE[c.status]} label={CONTRACT_STATUS_LABEL[c.status]} />
      </div>

      {c.status === 'PENDING_APPROVAL' && (
        <div className="alert" role="status">
          Menunggu keputusan Owner{c.approval ? ` (${c.approval.number})` : ''}: {c.approval?.reason}. Kamar ditahan sampai diputus; setelah disetujui, masa hold dimulai.
        </div>
      )}
      {c.status === 'HOLD' && c.holdUntil && (
        <div className="alert">
          <div>Hold kamar: <HoldCountdown until={c.holdUntil} /></div>
          <div className="small muted">{c.bookingFee ? 'Booking batal otomatis bila booking fee belum dicatat saat hold habis.' : 'Tanpa booking fee: unggah kontrak bertanda tangan sebelum hold habis.'}</div>
        </div>
      )}
      {c.status === 'CANCELLED' && <div className="alert red">Booking batal: {c.cancelledReason}</div>}
      {c.status === 'ACTIVE' && <div className="alert ok">Kontrak aktif sejak {c.signedAt ? dateTimeWib(c.signedAt) : '—'}. Kamar Reserved sampai check-in tanggal {dmy(c.startDate)}.</div>}

      {c.status === 'HOLD' && c.bookingFee > 0 && c.canManage && (
        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <h3 style={{ margin: 0, fontSize: 15 }}>Catat booking fee {rupiah(c.bookingFee)}</h3>
          <div className="row">
            {(['TRANSFER', 'CASH'] as const).map((m) => (
              <label key={m} className="row small" style={{ gap: 6 }}>
                <input type="radio" name={`method-${id}`} checked={method === m} onChange={() => setMethod(m)} /> {m === 'TRANSFER' ? 'Transfer' : 'Tunai'}
              </label>
            ))}
          </div>
          {method === 'TRANSFER' && <FileUpload key={`proof-${uploadKey}`} label="Bukti transfer (opsional)" purpose="payment_proof" accept="image/*,application/pdf" onChange={(ids) => setProof(ids[0])} />}
          <div><button className="btn primary sm" disabled={payFee.isPending} onClick={() => payFee.mutate()}>{payFee.isPending ? 'Menyimpan…' : 'Catat pembayaran'}</button></div>
        </div>
      )}
      {c.bookingFeePaidAt && <p className="small muted" style={{ margin: 0 }}>Booking fee {rupiah(c.bookingFee)} dibayar {c.bookingFeeMethod === 'CASH' ? 'tunai' : 'transfer'} · {dateTimeWib(c.bookingFeePaidAt)}</p>}

      {pdfReady && (
        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <h3 style={{ margin: 0, fontSize: 15 }}>Tanda tangan kontrak</h3>
          <p className="small muted" style={{ margin: 0 }}>PDF dibuat dari template kontrak. Cetak, minta tenant menandatangani, lalu unggah hasil pindaian.</p>
          <div className="row">
            <button className="btn" disabled={pdf.isPending} onClick={() => pdf.mutate(c)}>{pdf.isPending ? 'Membuat PDF…' : 'Unduh PDF kontrak'}</button>
            {c.hasSignedFile && (
              <button className="btn" onClick={() => void api<{ url: string }>(`/contracts/${c.id}/signed-file`).then((r) => window.open(r.url, '_blank')).catch(fail)}>Lihat kontrak bertanda tangan</button>
            )}
          </div>
          {canSign && c.canManage && (
            <>
              <FileUpload key={`signed-${uploadKey}`} label="Kontrak bertanda tangan (PDF/foto)" purpose="contract_signed" accept="application/pdf,image/*" onChange={(ids) => setSigned(ids[0])} />
              <div><button className="btn primary sm" disabled={!signed || sign.isPending} onClick={() => sign.mutate()}>{sign.isPending ? 'Menyimpan…' : 'Aktifkan kontrak'}</button></div>
            </>
          )}
          {c.status === 'HOLD' && c.bookingFee > 0 && <p className="small muted" style={{ margin: 0 }}>Unggah kontrak bertanda tangan setelah booking fee dicatat.</p>}
        </div>
      )}

      {open && c.canManage && (
        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          {!cancelling ? (
            <div><button className="btn sm danger" onClick={() => setCancelling(true)}>Batalkan booking</button></div>
          ) : (
            <>
              <label className="field">Alasan pembatalan<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Contoh: calon penghuni batal pindah" /></label>
              <div className="row">
                <button className="btn sm danger" disabled={cancel.isPending || reason.trim().length < 5} onClick={() => cancel.mutate()}>Konfirmasi batal</button>
                <button className="btn sm" onClick={() => setCancelling(false)}>Kembali</button>
              </div>
            </>
          )}
        </div>
      )}
      {c.invoices.length > 0 && (
        <div className="stack small" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <b>Tagihan</b>
          {c.invoices.map((i) => (
            <div key={i.id} className="row between">
              <Link href={`/tagihan?i=${i.id}`}>{i.number}</Link>
              <span>
                {rupiah(i.total)} · jatuh tempo {dmy(i.dueDate)} <Badge s={INVOICE_BADGE[i.status]} />
              </span>
            </div>
          ))}
        </div>
      )}
      {msg && <div className="alert ok small" role="status">{msg}</div>}
      {error && <div className="alert red small" role="alert">{error}</div>}
      <p className="small muted" style={{ margin: 0 }}>
        Tenant: <Link href="/tenant">{c.tenant.fullName}</Link> · {c.tenant.nikMasked}
      </p>
    </div>
  );
}

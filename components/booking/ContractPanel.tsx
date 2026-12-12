'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, downloadFile, errorMessage } from '@/lib/api/client';
import { INVOICE_BADGE } from '@/lib/api/billing';
import { useRenewalTerms } from '@/lib/api/inspection';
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

/**
 * S5-06: perpanjangan kontrak. Kontrak lanjutan mulai di tanggal berakhir kontrak lama, harga kamar yang
 * berlaku saat itu, deposit dibawa, tanpa booking fee; aktif setelah kontrak bertanda tangan diunggah.
 */
function RenewBox({ c, onDone }: { c: ContractDetail; onDone: (r: ContractDetail) => void }) {
  const [open, setOpen] = useState(false);
  const [months, setMonths] = useState(c.renewalRequestMonths ?? 12);
  const [note, setNote] = useState('');
  const terms = useRenewalTerms(open ? c.id : undefined);
  const request = c.renewalRequestedAt && !c.renewal ? (
    <div className="alert small" role="status">
      Penghuni mengajukan perpanjangan <b>{c.renewalRequestMonths} bulan</b> dari portal ({dateTimeWib(c.renewalRequestedAt)}){c.renewalRequestNote ? `: “${c.renewalRequestNote}”` : ''}.
    </div>
  ) : null;
  const renew = useMutation({
    mutationFn: () => api<ContractDetail>(`/contracts/${c.id}/renew`, { method: 'POST', body: { months, ...(note.trim() ? { note: note.trim() } : {}) } }),
    onSuccess: (r) => {
      setOpen(false);
      onDone(r);
    },
  });
  if (!open) return <div className="stack" style={{ gap: 8 }}>{request}<div><button className="btn sm" onClick={() => setOpen(true)}>Perpanjang kontrak</button></div></div>;
  const t = terms.data;
  const pick = t?.previews.find((x) => x.months === months);
  return (
    <div className="stack" role="dialog" aria-label="Perpanjang kontrak">
      <h3 style={{ margin: 0, fontSize: 15 }}>Perpanjang kontrak</h3>
      {request}
      {terms.isPending ? <Loading rows={2} /> : terms.error ? <ErrorState error={terms.error} /> : t && (
        <>
          <label className="field">Durasi
            <select value={months} onChange={(e) => setMonths(Number(e.target.value))}>
              {t.previews.map((x) => <option key={x.months} value={x.months}>{x.months} bulan (s/d {dmy(x.endDate)})</option>)}
            </select>
          </label>
          <div className="sum">
            <span className="muted">Mulai</span><span>{dmy(t.startDate)}</span>
            <span className="muted">Sewa bulanan</span><span>{rupiah(t.monthlyRent)}{t.monthlyRent !== t.previousRent ? ` (sebelumnya ${rupiah(t.previousRent)})` : ''}</span>
            <span className="muted">Deposit</span><span>{rupiah(t.deposit)} dibawa, tidak ditagih lagi</span>
            <span className="muted">Jatuh tempo</span><span>tanggal {t.dueDay}</span>
            {pick && (<><span className="total">Nilai kontrak</span><span className="total">{rupiah(pick.contractValue)}</span></>)}
          </div>
          <label className="field">Catatan (opsional)<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></label>
          <div className="row">
            <button className="btn primary sm" disabled={renew.isPending} onClick={() => renew.mutate()}>{renew.isPending ? 'Menyimpan…' : 'Buat kontrak perpanjangan'}</button>
            <button className="btn sm" onClick={() => setOpen(false)}>Batal</button>
          </div>
          <p className="small muted" style={{ margin: 0 }}>Kontrak baru menunggu tanda tangan. Setelah diunggah, invoice pertama terbit dan kontrak lanjut otomatis di tanggal mulai tanpa check-out/check-in.</p>
        </>
      )}
      {renew.error && <div className="alert red small" role="alert">{errorMessage(renew.error)}</div>}
    </div>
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
      {c.status === 'ACTIVE' && (
        <div className="alert ok">
          {c.renewedFrom
            ? `Perpanjangan aktif. Berjalan otomatis mulai ${dmy(c.startDate)} setelah ${c.renewedFrom.number} berakhir.`
            : `Kontrak aktif sejak ${c.signedAt ? dateTimeWib(c.signedAt) : '—'}. Kamar Reserved sampai check-in tanggal ${dmy(c.startDate)}.`}{' '}
          {!c.renewedFrom && <Link href={`/checkin?c=${c.id}&k=in`}>Buka check-in</Link>}
        </div>
      )}
      {c.renewedFrom && <p className="small muted" style={{ margin: 0 }}>Perpanjangan dari <Link href={`/booking?k=${c.renewedFrom.id}`}>{c.renewedFrom.number}</Link> · deposit dibawa.</p>}
      {c.status === 'RUNNING' && (
        <div className="stack" style={{ borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          {c.renewal ? (
            <p className="small" style={{ margin: 0 }}>
              Diperpanjang: <Link href={`/booking?k=${c.renewal.id}`}>{c.renewal.number}</Link> <Badge s={CONTRACT_BADGE[c.renewal.status]} label={CONTRACT_STATUS_LABEL[c.renewal.status]} />
            </p>
          ) : (
            c.canManage && (
              <RenewBox
                c={c}
                onDone={(r) => {
                  void qc.invalidateQueries({ queryKey: ['contract', id] });
                  void qc.invalidateQueries({ queryKey: ['contracts'] });
                  setError('');
                  setMsg(`Kontrak perpanjangan ${r.number} dibuat. Buka kontrak itu untuk cetak PDF dan unggah setelah ditandatangani.`);
                }}
              />
            )
          )}
          {(!c.renewal || c.renewal.status === 'AWAITING_SIGNATURE') && <p className="small muted" style={{ margin: 0 }}>Berakhir {dmy(c.endDate)}. <Link href={`/checkin?c=${c.id}&k=out`}>Buka check-out</Link></p>}
        </div>
      )}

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

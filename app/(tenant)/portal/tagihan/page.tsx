'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Badge, PageHead } from '@/components/ui';
import { QueryState } from '@/components/states';
import { downloadFile, errorMessage, fetchBlob, saveBlob } from '@/lib/api/client';
import { usePortalInvoices, useSubmitProof, type PortalBank, type PortalInvoice, type PortalPayMethod, type PortalQris } from '@/lib/api/portal';
import { dmy } from '@/lib/api/tenant';
import { uploadProof } from '@/lib/api/upload';
import { dateTimeWib, rupiah } from '@/lib/format';

const cap = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,application/pdf';

/** Gambar QRIS merchant properti: ditampilkan langsung dan bisa diunduh untuk dipindai dari galeri. */
function QrisCard({ qris, total }: { qris: PortalQris; total: number }) {
  const img = useQuery({ queryKey: ['portal', 'qris'], queryFn: () => fetchBlob('/portal/qris'), staleTime: 5 * 60_000 });
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!img.data) return;
    const u = URL.createObjectURL(img.data);
    setSrc(u);
    return () => URL.revokeObjectURL(u);
  }, [img.data]);
  const ext = img.data?.type.split('/')[1]?.replace('jpeg', 'jpg') ?? 'png';
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="qris-box">
        {img.error ? <span className="small" style={{ color: 'var(--red)' }}>{errorMessage(img.error)}</span> : src ? <img src={src} alt={`QRIS ${qris.propertyName}`} /> : <span className="small muted">Memuat QRIS…</span>}
      </div>
      <button type="button" className="btn" disabled={!img.data} onClick={() => img.data && saveBlob(img.data, `QRIS-${qris.propertyCode}.${ext}`)}>Unduh QRIS</button>
      <ol className="small pay-steps">
        <li>Buka aplikasi m-banking atau e-wallet, pilih <b>Scan QRIS</b> (atau unggah gambar QRIS yang sudah diunduh).</li>
        <li>Masukkan nominal <b>{rupiah(total)}</b> persis sesuai tagihan.</li>
        <li>Simpan bukti pembayaran, lalu unggah di bawah.</li>
      </ol>
    </div>
  );
}

/** Unggah bukti transfer/QRIS → invoice Pending (S7-04). */
function ProofForm({ inv, method }: { inv: PortalInvoice; method: PortalPayMethod }) {
  const submit = useSubmitProof();
  const [file, setFile] = useState<File | null>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [error, setError] = useState('');
  const send = async () => {
    if (!file) return;
    setError('');
    setPct(0);
    try {
      const up = await uploadProof(file, setPct);
      await submit.mutateAsync({ id: inv.id, proofFileId: up.fileId, method });
      setFile(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPct(null);
    }
  };
  const busy = pct !== null || submit.isPending;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <label className="field">
        {method === 'QRIS' ? 'Bukti pembayaran QRIS (foto atau PDF)' : 'Bukti transfer (foto atau PDF)'}
        <input type="file" accept={ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} disabled={busy} />
      </label>
      {pct !== null && <progress max={100} value={pct} aria-label="Progres unggah" style={{ width: '100%' }} />}
      {error && <div className="alert red small" role="alert">{error}</div>}
      <button type="button" className="btn primary" disabled={!file || busy} onClick={() => void send()}>
        {busy ? 'Mengirim…' : `Kirim bukti bayar ${rupiah(inv.total)}`}
      </button>
    </div>
  );
}

function Detail({ inv, bank, qris }: { inv: PortalInvoice; bank: PortalBank | null; qris: PortalQris | null }) {
  const [dlError, setDlError] = useState('');
  const [method, setMethod] = useState<PortalPayMethod>(bank || !qris ? 'TRANSFER' : 'QRIS');
  const receipt = () =>
    downloadFile(`/portal/invoices/${inv.id}/receipt`, `${inv.receiptNo ?? inv.number}.pdf`).catch((e) => setDlError(errorMessage(e)));
  const rejected = inv.lastPayment?.status === 'REJECTED' && inv.canPay ? inv.lastPayment : null;
  return (
    <div className="card stack">
      <div className="row between"><h2>{inv.number}</h2><Badge s={cap(inv.status)} label={inv.statusLabel} /></div>
      <div className="small muted">{inv.periodLabel} · kamar {inv.room} · jatuh tempo {dmy(inv.dueDate)}{inv.lateDays > 0 && inv.canPay ? ` · terlambat ${inv.lateDays} hari` : ''}</div>
      <dl className="dl">
        {inv.lines.map((l, i) => (
          <div key={i} style={{ display: 'contents' }}>
            <dt>{l.label}{l.description && l.description !== l.label ? <span className="small muted"> · {l.description}</span> : null}</dt>
            <dd>{rupiah(l.amount)}</dd>
          </div>
        ))}
      </dl>
      <div className="row between total"><b>Total</b><b>{rupiah(inv.total)}</b></div>

      {rejected && (
        <div className="alert red small" role="alert">
          Bukti pembayaran sebelumnya ditolak: {rejected.rejectReason ?? '-'}. Silakan bayar sesuai total di atas dan unggah ulang buktinya.
        </div>
      )}
      {inv.canPay && (
        <>
          <h3 style={{ margin: '4px 0 0' }}>Metode pembayaran</h3>
          <div className="pay-methods" role="radiogroup" aria-label="Metode pembayaran">
            <button type="button" role="radio" aria-checked={method === 'TRANSFER'} className={'pay-method' + (method === 'TRANSFER' ? ' on' : '')} onClick={() => setMethod('TRANSFER')}>
              <b>Transfer Bank</b><span className="small muted">{bank ? `${bank.name} · ${bank.accountNo}` : 'Rekening belum diatur'}</span>
            </button>
            <button type="button" role="radio" aria-checked={method === 'QRIS'} disabled={!qris} className={'pay-method' + (method === 'QRIS' ? ' on' : '')} onClick={() => setMethod('QRIS')}>
              <b>QRIS</b><span className="small muted">{qris ? 'Semua m-banking & e-wallet' : 'Belum tersedia'}</span>
            </button>
          </div>
          {method === 'TRANSFER' ? (
            <div className="alert small">
              {bank ? (
                <>Transfer <b>{rupiah(inv.total)}</b> ke <b>{bank.name} {bank.accountNo}</b> a.n. <b>{bank.accountName}</b>, lalu unggah bukti di bawah.</>
              ) : (
                <>Rekening tujuan belum diatur. Hubungi pengelola untuk instruksi pembayaran.</>
              )}
            </div>
          ) : (
            qris && <QrisCard qris={qris} total={inv.total} />
          )}
          <ProofForm inv={inv} method={method} />
        </>
      )}
      {inv.status === 'PENDING' && (
        <div className="alert small" role="status">
          Bukti terkirim{inv.lastPayment ? ` ${dateTimeWib(inv.lastPayment.createdAt)}` : ''}. Pengelola akan memverifikasi paling lama 1×24 jam.
        </div>
      )}
      {inv.status === 'PAID' && (
        <>
          <div className="small muted">Lunas{inv.paidAt ? ` ${dateTimeWib(inv.paidAt)}` : ''} · kuitansi {inv.receiptNo}</div>
          <button type="button" className="btn" onClick={() => void receipt()}>Unduh kuitansi (PDF)</button>
          {dlError && <div className="alert red small" role="alert">{dlError}</div>}
        </>
      )}
    </div>
  );
}

function TagihanSaya() {
  const q = usePortalInvoices();
  const params = useSearchParams();
  const router = useRouter();
  const selectedParam = params.get('i');
  const select = (id: string) => router.replace(`/portal/tagihan?i=${id}`, { scroll: false });
  return (
    <>
      <PageHead title="Tagihan saya" sub="Rincian tagihan, cara bayar (transfer bank atau QRIS), dan kuitansi" />
      <QueryState query={q} empty={{ when: (d) => d.items.length === 0, title: 'Belum ada tagihan', hint: 'Tagihan bulanan terbit otomatis sebelum jatuh tempo.' }}>
        {(d) => {
          // Default: tagihan terbuka yang paling dulu jatuh tempo, lalu yang terbaru.
          const open = d.items.filter((i) => i.canPay).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
          const inv = d.items.find((i) => i.id === selectedParam) ?? open[0] ?? d.items[0];
          return (
            <section className="grid g3" style={{ alignItems: 'start' }}>
              <div className="card span2 table-wrap">
                <table>
                  <caption className="sr-only">Daftar tagihan</caption>
                  <thead><tr><th>Invoice</th><th>Periode</th><th>Jatuh tempo</th><th>Jumlah</th><th>Status</th></tr></thead>
                  <tbody>
                    {d.items.map((i) => (
                      <tr key={i.id} className={'click' + (i.id === inv.id ? ' sel' : '')} onClick={() => select(i.id)} aria-selected={i.id === inv.id}>
                        <td style={{ fontWeight: 600 }}>
                          <button type="button" onClick={() => select(i.id)} style={{ all: 'unset', cursor: 'pointer' }}>{i.number}</button>
                        </td>
                        <td>{i.periodLabel}</td>
                        <td>{dmy(i.dueDate)}</td>
                        <td>{rupiah(i.total)}</td>
                        <td><Badge s={cap(i.status)} label={i.statusLabel} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Detail key={inv.id} inv={inv} bank={d.bank} qris={d.qris} />
            </section>
          );
        }}
      </QueryState>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <TagihanSaya />
    </Suspense>
  );
}

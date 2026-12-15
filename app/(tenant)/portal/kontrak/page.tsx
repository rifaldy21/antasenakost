'use client';
import { useState } from 'react';
import { PageHead } from '@/components/ui';
import { QueryState } from '@/components/states';
import { downloadFile, errorMessage } from '@/lib/api/client';
import { usePortalContract, useRequestRenewal, type PortalContract } from '@/lib/api/portal';
import { dmy } from '@/lib/api/tenant';
import { dateTimeWib, rupiah } from '@/lib/format';
import { FacilityList } from '@/components/room/facilities';
import { Gallery } from '@/components/room/Gallery';

/** Tata tertib umum. Belum disimpan per properti; ubah di sini sampai ada pengaturannya. */
const RULES = [
  'Jam tenang pukul 22.00–06.00.',
  'Tamu menginap wajib lapor pengelola, maksimal 2 malam per bulan.',
  'Dilarang merokok di dalam kamar dan membawa hewan peliharaan.',
  'Kerusakan fasilitas akibat kelalaian penghuni ditanggung penghuni.',
  'Pemberitahuan tidak memperpanjang kontrak paling lambat 30 hari sebelum berakhir.',
];

const METER: Record<PortalContract['room']['meterType'], string> = {
  TOKEN: 'Listrik token (beli sendiri)',
  POSTPAID: 'Listrik pascabayar, ditagih sesuai meter',
  INCLUDED: 'Listrik termasuk sewa',
};

/** S7-05: ajukan perpanjangan dari portal; pengelola yang membuat kontrak lanjutan. */
function Renewal({ c }: { c: PortalContract }) {
  const req = useRequestRenewal();
  const [months, setMonths] = useState(c.months && c.renewalMonths.includes(c.months) ? c.months : 6);
  const [note, setNote] = useState('');
  if (c.renewal)
    return (
      <div className="alert small" role="status">
        Kontrak sudah diperpanjang ({c.renewal.number}): {dmy(c.renewal.startDate)} – {dmy(c.renewal.endDate)}, {rupiah(c.renewal.monthlyRent)}/bulan · {c.renewal.statusLabel}.
      </div>
    );
  if (c.renewalRequest)
    return (
      <div className="alert small" role="status">
        Pengajuan perpanjangan {c.renewalRequest.months} bulan terkirim {dateTimeWib(c.renewalRequest.requestedAt)}. Pengelola akan menghubungi Anda untuk kontrak baru.
      </div>
    );
  if (!c.canRequestRenewal)
    return <p className="small muted">Perpanjangan bisa diajukan setelah check-in.</p>;
  return (
    <form
      className="stack"
      style={{ gap: 8 }}
      onSubmit={(e) => {
        e.preventDefault();
        req.mutate({ months, note: note.trim() || undefined });
      }}
    >
      <h3 style={{ margin: 0, fontSize: 15 }}>Ajukan perpanjangan</h3>
      <label className="field">
        Durasi
        <select value={months} onChange={(e) => setMonths(Number(e.target.value))}>
          {c.renewalMonths.map((m) => <option key={m} value={m}>{m} bulan</option>)}
        </select>
      </label>
      <label className="field">
        Catatan untuk pengelola (opsional)
        <textarea rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {req.error && <div className="alert red small" role="alert">{errorMessage(req.error)}</div>}
      <button type="submit" className="btn primary" disabled={req.isPending}>{req.isPending ? 'Mengirim…' : 'Ajukan perpanjangan'}</button>
      <p className="small muted" style={{ margin: 0 }}>Harga sewa perpanjangan mengikuti harga kamar yang berlaku saat kontrak lanjutan dimulai. Deposit dibawa.</p>
    </form>
  );
}

export default function Kontrak() {
  const q = usePortalContract();
  const [dlError, setDlError] = useState('');
  const [downloading, setDownloading] = useState(false);
  return (
    <QueryState query={q}>
      {(c) => {
        const pdf = async () => {
          setDlError('');
          setDownloading(true);
          await downloadFile('/portal/contract/pdf', `${c.number}.pdf`).catch((e) => setDlError(errorMessage(e)));
          setDownloading(false);
        };
        return (
          <>
            <PageHead title="Kontrak saya" sub={`${c.property.name} · ${c.property.address}, ${c.property.city}`}>
              <button type="button" className="btn" disabled={downloading} onClick={() => void pdf()}>{downloading ? 'Menyiapkan…' : 'Unduh kontrak (PDF)'}</button>
            </PageHead>
            {dlError && <div className="alert red small" role="alert">{dlError}</div>}
            <section className="card room-showcase">
              <Gallery urls={(c.room.photos ?? []).map((x) => x.url)} alt={`Kamar ${c.room.number}`} />
              <div className="stack" style={{ gap: 12 }}>
                <div>
                  <div className="room-preview-kicker">{c.room.type} · {c.property.name}</div>
                  <h2 className="room-preview-title">Kamar {c.room.number}</h2>
                  <p className="small muted" style={{ margin: '4px 0 0' }}>
                    {c.status === 'ACTIVE' ? `Check-in mulai ${dmy(c.startDate)} pukul ${c.property.checkInTime}. Berikut foto dan fasilitas kamar Anda.` : 'Foto dan fasilitas kamar Anda.'}
                  </p>
                </div>
                <div className="room-specs">
                  <div><span>Luas</span><b>{c.room.area} m²</b></div>
                  <div><span>Lantai</span><b>{c.room.floor}</b></div>
                  <div><span>Listrik</span><b>{{ TOKEN: 'Token', POSTPAID: 'Pascabayar', INCLUDED: 'Termasuk sewa' }[c.room.meterType]}</b></div>
                </div>
                <h3 className="room-preview-sub">Fasilitas kamar</h3>
                <FacilityList items={c.room.facilities} />
              </div>
            </section>
            <section className="grid g2" style={{ alignItems: 'start' }}>
              <div className="card stack">
                <h2>Detail kontrak</h2>
                <dl className="dl">
                  <dt>Nomor</dt><dd>{c.number} · {c.statusLabel}</dd>
                  <dt>Kamar</dt><dd>{c.room.number} · {c.room.type} · {c.room.area} m² · lantai {c.room.floor}</dd>
                  <dt>Mulai</dt><dd>{dmy(c.startDate)}</dd>
                  <dt>Berakhir</dt><dd>{dmy(c.endDate)}{c.daysLeft >= 0 ? ` (${c.daysLeft} hari lagi)` : ''}</dd>
                  <dt>Sewa bulanan</dt><dd>{rupiah(c.monthlyRent)}, jatuh tempo tiap tanggal {c.dueDay}</dd>
                  <dt>Denda</dt><dd>{c.lateFeePerDay ? `${rupiah(c.lateFeePerDay)} per hari keterlambatan` : 'Tidak ada'}</dd>
                  <dt>Deposit</dt><dd>{rupiah(c.deposit)} (dikembalikan saat check-out setelah dipotong kerusakan/tunggakan)</dd>
                  <dt>Listrik</dt><dd>{METER[c.room.meterType]}</dd>
                  <dt>Check-in / out</dt><dd>{c.property.checkInTime} / {c.property.checkOutTime}</dd>
                  {c.bank && <><dt>Rekening</dt><dd>{c.bank.name} {c.bank.accountNo} a.n. {c.bank.accountName}</dd></>}
                </dl>
                <Renewal c={c} />
              </div>
              <div className="card stack">
                <h2>Tata tertib</h2>
                <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8 }}>{RULES.map((r) => <li key={r}>{r}</li>)}</ol>
              </div>
            </section>
          </>
        );
      }}
    </QueryState>
  );
}

'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '@/lib/api/client';
import { useProperties } from '@/lib/api/property';
import { periodLabel, periodOf, shiftPeriod, useMeterSheet, type MeterRow, type MeterSheet } from '@/lib/api/billing';
import { dmy, todayWib } from '@/lib/api/tenant';
import { rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { EmptyState, ErrorState, Loading } from '@/components/states';
import PropertyFilter from '@/components/PropertyFilter';
import FileUpload from '@/components/FileUpload';
import { useRole } from '@/components/RoleProvider';

const METER_LABEL = { TOKEN: 'Token prabayar — tidak ditagih', INCLUDED: 'Listrik termasuk sewa — tidak ditagih', POSTPAID: 'Pascabayar' } as const;

/** Satu kamar: angka akhir + foto meter, disimpan per baris agar aman dipakai sambil berkeliling. */
function MeterCard({ row, sheet }: { row: MeterRow; sheet: MeterSheet }) {
  const qc = useQueryClient();
  const [end, setEnd] = useState(row.reading ? String(row.reading.endKwh) : '');
  const [start, setStart] = useState('');
  const [photo, setPhoto] = useState<string>();
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const startKwh = row.reading?.startKwh ?? row.prevEndKwh ?? (start === '' ? null : Number(start));
  const endKwh = end === '' ? null : Number(end);
  const usage = startKwh !== null && endKwh !== null ? endKwh - startKwh : null;
  const backwards = usage !== null && usage < 0;
  const tariff = sheet.electricityTariff ?? 0;
  const save = useMutation({
    mutationFn: () =>
      api('/meter-readings', {
        method: 'POST',
        body: {
          roomId: row.room.id,
          period: sheet.period,
          endKwh,
          ...(row.prevEndKwh === null && !row.reading ? { startKwh } : {}),
          ...(photo ? { photoId: photo } : {}),
        },
      }),
    onSuccess: () => {
      setError('');
      setSaved(true);
      void qc.invalidateQueries({ queryKey: ['meter-sheet'] });
      void qc.invalidateQueries({ queryKey: ['invoices'] });
      void qc.invalidateQueries({ queryKey: ['invoice'] });
    },
    onError: (e) => setError(errorMessage(e)),
  });

  if (!row.billed)
    return (
      <div className="card row between small" style={{ padding: 12, opacity: 0.7 }}>
        <b>Kamar {row.room.number}</b>
        <span className="muted">{METER_LABEL[row.room.meterType]}</span>
      </div>
    );

  const editable = sheet.canRecord && !row.locked && !!sheet.electricityTariff;
  return (
    <div className="card stack" style={{ padding: 12, borderLeft: `4px solid ${row.missing ? 'var(--red)' : row.reading ? '#15803d' : 'var(--line)'}` }}>
      <div className="row between">
        <span>
          <b>Kamar {row.room.number}</b>
          <span className="small muted"> · {row.tenant ?? 'tidak ditagih periode ini'}</span>
        </span>
        {row.reading ? <span className="chip" style={{ background: '#dcfce7', color: '#166534' }}>Tercatat</span> : row.missing ? <span className="chip" style={{ background: '#fee2e2', color: '#991b1b' }}>Belum dicatat</span> : null}
      </div>
      {row.billing && <span className="small muted">Invoice terbit {dmy(row.billing.issueDate)} · jatuh tempo {dmy(row.billing.dueDate)}{row.invoice ? ` · ${row.invoice.number}` : ''}</span>}
      <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
        {row.prevEndKwh === null && !row.reading ? (
          <label className="field" style={{ flex: 1, minWidth: 110 }}>
            Angka awal (kWh)
            <input inputMode="numeric" value={start} disabled={!editable} onChange={(e) => setStart(e.target.value.replace(/\D/g, ''))} placeholder="Pencatatan pertama" />
          </label>
        ) : (
          <span className="small" style={{ flex: 1, minWidth: 110 }}>
            <span className="muted">Angka sebelumnya</span>
            <br />
            <b>{startKwh} kWh</b>
          </span>
        )}
        <label className="field" style={{ flex: 1, minWidth: 110 }}>
          Angka akhir (kWh)
          <input inputMode="numeric" value={end} disabled={!editable} onChange={(e) => { setEnd(e.target.value.replace(/\D/g, '')); setSaved(false); }} aria-invalid={backwards} />
        </label>
      </div>
      {usage !== null && (
        <span className="small" style={{ color: backwards ? 'var(--red)' : undefined }}>
          {backwards ? 'Angka akhir lebih kecil dari angka sebelumnya — periksa lagi meter.' : `${usage} kWh × ${rupiah(tariff)} = ${rupiah(usage * tariff)}${sheet.waterFlatFee ? ` + air ${rupiah(sheet.waterFlatFee)}` : ''}`}
        </span>
      )}
      {editable && (
        <>
          <FileUpload label={row.reading?.photoId ? 'Ganti foto meter (opsional)' : 'Foto meter'} purpose="meter_photo" capture="environment" onChange={(ids) => setPhoto(ids[0])} />
          <div className="row">
            <button className="btn primary sm" disabled={endKwh === null || startKwh === null || backwards || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? 'Menyimpan…' : row.reading ? 'Simpan perubahan' : 'Simpan'}
            </button>
            {saved && <span className="small" style={{ color: '#166534' }}>Tersimpan{row.invoice ? `; ${row.invoice.number} diperbarui` : ''}.</span>}
          </div>
        </>
      )}
      {row.locked && <span className="small muted">Terkunci: {row.invoice && row.invoice.status !== 'UNPAID' && row.invoice.status !== 'OVERDUE' ? `invoice ${row.invoice.number} sudah dibayar/diverifikasi` : 'periode berikutnya sudah dicatat'}.</span>}
      {error && <div className="alert red small" role="alert">{error}</div>}
    </div>
  );
}

/** S4-02: input meter massal per lantai (FR T-03). */
export default function MeterPage() {
  const { def, can } = useRole();
  const params = useSearchParams();
  const props = useProperties();
  const current = periodOf(todayWib());
  const periods = [shiftPeriod(current, -1), current, shiftPeriod(current, 1)];
  const [period, setPeriod] = useState(shiftPeriod(current, 1));
  const [floor, setFloor] = useState<number | 'all'>('all');
  const [onlyMissing, setOnlyMissing] = useState(false);

  const recordable = (props.data ?? []).filter((p) => def.scope.includes(p.code));
  const code = params.get('p');
  const property = recordable.find((p) => p.code === code) ?? recordable.find((p) => can('payment.verify', p.code)) ?? recordable[0];
  const sheet = useMeterSheet(property?.id, period);
  const rows = useMemo(() => {
    const all = sheet.data?.rows ?? [];
    return all.filter((r) => (floor === 'all' || r.room.floor === floor) && (!onlyMissing || r.missing));
  }, [sheet.data, floor, onlyMissing]);
  const floors = [...new Set((sheet.data?.rows ?? []).map((r) => r.room.floor))].sort((a, b) => a - b);

  return (
    <>
      <PageHead title="Catat meter listrik & air" sub="Angka akhir meter per kamar, sebelum invoice periode tersebut terbit">
        {recordable.length > 1 && <PropertyFilter options={recordable.map((p) => ({ id: p.code, name: p.name }))} value={property?.code ?? ''} />}
        <Link href="/tagihan" className="btn">Kembali ke tagihan</Link>
      </PageHead>
      <div className="tabs" role="tablist" aria-label="Periode invoice">
        {periods.map((p) => (
          <button key={p} role="tab" aria-selected={period === p} className={'tab' + (period === p ? ' on' : '')} onClick={() => setPeriod(p)}>
            Tagihan {periodLabel(p)}
          </button>
        ))}
      </div>
      {props.isPending || (sheet.isPending && !!property) ? <Loading /> : props.error ? <ErrorState error={props.error} onRetry={() => void props.refetch()} /> : sheet.error ? <ErrorState error={sheet.error} onRetry={() => void sheet.refetch()} /> : !sheet.data ? (
        <EmptyState title="Tidak ada properti." />
      ) : (
        <div className="stack">
          <div className="card row between" style={{ flexWrap: 'wrap', gap: 12 }}>
            <span className="small">
              Tarif listrik <b>{sheet.data.electricityTariff ? `${rupiah(sheet.data.electricityTariff)}/kWh` : 'belum diatur'}</b> · air <b>{sheet.data.waterFlatFee ? `${rupiah(sheet.data.waterFlatFee)}/bulan` : 'tidak ditagih'}</b>
            </span>
            <span className="small" style={{ color: sheet.data.missingCount ? 'var(--red)' : undefined, fontWeight: 600 }}>
              {sheet.data.missingCount ? `${sheet.data.missingCount} kamar belum dicatat${sheet.data.nextIssueDate ? ` · invoice pertama terbit ${dmy(sheet.data.nextIssueDate)}` : ''}` : 'Semua kamar yang ditagih sudah dicatat'}
            </span>
          </div>
          {!sheet.data.electricityTariff && (
            <div className="alert red small">Atur tarif listrik per kWh di pengaturan properti sebelum mencatat meter.</div>
          )}
          {!sheet.data.canRecord && <span className="readonly" style={{ alignSelf: 'flex-start' }}>Mode lihat · {def.label}</span>}
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <div className="tabs" role="tablist" aria-label="Lantai" style={{ margin: 0 }}>
              {(['all', ...floors] as const).map((f) => (
                <button key={f} role="tab" aria-selected={floor === f} className={'tab' + (floor === f ? ' on' : '')} onClick={() => setFloor(f)}>
                  {f === 'all' ? 'Semua lantai' : `Lantai ${f}`}
                </button>
              ))}
            </div>
            <label className="row small" style={{ gap: 6 }}>
              <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} /> Hanya yang belum dicatat
            </label>
          </div>
          {rows.length === 0 ? (
            <EmptyState title={onlyMissing ? 'Semua kamar di lantai ini sudah dicatat.' : 'Tidak ada kamar.'} />
          ) : (
            <div className="grid g3">
              {rows.map((r) => <MeterCard key={`${r.room.id}-${period}`} row={r} sheet={sheet.data} />)}
            </div>
          )}
        </div>
      )}
    </>
  );
}

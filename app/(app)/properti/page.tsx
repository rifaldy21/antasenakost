'use client';
import Link from 'next/link';
import { useQueries } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { useProperties, type PropertyDetail, type PropertySettings } from '@/lib/api/property';
import { rupiah } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { QueryState } from '@/components/states';
import { useRole } from '@/components/RoleProvider';

const money = (v: number | null, empty = '—') => (v === null ? empty : rupiah(v));

/** Baris tabel "Pengaturan default per properti" (P-01–P-09 + parameter tambahan). */
const SETTING_ROWS: [string, (s: PropertySettings) => string][] = [
  ['Check-in / check-out', (s) => `${s.checkInTime} / ${s.checkOutTime}`],
  ['Masa hold booking', (s) => `${s.holdHours} jam`],
  ['Jatuh tempo', (s) => `Tanggal ${s.dueDay}`],
  ['Invoice terbit sebelum jatuh tempo', (s) => `${s.invoiceLeadDays} hari`],
  ['Denda keterlambatan', (s) => `${rupiah(s.lateFeePerDay)} / hari`],
  ['Masa tenggang denda', (s) => (s.lateFeeGraceDays ? `${s.lateFeeGraceDays} hari` : 'Tidak ada')],
  ['Batas maksimal denda', (s) => money(s.lateFeeCap, 'Tanpa batas')],
  ['Deposit standar', (s) => rupiah(s.defaultDeposit)],
  ['Batas diskon tanpa approval Owner', (s) => rupiah(s.discountCap)],
  ['Refund tanpa approval sampai', (s) => money(s.refundApprovalCap, 'Semua perlu approval')],
  ['Target pendapatan bulanan', (s) => money(s.monthlyTarget, 'Belum diatur')],
  ['Rekening', (s) => (s.accountNo ? `${s.bankName} ${s.accountNo} a.n. ${s.accountName}` : '—')],
];

export default function Properti() {
  const { def, can } = useRole();
  const manage = can('property.manage');
  const list = useProperties();
  const details = useQueries({
    queries: (list.data ?? []).map((p) => ({ queryKey: ['property', p.id], queryFn: () => api<PropertyDetail>(`/properties/${p.id}`) })),
  });

  return (
    <>
      <PageHead title="Properti" sub="Lokasi kost yang dikelola Antasena Tropical">
        {manage ? <Link className="btn primary" href="/properti/baru">+ Tambah properti</Link> : <span className="readonly">Mode lihat · {def.label}</span>}
      </PageHead>
      <QueryState query={list} empty={{ when: (d) => d.length === 0, title: 'Belum ada properti dalam cakupan Anda' }}>
        {(props) => (
          <>
            <section className="grid g2">
              {props.map((p) => (
                <article key={p.id} className="card stack">
                  <div className="row between">
                    <h2 style={{ fontSize: 18 }}>{p.name} <span className="small muted">({p.code})</span></h2>
                    <span className="chip" style={{ background: 'var(--sand)', color: 'var(--wood-dark)' }}>{p.occupancy.occupied}/{p.occupancy.total} terisi</span>
                  </div>
                  <dl className="dl">
                    <dt>Alamat</dt><dd>{p.address}, {p.city}{p.mapsUrl && <> · <a href={p.mapsUrl} target="_blank" rel="noreferrer">Peta</a></>}</dd>
                    <dt>PIC</dt><dd>{p.pic?.name ?? '—'}{p.phone ? ` · ${p.phone}` : ''}</dd>
                    <dt>Lantai / kamar</dt><dd>{p.floors} lantai · {p.occupancy.total} dari kapasitas {p.roomCapacity} kamar</dd>
                    <dt>Fasilitas</dt><dd>{p.facilities.join(' · ') || '—'}</dd>
                    <dt>Check-in / out</dt><dd>{p.checkInTime} / {p.checkOutTime}</dd>
                    <dt>Status kamar</dt>
                    <dd className="small">{p.occupancy.byStatus.AVAILABLE} kosong · {p.occupancy.byStatus.RESERVED} dipesan · {p.occupancy.byStatus.MAINTENANCE} perbaikan · {p.occupancy.byStatus.CLEANING} dibersihkan</dd>
                  </dl>
                  <div className="row">
                    <Link className="btn" href={`/kamar?p=${p.code}`}>Lihat kamar</Link>
                    {can('room.create', p.code) && <Link className="btn" href={`/kamar/atur?p=${p.code}`}>Pengaturan kamar</Link>}
                    {manage && <Link className="btn" href={`/properti/${p.id}/ubah`}>Edit properti</Link>}
                  </div>
                </article>
              ))}
            </section>
            <section className="card stack">
              <h2>Pengaturan default per properti</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Pengaturan</th>
                      {props.map((p) => (
                        <th key={p.id}>
                          {p.name.replace('Kost Living ', '')}
                          {manage && <> · <Link className="small" href={`/properti/${p.id}/ubah#pengaturan`}>Ubah</Link></>}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {SETTING_ROWS.map(([label, fmt]) => (
                      <tr key={label}>
                        <td>{label}</td>
                        {props.map((p, i) => {
                          const s = details[i]?.data?.settings;
                          return <td key={p.id}>{s ? fmt(s) : details[i]?.error ? '!' : '…'}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </QueryState>
    </>
  );
}

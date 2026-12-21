'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useProperties } from '@/lib/api/property';
import {
  INVOICE_BADGE,
  INVOICE_TAB_LABEL,
  INVOICE_TABS,
  useInvoiceCounts,
  useInvoiceSchedule,
  useInvoices,
  type ApiInvoiceStatus,
} from '@/lib/api/billing';
import { dmy } from '@/lib/api/tenant';
import { rupiah } from '@/lib/format';
import { Badge, PageHead } from '@/components/ui';
import { EmptyState, ErrorState, Loading } from '@/components/states';
import PropertyFilter from '@/components/PropertyFilter';
import InvoicePanel from '@/components/billing/InvoicePanel';
import { useRole } from '@/components/RoleProvider';

const PAGE_SIZE = 20;
const short = (name: string) => name.replace('Kost Living ', '');

/** FR-M7-14: jadwal terbit invoice berikutnya. */
function Schedule({ propertyId, onClose }: { propertyId?: string; onClose: () => void }) {
  const q = useInvoiceSchedule(propertyId);
  return (
    <div className="card stack" role="region" aria-label="Jadwal terbit invoice">
      <div className="row between">
        <h2 style={{ margin: 0 }}>Jadwal terbit invoice</h2>
        <button className="btn sm" onClick={onClose}>Tutup</button>
      </div>
      {q.isPending ? <Loading rows={2} /> : q.error ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : q.data.length === 0 ? (
        <p className="small muted" style={{ margin: 0 }}>Tidak ada kontrak berjalan.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Terbit</th><th>Periode</th><th>Jatuh tempo</th><th>Jumlah invoice</th></tr></thead>
            <tbody>
              {q.data.map((r) => (
                <tr key={r.issueDate + r.period}>
                  <td style={{ fontWeight: 600 }}>{dmy(r.issueDate)}</td>
                  <td>{r.periodLabel}</td>
                  <td>{r.dueDates.map(dmy).join(', ')}</td>
                  <td>{r.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted" style={{ margin: 0 }}>Invoice terbit otomatis setiap hari pukul 00.05 WIB, H-n sebelum jatuh tempo sesuai pengaturan properti. Catat meter listrik sebelum tanggal terbit.</p>
    </div>
  );
}

export default function Tagihan() {
  const { def, can } = useRole();
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const props = useProperties();
  const code = params.get('p') ?? 'all';
  const sel = code !== 'all' && def.scope.includes(code) ? code : 'all';
  // ME = pembayaran yang menunggu persetujuan saya (tingkat persetujuan saya sedang aktif).
  const [tab, setTab] = useState<'ALL' | 'ME' | ApiInvoiceStatus>(params.get('f') === 'me' ? 'ME' : 'ALL');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [showSchedule, setShowSchedule] = useState(false);
  const selected = params.get('i') ?? undefined;

  useEffect(() => {
    const t = setTimeout(() => setQ(qInput.trim()), 300);
    return () => clearTimeout(t);
  }, [qInput]);
  // Invoice terakhir yang dibuka tetap tampil walau keluar dari daftar (mis. setelah disetujui di tab "Menunggu saya").
  const [sticky, setSticky] = useState<string>();
  useEffect(() => { setPage(1); setSticky(undefined); }, [tab, q, sel]);

  const propertyId = sel === 'all' ? undefined : props.data?.find((p) => p.code === sel)?.id;
  const filter = { property: propertyId, q: q || undefined };
  const list = useInvoices({ ...filter, status: tab === 'ALL' || tab === 'ME' ? undefined : tab, awaiting: tab === 'ME' ? 'me' : undefined, page, pageSize: PAGE_SIZE });
  const counts = useInvoiceCounts(filter);
  const mine = useInvoices({ ...filter, awaiting: 'me', page: 1, pageSize: 1 });
  const mineCount = mine.data?.meta.total ?? 0;
  const select = (id: string) => {
    const next = new URLSearchParams(params.toString());
    next.set('i', id);
    router.replace(`${path}?${next.toString()}`, { scroll: false });
  };

  const options = (props.data ?? []).map((p) => ({ id: p.code, name: p.name }));
  const items = list.data?.items ?? [];
  const current = selected ?? items[0]?.id ?? sticky;
  useEffect(() => { if (current) setSticky(current); }, [current]);

  return (
    <>
      <PageHead title="Tagihan & Pembayaran" sub="Invoice terbit otomatis sebelum jatuh tempo · denda dihitung per hari">
        {options.length > 0 && <PropertyFilter options={options} value={sel} />}
        {can('payment.verify') && <Link href={`/tagihan/meter${sel !== 'all' ? `?p=${sel}` : ''}`} className="btn">Catat meter</Link>}
        <button className="btn" onClick={() => setShowSchedule((v) => !v)} aria-expanded={showSchedule}>Jadwal invoice</button>
      </PageHead>
      {showSchedule && <div style={{ marginBottom: 16 }}><Schedule propertyId={propertyId} onClose={() => setShowSchedule(false)} /></div>}
      <div className="tabs" role="tablist" aria-label="Status invoice">
        {(mineCount > 0 || tab === 'ME') && (
          <button role="tab" aria-selected={tab === 'ME'} className={'tab' + (tab === 'ME' ? ' on' : '')} onClick={() => setTab('ME')} title="Pembayaran yang menunggu persetujuan Anda">
            Menunggu saya {mineCount}
          </button>
        )}
        {INVOICE_TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={'tab' + (tab === t ? ' on' : '')} onClick={() => setTab(t)}>
            {INVOICE_TAB_LABEL[t]} {counts.data ? counts.data[t] : ''}
          </button>
        ))}
      </div>
      <section className="grid g3" style={{ alignItems: 'start' }}>
        <div className="card span2 stack" style={{ padding: 8 }}>
          <label className="field" style={{ padding: '4px 8px 0' }}>
            <span className="sr-only">Cari</span>
            <input type="search" value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Cari no. invoice, nama tenant, atau no. kamar" />
          </label>
          {list.isPending ? <Loading /> : list.error ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : items.length === 0 ? (
            <EmptyState title="Tidak ada invoice." hint={q ? 'Coba kata kunci lain.' : undefined} />
          ) : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>No. invoice</th><th>Tenant</th><th>Kamar</th><th>Jatuh tempo</th><th>Total</th><th>Status</th></tr></thead>
                <tbody>
                  {items.map((i) => (
                    <tr key={i.id} className={'click' + (i.id === current ? ' sel' : '')} onClick={() => select(i.id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && select(i.id)}>
                      <td className="small">{i.number}</td>
                      <td style={{ fontWeight: 600 }}>{i.tenant.fullName}</td>
                      <td>{i.room.number}{sel === 'all' && options.length > 1 ? <span className="small muted"> · {short(i.property.name)}</span> : null}</td>
                      <td>
                        {dmy(i.dueDate)}
                        {i.status === 'OVERDUE' && i.lateDays > 0 && <span className="small" style={{ color: 'var(--red)' }}> · {i.lateDays} hr</span>}
                      </td>
                      <td style={{ fontWeight: 600 }}>{rupiah(i.total)}</td>
                      <td>
                        <Badge s={INVOICE_BADGE[i.status]} />
                        {i.status === 'PENDING' && i.approval && i.approval.total > 1 && <span className="small muted" style={{ display: 'block', marginTop: 2 }}>{i.approval.step}/{i.approval.total} · {i.approval.name}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {list.data && list.data.meta.totalPages > 1 && (
            <div className="row between small" style={{ padding: '0 8px 4px' }}>
              <span className="muted">Halaman {list.data.meta.page} dari {list.data.meta.totalPages} · {list.data.meta.total} invoice</span>
              <div className="row">
                <button className="btn sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Sebelumnya</button>
                <button className="btn sm" disabled={page >= list.data.meta.totalPages} onClick={() => setPage((p) => p + 1)}>Berikutnya</button>
              </div>
            </div>
          )}
        </div>
        <aside className="card stack" aria-label="Detail invoice">
          {current ? <InvoicePanel id={current} /> : <p className="small muted" style={{ margin: 0 }}>Pilih invoice untuk melihat rincian.</p>}
        </aside>
      </section>
    </>
  );
}

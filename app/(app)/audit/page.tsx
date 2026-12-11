'use client';
import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, apiPage } from '@/lib/api/client';
import type { AuditRow, PropertyRef } from '@/lib/api/access';
import { dateTimeWib } from '@/lib/format';
import { PageHead } from '@/components/ui';
import { QueryState } from '@/components/states';

const PAGE_SIZE = 25;

function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const json = (v: unknown) => (v === null || v === undefined ? '—' : JSON.stringify(v, null, 2));

export default function Audit() {
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [property, setProperty] = useState('');
  const properties = useQuery({ queryKey: ['properties'], queryFn: () => api<PropertyRef[]>('/properties') });
  const [page, setPage] = useState(1);
  const search = useDebounced(q);
  useEffect(() => setPage(1), [search, from, to, property]);

  const query = useQuery({
    queryKey: ['audit-logs', search, from, to, property, page],
    queryFn: () => apiPage<AuditRow>('/audit-logs', { query: { q: search, from, to, property, page, pageSize: PAGE_SIZE } }),
    placeholderData: keepPreviousData,
  });
  const meta = query.data?.meta;

  return (
    <>
      <PageHead title="Audit log" sub="Jejak perubahan data penting: harga, pembayaran, status kamar, blacklist, dan hak akses. Tidak bisa diubah atau dihapus.">
        <button className="btn" onClick={() => window.print()}>Cetak</button>
      </PageHead>
      <section className="card stack">
        <div className="row" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label className="field" style={{ flex: '1 1 260px', maxWidth: 360 }}>Cari pengguna, aksi, atau data<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="mis. Budi, harga, INV-" /></label>
          <label className="field">Properti
            <select value={property} onChange={(e) => setProperty(e.target.value)}>
              <option value="">Semua properti</option>
              {properties.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="field">Dari<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} max={to || undefined} /></label>
          <label className="field">Sampai<input type="date" value={to} onChange={(e) => setTo(e.target.value)} min={from || undefined} /></label>
        </div>
        <QueryState query={query} empty={{ when: (d) => d.items.length === 0, title: 'Tidak ada catatan yang cocok' }}>
          {({ items }) => (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Waktu (WIB)</th><th>Pengguna</th><th>Aksi</th><th>Data</th><th>Properti</th></tr></thead>
                <tbody>
                  {items.map((r) => (
                    <tr key={r.id}>
                      <td className="small" style={{ whiteSpace: 'nowrap' }}>{dateTimeWib(r.at)}</td>
                      <td style={{ fontWeight: 600 }}>{r.actorLabel}</td>
                      <td>{r.action}</td>
                      <td>
                        {r.summary}
                        {(r.before !== null || r.after !== null) && (
                          <details className="small">
                            <summary className="muted" style={{ cursor: 'pointer' }}>Sebelum / sesudah</summary>
                            <div className="grid g2" style={{ gap: 8 }}>
                              <pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{json(r.before)}</pre>
                              <pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{json(r.after)}</pre>
                            </div>
                          </details>
                        )}
                      </td>
                      <td>{r.property?.code ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </QueryState>
        {meta && meta.totalPages > 1 && (
          <div className="row between small">
            <span className="muted">Halaman {meta.page} dari {meta.totalPages} · {meta.total} catatan</span>
            <div className="row">
              <button className="btn sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Sebelumnya</button>
              <button className="btn sm" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>Berikutnya</button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

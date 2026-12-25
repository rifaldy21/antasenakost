'use client';
import { useState } from 'react';
import { useTicketKpi, type TicketKpi as Kpi, type TicketKpiRow } from '@/lib/api/ticket';
import { ErrorState, Loading } from './states';

const nf = (n: number | null, suffix = '') => (n === null ? '—' : `${n.toLocaleString('id-ID')}${suffix}`);
/** Jam → "5,5 jam" atau "2,1 hari" agar mudah dibaca. */
const dur = (h: number | null) => (h === null ? '—' : h < 48 ? `${nf(h)} jam` : `${nf(Math.round((h / 24) * 10) / 10)} hari`);
const thisMonth = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit' }).format(new Date());
const monthLabel = (m: string) => new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T00:00:00Z`));

function Cards({ r }: { r: Omit<TicketKpiRow, 'assignee'> }) {
  return (
    <section className="grid g4 kpi-grid" aria-label="KPI penyelesaian">
      <div className="card"><div className="kpi-label">Selesai</div><div className="kpi-value">{r.resolved}</div><div className="small muted">dari {r.assigned} tugas masuk bulan ini</div></div>
      <div className="card"><div className="kpi-label">Masih dikerjakan</div><div className="kpi-value" style={{ color: r.overdue ? 'var(--red)' : undefined }}>{r.open}</div><div className="small muted">{r.overdue ? `${r.overdue} lewat batas SLA` : 'tidak ada yang lewat SLA'}</div></div>
      <div className="card"><div className="kpi-label">Rata-rata penyelesaian</div><div className="kpi-value">{dur(r.avgResolveHours)}</div><div className="small muted">tepat SLA {nf(r.onTimePct, '%')}</div></div>
      <div className="card"><div className="kpi-label">Kepuasan penghuni</div><div className="kpi-value">{r.rating !== null ? `${nf(r.rating)} ★` : '—'}</div><div className="small muted">dari {r.ratingCount} penilaian</div></div>
    </section>
  );
}

function Table({ d }: { d: Kpi }) {
  return (
    <div className="card table-wrap">
      <table>
        <thead><tr><th>Petugas</th><th>Tugas masuk</th><th>Selesai</th><th>Masih dikerjakan</th><th>Penyelesaian</th><th>Rata-rata waktu</th><th>Tepat SLA</th><th>Rating</th></tr></thead>
        <tbody>
          {d.rows.map((r) => (
            <tr key={r.assignee.id}>
              <td style={{ fontWeight: 600 }}>{r.assignee.name}</td>
              <td>{r.assigned}</td>
              <td>{r.resolved}</td>
              <td>{r.open}{r.overdue ? <span className="small" style={{ color: 'var(--red)', display: 'block' }}>{r.overdue} lewat SLA</span> : null}</td>
              <td>{nf(r.completionPct, '%')}</td>
              <td>{dur(r.avgResolveHours)}</td>
              <td>{nf(r.onTimePct, '%')}</td>
              <td>{r.rating !== null ? `${nf(r.rating)} ★ (${r.ratingCount})` : '—'}</td>
            </tr>
          ))}
          {d.rows.length === 0 && <tr><td colSpan={8} className="muted">Belum ada keluhan yang ditugaskan pada periode ini.</td></tr>}
        </tbody>
        {d.rows.length > 1 && (
          <tfoot><tr style={{ fontWeight: 600 }}><td>Total</td><td>{d.total.assigned}</td><td>{d.total.resolved}</td><td>{d.total.open}</td><td>{nf(d.total.completionPct, '%')}</td><td>{dur(d.total.avgResolveHours)}</td><td>{nf(d.total.onTimePct, '%')}</td><td>{d.total.rating !== null ? `${nf(d.total.rating)} ★` : '—'}</td></tr></tfoot>
        )}
      </table>
    </div>
  );
}

/**
 * KPI penyelesaian tugas keluhan per bulan. Penugas/pemantau melihat tabel semua petugas;
 * teknisi melihat kartu KPI miliknya sendiri. `compact` = tanpa pemilih bulan (dashboard).
 */
export default function TicketKpi({ propertyId, enabled = true, compact = false }: { propertyId?: string; enabled?: boolean; compact?: boolean }) {
  const [month, setMonth] = useState(thisMonth);
  const q = useTicketKpi(propertyId, month, enabled);
  const d = q.data;
  const mine = d?.scope === 'MINE';
  return (
    <section className="stack" aria-label="Kinerja penyelesaian keluhan">
      <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h2 style={{ margin: 0 }}>{mine ? 'Kinerja saya' : 'Kinerja petugas'} · {monthLabel(month)}</h2>
        {!compact && (
          <label className="row small" style={{ gap: 6 }}>Periode
            <input type="month" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ padding: '6px 8px', border: '1px solid var(--line)', borderRadius: 8 }} />
          </label>
        )}
      </div>
      {q.isPending ? <Loading rows={2} /> : q.error ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : d && (mine ? <Cards r={d.rows[0] ?? d.total} /> : <Table d={d} />)}
      {!compact && <p className="small muted" style={{ margin: 0 }}>Tugas masuk = keluhan bulan ini yang ditugaskan. Selesai = ditandai selesai bulan ini. Tepat SLA = selesai sebelum batas waktu sesuai urgensi. Penyelesaian = selesai ÷ (selesai + masih dikerjakan).</p>}
    </section>
  );
}

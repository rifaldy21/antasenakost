'use client';
import Link from 'next/link';
import { useTicketSummary } from '@/lib/api/ticket';
import { ErrorState, Loading } from './states';
import { PriorityTag, SlaTag, TicketBadge } from './TicketParts';

/** Ringkasan keluhan aktif untuk dashboard (S8-02.2), mengikuti filter properti. */
export default function TicketSummary({ propertyId, enabled = true }: { propertyId?: string; enabled?: boolean }) {
  const q = useTicketSummary(propertyId, enabled);
  const d = q.data;
  return (
    <div className="card stack">
      <div className="row between">
        <h2>Keluhan penghuni</h2>
        <Link href="/keluhan" className="small">Buka ({d?.counts.ACTIVE ?? '…'})</Link>
      </div>
      {q.isPending ? <Loading rows={2} /> : q.error ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : d && (
        <>
          {(d.slaBreached > 0 || d.emergencyActive > 0) && (
            <div className="alert red small" role="status">
              {d.emergencyActive > 0 && <>{d.emergencyActive} darurat aktif. </>}
              {d.slaBreached > 0 && <>{d.slaBreached} melewati batas respons.</>}
            </div>
          )}
          {d.latest.length === 0 && <p className="small muted" style={{ margin: 0 }}>Tidak ada keluhan aktif.</p>}
          {d.latest.slice(0, 4).map((t) => (
            <Link key={t.id} href={`/keluhan?t=${t.id}`} className="row between" style={{ textDecoration: 'none', color: 'var(--ink)', borderBottom: '1px solid var(--row)', paddingBottom: 8 }}>
              <span className="small">
                <b>{t.title}</b>
                <span className="muted" style={{ display: 'block' }}>Kamar {t.room.number} {t.property.name.replace('Kost Living ', '')} · <PriorityTag p={t.priority} /> · <SlaTag due={t.slaDueAt} breached={t.slaBreached} active /></span>
              </span>
              <TicketBadge s={t.status} />
            </Link>
          ))}
          {d.rating.average !== null && <span className="small muted">Kepuasan rata-rata {d.rating.average.toLocaleString('id-ID')} ★ dari {d.rating.count} laporan</span>}
        </>
      )}
    </div>
  );
}

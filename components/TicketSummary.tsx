'use client';
import Link from 'next/link';
import { useTickets } from '@/lib/tickets';
import { PriorityTag, TicketBadge } from './TicketParts';

/** Ringkasan keluhan aktif untuk dashboard, mengikuti filter properti. */
export default function TicketSummary({ scope }: { scope: string[] }) {
  const { list } = useTickets();
  const active = list.filter((t) => scope.includes(t.propertyId) && !['Selesai', 'Ditutup'].includes(t.status));
  return (
    <div className="card stack">
      <div className="row between"><h2>Keluhan penghuni</h2><Link href="/keluhan" className="small">Buka ({active.length})</Link></div>
      {active.length === 0 && <p className="small muted" style={{ margin: 0 }}>Tidak ada keluhan aktif.</p>}
      {active.slice(0, 4).map((t) => (
        <Link key={t.id} href="/keluhan" className="row between" style={{ textDecoration: 'none', color: 'var(--ink)', borderBottom: '1px solid var(--row)', paddingBottom: 8 }}>
          <span className="small"><b>{t.title}</b><span className="muted" style={{ display: 'block' }}>Kamar {t.room} {t.propertyId === 'BGR' ? 'Bogor' : 'Ciledug'} · <PriorityTag p={t.priority} /></span></span>
          <TicketBadge s={t.status} />
        </Link>
      ))}
    </div>
  );
}

'use client';
import type { Ticket, TicketPriority, TicketStatus } from '@/lib/tickets';

const STATUS_COLOR: Record<TicketStatus, [string, string]> = {
  Baru: ['#FDE2E2', '#B91C1C'], Diproses: ['#FCEFD6', '#8A5A12'], 'Menunggu suku cadang': ['#EDE7F6', '#5B3E96'], Selesai: ['#E3F0DF', '#3F6B37'], Ditutup: ['#ECE6DE', '#5C4A3B'],
};
const PRIO_COLOR: Record<TicketPriority, string> = { Darurat: '#B91C1C', Tinggi: '#B45309', Sedang: '#7A4A2A', Rendah: '#6E5B4A' };

export function TicketBadge({ s }: { s: TicketStatus }) {
  const [bg, fg] = STATUS_COLOR[s];
  return <span className="chip" style={{ background: bg, color: fg, whiteSpace: 'nowrap' }}>{s}</span>;
}
export function PriorityTag({ p }: { p: TicketPriority }) {
  return <span className="small" style={{ fontWeight: 700, color: PRIO_COLOR[p] }}>{p === 'Darurat' ? '● ' : ''}{p}</span>;
}
export function TicketTimeline({ t }: { t: Ticket }) {
  return (
    <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
      {t.updates.map((u, i) => (
        <li key={i} className="small"><b>{u.by}</b> <span className="muted">· {u.at}</span><div>{u.text}</div></li>
      ))}
    </ol>
  );
}

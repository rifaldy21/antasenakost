'use client';
import { dateTimeWib } from '@/lib/format';
import { PRIORITY_LABEL, STATUS_LABEL, slaText, type TicketPriority, type TicketStatus, type TicketUpdate } from '@/lib/api/ticket';

const STATUS_COLOR: Record<TicketStatus, [string, string]> = {
  NEW: ['#FDE2E2', '#B91C1C'],
  IN_PROGRESS: ['#FCEFD6', '#8A5A12'],
  WAITING_PARTS: ['#EDE7F6', '#5B3E96'],
  RESOLVED: ['#E3F0DF', '#3F6B37'],
  CLOSED: ['#ECE6DE', '#5C4A3B'],
};
const PRIO_COLOR: Record<TicketPriority, string> = { EMERGENCY: '#B91C1C', HIGH: '#B45309', MEDIUM: '#7A4A2A', LOW: '#6E5B4A' };

export function TicketBadge({ s }: { s: TicketStatus }) {
  const [bg, fg] = STATUS_COLOR[s];
  return <span className="chip" style={{ background: bg, color: fg, whiteSpace: 'nowrap' }}>{STATUS_LABEL[s]}</span>;
}

export function PriorityTag({ p }: { p: TicketPriority }) {
  return <span className="small" style={{ fontWeight: 700, color: PRIO_COLOR[p] }}>{p === 'EMERGENCY' ? '● ' : ''}{PRIORITY_LABEL[p]}</span>;
}

/** Penanda SLA (S8-04.3): merah bila batas respons terlewat dan tiket masih aktif. */
export function SlaTag({ due, breached, active }: { due: string; breached: boolean; active: boolean }) {
  if (!active) return null;
  return breached ? (
    <span className="chip" style={{ background: '#FDE2E2', color: '#B91C1C', whiteSpace: 'nowrap' }} title={`Batas respons ${dateTimeWib(due)}`}>SLA {slaText(due)}</span>
  ) : (
    <span className="small muted" title={`Batas respons ${dateTimeWib(due)}`}>SLA {slaText(due)}</span>
  );
}

const KIND_COLOR = { TENANT: 'var(--ink)', STAFF: 'var(--wood)', SYSTEM: 'var(--ink-2)' } as const;

export function TicketTimeline({ updates }: { updates: TicketUpdate[] }) {
  return (
    <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
      {updates.map((u) => (
        <li key={u.id} className="small">
          <b style={{ color: KIND_COLOR[u.kind] }}>{u.by}</b> <span className="muted">· {dateTimeWib(u.at)}</span>
          <div>{u.text}</div>
        </li>
      ))}
    </ol>
  );
}

import type { ReactNode } from 'react';
import type { InvoiceStatus, RoomStatus, TenantStatus } from '@/lib/data';

const C: Record<string, [string, string]> = {
  Available: ['#dcfce7', '#166534'], Reserved: ['#dbeafe', '#1e40af'], Occupied: ['#f1e4cf', '#5e3820'], Maintenance: ['#fef3c7', '#92400e'], Cleaning: ['#ede9fe', '#5b21b6'],
  Active: ['#f1e4cf', '#5e3820'], Checked_out: ['#eadfcf', '#4f3f31'], Blacklisted: ['#fee2e2', '#991b1b'],
  Paid: ['#dcfce7', '#166534'], Unpaid: ['#eadfcf', '#4f3f31'], Pending: ['#fef3c7', '#92400e'], Overdue: ['#fee2e2', '#991b1b'], Cancelled: ['#eadfcf', '#4f3f31'],
};

/** `s` menentukan warna; `label` (opsional) mengganti teks, mis. status kontrak dalam Bahasa Indonesia. */
export function Badge({ s, label }: { s: RoomStatus | TenantStatus | InvoiceStatus | string; label?: string }) {
  const [bg, fg] = C[s] ?? ['#eadfcf', '#4f3f31'];
  return <span className="chip" style={{ background: bg, color: fg }}>{label ?? s.replace('_', ' ')}</span>;
}

export const roomColors: Record<RoomStatus, { bg: string; bd: string }> = {
  Available: { bg: '#dcfce7', bd: '#15803d' }, Reserved: { bg: '#dbeafe', bd: '#1d4ed8' }, Occupied: { bg: '#f1e4cf', bd: '#7a4a2a' }, Maintenance: { bg: '#fef3c7', bd: '#b45309' }, Cleaning: { bg: '#ede9fe', bd: '#6d28d9' },
};

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      {children && <div className="row">{children}</div>}
    </div>
  );
}

export function Icon({ d, size = 20 }: { d: string; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
}

export const icons = {
  home: 'M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  bed: 'M3 18v-8a2 2 0 0 1 2-2h5v6h11v4M3 14h18M7 11h.01',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  bill: 'M4 5h16v14H4zM4 10h16M8 15h4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5',
  check: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  doc: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 13h6M9 17h6',
  tool: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z',
  key: 'M15 7a4 4 0 1 1-3.9 5H3v3h3v3h3v-3h2.1A4 4 0 0 1 15 7z',
};

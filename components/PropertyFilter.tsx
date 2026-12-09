'use client';
import { usePathname, useRouter } from 'next/navigation';

/** Filter properti lewat parameter URL ?p=. Halaman membaca searchParams.p. */
export default function PropertyFilter({ options, value }: { options: { id: string; name: string }[]; value: string }) {
  const router = useRouter();
  const path = usePathname();
  if (options.length < 2) return <span className="chip" style={{ background: 'var(--sand)', color: 'var(--wood-dark)' }}>{options[0]?.name}</span>;
  const go = (v: string) => router.push(v === 'all' ? path : `${path}?p=${v}`);
  return (
    <div className="tabs" role="tablist" aria-label="Filter properti" style={{ margin: 0 }}>
      {[{ id: 'all', name: 'Semua properti' }, ...options].map((o) => (
        <button key={o.id} role="tab" aria-selected={value === o.id} className={'tab' + (value === o.id ? ' on' : '')} onClick={() => go(o.id)}>{o.name.replace('Kost Living ', '')}</button>
      ))}
    </div>
  );
}

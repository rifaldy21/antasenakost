'use client';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSearch } from '@/lib/api/report';
import { errorMessage } from '@/lib/api/client';
import { rupiah } from '@/lib/format';
import { Icon, icons } from './ui';

type Hit = { key: string; group: string; title: string; sub: string; href: string };

/**
 * Pencarian global di topbar (S6-06): kamar, tenant, kontrak, invoice dalam cakupan pengguna.
 * Panah atas/bawah memilih, Enter membuka, Esc menutup. Tombol "/" memfokuskan kolom.
 */
export default function GlobalSearch({ placeholder }: { placeholder: string }) {
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) && !el.isContentEditable) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const res = useSearch(q);
  const hits = useMemo<Hit[]>(() => {
    const d = res.data;
    if (!d || q.length < 2) return [];
    return [
      ...d.rooms.map((r) => ({ key: 'r' + r.id, group: 'Kamar', title: `Kamar ${r.number}`, sub: `${r.property.name} · lantai ${r.floor} · ${r.status}`, href: r.href })),
      ...d.tenants.map((t) => ({ key: 't' + t.id, group: 'Tenant', title: t.fullName, sub: t.phone, href: t.href })),
      ...d.contracts.map((c) => ({ key: 'c' + c.id, group: 'Kontrak', title: c.number, sub: `${c.tenant} · Kamar ${c.room} · ${c.statusLabel}`, href: c.href })),
      ...d.invoices.map((i) => ({ key: 'i' + i.id, group: 'Invoice', title: i.number, sub: `${i.tenant} · ${rupiah(i.total)} · ${i.statusLabel}`, href: i.href })),
    ];
  }, [res.data, q]);
  useEffect(() => setActive(0), [hits]);

  const go = (h: Hit) => {
    setOpen(false);
    setText('');
    input.current?.blur();
    router.push(h.href);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, hits.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && hits[active]) {
      e.preventDefault();
      go(hits[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
      input.current?.blur();
    }
  };

  const show = open && text.trim().length >= 2;
  const listId = `${id}-list`;
  return (
    <div style={{ position: 'relative', flex: '1 1 280px' }}>
      <label className="search" style={{ width: '100%' }}>
        <Icon d={icons.search} size={18} />
        <input
          ref={input}
          type="search"
          aria-label="Cari"
          role="combobox"
          aria-expanded={show}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={show && hits[active] ? `${id}-${hits[active].key}` : undefined}
          placeholder={placeholder}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
        />
      </label>
      {show && (
        <div id={listId} role="listbox" aria-label="Hasil pencarian" className="card" style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, zIndex: 50, padding: 6, maxHeight: 420, overflowY: 'auto', boxShadow: '0 12px 32px rgba(40, 25, 10, .18)' }}>
          {res.isPending || (res.isFetching && !hits.length) ? (
            <p className="small muted" style={{ margin: 8 }}>Mencari…</p>
          ) : res.error ? (
            <p className="small" style={{ margin: 8, color: 'var(--red)' }}>{errorMessage(res.error)}</p>
          ) : !hits.length ? (
            <p className="small muted" style={{ margin: 8 }}>Tidak ada hasil untuk “{q}”.</p>
          ) : (
            hits.map((h, i) => (
              <div key={h.key}>
                {(i === 0 || hits[i - 1].group !== h.group) && <div className="small muted" style={{ padding: '6px 8px 2px', textTransform: 'uppercase', letterSpacing: '.06em', fontSize: 11 }}>{h.group}</div>}
                <div
                  id={`${id}-${h.key}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => go(h)}
                  onMouseEnter={() => setActive(i)}
                  style={{ padding: '8px 10px', borderRadius: 8, cursor: 'pointer', background: i === active ? 'var(--sand)' : 'transparent' }}
                >
                  <b style={{ fontSize: 14 }}>{h.title}</b>
                  <div className="small muted">{h.sub}</div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

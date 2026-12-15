'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { properties } from '@/lib/data';
import { useRole } from './RoleProvider';
import { Icon, icons } from './ui';

const isActive = (path: string, href: string) => path === href || (href !== '/portal' && path.startsWith(href + '/'));

export function Sidebar() {
  const path = usePathname();
  const { def } = useRole();
  const props = properties.filter((p) => def.scope.includes(p.id));
  return (
    <nav className="sidebar" aria-label="Menu utama">
      <div className="brand">
        <img src="/emblem.png" alt="Emblem Antasena Tropical" />
        <div><div className="name">Antasena</div><div className="sub">— Tropical —</div></div>
      </div>
      <div className="role-pill">{def.label}</div>
      {def.id !== 'tenant' && (
        <div className="stack" style={{ gap: 6, padding: '0 6px' }}>
          <span style={{ fontSize: 11, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--champ-soft)' }}>{def.id === 'staff' ? 'Ditugaskan di' : 'Akses properti'}</span>
          {props.map((p) => (
            <span key={p.id} className="prop-select" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              {p.name.replace('Kost Living ', '')}
              {def.id === 'staff' && <span style={{ fontSize: 11, color: 'var(--champ-soft)' }}>{(def.assign?.find((x) => x.propertyId === p.id)?.perms.length ?? 0) >= 9 ? 'penuh' : 'terbatas'}</span>}
            </span>
          ))}
        </div>
      )}
      {def.nav.map((g) => (
        <div className="nav-group" key={g.name}>
          <div className="nav-title">{g.name}</div>
          {g.items.map((it) => (
            <Link key={it.href} href={it.href} className={'nav-link' + (isActive(path, it.href) ? ' active' : '')} aria-current={isActive(path, it.href) ? 'page' : undefined}>
              {it.label}{it.badge ? <span className="nav-badge">{it.badge}</span> : null}
            </Link>
          ))}
        </div>
      ))}
      <div className="user-card">
        <div className="avatar" aria-hidden="true">{def.initials}</div>
        <div><div style={{ fontWeight: 600 }}>{def.user}</div><div style={{ color: 'var(--champ-soft)', fontSize: 12 }}>{def.title}</div></div>
        <a href="/logout" style={{ marginLeft: 'auto', color: 'var(--champ-soft)', fontSize: 12 }}>Keluar</a>
      </div>
    </nav>
  );
}

export function BottomNav() {
  const path = usePathname();
  const { def } = useRole();
  return (
    <nav className="bottom-nav" aria-label="Navigasi" style={{ gridTemplateColumns: `repeat(${def.mobile.length}, minmax(0, 1fr))` }}>
      {def.mobile.map((m) => (
        <Link key={m.href} href={m.href} className={isActive(path, m.href) ? 'active' : ''} aria-current={isActive(path, m.href) ? 'page' : undefined}>
          <Icon d={icons[m.icon]} />{m.label}
        </Link>
      ))}
    </nav>
  );
}

export function Topbar() {
  const { def, can } = useRole();
  return (
    <div className="topbar no-print">
      <label className="search">
        <Icon d={icons.search} size={18} />
        <input type="search" aria-label="Cari" placeholder={def.id === 'tenant' ? 'Cari tagihan atau dokumen…' : 'Cari kamar, tenant, invoice…'} />
      </label>
      <button className="btn" aria-label="Notifikasi" style={{ position: 'relative', width: 44, padding: 0 }}>
        <Icon d={icons.bell} />
        <span style={{ position: 'absolute', top: -6, right: -6, minWidth: 20, height: 20, borderRadius: 10, background: 'var(--red)', color: '#fff', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{def.id === 'tenant' ? 2 : def.id === 'staff' ? 5 : 7}</span>
      </button>
      {can('booking.create') && <Link href="/booking" className="btn primary" aria-label="Booking baru">+<span className="hide-sm"> Booking baru</span></Link>}
      {def.id === 'owner' && <Link href="/persetujuan" className="btn primary">Persetujuan (4)</Link>}
      {def.id === 'tenant' && <Link href="/portal/tagihan" className="btn primary">Bayar tagihan</Link>}
    </div>
  );
}

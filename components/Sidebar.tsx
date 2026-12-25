'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { properties } from '@/lib/data';
import { useBadges } from '@/lib/api/report';
import { STAFF_FULL, type NavBadge } from '@/lib/roles';
import GlobalSearch from './GlobalSearch';
import NotificationBell from './NotificationBell';
import { useRole } from './RoleProvider';
import { Icon, icons } from './ui';

/** Angka badge menu dari API; kosong bila 0 atau peran tenant (portal belum memakai API ini). */
export function NavCount({ k }: { k?: NavBadge }) {
  const { def } = useRole();
  const q = useBadges(def.id !== 'tenant' && !!k);
  const n = k ? q.data?.[k] : undefined;
  return n ? <span className="nav-badge" aria-label={`${n} perlu ditindaklanjuti`}>{n > 99 ? '99+' : n}</span> : null;
}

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
              {def.id === 'staff' && <span style={{ fontSize: 11, color: 'var(--champ-soft)' }}>{(def.assign?.find((x) => x.propertyId === p.id)?.perms.length ?? 0) >= STAFF_FULL.length ? 'penuh' : 'terbatas'}</span>}
            </span>
          ))}
        </div>
      )}
      {def.nav.map((g) => (
        <div className="nav-group" key={g.name}>
          <div className="nav-title">{g.name}</div>
          {g.items.map((it) => (
            <Link key={it.href} href={it.href} className={'nav-link' + (isActive(path, it.href) ? ' active' : '')} aria-current={isActive(path, it.href) ? 'page' : undefined}>
              {it.label}<NavCount k={it.badge} />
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
  const staffSide = def.id !== 'tenant';
  const badges = useBadges(staffSide);
  const approvals = badges.data?.approvals ?? 0;
  return (
    <div className="topbar no-print">
      {staffSide ? (
        <GlobalSearch placeholder="Cari kamar, tenant, kontrak, invoice…  ( / )" />
      ) : (
        <div style={{ flex: '1 1 200px' }} className="small muted">Halo, {def.user}</div>
      )}
      <NotificationBell />
      {can('booking.create') && <Link href="/booking" className="btn primary" aria-label="Booking baru">+<span className="hide-sm"> Booking baru</span></Link>}
      {def.id === 'owner' && <Link href="/persetujuan" className="btn primary">Persetujuan{approvals ? ` (${approvals})` : ''}</Link>}
      {def.id === 'tenant' && <Link href="/portal/tagihan" className="btn primary">Bayar tagihan</Link>}
    </div>
  );
}

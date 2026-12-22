import Link from 'next/link';
import { getRoleDef } from '@/lib/session';
import { NavCount } from '@/components/Sidebar';

export const metadata = { title: 'Menu' };

export default async function Menu() {
  const def = await getRoleDef();
  return (
    <div className="stack">
      <div className="card row" style={{ gap: 12 }}>
        <div className="avatar" aria-hidden="true">{def.initials}</div>
        <div><b>{def.user}</b><div className="small muted">{def.title}</div></div>
      </div>
      {def.nav.map((g) => (
        <section key={g.name} className="stack" style={{ gap: 8 }}>
          <h2 style={{ fontSize: 14, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--muted)' }}>{g.name}</h2>
          {g.items.map((it) => (
            <Link key={it.href} href={it.href} className="card row between" style={{ textDecoration: 'none', color: 'var(--ink)' }}>
              <b>{it.label}</b><NavCount k={it.badge} />
            </Link>
          ))}
        </section>
      ))}
      <a href="/logout" className="btn danger">Keluar</a>
    </div>
  );
}

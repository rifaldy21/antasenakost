'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ROLES, ROLE_IDS, accountsOf, resolveDef, type RoleId } from '@/lib/roles';
import { properties } from '@/lib/data';

export default function Login() {
  const router = useRouter();
  const [role, setRole] = useState<RoleId>('owner');
  const [uid, setUid] = useState('rina');
  const [loading, setLoading] = useState(false);
  const def = resolveDef(role, uid);
  const pick = (id: RoleId) => { setRole(id); setUid(accountsOf(id)[0].uid); };
  return (
    <main style={{ minHeight: '100vh', display: 'flex', flexWrap: 'wrap', background: 'var(--cream)' }}>
      <section style={{ flex: '1 1 480px', background: 'var(--walnut)', color: '#f3eadb', padding: '48px clamp(24px, 5vw, 56px)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 32 }}>
        <img src="/logo.jpg" alt="Logo Antasena Tropical" style={{ width: '100%', maxWidth: 560, borderRadius: 14, boxShadow: '0 12px 32px rgba(0,0,0,.35)' }} />
        <div style={{ maxWidth: 520 }}>
          <div style={{ fontSize: 12, letterSpacing: '.18em', textTransform: 'uppercase', color: 'var(--champ-soft)' }}>Smart Kost Management</div>
          <h2 className="serif" style={{ fontSize: 'clamp(32px, 4vw, 46px)', lineHeight: 1.08, margin: '12px 0 0', color: '#efe3cf' }}>Kelola setiap kamar dengan sentuhan tropis yang hangat.</h2>
          <p style={{ color: '#e4d5be', lineHeight: 1.6 }}>Satu aplikasi untuk pengelola dan penghuni. Menu dan data menyesuaikan peran masing-masing.</p>
        </div>
        <div className="row" style={{ gap: 28, fontSize: 13, color: 'var(--champ-soft)' }}>
          <span><b style={{ display: 'block', fontSize: 22, color: '#fff' }}>2</b>properti</span>
          <span><b style={{ display: 'block', fontSize: 22, color: '#fff' }}>48</b>kamar</span>
          <span><b style={{ display: 'block', fontSize: 22, color: '#fff' }}>4</b>peran pengguna</span>
        </div>
      </section>
      <section style={{ flex: '1 1 420px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
        <form className="card stack" style={{ width: '100%', maxWidth: 440, padding: 28, borderRadius: 18 }}
          onSubmit={(e) => { e.preventDefault(); setLoading(true); document.cookie = `role=${role}; path=/; max-age=${60 * 60 * 8}; samesite=lax`; document.cookie = `uid=${def.uid}; path=/; max-age=${60 * 60 * 8}; samesite=lax`; router.push(def.home); router.refresh(); }}>
          <img src="/emblem.png" alt="" width={60} height={60} style={{ borderRadius: '50%' }} />
          <h1 style={{ fontSize: 36 }}>Selamat datang</h1>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack">
            <legend className="small" style={{ fontWeight: 600, color: 'var(--ink-2)', marginBottom: 8 }}>Masuk sebagai (akun demo)</legend>
            {ROLE_IDS.map((id) => (
              <button type="button" key={id} className={'role-card' + (role === id ? ' on' : '')} aria-pressed={role === id} onClick={() => pick(id)}>
                <span className="avatar" aria-hidden="true">{ROLES[id].initials}</span>
                <span><b>{ROLES[id].label}</b> <span className="small muted">· {ROLES[id].user}</span><span className="small muted" style={{ display: 'block' }}>{ROLES[id].summary}</span></span>
              </button>
            ))}
          </fieldset>
          {role === 'staff' && (
            <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack">
              <legend className="small" style={{ fontWeight: 600, color: 'var(--ink-2)', marginBottom: 8 }}>Akun staff (wewenang per properti)</legend>
              {accountsOf('staff').map((a) => (
                <label key={a.uid} className={'role-card' + (uid === a.uid ? ' on' : '')}>
                  <input type="radio" name="staff" checked={uid === a.uid} onChange={() => setUid(a.uid)} style={{ accentColor: 'var(--wood)', marginTop: 3 }} />
                  <span><b>{a.user}</b> <span className="small muted">· {a.title.replace('Staff · ', '').replace('Staff teknisi · ', 'Teknisi · ')}</span>
                    {a.assign?.map((as) => <span key={as.propertyId} className="small muted" style={{ display: 'block' }}>{properties.find((p) => p.id === as.propertyId)?.name.replace('Kost Living ', '')}: {as.perms.length === 9 ? 'semua tugas operasional' : as.perms.map((p) => ({ 'room.status': 'status kamar', checkin: 'check-in/out', 'ticket.handle': 'keluhan' } as Record<string, string>)[p] ?? p).join(', ')}</span>)}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <label className="field">{role === 'tenant' ? 'No. WhatsApp' : 'Email'}<input value={def.email} readOnly /></label>
          <label className="field">{role === 'tenant' ? 'Kode OTP' : 'Password'}<input type="password" defaultValue="demo1234" /></label>
          <button className="btn primary" type="submit" disabled={loading}>{loading ? 'Memproses…' : `Masuk sebagai ${def.label}`}</button>
          <p className="muted" style={{ fontSize: 12, margin: 0 }}>Mockup: pilih peran untuk melihat menu dan hak akses masing-masing. Sistem nyata memakai login JWT dan OTP WhatsApp untuk penghuni.</p>
        </form>
      </section>
    </main>
  );
}

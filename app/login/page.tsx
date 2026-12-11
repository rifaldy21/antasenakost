'use client';
import { Suspense, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, errorMessage } from '@/lib/api/client';
import { DEMO_LOGINS, safeNext } from '@/lib/roles';

const IS_DEV = process.env.NODE_ENV !== 'production';

function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(IS_DEV ? 'demo1234' : '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api('/auth/login', { method: 'POST', body: { email, password } });
      document.cookie = 'role=; path=/; max-age=0'; // bersihkan sesi demo penghuni
      window.location.assign(safeNext(params.get('next')));
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  };

  const tenantDemo = () => {
    document.cookie = `role=tenant; path=/; max-age=${60 * 60 * 8}; samesite=lax`;
    window.location.assign('/portal');
  };

  return (
    <form className="card stack" style={{ width: '100%', maxWidth: 440, padding: 28, borderRadius: 18 }} onSubmit={submit} noValidate>
      <img src="/emblem.png" alt="" width={60} height={60} style={{ borderRadius: '50%' }} />
      <h1 style={{ fontSize: 36 }}>Selamat datang</h1>
      <p className="muted" style={{ margin: 0 }}>Masuk dengan akun pengelola Anda.</p>
      <label className="field">Email<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></label>
      <label className="field">Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      {error && <div className="alert red" role="alert">{error}</div>}
      <button className="btn primary" type="submit" disabled={loading || !email || !password}>{loading ? 'Memproses…' : 'Masuk'}</button>
      <p className="small muted" style={{ margin: 0 }}>Lupa password? Hubungi Super Admin untuk dikirimi tautan atur ulang.</p>
      {IS_DEV && (
        <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack">
          <legend className="small" style={{ fontWeight: 600, color: 'var(--ink-2)', marginBottom: 8 }}>Akun demo (development · password demo1234)</legend>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {DEMO_LOGINS.map((a) => (
              <button type="button" key={a.email} className={'btn' + (email === a.email ? ' primary' : '')} style={{ fontSize: 12 }} onClick={() => { setEmail(a.email); setPassword('demo1234'); }}>{a.label}</button>
            ))}
            <button type="button" className="btn" style={{ fontSize: 12 }} onClick={tenantDemo}>Penghuni (demo, OTP di S7)</button>
          </div>
        </fieldset>
      )}
    </form>
  );
}

export default function Login() {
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
        <Suspense>
          <LoginForm />
        </Suspense>
      </section>
    </main>
  );
}

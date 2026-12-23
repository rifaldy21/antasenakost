'use client';
import { Suspense, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { api, errorMessage } from '@/lib/api/client';
import { DEMO_LOGINS, safeNext } from '@/lib/roles';
import { SlideCaption, Slides, useSlide } from '@/components/KostSlides';

const IS_DEV = process.env.NODE_ENV !== 'production';
/** Akun demo (seed, password demo1234): pengelola + penghuni contoh (John, kamar 101 Bogor). */
const DEMO_ACCOUNTS = [...DEMO_LOGINS, { email: 'john@penghuni.id', label: 'Penghuni · John' }];

/** Satu form untuk pengelola dan penghuni: API menentukan jenis akun dari email. */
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
      const me = await api<{ role: string }>('/auth/login', { method: 'POST', body: { email, password } });
      const next = safeNext(params.get('next'));
      // Penghuni hanya punya portal; tujuan lain dari pengelola diabaikan.
      window.location.assign(me.role === 'TENANT' ? (next.startsWith('/portal') ? next : '/portal') : next);
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  };

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <label className="field">Email<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></label>
      <label className="field">Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <p className="small muted" style={{ margin: 0 }}>Penghuni: password dikirim ke email Anda saat didaftarkan pengelola.</p>
      {error && <div className="alert red" role="alert">{error}</div>}
      <button className="btn primary" type="submit" disabled={loading || !email || !password}>{loading ? 'Memproses…' : 'Masuk'}</button>
      <Link href="/lupa-password" className="small lg-forgot">Lupa password?</Link>
      {IS_DEV && (
        <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack">
          <legend className="small" style={{ fontWeight: 600, color: 'var(--ink-2)', marginBottom: 8 }}>Akun demo (development · password demo1234)</legend>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {DEMO_ACCOUNTS.map((a) => (
              <button type="button" key={a.email} className={'btn' + (email === a.email ? ' primary' : '')} style={{ fontSize: 12 }} onClick={() => { setEmail(a.email); setPassword('demo1234'); }}>{a.label}</button>
            ))}
          </div>
        </fieldset>
      )}
    </form>
  );
}

/** Latar foto kost yang berganti otomatis (crossfade + zoom perlahan). */
function Backdrop() {
  const [active, setActive] = useSlide();
  return (
    <>
      <Slides active={active} />
      <div className="lg-veil" aria-hidden="true" />
      <SlideCaption active={active} onSelect={setActive} />
    </>
  );
}

function LoginCard() {
  return (
    <div className="lg-card stack">
      <div className="lg-head">
        <img src="/emblem.png" alt="" width={64} height={64} className="lg-emblem" />
        <div className="lg-kicker">Antasena Tropical · Smart Kost</div>
        <h1 className="lg-title">Selamat datang</h1>
        <p className="lg-sub">Masuk untuk mengelola kost atau melihat tagihan dan kamar Anda.</p>
      </div>
      <LoginForm />
    </div>
  );
}

export default function Login() {
  return (
    <main className="lg">
      <Backdrop />
      <div className="lg-center">
        <Suspense>
          <LoginCard />
        </Suspense>
        <Link href="/kost" className="lg-browse">Calon penghuni? Lihat pilihan kamar kami →</Link>
      </div>
    </main>
  );
}

'use client';
import { Suspense, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, errorMessage } from '@/lib/api/client';

/** Tautan dari email reset password (pengelola maupun penghuni). */
function SetPasswordForm() {
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState<null | 'staff' | 'tenant'>(null);
  const [loading, setLoading] = useState(false);

  const weak = password.length > 0 && (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password));
  const mismatch = confirm.length > 0 && confirm !== password;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (weak || mismatch) return;
    setError('');
    setLoading(true);
    try {
      const r = await api<{ audience: 'staff' | 'tenant' }>('/auth/password', { method: 'POST', body: { token, password } });
      setDone(r.audience);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  if (!token) return <div className="alert red" role="alert">Tautan tidak lengkap. Buka kembali tautan dari email Anda.</div>;
  if (done)
    return (
      <div className="stack">
        <div className="alert ok" role="status">Password berhasil disimpan. Silakan masuk dengan password baru.</div>
        <a className="btn primary" href={done === 'tenant' ? '/login?as=penghuni' : '/login'}>Ke halaman masuk</a>
      </div>
    );

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <label className="field">
        Password baru
        <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={weak} aria-describedby="pw-hint" autoFocus />
      </label>
      <span id="pw-hint" className="small muted" style={weak ? { color: 'var(--red, #b91c1c)' } : undefined}>Minimal 8 karakter, berisi huruf dan angka.</span>
      <label className="field">
        Ulangi password
        <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={mismatch} />
      </label>
      {mismatch && <span className="small" style={{ color: 'var(--red, #b91c1c)' }}>Password tidak sama.</span>}
      {error && <div className="alert red" role="alert">{error}</div>}
      <button className="btn primary" type="submit" disabled={loading || !password || weak || mismatch || !confirm}>{loading ? 'Menyimpan…' : 'Simpan password'}</button>
    </form>
  );
}

export default function SetPassword() {
  return (
    <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--cream)', padding: '40px 20px' }}>
      <section className="card stack" style={{ width: '100%', maxWidth: 420, padding: 28, borderRadius: 18 }}>
        <img src="/emblem.png" alt="" width={56} height={56} style={{ borderRadius: '50%' }} />
        <h1 style={{ fontSize: 30 }}>Atur password</h1>
        <Suspense>
          <SetPasswordForm />
        </Suspense>
      </section>
    </main>
  );
}

'use client';
import { Suspense, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { api, errorMessage } from '@/lib/api/client';

/** Lupa password (pengelola & penghuni): tautan atur ulang dikirim ke email yang terdaftar. */
function ForgotForm() {
  const tenant = useSearchParams().get('as') === 'penghuni';
  const back = tenant ? '/login?as=penghuni' : '/login';
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api('/auth/password/forgot', { method: 'POST', body: { email } });
      setSent(email.trim().toLowerCase());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  if (sent)
    return (
      <div className="stack">
        <div className="alert ok" role="status">
          <span>Bila <b>{sent}</b> terdaftar, tautan untuk mengatur ulang password sudah dikirim ke email tersebut. Tautan berlaku 2 jam. Periksa juga folder spam.</span>
        </div>
        <Link className="btn primary" href={back}>Kembali ke halaman masuk</Link>
      </div>
    );

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <p className="small muted" style={{ margin: 0 }}>Masukkan email akun Anda. Kami kirimkan tautan untuk membuat password baru.</p>
      <label className="field">Email<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></label>
      {error && <div className="alert red" role="alert">{error}</div>}
      <button className="btn primary" type="submit" disabled={loading || !/^\S+@\S+\.\S+$/.test(email.trim())}>{loading ? 'Mengirim…' : 'Kirim tautan reset'}</button>
      <Link href={back} className="small lg-forgot">← Kembali ke halaman masuk</Link>
    </form>
  );
}

export default function LupaPassword() {
  return (
    <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--cream)', padding: '40px 20px' }}>
      <section className="card stack" style={{ width: '100%', maxWidth: 420, minWidth: 0, padding: 28, borderRadius: 18 }}>
        <img src="/emblem.png" alt="" width={56} height={56} style={{ borderRadius: '50%' }} />
        <h1 style={{ fontSize: 30 }}>Lupa password</h1>
        <Suspense>
          <ForgotForm />
        </Suspense>
      </section>
    </main>
  );
}

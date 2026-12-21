'use client';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';

/** Lupa password (pengelola & penghuni): tautan atur ulang dikirim ke email terdaftar. Mockup: tidak ada email terkirim. */
export default function LupaPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState('');
  const submit = (e: FormEvent) => { e.preventDefault(); setSent(email.trim().toLowerCase()); };

  return (
    <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--cream)', padding: '40px 20px' }}>
      <section className="card stack" style={{ width: '100%', maxWidth: 420, padding: 28, borderRadius: 18 }}>
        <img src="/emblem.png" alt="" width={56} height={56} style={{ borderRadius: '50%' }} />
        <h1 style={{ fontSize: 30 }}>Lupa password</h1>
        {sent ? (
          <div className="stack">
            <div className="alert ok" role="status">
              <span>Bila <b>{sent}</b> terdaftar, tautan untuk mengatur ulang password sudah dikirim ke email tersebut. Tautan berlaku 2 jam. Periksa juga folder spam.</span>
            </div>
            <Link className="btn primary" href="/login">Kembali ke halaman masuk</Link>
          </div>
        ) : (
          <form className="stack" onSubmit={submit} noValidate>
            <p className="small muted" style={{ margin: 0 }}>Masukkan email akun Anda (pengelola atau penghuni). Kami kirimkan tautan untuk membuat password baru.</p>
            <label className="field">Email<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></label>
            <button className="btn primary" type="submit" disabled={!/^\S+@\S+\.\S+$/.test(email.trim())}>Kirim tautan reset</button>
            <Link href="/login" className="small lg-forgot">← Kembali ke halaman masuk</Link>
          </form>
        )}
      </section>
    </main>
  );
}

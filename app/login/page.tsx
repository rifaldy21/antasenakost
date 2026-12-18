'use client';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import { DEMO_LOGINS, safeNext } from '@/lib/roles';
import { getImageProps, type StaticImageData } from 'next/image';
import imgOutside from '@/assets/img-kost/Antasena_Outside.png';
import imgKtSuperior from '@/assets/img-kost/Antasena_KT 1 - Superior.png';
import imgLorong from '@/assets/img-kost/Antasena_Lorong.png';
import imgKtRegular from '@/assets/img-kost/Antasena_KT 2 - Regular.png';
import imgLift from '@/assets/img-kost/Antasena_Lift Area.png';
import imgMr from '@/assets/img-kost/Antasena_MR 1 - Superior.png';
import imgTangga from '@/assets/img-kost/Antasena_Tangga.png';
import imgKm from '@/assets/img-kost/Antasena_KM 1 - Superior.png';

const IS_DEV = process.env.NODE_ENV !== 'production';
/** Nomor penghuni contoh di data seed (John, kamar 101 Bogor). */
const DEMO_TENANT_PHONE = '081200004410';
const RESEND_SECONDS = 60;

type Mode = 'staff' | 'tenant';

function StaffForm() {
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
      window.location.assign(safeNext(params.get('next')));
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  };

  return (
    <form className="stack" onSubmit={submit} noValidate>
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
          </div>
        </fieldset>
      )}
    </form>
  );
}

interface OtpSent { sent: boolean; expiresIn: number; devCode?: string }

/** S7-01: penghuni masuk dengan nomor WhatsApp + kode OTP 6 digit. */
function TenantForm() {
  const [phone, setPhone] = useState(IS_DEV ? DEMO_TENANT_PHONE : '');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [devCode, setDevCode] = useState('');
  const [wait, setWait] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    setError('');
    setLoading(true);
    try {
      const r = await api<OtpSent>('/auth/otp/request', { method: 'POST', body: { phone } });
      setDevCode(r.devCode ?? '');
      setStep('code');
      setCode('');
      setWait(RESEND_SECONDS);
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError && err.code === 'OTP_RATE_LIMITED') {
        const retry = (err.details as { retryAfter?: number } | undefined)?.retryAfter;
        if (retry) setWait(retry);
      }
    } finally {
      setLoading(false);
    }
  };

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api('/auth/otp/verify', { method: 'POST', body: { phone, code } });
      window.location.assign('/portal');
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  };

  if (step === 'phone')
    return (
      <form className="stack" onSubmit={send} noValidate>
        <label className="field">
          Nomor WhatsApp
          <input type="tel" inputMode="tel" autoComplete="tel" placeholder="08…" required value={phone} onChange={(e) => setPhone(e.target.value)} autoFocus />
        </label>
        <p className="small muted" style={{ margin: 0 }}>Gunakan nomor yang terdaftar di kontrak sewa. Kode masuk dikirim lewat WhatsApp.</p>
        {error && <div className="alert red" role="alert">{error}</div>}
        <button className="btn primary" type="submit" disabled={loading || phone.replace(/\D/g, '').length < 10 || wait > 0}>
          {loading ? 'Mengirim…' : wait > 0 ? `Coba lagi dalam ${Math.ceil(wait / 60)} menit` : 'Kirim kode'}
        </button>
      </form>
    );

  return (
    <form className="stack" onSubmit={verify} noValidate>
      <p className="small" style={{ margin: 0 }} role="status">
        Bila <b>{phone}</b> terdaftar sebagai penghuni aktif, kode 6 angka sudah dikirim lewat WhatsApp. Kode berlaku 5 menit.
      </p>
      {devCode && <div className="alert small">Development: kode Anda <b style={{ letterSpacing: '.2em' }}>{devCode}</b></div>}
      <label className="field">
        Kode masuk
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          required
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          style={{ fontSize: 22, letterSpacing: '.4em', textAlign: 'center' }}
          autoFocus
        />
      </label>
      {error && <div className="alert red" role="alert">{error}</div>}
      <button className="btn primary" type="submit" disabled={loading || code.length !== 6}>{loading ? 'Memeriksa…' : 'Masuk'}</button>
      <div className="row between small">
        <button type="button" className="btn" style={{ fontSize: 12 }} onClick={() => { setStep('phone'); setError(''); }}>Ganti nomor</button>
        <button type="button" className="btn" style={{ fontSize: 12 }} disabled={wait > 0 || loading} onClick={() => void send()}>
          {wait > 0 ? `Kirim ulang (${wait} dtk)` : 'Kirim ulang kode'}
        </button>
      </div>
    </form>
  );
}

const SLIDES: { img: StaticImageData; caption: string }[] = [
  { img: imgOutside, caption: 'Fasad modern dengan panel ornamen tropis' },
  { img: imgKtSuperior, caption: 'Kamar Superior: hangat, lapang, dan berlantai marmer' },
  { img: imgLorong, caption: 'Lorong terang, bersih, dan tertata' },
  { img: imgKtRegular, caption: 'Kamar Regular lengkap dengan TV, AC & meja rias' },
  { img: imgLift, caption: 'Area lift untuk akses antarlantai yang mudah' },
  { img: imgMr, caption: 'Rak & meja rias dengan lampu hangat di tipe Superior' },
  { img: imgTangga, caption: 'Tangga dengan skylight dan railing ornamen' },
  { img: imgKm, caption: 'Kamar mandi dalam bernuansa marmer' },
];
/** Foto asli bisa beberapa MB: pakai versi WebP ±1920 px dari optimizer Next (src getImageProps = varian 2×). */
const SLIDE_SRC = SLIDES.map((s) => getImageProps({ src: s.img, alt: '', width: 960, quality: 70 }).props.src);
const SLIDE_MS = 6000;

/** Latar foto kost yang berganti otomatis (crossfade + zoom perlahan). */
function Backdrop() {
  const [active, setActive] = useState(0);

  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) setActive((i) => (i + 1) % SLIDES.length);
    }, SLIDE_MS);
    return () => clearInterval(t);
  }, [active]);

  return (
    <>
      <div className="lg-slides" aria-hidden="true">
        {SLIDES.map((s, i) => (
          <div key={s.img.src} className={'lg-slide' + (i === active ? ' on' : '')} style={{ backgroundImage: `url("${SLIDE_SRC[i]}")` }} />
        ))}
      </div>
      <div className="lg-veil" aria-hidden="true" />
      <div className="lg-caption">
        <span className="lg-caption-text" aria-live="polite">{SLIDES[active].caption}</span>
        <div className="lg-dots">
          {SLIDES.map((s, i) => (
            <button key={s.img.src} type="button" className={'lg-dot' + (i === active ? ' on' : '')} aria-label={`Foto ${i + 1}: ${s.caption}`} aria-current={i === active} onClick={() => setActive(i)} />
          ))}
        </div>
      </div>
    </>
  );
}

function LoginCard() {
  const params = useSearchParams();
  const [mode, setMode] = useState<Mode>(params.get('as') === 'penghuni' || params.get('next')?.startsWith('/portal') ? 'tenant' : 'staff');
  return (
    <div className="lg-card stack">
      <div className="lg-head">
        <img src="/emblem.png" alt="" width={64} height={64} className="lg-emblem" />
        <div className="lg-kicker">Antasena Tropical · Smart Kost</div>
        <h1 className="lg-title">Selamat datang</h1>
        <p className="lg-sub">Masuk untuk mengelola kost atau melihat tagihan dan kamar Anda.</p>
      </div>
      <div className="lg-seg" role="tablist" aria-label="Masuk sebagai">
        <button type="button" role="tab" aria-selected={mode === 'staff'} className={mode === 'staff' ? 'on' : ''} onClick={() => setMode('staff')}>Pengelola</button>
        <button type="button" role="tab" aria-selected={mode === 'tenant'} className={mode === 'tenant' ? 'on' : ''} onClick={() => setMode('tenant')}>Penghuni</button>
      </div>
      <div role="tabpanel">{mode === 'staff' ? <StaffForm /> : <TenantForm />}</div>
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
      </div>
    </main>
  );
}

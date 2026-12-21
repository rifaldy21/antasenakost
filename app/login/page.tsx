'use client';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { api, errorMessage } from '@/lib/api/client';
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
/** Penghuni contoh di data seed (John, kamar 101 Bogor), password demo1234. */
const DEMO_TENANT_EMAIL = 'john@penghuni.id';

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
      <Link href="/lupa-password" className="small lg-forgot">Lupa password?</Link>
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

/** Penghuni masuk dengan email + password yang dikirim lewat email saat didaftarkan. */
function TenantForm() {
  const [email, setEmail] = useState(IS_DEV ? DEMO_TENANT_EMAIL : '');
  const [password, setPassword] = useState(IS_DEV ? 'demo1234' : '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api('/auth/tenant/login', { method: 'POST', body: { email, password } });
      window.location.assign('/portal');
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  };

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <label className="field">Email<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></label>
      <label className="field">Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <p className="small muted" style={{ margin: 0 }}>Password dikirim ke email Anda saat didaftarkan pengelola.</p>
      {error && <div className="alert red" role="alert">{error}</div>}
      <button className="btn primary" type="submit" disabled={loading || !email || !password}>{loading ? 'Memproses…' : 'Masuk'}</button>
      <Link href="/lupa-password?as=penghuni" className="small lg-forgot">Lupa password?</Link>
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
        <Link href="/kost" className="lg-browse">Calon penghuni? Lihat pilihan kamar kami →</Link>
      </div>
    </main>
  );
}

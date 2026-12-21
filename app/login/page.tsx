'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { StaticImageData } from 'next/image';
import { ROLES, ROLE_IDS, accountsOf, resolveDef, type RoleId } from '@/lib/roles';
import { properties } from '@/lib/data';
import { optimized } from '@/components/room/photos';
import imgOutside from '@/assets/img-kost/Antasena_Outside.png';
import imgKtSuperior from '@/assets/img-kost/Antasena_KT 1 - Superior.png';
import imgLorong from '@/assets/img-kost/Antasena_Lorong.png';
import imgKtRegular from '@/assets/img-kost/Antasena_KT 2 - Regular.png';
import imgLift from '@/assets/img-kost/Antasena_Lift Area.png';
import imgMr from '@/assets/img-kost/Antasena_MR 1 - Superior.png';
import imgTangga from '@/assets/img-kost/Antasena_Tangga.png';
import imgKm from '@/assets/img-kost/Antasena_KM 1 - Superior.png';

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
const SLIDE_SRC = SLIDES.map((s) => optimized(s.img, 1920, 70));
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

const STAFF_ROLES = ROLE_IDS.filter((id) => id !== 'tenant');
const PERM_LABEL: Record<string, string> = { 'room.status': 'status kamar', checkin: 'check-in/out', 'ticket.handle': 'keluhan' };

export default function Login() {
  const router = useRouter();
  const [role, setRole] = useState<RoleId>('owner');
  const [uid, setUid] = useState('rina');
  const [loading, setLoading] = useState(false);
  const def = resolveDef(role, uid);
  const tenantMode = role === 'tenant';
  const pick = (id: RoleId) => { setRole(id); setUid(accountsOf(id)[0].uid); };

  return (
    <main className="lg">
      <Backdrop />
      <div className="lg-center">
        <form
          className="lg-card stack"
          onSubmit={(e) => {
            e.preventDefault();
            setLoading(true);
            document.cookie = `role=${role}; path=/; max-age=${60 * 60 * 8}; samesite=lax`;
            document.cookie = `uid=${def.uid}; path=/; max-age=${60 * 60 * 8}; samesite=lax`;
            router.push(def.home);
            router.refresh();
          }}
        >
          <div className="lg-head">
            <img src="/emblem.png" alt="" width={64} height={64} className="lg-emblem" />
            <div className="lg-kicker">Antasena Tropical · Smart Kost</div>
            <h1 className="lg-title">Selamat datang</h1>
            <p className="lg-sub">Masuk untuk mengelola kost atau melihat tagihan dan kamar Anda.</p>
          </div>

          <div className="lg-seg" role="tablist" aria-label="Masuk sebagai">
            <button type="button" role="tab" aria-selected={!tenantMode} className={!tenantMode ? 'on' : ''} onClick={() => pick('owner')}>Pengelola</button>
            <button type="button" role="tab" aria-selected={tenantMode} className={tenantMode ? 'on' : ''} onClick={() => pick('tenant')}>Penghuni</button>
          </div>

          {!tenantMode && (
            <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack">
              <legend className="small" style={{ fontWeight: 600, color: 'var(--ink-2)', marginBottom: 8 }}>Peran (akun demo)</legend>
              {STAFF_ROLES.map((id) => (
                <button type="button" key={id} className={'role-card' + (role === id ? ' on' : '')} aria-pressed={role === id} onClick={() => pick(id)}>
                  <span className="avatar" aria-hidden="true">{ROLES[id].initials}</span>
                  <span><b>{ROLES[id].label}</b>{ROLES[id].custom && <span className="chip" style={{ marginLeft: 6, background: 'var(--gold-soft)', color: 'var(--gold-ink)' }}>peran kustom</span>} <span className="small muted">· {ROLES[id].user}</span><span className="small muted" style={{ display: 'block' }}>{ROLES[id].summary}</span></span>
                </button>
              ))}
            </fieldset>
          )}

          {role === 'staff' && (
            <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="stack">
              <legend className="small" style={{ fontWeight: 600, color: 'var(--ink-2)', marginBottom: 8 }}>Akun staff (wewenang per properti)</legend>
              {accountsOf('staff').map((a) => (
                <label key={a.uid} className={'role-card' + (uid === a.uid ? ' on' : '')}>
                  <input type="radio" name="staff" checked={uid === a.uid} onChange={() => setUid(a.uid)} style={{ accentColor: 'var(--gold)', marginTop: 3 }} />
                  <span><b>{a.user}</b> <span className="small muted">· {a.title.replace('Staff · ', '').replace('Staff teknisi · ', 'Teknisi · ')}</span>
                    {a.assign?.map((as) => <span key={as.propertyId} className="small muted" style={{ display: 'block' }}>{properties.find((p) => p.id === as.propertyId)?.name.replace('Kost Living ', '')}: {as.perms.length === 9 ? 'semua tugas operasional' : as.perms.map((p) => PERM_LABEL[p] ?? p).join(', ')}</span>)}
                  </span>
                </label>
              ))}
            </fieldset>
          )}

          <label className="field">Email<input type="email" value={def.email} readOnly /></label>
          <label className="field">Password<input type="password" defaultValue="demo1234" /></label>
          {tenantMode && <p className="small muted" style={{ margin: 0 }}>Password penghuni dikirim lewat email saat kontrak dibuat.</p>}
          <Link href="/lupa-password" className="small lg-forgot">Lupa password?</Link>
          <button className="btn primary" type="submit" disabled={loading}>{loading ? 'Memproses…' : `Masuk sebagai ${def.label}`}</button>
          <p className="small muted" style={{ margin: 0, textAlign: 'center' }}>
            Mockup: pilih peran untuk melihat menu dan hak akses masing-masing. Sistem nyata memakai login email & password (JWT); lupa password direset lewat link email.
          </p>
        </form>
        <Link href="/kost" className="lg-browse">Lihat kamar tersedia →</Link>
      </div>
    </main>
  );
}

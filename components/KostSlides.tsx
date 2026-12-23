'use client';
import { useEffect, useState } from 'react';
import { getImageProps, type StaticImageData } from 'next/image';
import imgOutside from '@/assets/img-kost/Antasena_Outside.png';
import imgKtSuperior from '@/assets/img-kost/Antasena_KT 1 - Superior.png';
import imgLorong from '@/assets/img-kost/Antasena_Lorong.png';
import imgKtRegular from '@/assets/img-kost/Antasena_KT 2 - Regular.png';
import imgLift from '@/assets/img-kost/Antasena_Lift Area.png';
import imgMr from '@/assets/img-kost/Antasena_MR 1 - Superior.png';
import imgTangga from '@/assets/img-kost/Antasena_Tangga.png';
import imgKm from '@/assets/img-kost/Antasena_KM 1 - Superior.png';

/** Foto kost untuk latar berganti di halaman masuk dan header katalog /kost. */
export const SLIDES: { img: StaticImageData; caption: string }[] = [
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

/** Indeks foto aktif; berganti tiap 6 detik (berhenti saat tab tersembunyi, timer mulai ulang setelah klik titik). */
export function useSlide() {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) setActive((i) => (i + 1) % SLIDES.length);
    }, SLIDE_MS);
    return () => clearInterval(t);
  }, [active]);
  return [active, setActive] as const;
}

/** Lapisan foto (crossfade + zoom perlahan). Induknya harus `position: relative; overflow: hidden`. */
export function Slides({ active }: { active: number }) {
  return (
    <div className="lg-slides" aria-hidden="true">
      {SLIDES.map((s, i) => (
        <div key={s.img.src} className={'lg-slide' + (i === active ? ' on' : '')} style={{ backgroundImage: `url("${SLIDE_SRC[i]}")` }} />
      ))}
    </div>
  );
}

/** Titik navigasi foto. */
export function SlideDots({ active, onSelect }: { active: number; onSelect: (i: number) => void }) {
  return (
    <div className="lg-dots">
      {SLIDES.map((s, i) => (
        <button key={s.img.src} type="button" className={'lg-dot' + (i === active ? ' on' : '')} aria-label={`Foto ${i + 1}: ${s.caption}`} aria-current={i === active} onClick={() => onSelect(i)} />
      ))}
    </div>
  );
}

/** Keterangan foto aktif + titik navigasi, di bawah tengah layar (halaman masuk). */
export function SlideCaption({ active, onSelect }: { active: number; onSelect: (i: number) => void }) {
  return (
    <div className="lg-caption">
      <span className="lg-caption-text" aria-live="polite">{SLIDES[active].caption}</span>
      <SlideDots active={active} onSelect={onSelect} />
    </div>
  );
}

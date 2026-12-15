'use client';
import { useEffect, useState } from 'react';
import { photoSrc } from './photos';

function NoPhoto({ label = 'Belum ada foto' }: { label?: string }) {
  return (
    <div className="gallery-empty">
      <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-8 8" /></svg>
      <span>{label}</span>
    </div>
  );
}

/** Galeri foto: gambar utama, tombol geser, dan thumbnail. `photos` berisi kunci foto contoh atau URL. */
export function Gallery({ photos, alt }: { photos: string[]; alt: string }) {
  const [i, setI] = useState(0);
  const n = photos.length;
  useEffect(() => { if (i >= n) setI(0); }, [i, n]);
  if (!n) return <div className="gallery"><div className="gallery-main"><NoPhoto /></div></div>;
  const go = (d: number) => setI((x) => (x + d + n) % n);
  const k = Math.min(i, n - 1);
  return (
    <div className="gallery" onKeyDown={(e) => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); }}>
      <div className="gallery-main">
        <img src={photoSrc(photos[k])} alt={`${alt} — foto ${k + 1} dari ${n}`} />
        {n > 1 && (
          <>
            <button type="button" className="gallery-nav prev" aria-label="Foto sebelumnya" onClick={() => go(-1)}>‹</button>
            <button type="button" className="gallery-nav next" aria-label="Foto berikutnya" onClick={() => go(1)}>›</button>
            <span className="gallery-count">{k + 1} / {n}</span>
          </>
        )}
      </div>
      {n > 1 && (
        <div className="gallery-thumbs">
          {photos.map((p, j) => (
            <button key={j} type="button" className={'gallery-thumb' + (j === k ? ' on' : '')} aria-label={`Lihat foto ${j + 1}`} aria-current={j === k} onClick={() => setI(j)}>
              <img src={photoSrc(p)} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Foto sampul (foto pertama) untuk kartu kamar. */
export function RoomCover({ photo, alt }: { photo?: string; alt: string }) {
  return (
    <div className="room-cover">
      {photo ? <img src={photoSrc(photo)} alt={alt} loading="lazy" /> : <NoPhoto label="Tanpa foto" />}
    </div>
  );
}

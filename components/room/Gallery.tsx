'use client';
import { useEffect, useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { fileUrl } from '@/lib/api/upload';

const URL_STALE = 4 * 60_000;

/** Tautan sementara untuk file foto (dibagikan cache-nya dengan komponen lain lewat key 'file-url'). */
export function usePhotoUrls(ids: string[]) {
  return useQueries({
    queries: ids.map((id) => ({ queryKey: ['file-url', id], queryFn: () => fileUrl(id), staleTime: URL_STALE })),
  }).map((q) => q.data?.url);
}

export const usePhotoUrl = (id: string | undefined) =>
  useQuery({ queryKey: ['file-url', id], queryFn: () => fileUrl(id!), staleTime: URL_STALE, enabled: !!id }).data?.url;

function NoPhoto({ label = 'Belum ada foto' }: { label?: string }) {
  return (
    <div className="gallery-empty">
      <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-8 8" /></svg>
      <span>{label}</span>
    </div>
  );
}

/** Galeri foto: gambar utama, tombol geser, dan thumbnail. `urls` berisi undefined selama tautan dimuat. */
export function Gallery({ urls, alt }: { urls: (string | undefined)[]; alt: string }) {
  const [i, setI] = useState(0);
  const n = urls.length;
  useEffect(() => { if (i >= n) setI(0); }, [i, n]);
  if (!n) return <div className="gallery"><div className="gallery-main"><NoPhoto /></div></div>;
  const go = (d: number) => setI((x) => (x + d + n) % n);
  const cur = urls[Math.min(i, n - 1)];
  return (
    <div className="gallery" onKeyDown={(e) => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); }}>
      <div className="gallery-main">
        {cur ? <img src={cur} alt={`${alt} — foto ${i + 1} dari ${n}`} /> : <div className="skeleton" style={{ height: '100%', borderRadius: 0 }} />}
        {n > 1 && (
          <>
            <button type="button" className="gallery-nav prev" aria-label="Foto sebelumnya" onClick={() => go(-1)}>‹</button>
            <button type="button" className="gallery-nav next" aria-label="Foto berikutnya" onClick={() => go(1)}>›</button>
            <span className="gallery-count">{i + 1} / {n}</span>
          </>
        )}
      </div>
      {n > 1 && (
        <div className="gallery-thumbs">
          {urls.map((u, k) => (
            <button key={k} type="button" className={'gallery-thumb' + (k === i ? ' on' : '')} aria-label={`Lihat foto ${k + 1}`} aria-current={k === i} onClick={() => setI(k)}>
              {u ? <img src={u} alt="" /> : <span className="skeleton" style={{ display: 'block', height: '100%' }} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Galeri dari id file (halaman pengelola). */
export function RoomPhotos({ ids, alt }: { ids: string[]; alt: string }) {
  return <Gallery urls={usePhotoUrls(ids)} alt={alt} />;
}

/** Foto sampul (foto pertama) untuk kartu kamar. */
export function RoomCover({ id, alt }: { id?: string; alt: string }) {
  const url = usePhotoUrl(id);
  return (
    <div className="room-cover">
      {!id ? <NoPhoto label="Tanpa foto" /> : url ? <img src={url} alt={alt} loading="lazy" /> : <div className="skeleton" style={{ height: '100%', borderRadius: 0 }} />}
    </div>
  );
}

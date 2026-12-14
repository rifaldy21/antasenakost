'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { compressImage } from '@/lib/api/upload';

export interface PickedPhoto { key: string; file: File; url: string }

/**
 * Pilih foto dari kamera tanpa langsung mengunggah (S8-05.1): foto dikompres dan disimpan di
 * perangkat, lalu diunggah bersama kiriman check-in/out lewat antrian offline.
 */
export default function PhotoPicker({ label, min, max = 20, onChange }: { label: string; min?: number; max?: number; onChange: (files: File[]) => void }) {
  const id = useId();
  const [items, setItems] = useState<PickedPhoto[]>([]);
  const [busy, setBusy] = useState(false);

  const urls = useRef(new Set<string>());
  useEffect(() => {
    const all = urls.current;
    return () => all.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const update = (next: PickedPhoto[]) => {
    setItems(next);
    onChange(next.map((p) => p.file));
  };
  const add = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    const files = await Promise.all(Array.from(list).map((f) => compressImage(f)));
    setBusy(false);
    const added = files.map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      return { key: `${file.name}-${file.size}-${Math.random()}`, file, url };
    });
    update([...items, ...added].slice(0, max));
  };
  const remove = (key: string) => {
    const p = items.find((x) => x.key === key);
    if (p) {
      URL.revokeObjectURL(p.url);
      urls.current.delete(p.url);
    }
    update(items.filter((x) => x.key !== key));
  };

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="file" accept="image/*" capture="environment" multiple disabled={busy || items.length >= max} onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
      {min !== undefined && <span className={'small ' + (items.length >= min ? '' : 'muted')}>{busy ? 'Memproses foto…' : `${items.length} foto${items.length < min ? ` — minimal ${min}` : ' ✓'}`}</span>}
      {items.length > 0 && (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {items.map((p, i) => (
            <span key={p.key} style={{ position: 'relative' }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- pratinjau blob lokal */}
              <img src={p.url} alt={`Foto ${i + 1}`} width={64} height={64} style={{ objectFit: 'cover', borderRadius: 6, border: '1px solid var(--line)' }} />
              <button type="button" aria-label={`Hapus foto ${i + 1}`} onClick={() => remove(p.key)} style={{ position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10, border: 0, background: 'var(--red)', color: '#fff', cursor: 'pointer', lineHeight: '20px', padding: 0 }}>×</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

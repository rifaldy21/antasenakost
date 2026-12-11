'use client';
import { useId, useState } from 'react';
import { errorMessage } from '@/lib/api/client';
import { uploadFile, type FilePurpose, type UploadedFile } from '@/lib/api/upload';

type Item = { key: string; name: string; status: 'uploading' | 'done' | 'error'; pct: number; error?: string; file?: UploadedFile };

/**
 * Kolom unggah file siap pakai (S0-07.2): membuka kamera di HP, kompres otomatis, progres per file.
 * Contoh: <FileUpload label="Foto KTP" purpose="ktp" capture="environment" onChange={(ids) => setKtp(ids[0])} />
 */
export default function FileUpload({
  label,
  purpose,
  accept = 'image/*',
  capture,
  multiple = false,
  min,
  onChange,
}: {
  label: string;
  purpose: FilePurpose;
  accept?: string;
  capture?: 'user' | 'environment';
  multiple?: boolean;
  /** Jumlah minimal file, mis. 3 foto check-in. Hanya untuk petunjuk tampilan. */
  min?: number;
  onChange?: (fileIds: string[]) => void;
}) {
  const id = useId();
  const [items, setItems] = useState<Item[]>([]);

  const patch = (key: string, p: Partial<Item>) =>
    setItems((list) => {
      const next = list.map((x) => (x.key === key ? { ...x, ...p } : x));
      if (p.status === 'done') onChange?.(next.filter((x) => x.status === 'done').map((x) => x.file!.fileId));
      return next;
    });

  const start = (files: FileList | null) => {
    if (!files?.length) return;
    const picked = Array.from(files).map((f) => ({ f, key: `${f.name}-${f.size}-${Date.now()}-${Math.random()}` }));
    setItems((list) => [...(multiple ? list : []), ...picked.map(({ f, key }) => ({ key, name: f.name, status: 'uploading' as const, pct: 0 }))]);
    if (!multiple) onChange?.([]);
    for (const { f, key } of picked) {
      uploadFile(f, purpose, (pct) => patch(key, { pct }))
        .then((file) => patch(key, { status: 'done', pct: 100, file }))
        .catch((e) => patch(key, { status: 'error', error: errorMessage(e) }));
    }
  };

  const done = items.filter((x) => x.status === 'done').length;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="file" accept={accept} capture={capture} multiple={multiple} onChange={(e) => start(e.target.files)} />
      {min !== undefined && (
        <span className={'small ' + (done >= min ? '' : 'muted')}>
          {done} file terunggah{done < min ? ` — minimal ${min}` : ' ✓'}
        </span>
      )}
      {items.length > 0 && (
        <ul className="stack" style={{ listStyle: 'none', margin: 0, padding: 0, gap: 4 }} aria-live="polite">
          {items.map((x) => (
            <li key={x.key} className="small row between">
              <span>{x.name}</span>
              {x.status === 'uploading' && <span className="muted">{x.pct}%</span>}
              {x.status === 'done' && <span style={{ color: 'var(--green)' }}>Terunggah ✓</span>}
              {x.status === 'error' && <span style={{ color: 'var(--red)' }} role="alert">{x.error}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

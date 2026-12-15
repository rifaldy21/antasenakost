'use client';
import { useEffect, useRef, type ReactNode } from 'react';

/** Dialog modal bawaan browser: fokus terkunci di dalam, Esc dan klik latar menutup. */
export default function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} className={'modal' + (wide ? ' wide' : '')} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && (
        <div className="modal-box">
          <header className="modal-head">
            <h2>{title}</h2>
            <button type="button" className="btn sm" aria-label="Tutup" onClick={onClose}>✕</button>
          </header>
          <div className="modal-body">{children}</div>
          {footer && <footer className="modal-foot">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}

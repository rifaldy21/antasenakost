'use client';
import { useEffect, useState } from 'react';

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

export default function RegisterSW() {
  const [deferred, setDeferred] = useState<BIPEvent | null>(null);
  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
    const onPrompt = (e: Event) => { e.preventDefault(); setDeferred(e as BIPEvent); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);
  if (!deferred) return null;
  return (
    <div className="install no-print" role="region" aria-label="Pasang aplikasi">
      <span>Pasang aplikasi Antasena di perangkat ini agar bisa dibuka dari layar utama.</span>
      <button className="btn sm primary" onClick={async () => { await deferred.prompt(); setDeferred(null); }}>Pasang</button>
    </div>
  );
}

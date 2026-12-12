// Web Push di perangkat ini (S7-06): izin browser → langganan PushManager → simpan di API.
// Service worker (/sw.js) didaftarkan RegisterSW hanya di build production, jadi push hanya aktif di sana.
import { api } from './api/client';

export type PushState = 'unsupported' | 'disabled' | 'denied' | 'off' | 'on';

const supported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Kunci VAPID base64url → Uint8Array untuk applicationServerKey. */
function keyBytes(base64url: string) {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

export async function pushState(): Promise<PushState> {
  if (!supported()) return 'unsupported';
  const reg = await registration();
  if (!reg) return 'unsupported';
  const key = await api<{ enabled: boolean; publicKey: string | null }>('/push/key').catch(() => null);
  if (!key?.enabled) return 'disabled';
  if (Notification.permission === 'denied') return 'denied';
  return (await reg.pushManager.getSubscription()) ? 'on' : 'off';
}

export async function enablePush(): Promise<PushState> {
  const reg = await registration();
  const key = await api<{ enabled: boolean; publicKey: string | null }>('/push/key');
  if (!reg || !key.enabled || !key.publicKey) return 'disabled';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key.publicKey) }));
  await api('/push/subscribe', { method: 'POST', body: sub.toJSON() });
  return 'on';
}

/** Hentikan push di perangkat ini (juga dipanggil saat keluar, agar perangkat bersama tidak menerima notifikasi). */
export async function disablePush(): Promise<PushState> {
  if (!supported()) return 'unsupported';
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) return 'off';
  await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
  return 'off';
}

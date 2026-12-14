/* Service worker Antasena: cache kerangka aplikasi, network-first untuk halaman, cache-first untuk aset. */
const VERSION = 'antasena-v3';
const SHELL = ['/', '/offline', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/emblem.png', '/logo.jpg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); return res; })
        .catch(() => caches.match(req).then((r) => r || caches.match('/offline')))
    );
    return;
  }
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && (req.url.includes('/_next/static/') || /\.(png|jpg|svg|woff2?)$/.test(req.url))) {
        const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy));
      }
      return res;
    }))
  );
});

// Web Push (S7-06). Payload dari API: { title, body, url, tag }.
self.addEventListener('push', (e) => {
  let data = { title: 'Antasena', body: 'Ada pemberitahuan baru.', url: '/' };
  try { data = { ...data, ...(e.data ? e.data.json() : {}) }; } catch (_) { /* payload bukan JSON */ }
  e.waitUntil(self.registration.showNotification(data.title, {
    body: data.body, tag: data.tag, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: data.url },
  }));
});

// Klik notifikasi: pakai jendela aplikasi yang sudah terbuka bila ada, lalu buka halaman tujuannya.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const win = list.find((c) => new URL(c.url).origin === self.location.origin);
      if (win) return win.focus().then((w) => (w && 'navigate' in w ? w.navigate(url) : self.clients.openWindow(url)));
      return self.clients.openWindow(url);
    })
  );
});

// Antrian offline check-in/out (S8-05.1). Data & foto ada di IndexedDB dan dikirim oleh halaman
// (lib/offline-queue.ts) agar sesi, refresh token, dan unggah foto memakai jalur yang sama.
// Saat koneksi kembali, Background Sync (Chrome/Android) membangunkan SW ini: SW meminta jendela
// aplikasi yang terbuka untuk sinkron. Tanpa jendela terbuka, SW menolak agar peramban mencoba
// lagi nanti; antrian juga dikirim otomatis begitu aplikasi dibuka.
self.addEventListener('sync', (e) => {
  if (e.tag !== 'inspection-sync') return;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      if (!list.length) throw new Error('Belum ada jendela aplikasi untuk sinkron');
      list.forEach((c) => c.postMessage({ type: 'offline-sync' }));
    })
  );
});

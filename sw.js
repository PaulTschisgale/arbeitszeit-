/* Arbeitszeit – Offline-Betrieb. Holt Dateien bevorzugt aus dem Netz (damit Updates ankommen)
   und nimmt nach 3 s oder ohne Netz die gespeicherte Kopie. Bei einem Update: CACHE-Namen ändern. */
const CACHE = 'arbeitszeit-2026-12-18';
const FILES = ['./', './index.html', './core.js', './app.js', './jszip.min.js', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cached = (await caches.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? await caches.match('./index.html') : undefined);
    const net = fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    });
    if (!cached) return net.catch(() => new Response('Offline', { status: 503 }));
    return Promise.race([net.catch(() => cached), new Promise(r => setTimeout(() => r(cached), 3000))]);
  })());
});

// Minimal service worker: caches the POS shell so the cashier screen opens offline. API calls are never cached here
// (the POS keeps its own menu cache + sync queue in IndexedDB).
const C = 'brewflow-shell-v1';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(C).then((c) => c.addAll(['/pos', '/icon.svg']).catch(() => {}))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  if (u.pathname.startsWith('/_next/static/') || u.pathname === '/icon.svg') { e.respondWith(caches.match(e.request).then((m) => m || fetch(e.request).then((r) => { const cp = r.clone(); caches.open(C).then((c) => c.put(e.request, cp)); return r; }))); return; }
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).then((r) => { if (u.pathname === '/pos') { const cp = r.clone(); caches.open(C).then((c) => c.put('/pos', cp)); } return r; }).catch(() => caches.match(u.pathname === '/pos' ? '/pos' : e.request).then((m) => m || Response.error())));
});

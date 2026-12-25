// Network first, cache as fallback: always fresh online, scorecard still opens offline.
const CACHE = 'krikbuzz-v1';
const SHELL = ['/', '/index.html', '/app.js', '/style.css', '/manifest.json', '/icon.svg', '/api/matches/demo/scorecard'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const { pathname } = new URL(e.request.url);
  if (e.request.method !== 'GET' || !SHELL.includes(pathname)) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request)));
});

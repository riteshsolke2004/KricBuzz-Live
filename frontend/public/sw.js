// Only the public application shell is cached. The latest public scorecard is
// stored separately by the match centre, including updates received over WS.
const CACHE = 'krikbuzz-shell-v5';
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  const page = await fetch('/index.html', { cache: 'reload' });
  const html = await page.clone().text();
  const assets = Array.from(html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g), m => m[1]);
  await cache.addAll([...assets, '/favicon.svg', '/manifest.webmanifest']);
  await cache.put('/index.html', page);
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const name of await caches.keys()) {
    if (name !== CACHE && /^(krikbuzz-shell-|cricketlive-)/.test(name)) await caches.delete(name);
  }
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== location.origin || req.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const page = await fetch(req);
        if (page.ok) await (await caches.open(CACHE)).put('/index.html', page.clone());
        return page;
      } catch {
        return caches.match('/index.html');
      }
    })());
  } else if (url.pathname.startsWith('/assets/') || ['image', 'manifest'].includes(req.destination)) {
    event.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) await (await caches.open(CACHE)).put(req, res.clone());
      return res;
    })());
  }
});

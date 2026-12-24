// Krikbuzz Live / CricketLive Service Worker (Bonus PWA: offline scorecard cache)
const STATIC_CACHE = 'cricketlive-static-v1';
const API_CACHE = 'cricketlive-scorecard-v1';
const APP_SHELL = ['/', '/index.html', '/favicon.svg', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== STATIC_CACHE && k !== API_CACHE)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Ignore WebSocket upgrades and non-http schemes
  if (!url.protocol.startsWith('http')) return;

  // Network-first with offline cache fallback for match list & scorecards
  if (
    url.pathname.startsWith('/api/matches') &&
    (url.pathname.endsWith('/scorecard') || url.pathname === '/api/matches' || url.pathname.endsWith('/balls'))
  ) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(API_CACHE).then((cache) => cache.put(request, copy));
          }
          return res;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Static shell fallback for navigation requests
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/index.html'))
    );
  }
});

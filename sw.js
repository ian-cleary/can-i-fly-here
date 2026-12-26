/* FlySafe — service worker.
   v15: restricted airspace refresh, SI 2026/1362 prohibited places (198 sites, in force 24 Dec 2026) + UK AIP ENR 5.1 AIRAC 2026-12-24.
   v14: GB→UK rules mapping fix (GPS rules panel in the UK) + OurAirports fineprint correction.
   v13: airfield bullet fix (5 km threshold wording) + restore of 1 Nov restyle/Places comment reverted by stale local push.
   v12: Places comment correction (sensitive-places layer is live, not dormant).
   v11: family-vernacular restyle (cream theme) + new icon set + favicon.
   v5: cache-first app shell (same-origin) incl. embedded airfield data;
   network-first for the reverse-geocode API, with a graceful offline
   fallback the app already handles as "degraded". */
const CACHE = 'flysafe-v15';
const ASSETS = [
  './',
  './index.html',
  './airports.json',
  './restricted.json',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-180.png',
  './icon-152.png',
  './icon-120.png',
  './favicon.ico'
];
const API_HOSTS = ['overpass-api.de', 'api.bigdatacloud.net'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* Offline: answer API calls with 503 JSON so the app's fetch logic
   takes its existing graceful "degraded" path (warns, doesn't crash). */
function offlineApiResponse() {
  return new Response(JSON.stringify({ error: 'offline' }), {
    status: 503,
    headers: { 'Content-Type': 'application/json' }
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return; /* Overpass POSTs go straight to the network */
  const url = new URL(req.url);

  /* Airfield data: network-first so the daily data refresh actually
     reaches installed clients; cache is only the offline fallback. */
  if (url.origin === self.location.origin && url.pathname.endsWith('airports.json')) {
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match(req, { ignoreSearch: true }))
    );
    return;
  }

  /* Restricted-airspace data: network-first, same pattern as airfields. */
  if (url.origin === self.location.origin && url.pathname.endsWith('restricted.json')) {
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match(req, { ignoreSearch: true }))
    );
    return;
  }

  /* Live data APIs: network-first. */
  if (API_HOSTS.indexOf(url.hostname) !== -1) {
    event.respondWith(fetch(req).catch(offlineApiResponse));
    return;
  }

  /* App shell + same-origin: cache-first, then network (runtime-cached),
     then the cached page for navigations when fully offline. */
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (url.origin === self.location.origin && res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match('./index.html'));
    })
  );
});

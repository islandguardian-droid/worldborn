/* Worldborn Offline-Capable Service Worker (Relative-Path GitHub Pages Safe) */
const SHELL_CACHE = 'worldborn-shell-v8';
const FONT_CACHE = 'worldborn-fonts-v1';
const VALID_CACHES = new Set([SHELL_CACHE, FONT_CACHE]);

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-maskable.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => {
      return Promise.all(
        PRECACHE_ASSETS.map((asset) =>
          cache.add(new Request(asset, { cache: 'reload' })).catch(() => null)
        )
      );
    }).then(() => {
      // Activate immediately on initial install so offline works on first visit
      if (!self.registration.active) {
        return self.skipWaiting();
      }
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('worldborn-') && !VALID_CACHES.has(key))
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Optional web fonts: stale-while-revalidate with graceful offline fallback
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONT_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          const networkPromise = fetch(req)
            .then((res) => {
              if (res && (res.ok || res.type === 'opaque')) {
                cache.put(req, res.clone()).catch(() => {});
              }
              return res;
            })
            .catch(() => cached);
          return cached || networkPromise;
        })
      )
    );
    return;
  }

  // Only intercept same-origin requests within our app scope
  if (url.origin !== self.location.origin) return;
  const scopeUrl = new URL('./', self.registration.scope).href;
  if (!url.href.startsWith(scopeUrl)) return;

  const isNav = req.mode === 'navigate' || req.destination === 'document';
  const indexUrl = new URL('./index.html', self.registration.scope).href;
  const rootUrl = new URL('./', self.registration.scope).href;

  if (isNav || url.href === indexUrl || url.href === rootUrl) {
    // Network-first for HTML so GitHub Pages updates arrive promptly, with full offline fallback
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((cache) => {
              cache.put(req, copy.clone()).catch(() => {});
              cache.put(indexUrl, copy).catch(() => {});
            });
          }
          return res;
        })
        .catch(() =>
          caches.open(SHELL_CACHE).then((cache) =>
            cache.match(req)
              .then((hit) => hit || cache.match(indexUrl))
              .then((hit) => hit || cache.match(rootUrl))
          )
        )
    );
    return;
  }

  // Same-origin static assets (manifest, icons): cache-first with background refresh
  event.respondWith(
    caches.open(SHELL_CACHE).then((cache) =>
      cache.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res && res.ok) {
              cache.put(req, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    )
  );
});

const CACHE_NAME = 'aftloz-static-v4';
const OFFLINE_FALLBACK_URL = '/index.html';
const STATIC_ASSETS = [
  '/manifest.json',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

const STATIC_ASSET_SET = new Set(STATIC_ASSETS);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        await cache.addAll(STATIC_ASSETS);
        try {
          const freshShell = await fetch(OFFLINE_FALLBACK_URL, {
            cache: 'no-store',
            credentials: 'same-origin',
          });
          if (freshShell.ok) {
            await cache.put(OFFLINE_FALLBACK_URL, freshShell.clone());
          }
        } catch {
          // Offline during install; navigation fallback still handled gracefully.
        }
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const {request} = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept API calls, worker script, well-known metadata, or hashed JS/CSS assets.
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/.well-known/') ||
    url.pathname === '/sw.js'
  ) {
    return;
  }

  const isHtmlRequest =
    request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname === '/index.html';

  if (isHtmlRequest) {
    // Always fetch fresh HTML when online so browsers receive the latest chunk hashes.
    event.respondWith(
      fetch(
        new Request(url.href, {
          method: 'GET',
          headers: {Accept: 'text/html,application/xhtml+xml'},
          cache: 'no-store',
          credentials: 'same-origin',
        }),
      )
        .then((response) => {
          const contentType = response.headers.get('Content-Type') ?? '';
          if (response.ok && contentType.includes('text/html')) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(OFFLINE_FALLBACK_URL, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(OFFLINE_FALLBACK_URL);
          if (cached) return cached;
          return new Response(
            '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline — Aftloz</title></head><body style="background:#09090b;color:#f4f4f5;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center"><div><h1 style="font-size:20px;margin:0 0 8px">You are offline</h1><p style="font-size:14px;color:#a1a1aa;margin:0 0 16px">Reconnect to the internet to load the latest version of Aftloz.</p><button onclick="location.reload()" style="background:#f4f4f5;color:#09090b;border:0;border-radius:10px;padding:10px 18px;font-weight:600;cursor:pointer">Retry</button></div></body></html>',
            {
              status: 503,
              headers: {'Content-Type': 'text/html; charset=utf-8'},
            },
          );
        }),
    );
    return;
  }

  // Only manage caching for static icons and manifest; let everything else hit the network directly.
  if (STATIC_ASSET_SET.has(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => (await caches.match(request)) || Response.error()),
    );
  }
});

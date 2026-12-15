const CACHE = 'garden-ai-v86';
// Critical shell: cached atomically on install. index.html is stored once;
// navigations to the site root are served this same entry (see page()),
// so precaching the root URL too would only duplicate ~141 KB.
// icon-512.png is install artwork, not shell: the browser fetches it when
// installing (online) and the fetch handler runtime-caches it if requested.
// The old v3 loader shim is no longer precached or injected: index.html
// loads garden-enhancements.js directly, so the shim only cost an extra
// request per load. The file stays in the repo for older service workers.
const SHELL = [
  './index.html',
  './garden-features.js',
  './garden-location.js',
  './garden-backup.js',
  './garden-enhancements.js',
  './garden-v4.js',
  './garden-v5.js',
  './garden-seedkit.js',
  './plant-picker.js',
  './garden-plot.js',
  './garden-soil.js',
  './garden-bed-verdict.js',
  './garden-watering.js',
  './garden-context.js',
  './garden-intelligence.js',
  './garden-todo.js'
];
// Optional shell assets: a font/icon/manifest failure must not block the
// whole install. Anything missed here is runtime-cached on first use, and
// the app renders with fallback fonts/icons if it is still missing offline.
const OPTIONAL = [
  './manifest.json',
  './icon-192.png',
  './icon.svg',
  './fonts/bitter-latin-wght-normal.woff2',
  './fonts/public-sans-latin-wght-normal.woff2'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(async c => {
        await c.addAll(SHELL);
        await Promise.allSettled(OPTIONAL.map(u => c.add(u)));
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

// Cache-first navigation: serve the precached shell as-is. No text decode
// or string surgery per load; freshness comes from the CACHE version bump
// plus the in-app update banner, as before.
async function page(req) {
  const cached = await caches.match(req, { ignoreSearch: true })
    || await caches.match('./index.html');
  if (cached) return cached;
  try {
    const r = await fetch(req);
    if (r && r.ok) {
      const c = await caches.open(CACHE);
      c.put('./index.html', r.clone());
    }
    return r;
  } catch {
    return (await caches.match('./index.html')) || new Response(
      '<!doctype html><title>Garden AI</title><p>Garden AI is offline and not cached yet. Reconnect once to finish installing.</p>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.hostname === 'api.open-meteo.com') {
    e.respondWith(fetch(e.request, { cache: 'no-store' }).catch(() => caches.match(e.request)));
    return;
  }
  if (e.request.mode === 'navigate' || u.pathname.endsWith('/index.html')) {
    e.respondWith(page(e.request));
    return;
  }
  e.respondWith(
    caches.match(e.request).then(
      cached =>
        cached ||
        fetch(e.request).then(r => {
          if (r && r.ok && u.origin === self.location.origin) {
            const copy = r.clone();
            caches.open(CACHE).then(c => c.put(e.request, copy));
          }
          return r;
        })
    )
  );
});

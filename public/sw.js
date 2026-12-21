const CACHE = 'ffa-app-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const isolate = (r) => {
      if (!r || r.status === 0) return r;
      const h = new Headers(r.headers);
      h.set('Cross-Origin-Opener-Policy', 'same-origin');
      h.set('Cross-Origin-Embedder-Policy', 'require-corp');
      return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
    };
    const hashed = url.pathname.includes('/assets/');
    const hit = await cache.match(e.request);
    if (hit && hashed) return isolate(hit);
    try {
      const res = await fetch(e.request);
      if (res.ok) await cache.put(e.request, res.clone());
      return isolate(res);
    } catch (err) {
      if (hit) return isolate(hit);
      throw err;
    }
  })());
});

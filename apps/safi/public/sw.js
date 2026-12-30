// الجدول من غير نت: قشرة صفحات الفريق والملفات الثابتة بس. البيانات نفسها في localStorage وبتتمسح عند الخروج
const CACHE = 'shell-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', (e) => {
  if (!Array.isArray(e.data)) return;
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(e.data.map((u) => c.add(u).catch(() => {})))));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const asset = url.pathname.startsWith('/_next/static/');
  const page = e.request.mode === 'navigate' && url.pathname.startsWith('/team');
  if (!asset && !page) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (asset) {
        const hit = await cache.match(e.request);
        if (hit) return hit;
      }
      try {
        const res = await fetch(e.request);
        if (res.ok) await cache.put(e.request, res.clone());
        return res;
      } catch (err) {
        const hit = await cache.match(e.request, { ignoreSearch: true });
        if (hit) return hit;
        throw err;
      }
    })(),
  );
});

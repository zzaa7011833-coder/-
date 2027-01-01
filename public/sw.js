'use strict';
// نسخة صغيرة من قشرة التطبيق: تفتح من الشاشة الرئيسية بسرعة، وبرضه بتجيب أي نشر جديد.
const V = 'salati-v1';
const SHELL = ['/', '/app.js', '/styles.css', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(V);
    await Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== V).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// بنجيب من الشبكة ونحدّث الكاش، وبنرد من الكاش على طول لو موجود
async function freshFirst(req, cacheKey) {
  const cache = await caches.open(V);
  const hit = await cache.match(cacheKey || req);
  const net = fetch(req).then((res) => {
    if (res && res.ok) cache.put(cacheKey || req, res.clone());
    return res;
  }).catch(() => null);
  if (hit) { net.catch(() => {}); return hit; }
  const res = await net;
  return res || new Response('', { status: 503, statusText: 'offline' });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // الـ API عمره ما بيتكاش: بيانات الصلاة لازم تكون حقيقية
  if (url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') {
    e.respondWith(freshFirst(req, '/'));
    return;
  }
  if (/^\/(app\.js|styles\.css|manifest\.webmanifest|icons\/|fonts\/)/.test(url.pathname)) {
    e.respondWith(freshFirst(req));
  }
});

// IM Engineering portal app: keeps the portal's own pages on the device so the app opens fast
// and still shows its sign-in page without a connection. Account data (Supabase) is never stored here.
const CACHE = 'im-portal-v10';
const OK_HOSTS = ['cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('im-portal-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin && !OK_HOSTS.includes(url.hostname)) return;
  // newest copy first, the stored copy only when offline
  e.respondWith(fetch(req).then(res => {
    if (res.ok && (res.type === 'basic' || res.type === 'cors')) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy));
    }
    return res;
  }).catch(() => caches.match(req).then(hit => hit ||
    (req.mode === 'navigate' ? caches.match(self.registration.scope) : undefined) || Response.error())));
});

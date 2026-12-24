// IM Engineering portal app: keeps the portal's own pages on the device so the app opens fast
// and still shows its sign-in page without a connection. Account data (Supabase) is never stored here.
const CACHE = 'im-portal-v101';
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
  // the portal's own files are checked with the server each time, so a new version shows at once
  const fresh = url.origin !== self.location.origin ? fetch(req)
    : req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
    : fetch(req, { cache: 'no-cache' });
  e.respondWith(fresh.then(res => {
    if (res.ok && (res.type === 'basic' || res.type === 'cors')) {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy));
    }
    return res;
  }).catch(() => caches.match(req).then(hit => hit ||
    (req.mode === 'navigate' ? caches.match(self.registration.scope) : undefined) || Response.error())));
});

// Phone and computer notifications sent by the portal-push function in Supabase.
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  const url = typeof d.url === 'string' && d.url.startsWith('/') ? d.url : '/portal/?open=notes';
  // a dot on the app icon, even while the app is closed
  const badge = self.navigator && self.navigator.setAppBadge ? self.navigator.setAppBadge().catch(() => {}) : Promise.resolve();
  e.waitUntil(Promise.all([badge, self.registration.showNotification(d.title || 'IM Engineering Portal', {
    body: d.body || '', icon: '/portal/icons/icon-192.png', badge: '/portal/icons/icon-192.png',
    tag: d.tag || undefined, data: { url } })]));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const raw = (e.notification.data && e.notification.data.url) || '/portal/?open=notes';
  const url = new URL(raw.startsWith('/') ? raw : '/portal/?open=notes', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(self.location.origin) && /\/portal\//.test(c.url));
    if (open) return open.navigate(url).then(c => (c || open).focus()).catch(() => open.focus());
    return self.clients.openWindow(url);
  }));
});

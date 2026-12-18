self.addEventListener('install', e => e.waitUntil(
  caches.open(version).then(cache => cache.addAll(assets.map(file=>new Request(new URL(file,self.registration.scope),{cache:"reload"}))))
));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys =>
  Promise.all(keys.filter(k => k.startsWith('test-') && k !== 'test-config' && k !== version).map(k => caches.delete(k)))
)));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  const file = url.pathname.slice(1) || 'index.html';
  if (url.origin !== location.origin || e.request.method !== 'GET' || !assets.includes(file)) return;
  e.respondWith(caches.open(version).then(async cache => (await cache.match(file)) || fetch(e.request)));
});

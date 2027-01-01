const version = 'asina-v39';
const assets = ['firebase-app.js','firebase-database.js','stock.css','stock.js','stock-art.png','purchases.js','consumption.js','recipes.js','recipe-drafts.json',
  'index.html','admin.html','payments.js','table-bill.js','expense-catalog.js',
  'order-merge.js','order-queue.js','live-orders.js','staff.js','manifest.json','apple-touch-icon.png','icon-192.png','icon-512.png'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(version).then(cache=>cache.addAll(assets.map(file=>
    new Request(new URL(file,self.registration.scope),{cache:'reload'}))))
));
// Açık kasaları yeniden yüklemeden, son sekme kapandığında sürüm değiştir.
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys =>
  Promise.all(keys.filter(k=>/^asina-v[0-9]+$/.test(k) && k!==version).map(k=>caches.delete(k)))
)));
self.addEventListener('fetch', e => {
  const scope = self.registration.scope;
  if (e.request.method !== 'GET' || !e.request.url.startsWith(scope)) return;
  const file = e.request.url.slice(scope.length).split('?')[0] || 'index.html';
  if (!assets.includes(file)) return;
  e.respondWith(caches.open(version).then(async cache => (await cache.match(file)) || fetch(e.request)));
});

// Push bildirimi (uygulama kapalıyken FCM üzerinden gelir)
self.addEventListener('push', e => {
  let data = { title: '🛎️ Yeni Sipariş!', body: 'Uygulamayı açın.', tag: 'asina-order' };
  try { Object.assign(data, e.data.json()); } catch(err) {}
  e.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: './apple-touch-icon.png',
      badge: './icon-192.png',
      tag: data.tag,
      requireInteraction: false,
      data
    })
  );
});

// Bildirimine tıklanınca uygulamayı öne getir
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if (c.url.includes('index.html') || /\/$/.test(c.url)) return c.focus();
      }
      return clients.openWindow('./index.html');
    })
  );
});

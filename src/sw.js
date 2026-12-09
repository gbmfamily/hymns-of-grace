/* Hymns of Grace service worker: hymns you open keep working offline.
   Assets: cache first. Pages and API: network first, falling back to the saved copy. Console is never cached. */
var V = 'hog-__VERSION__';
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return c.addAll(['/', '/hymns/', '/api/index.json']); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== V; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.pathname.indexOf('/admin') === 0) return;
  var same = url.origin === location.origin, fonts = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!same && !fonts) return;
  if (fonts || url.pathname.indexOf('/assets/') === 0) {
    e.respondWith(caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) { var c = res.clone(); caches.open(V).then(function (ca) { ca.put(req, c); }); return res; });
    }));
    return;
  }
  e.respondWith(fetch(req).then(function (res) {
    if (res.ok) { var c = res.clone(); caches.open(V).then(function (ca) { ca.put(req, c); }); }
    return res;
  }).catch(function () { return caches.match(req).then(function (hit) { return hit || caches.match('/'); }); }));
});

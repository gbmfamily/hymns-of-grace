/* Hymns of Grace service worker: the site works like an app, and hymns keep working offline.
   - hog-static-<version>: the app shell (CSS, JS, icons, home). Replaced on every release.
   - hog-runtime: pages and hymn data you opened or saved. Kept across releases, refreshed when online.
   Pages and API: network first, then the saved copy. A hymn saved as data but never opened is shown
   through /offline-hymn/. Assets and fonts: saved copy first. The console (/admin/) is never cached. */
var V = 'hog-static-__VERSION__', RUNTIME = 'hog-runtime';
var SHELL = ['/', '/hymns/', '/offline-hymn/', '/app/', '/api/index.json', '/assets/js/render.js', '/assets/js/site.js', '/assets/css/site.css', '/assets/img/logo-240.jpg', '/assets/img/icon-192.png', '/site.webmanifest'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== V && k !== RUNTIME; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function save(req, res) {
  if (res && res.ok && res.type !== 'opaqueredirect') { var c = res.clone(); caches.open(RUNTIME).then(function (ca) { ca.put(req, c); }); }
  return res;
}
function fromCache(req) {
  return caches.match(req, { ignoreSearch: true }).then(function (hit) {
    if (hit) return hit;
    var url = new URL(req.url);
    if (req.mode === 'navigate' && /^\/hymns\/\d+\/?$/.test(url.pathname)) return caches.match('/offline-hymn/');
    if (req.mode === 'navigate') return caches.match('/');
    return Response.error();
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  // The console is never cached. /api/all.json (every hymn, for "Save all") is split into the per-hymn files by the page, so keep no second copy.
  if (req.method !== 'GET' || url.pathname.indexOf('/admin') === 0 || url.pathname === '/api/all.json') return;
  var same = url.origin === location.origin, fonts = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!same && !fonts) return;
  if (fonts || url.pathname.indexOf('/assets/') === 0) {
    // Exact match first (asset URLs carry ?v=<release>), then the network, then any saved version.
    e.respondWith(caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) { return save(req, res); }).catch(function () { return caches.match(req, { ignoreSearch: true }).then(function (h) { return h || Response.error(); }); });
    }));
    return;
  }
  e.respondWith(fetch(req).then(function (res) { return save(req, res); }).catch(function () { return fromCache(req); }));
});

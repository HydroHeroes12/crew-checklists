/* Offline cache for HHR Toolbox. Bump VERSION when files change. */
var VERSION = 'hhc-v27r-2026-12-10-sink-perimeter-appliances';
var KEEP_CACHE = 'hhc-keep'; /* profile backup written by app.js: never delete it */
var ASSETS = [
  './', 'index.html', 'styles.css', 'app.js', 'manifest.json',
  'checklists/index.json', 'checklists/truck.json', 'checklists/inspection.json', 'checklists/onboarding.json', 'checklists/submit.json', 'handbook/handbook.json', 'water-guide/guide.json', 'training-manual/manual.json', 'numbering.json', 'scope-builder/scope.js', 'scope-builder/catalog.json',
  'icons/logo-header.png', 'icons/favicon-64.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION && k !== KEEP_CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }).then(function () {
    return self.clients.matchAll({ type: 'window' }).then(function (clients) {
      clients.forEach(function (c) { c.postMessage({ type: 'SW_UPDATED', version: VERSION }); });
    });
  }));
});
/* Only old app-file caches are deleted above. localStorage, IndexedDB and cookies are never touched by updates. */
/* Network-first for checklist data (so list edits show up), cache-first for everything else. */
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  var isData = /\/(checklists|handbook|water-guide|training-manual|scope-builder)\/[^/]+\.json$/.test(new URL(req.url).pathname) || /\/numbering\.json$/.test(new URL(req.url).pathname);
  if (isData || req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (res) {
      var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); return res;
    }).catch(function () { return caches.match(req, { ignoreSearch: true }).then(function (r) { return r || caches.match('index.html'); }); }));
  } else {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(function (r) {
      return r || fetch(req).then(function (res) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); return res; });
    }));
  }
});

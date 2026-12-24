const CACHE = 'sm1-v12';
const ASSETS = ['./index.html', './app.js', './styles.css', './manifest.json'];

self.addEventListener('install', function(ev) {
  ev.waitUntil(
    caches.open(CACHE).then(function(c) {
      return c.addAll(ASSETS);
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function(ev) {
  ev.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.filter(function(k) { return k !== CACHE; })
            .map(function(k) { return caches.delete(k); })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', function(ev) {
  const req = ev.request;
  if (req.method !== 'GET') return;

  // No cachear peticiones externas a Google Apps Script
  if (req.url.indexOf('script.google.com') !== -1) {
    return;
  }

  ev.respondWith(
    caches.match(req).then(function(hit) {
      return hit || fetch(req).then(function(res) {
        const clone = res.clone();
        caches.open(CACHE).then(function(c) { c.put(req, clone); });
        return res;
      }).catch(function() {
        if (req.mode === 'navigate') {
          return caches.match('./index.html');
        }
      });
    })
  );
});
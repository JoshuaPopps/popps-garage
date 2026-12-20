/* Pocket Garage service worker — caches the landing page shell so the
   garage works offline and can be added to the home screen. */
var CACHE = 'pocket-garage-v41';
var CACHE_PREFIX = 'pocket-garage-';
var ASSETS = [
  './bike-profile.js',
  './bike-families.js',
  './bike-art.js',
  './bike-picker.js',
  './garage-backup.js',
  './polish.css', './polish.js', './bike-hero.js',
  './',
  'styles.css',
  'sw-update.js',
  'manifest.webmanifest',
  'assets/icon.svg',
  'assets/library-reader-90.png',
  'assets/carb-tune-90.svg',
  'assets/bike-log-90.svg',
  'assets/dyno-90.svg',
  'assets/speedometer-90.svg',
  'assets/timing-90.svg',
  'assets/build-sheets-90.svg',
  'assets/evo-diagnostic-90.svg',
  'assets/fuel-log-90.png',
  'assets/parts-stash-90.png',
  'assets/documents-renewals-90.png',
  'assets/chopper-daddy-90.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) { return cache.addAll(ASSETS); })
  );
});

/* Update button: the waiting worker takes over only when the user taps
 * "Update available" — no install-time skipWaiting (see sw-update.js). */
self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      /* Scope to this app's own caches — siblings share the origin. */
      return Promise.all(keys.filter(function (k) { return k.indexOf(CACHE_PREFIX) === 0 && k !== CACHE; }).map(function (k) {
        return caches.delete(k);
      }));
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then(function (cached) {
      return cached || fetch(event.request).then(function (response) {
        /* Runtime-cache same-origin OK responses only. */
        if (response && response.ok && new URL(event.request.url).origin === self.location.origin) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
        }
        return response;
      }).catch(function () { return cached; });
    })
  );
});

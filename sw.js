/* Service worker — offline capability WITHOUT the stale-version problem.
 *
 * The app shipped v7.3, v7.4 and v7.5 while phones kept showing older copies,
 * and that is the failure this file exists to make impossible. The strategy is
 * NETWORK-FIRST, not cache-first:
 *
 *   online  -> always fetch from the server, then refresh the cached copy.
 *              You cannot be served a stale version while you have signal.
 *   offline -> fall back to the cached copy, so a pitch with no signal still
 *              gives you the whole app.
 *
 * Cache-first would be faster and is what most PWAs do. It is also exactly how
 * you end up training against a three-week-old build, so it is not used here.
 *
 * The cache name carries the build version, so activating a new worker drops
 * every older cache rather than leaving them to accumulate.
 *
 * C2 (no runtime network calls) is about THIRD-PARTY requests — fonts, CDNs,
 * analytics — which stall the app when there is no signal. Everything here is
 * same-origin: the app asking for its own files, and falling back to cache the
 * moment the network is not there.
 */

var VERSION = '7.7';
var CACHE = 'mbe-total-football-' + VERSION;
var SHELL = ['./', './index.html', './manifest.webmanifest',
             './icon-192.png', './icon-512.png'];

self.addEventListener('install', function (e) {
  // Pre-cache the shell so the very first offline launch works. It does NOT
  // skipWaiting: a new version must not swap in under you mid-session. The
  // page asks for that explicitly when you tap Update.
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) { return c.addAll(SHELL); })
      .catch(function () { /* a failed pre-cache must not block install */ })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === CACHE ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;

  e.respondWith(
    fetch(req, { cache: 'no-store' }).then(function (res) {
      if (res && res.status === 200 && res.type === 'basic') {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req).then(function (hit) {
        // A navigation that misses the cache still has to render something,
        // so fall back to the shell rather than the browser's error page.
        return hit || (req.mode === 'navigate'
          ? caches.match('./index.html')
          : Promise.reject(new Error('offline and uncached')));
      });
    })
  );
});

/**
 * service-worker.js
 * -----------------------------------------------------------------------
 * Strategy:
 *  - Same-origin app-shell files (HTML/CSS/JS/manifest/icons) are served
 *    NETWORK-FIRST: try the network so a new deploy is picked up the next
 *    time the app opens with a connection, falling back to the cached copy
 *    when offline. This is what makes "I pushed a change" actually show up
 *    in an already-installed home-screen app without needing to bump a
 *    version number on every deploy.
 *  - Third-party CDN assets (Dexie, Google Fonts) are CACHE-FIRST, since
 *    they're pinned to a specific version and don't change between your
 *    own deploys — no need to re-fetch them every load.
 *
 * CACHE_VERSION only needs bumping if you want to force a clean slate
 * (e.g. after removing a file from APP_SHELL); it is NOT required for
 * ordinary content updates to be picked up anymore.
 * -----------------------------------------------------------------------
 */

const CACHE_VERSION = "justdot-v2";

const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/styles.css",
  "./js/crypto.js",
  "./js/content.js",
  "./js/db.js",
  "./js/figo.js",
  "./js/gestation.js",
  "./js/app.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

function isOwnAsset(url) {
  return url.origin === self.location.origin;
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);

  if (isOwnAsset(url)) {
    // Network-first: always prefer the live deploy when there's a connection.
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(event.request, clone)).catch(() => {});
          }
          return response;
        })
        .catch(() =>
          caches.match(event.request).then((cached) => {
            if (cached) return cached;
            if (event.request.mode === "navigate") return caches.match("./index.html");
            return new Response("", { status: 504, statusText: "Offline" });
          })
        )
    );
    return;
  }

  // Third-party CDN assets: cache-first.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(event.request, clone)).catch(() => {});
          }
          return response;
        })
        .catch(() => new Response("", { status: 504, statusText: "Offline" }));
    })
  );
});

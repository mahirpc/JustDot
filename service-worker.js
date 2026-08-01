/**
 * service-worker.js
 * -----------------------------------------------------------------------
 * Caches the entire app shell on install so JustDot launches instantly and
 * works fully offline, per the PWA requirement. Cache-first for the app
 * shell (HTML/CSS/JS/icons), falling back to network, and only refreshing
 * when CACHE_VERSION changes (i.e. a new commit is deployed).
 *
 * Third-party CDN assets (Dexie, Google Fonts) are cached opportunistically
 * as they're fetched, so a returning visitor is offline-resilient there too,
 * but the app never depends on them being re-fetched once cached.
 * -----------------------------------------------------------------------
 */

const CACHE_VERSION = "justdot-v1";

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

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((response) => {
          // Opportunistically cache same-origin and CDN assets for offline use.
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(event.request, clone)).catch(() => {});
          }
          return response;
        })
        .catch(() => {
          // Offline and not cached — for navigations, fall back to the shell.
          if (event.request.mode === "navigate") return caches.match("./index.html");
          return new Response("", { status: 504, statusText: "Offline" });
        });
    })
  );
});

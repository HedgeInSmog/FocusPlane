// sw.js - updated
const CACHE = "focusplane-v1";

// A list of local resources we always want to be cached.
const ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./manifest.json",
  "./icons/icon-192x192.png",
  "./icons/icon-512x512.png",
];

// The install handler takes care of precaching the resources we always need.
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => {
      return c.addAll(ASSETS);
    }),
  );
  self.skipWaiting();
});

// The activate handler takes care of cleaning up old caches.
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((k) => {
          if (k !== CACHE) {
            return caches.delete(k);
          }
        }),
      );
    }),
  );
  self.clients.claim();
});

// The fetch handler serves assets from the cache.
// For anything else, it tries to fetch from the network.
// If the network fails, it falls back to the cache. This is a cache-first strategy.
self.addEventListener("fetch", (e) => {
  // Only handle GET requests
  if (e.request.method !== "GET") {
    return;
  }

  // For same-origin requests, use the cache-first strategy.
  if (e.request.url.startsWith(self.location.origin)) {
    e.respondWith(
      caches.match(e.request).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }

        return caches.open(CACHE).then((cache) => {
          return fetch(e.request).then((response) => {
            // Put a copy of the response in the cache for future requests.
            return cache.put(e.request, response.clone()).then(() => {
              return response;
            });
          });
        });
      }),
    );
  }
});

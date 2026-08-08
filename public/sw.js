const CACHE_NAME = "tcc-v2";
const APP_SHELL = ["/", "/manifest.webmanifest", "/icons/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  const cacheableAsset =
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/_next/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/exercise-media/") || url.pathname === "/manifest.webmanifest");
  const isDocumentNavigation = event.request.mode === "navigate" || event.request.destination === "document";

  // Auth routes and APIs must always reach the network; never return the app shell for data requests.
  if (!cacheableAsset) {
    event.respondWith(isDocumentNavigation ? fetch(event.request).catch(() => caches.match("/")) : fetch(event.request));
    return;
  }
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (!response.ok || response.headers.has("set-cookie")) return response;
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});

/* Wicketline service worker — offline app shell for scoring at the ground.
 * Strategy (never serve a stale broken shell):
 * - Navigations: network-first, fall back to the cached page (query ignored,
 *   so /score?id=... opens offline), then to the cached home page.
 * - Static assets (hashed JS/CSS, icons): cache-first + background refresh.
 * - Versioned cache: old versions are deleted on activate. */
const VERSION = "wicketline-v8";
const SHELL = [
  "/",
  "/create",
  "/score",
  "/match",
  "/live",
  "/tournaments",
  "/tournament",
  "/rules",
  "/manifest.webmanifest",
  "/icons/180",
  "/icons/192",
  "/icons/512",
  "/icons/maskable-512",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION);
      await cache.addAll(SHELL);
      // Also precache the hashed JS/CSS chunks each shell page needs, so
      // e.g. the scorer opens offline even if it was never visited online.
      const assets = new Set();
      for (const path of SHELL.filter((p) => !p.includes("."))) {
        try {
          const html = await (await fetch(path)).text();
          for (const match of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g))
            assets.add(match[1]);
        } catch {
          /* shell HTML is already cached; chunks cache at runtime too */
        }
      }
      await Promise.allSettled([...assets].map((a) => cache.add(a)));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(VERSION);
          return (
            (await cache.match(request, { ignoreSearch: true })) ||
            (await cache.match("/")) ||
            Response.error()
          );
        })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const refresh = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || refresh;
    })
  );
});

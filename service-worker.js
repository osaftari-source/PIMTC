const CACHE_NAME = "pimtc-v17-6-1";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./robots.txt",
  "./sitemap.xml",
  "./css/style.css",
  "./css/style.css?v=17.6.1",
  "./js/app.js",
  "./js/app.js?v=17.6.1",
  "./js/ball.js?v=17.6.1",
  "./js/scenes.js?v=17.6.1",
  "./slam/",
  "./slam/slam.css?v=17.6.1",
  "./slam/config.js?v=17.6.1",
  "./slam/engine.js?v=17.6.1",
  "./slam/slam.js?v=17.6.1",
  "./slam/figtree.woff2",
  "./slam/one.webp",
  "./slam/gold.webp",
  "./data/home.json",
  "./data/men.json",
  "./data/women.json",
  "./data/doubles.json",
  "./data/tournaments.json",
  "./data/results.json",
  "./data/standings.json",
  "./data/playoffs.json",
  "./data/live.json",
  "./data/updates.json",
  "./data/live-standings.json",
  "./data/schedule.json",
  "./data/events.json",
  "./data/club.json",
  "./data/gallery.json",
  "./data/home-gallery.json",
  "./data/latest-data.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/logo.png",
  "./icons/favicon-48.png",
  "./icons/crest.webp",
  "./icons/crest-gold.webp",
  "./media/small/RPsPPb0.jpg",
  "./media/small/ZddSRle.jpg",
  "./media/social-preview.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-first for Google Sheets API calls, cache-first for app shell.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Live bracket results must always be the newest ones. The page keeps its own last copy.
  if (url.hostname.endsWith(".workers.dev")) return;
  const isApi = url.hostname.includes("script.google.com");
  const isMedia = url.pathname.includes("/media/") || /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(url.pathname);

  if (isApi) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          return res;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // The 3D court is large: keep the first copy until the next version instead of fetching it on every visit.
  if (url.origin === self.location.origin && url.pathname.includes("/arena/")) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((res) => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return res;
      }))
    );
    return;
  }

  // One Point Slam changes close to the event: newest first, the saved copy when offline or slow.
  if (url.origin === self.location.origin && url.pathname.includes("/slam/")) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      const fresh = fetch(request).then((res) => {
        if (res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return res;
      });
      if (!cached) return fresh;
      return Promise.race([fresh.catch(() => cached), new Promise((resolve) => setTimeout(() => resolve(cached), 4000))]);
    })());
    return;
  }

  if (isMedia) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fetchPromise = fetch(request).then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          return res;
        }).catch(() => cached);
        return cached || fetchPromise;
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});


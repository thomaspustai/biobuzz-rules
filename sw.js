// BIOBUZZ rules: offline support.
// Bump VERSION whenever you upload changed files, so phones pick them up.
const VERSION = "biobuzz-v4";
const SHELL = [
  "./",
  "index.html",
  "rules.json",
  "questions.json",
  "manifest.json",
  "icon-180.png",
  "icon-192.png",
  "icon-512.png",
  "pdf.min.js",
  "pdf.worker.min.js"
];
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const font = FONT_HOSTS.includes(url.hostname);
  if (!sameOrigin && !font) return;

  // Serve from cache straight away, refresh the cache in the background.
  e.respondWith(
    caches.open(VERSION).then(async cache => {
      const key = req.mode === "navigate" ? "index.html" : req;
      const cached = await cache.match(key, { ignoreSearch: sameOrigin });
      const network = fetch(req)
        .then(res => {
          if (res && (res.ok || res.type === "opaque")) cache.put(key, res.clone());
          return res;
        })
        .catch(() => null);
      if (cached) {
        e.waitUntil(network);
        return cached;
      }
      const res = await network;
      return res || new Response("Offline and not cached yet.", { status: 503, headers: { "Content-Type": "text/plain" } });
    })
  );
});

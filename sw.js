// BIOBUZZ rules: offline support.
// Bump VERSION whenever you upload changed files.
const VERSION = "biobuzz-v9";
const SHELL = [
  "./",
  "index.html",
  "rules.json",
  "questions.json",
  "manifest.json",
  "icon-180.png",
  "icon-192.png",
  "icon-512.png",
  "b-robo.webp",
  "poppins-500.woff2",
  "poppins-600.woff2",
  "poppins-700.woff2",
  "pdf.min.js",
  "pdf.worker.min.js"
];
// Files that change when the app is updated: always try the network first.
const FRESH = ["", "index.html", "rules.json", "questions.json", "manifest.json"];
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", e => {
  // cache: "reload" skips the browser's own HTTP cache, so an old copy is never saved.
  e.waitUntil(
    caches.open(VERSION)
      .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const scopePath = () => new URL(self.registration.scope).pathname;
function relPath(url) {
  const sp = scopePath();
  return url.pathname.startsWith(sp) ? url.pathname.slice(sp.length) : null;
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const font = FONT_HOSTS.includes(url.hostname);
  if (!sameOrigin && !font) return;
  const rel = sameOrigin ? relPath(url) : null;

  // App pages and question files: network first, saved copy only when offline.
  if (req.mode === "navigate" || (rel !== null && FRESH.includes(rel))) {
    const key = req.mode === "navigate" || rel === "" ? "index.html" : rel;
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      try {
        const res = await fetch(new Request(key, { cache: "no-cache" }));
        if (res.ok) cache.put(key, res.clone());
        return res;
      } catch (err) {
        const cached = await cache.match(key);
        return cached || new Response("You're offline and the app isn't saved yet. Open it once with internet.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }
    })());
    return;
  }

  // Big files that rarely change (PDF viewer, icons, fonts): cache first.
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req, { ignoreSearch: sameOrigin });
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res && (res.ok || res.type === "opaque")) cache.put(req, res.clone());
      return res;
    } catch (err) {
      return new Response("", { status: 503 });
    }
  })());
});

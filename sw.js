// BIOBUZZ rules: offline support.
// Bump VERSION whenever you upload changed files.
const VERSION = "biobuzz-v13";
const SHELL = [
  "./",
  "index.html",
  "manifest.json",
  "data/rules.json",
  "data/questions.json",
  "images/b-robo.webp",
  "images/icons/icon-180.png",
  "images/icons/icon-192.png",
  "images/icons/icon-512.png",
  "fonts/poppins-500.woff2",
  "fonts/poppins-600.woff2",
  "fonts/poppins-700.woff2",
  "libraries/pdfjs/pdf.min.js",
  "libraries/pdfjs/pdf.worker.min.js"
];
// Files that change when the app is updated: always try the network first.
const FRESH = ["", "index.html", "data/rules.json", "data/questions.json", "manifest.json"];
// Up to v9 every file was in the root. A page that is still open from then asks for the old address.
const MOVED = Object.fromEntries(SHELL.filter(u => u.lastIndexOf("/") > 1).map(u => [u.split("/").pop(), u]));
// On bad event WiFi, stop waiting for the network after this long and open the saved copy.
const PATIENCE = 4000;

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
      .then(keys => Promise.all(keys.filter(k => k.startsWith("biobuzz-") && k !== VERSION).map(k => caches.delete(k))))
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
  if (url.origin !== self.location.origin) return;
  const rel = relPath(url);
  if (Object.hasOwn(MOVED, rel)) {
    e.respondWith(caches.open(VERSION).then(c => c.match(MOVED[rel])).then(r => r || fetch(MOVED[rel])));
    return;
  }

  // App pages and question files: network first, saved copy when offline, too slow, or the server has a problem.
  if (req.mode === "navigate" || (rel !== null && FRESH.includes(rel))) {
    const key = req.mode === "navigate" || rel === "" ? "index.html" : rel;
    const fresh = (async () => {
      const res = await fetch(new Request(key, { cache: "no-cache" }));
      if (res.ok) { const copy = res.clone(); await caches.open(VERSION).then(c => c.put(key, copy)).catch(() => {}); }
      return res;
    })();
    e.waitUntil(fresh.catch(() => {}));
    e.respondWith((async () => {
      const cached = await (await caches.open(VERSION)).match(key);
      const slow = new Promise((ok, no) => { if (cached) setTimeout(no, PATIENCE); });
      try {
        const res = await Promise.race([fresh, slow]);
        return res.ok || !cached ? res : cached;
      } catch (err) {
        if (cached) {
          const old = cached.clone();
          e.waitUntil(fresh.then(async res => {
            if (!res.ok || await old.text() === await res.clone().text()) return;
            for (let i = 0; i < 20; i++) {
              const page = await self.clients.get(e.resultingClientId || e.clientId);
              if (page) return page.postMessage("newer");
              await new Promise(r => setTimeout(r, 250));
            }
          }).catch(() => {}));
        }
        return cached || new Response("You're offline and the app isn't saved yet. Open it once with internet.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }
    })());
    return;
  }

  // Big files that rarely change (PDF viewer, icons, fonts): cache first.
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch (err) {
      return new Response("", { status: 503 });
    }
  })());
});

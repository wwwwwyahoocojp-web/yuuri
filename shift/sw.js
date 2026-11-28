// オフラインでも動くように、アプリの部品を端末に保存する。勤務表のデータはここには入らない（別の保存場所）。
const CACHE = "shift-4199b9f787";
const FILES = ["./app.js", "./icons/icon-180.png", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/icon-64.png", "./", "./lib/calendar.js", "./lib/cells.js", "./lib/check.js", "./lib/coverage.js", "./lib/defaults.js", "./lib/generate.js", "./lib/months.js", "./lib/store.js", "./manifest.webmanifest", "./style.css"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});

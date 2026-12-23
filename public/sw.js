/* Hält Scan-Seiten und Programmdateien bereit, damit das Packen ohne Netz weitergeht. Beim Abmelden wird der Speicher geleert. */
const PAGES = "rntl-seiten-1", FILES = "rntl-dateien-2";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith("rntl-") && n !== PAGES && n !== FILES).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("message", (e) => { if (e.data === "leeren") e.waitUntil(caches.delete(PAGES)); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  if (u.pathname.startsWith("/_next/static/") || u.pathname.startsWith("/demo/") || /\.(woff2?|svg|png|wasm)$/.test(u.pathname)) {
    e.respondWith(caches.open(FILES).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  } else if (u.pathname.startsWith("/scan") && e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).then((r) => { if (r.ok && !r.redirected) { const copy = r.clone(); e.waitUntil(caches.open(PAGES).then((c) => c.put(u.pathname + u.search, copy))); } return r; }).catch(async () => (await (await caches.open(PAGES)).match(u.pathname + u.search, { ignoreVary: true })) || new Response("<meta charset=utf-8><meta name=viewport content='width=device-width'><body style='background:#1e1e1f;color:#f3f3f1;font:18px sans-serif;padding:32px'><h1>Kein Netz</h1><p>Diese Produktion wurde auf diesem Handy noch nicht geöffnet. Öffne sie einmal mit Netz, danach geht es auch ohne.</p>", { headers: { "Content-Type": "text/html" } })));
  }
});

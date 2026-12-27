// CHE Coach · sirve las pantallas del programa (bajadas de tu nube privada por el cargador) desde la caché del móvil.
// Ámbito: ./app/. A index.html le añade el puente (puente.js), que hace de servidor /api/ con el programa en un worker.
const CACHE = "che-coach-app";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  const base = new URL("./app/", location.href).pathname;   // …/coach/app/
  if (!u.pathname.startsWith(base)) return;
  const rel = u.pathname.slice(base.length) || "index.html";
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const r = await c.match(new URL(base + rel, location.origin).href);
    if (!r) return new Response("No está en el móvil: vuelve a entrar desde el principio.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    if (rel !== "index.html") return r;
    const html = (await r.text()).replace("<head>", `<head>
<link rel="manifest" href="../manifest.json"><link rel="apple-touch-icon" href="../../icono-192.png"><meta name="apple-mobile-web-app-capable" content="yes">
<script src="../../vendor/supabase.js"></script><script src="../../config.js"></script><script src="../puente.js"></script>`);
    return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  })());
});

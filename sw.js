// Guarda la app en el móvil para que abra rápido y sin cobertura. Los datos van siempre a la red.
const CACHE = "che-atleta-v1";
const APP = ["./", "index.html", "config.js", "vendor/supabase.js", "manifest.json", "icono-192.png", "icono-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(APP)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return;  // Supabase y demás: siempre a la red
  if (u.pathname.includes("/coach/")) return;   // CHE Coach lleva su propio sw (coach/sw-coach.js)
  // red primero (para coger versiones nuevas) y, sin cobertura, lo guardado
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match("index.html"))));
});

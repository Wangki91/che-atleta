// CHE Coach · puente entre las pantallas del programa y el programa (Python) que corre en worker.js.
// - fetch("/api/…") no sale a la red: lo responde el worker, igual que el servidor del PC.
// - Tras cada cambio, sube datos.zip a tu nube (Storage privado «coach») con la versión siguiente.
//   Si la nube ya va por otra (el PC cambió algo entretanto), no pisa nada y pregunta con qué quedarse.
(() => {
  "use strict";
  const CACHE = "che-coach-app", BASE = new URL("./", location.href).href;   // …/coach/app/
  const sb = window.supabase.createClient(CHE_CONFIG.url, CHE_CONFIG.clave, { auth: { storageKey: "che-coach-auth", persistSession: true, autoRefreshToken: true } });
  const cubo = () => sb.storage.from("coach");
  const estado = () => JSON.parse(localStorage.getItem("che-coach-estado") || "{}");
  const ponEstado = e => localStorage.setItem("che-coach-estado", JSON.stringify(Object.assign(estado(), e)));
  const fetchOriginal = window.fetch.bind(window);
  let n = 0; const esperando = {};
  let worker = null, arrancado = null;

  async function token() { const { data } = await sb.auth.getSession(); return data.session ? data.session.access_token : ""; }
  function llamar(m, transferir) {
    return new Promise((res, rej) => { m.id = ++n; esperando[m.id] = { res, rej }; worker.postMessage(m, transferir || []); });
  }

  async function arrancar() {
    const c = await caches.open(CACHE);
    const [app, datos] = await Promise.all(["__app.zip", "__datos.zip"].map(async f => { const r = await c.match(BASE + f); return r ? new Uint8Array(await r.arrayBuffer()) : null; }));
    if (!app || !datos) { location.href = "../"; throw new Error("Falta el programa en el móvil"); }
    worker = new Worker(new URL("../worker.js", location.href), { type: "module" });
    worker.onmessage = ev => { const m = ev.data, p = esperando[m.id]; if (!p) return; delete esperando[m.id]; m.error ? p.rej(new Error(m.error)) : p.res(m.ok); };
    const { data } = await sb.auth.getSession();
    const s = data.session;
    if (!s) { location.href = "../"; throw new Error("Sin sesión"); }
    return llamar({ tipo: "arrancar", app, datos, token: s.access_token,
      buzon: { url: CHE_CONFIG.url, clave: CHE_CONFIG.clave, email: s.user.email, refresh_token: "movil" } }, [app.buffer, datos.buffer]);
  }

  // POST que solo calculan o preguntan: no cambian tus datos, así que no suben nada (si no, chocaban con lo que subía el PC)
  const SIN_CAMBIO = /^(experto\/|ia\/interpretar$|revisar$|revisor_datos$|progresion\/proponer$|protocolos\/revisar$|sugerencias\/calcular$|nube\/|copia$|abrir_carpeta$)/;
  window.fetch = async (url, op = {}) => {
    const u = new URL(typeof url === "string" ? url : url.url, location.href);
    if (u.origin !== location.origin || !u.pathname.startsWith("/api/")) return fetchOriginal(url, op);
    await (arrancado = arrancado || arrancar());
    const metodo = (op.method || "GET").toUpperCase(), ruta = u.pathname.slice(5);
    const r = await llamar({ tipo: "api", metodo, ruta, q: Object.fromEntries(u.searchParams), cuerpo: op.body || "", token: await token() });
    if (metodo === "POST" && r.status === 200 && !SIN_CAMBIO.test(ruta)) cambio();
    return new Response(r.cuerpo, { status: r.status, headers: { "Content-Type": "application/json; charset=utf-8" } });
  };

  // ---------- subir a la nube ----------
  let temporizador = null, subiendo = null;
  function cambio() { ponEstado({ pendiente: true }); chip("Guardando…", "aviso"); clearTimeout(temporizador); temporizador = setTimeout(subir, 2000); }

  async function bajarEstado() {
    const { data, error } = await cubo().download("estado.json");
    if (error) throw new Error(error.message || "No puedo leer la nube");
    return JSON.parse(await data.text());
  }
  async function subirDatos(zip, version) {
    const fecha = new Date().toISOString().slice(0, 19);
    let r = await cubo().upload("datos.zip", zip, { upsert: true, contentType: "application/zip", cacheControl: "0" });
    if (r.error) throw new Error(r.error.message);
    r = await cubo().upload("estado.json", new TextEncoder().encode(JSON.stringify({ version, quien: "movil", fecha })), { upsert: true, contentType: "application/json", cacheControl: "0" });
    if (r.error) throw new Error(r.error.message);
    ponEstado({ base: version, pendiente: false, conflicto: null });
  }

  async function subir() {
    if (subiendo) return subiendo;
    subiendo = (async () => {
      try {
        const zip = await llamar({ tipo: "exportar" });
        const c = await caches.open(CACHE);
        await c.put(BASE + "__datos.zip", new Response(zip));   // por si se cierra antes de subir
        const remoto = await bajarEstado(), base = estado().base || 0;
        if ((remoto.version || 0) !== base) { ponEstado({ conflicto: remoto }); chip("El PC cambió datos · toca para elegir", "error", elegir); return; }
        await subirDatos(zip, base + 1);
        chip("Guardado en la nube", "ok");
      } catch (e) { chip("Sin subir: " + e.message + " · toca para reintentar", "error", subir); }
      finally { subiendo = null; }
    })();
    return subiendo;
  }

  async function elegir() {
    const r = estado().conflicto || {};
    const movil = confirm(`Mientras usabas el móvil, ${r.quien === "pc" ? "el PC" : "otro aparato"} guardó la versión ${r.version} (${r.fecha || ""}).\n\nAceptar = quedarme con lo del MÓVIL\nCancelar = quedarme con lo de la NUBE\n\nLo que no elijas se guarda en la nube, en conflictos/.`);
    const sello = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    try {
      if (movil) {
        const { data } = await cubo().download("datos.zip");
        if (data) await cubo().upload(`conflictos/datos_nube_${sello}.zip`, new Uint8Array(await data.arrayBuffer()), { upsert: true, contentType: "application/zip" });
        const zip = await llamar({ tipo: "exportar" });
        await subirDatos(zip, (r.version || 0) + 1);
        chip("Guardado en la nube", "ok");
      } else {
        const zip = await llamar({ tipo: "exportar" });
        await cubo().upload(`conflictos/datos_movil_${sello}.zip`, zip, { upsert: true, contentType: "application/zip" });
        ponEstado({ pendiente: false, conflicto: null });
        location.href = "../";   // vuelve a cargar lo de la nube
      }
    } catch (e) { chip("Sin resolver: " + e.message, "error", elegir); }
  }

  // ---------- aviso pequeño abajo ----------
  function chip(texto, clase, alPulsar) {
    let d = document.getElementById("cheNube");
    if (!d) {
      d = document.createElement("button"); d.id = "cheNube"; d.type = "button";
      d.style.cssText = "position:fixed;right:10px;bottom:10px;z-index:80;border-radius:999px;padding:6px 12px;font:13px system-ui,sans-serif;border:1px solid #262c2a;background:#161a19;color:#e2e6e4;max-width:calc(100vw - 20px)";
      document.body.appendChild(d);
    }
    d.textContent = (clase === "ok" ? "☁ " : clase === "error" ? "⚠ " : "… ") + texto;
    d.style.color = clase === "ok" ? "#4fc382" : clase === "error" ? "#ef5a52" : "#e3a640";
    d.onclick = alPulsar || null;
    clearTimeout(d._t);
    if (clase === "ok") d._t = setTimeout(() => d.remove(), 2500);
  }

  // Notion en el móvil (por el puente de Supabase): en Ajustes se añade la tarjeta de Notion del programa
  function notionEnAjustes() {
    if (!/^#ajustes/.test(location.hash)) return;
    let n = 0;
    const t = setInterval(() => {
      const main = document.getElementById("contenido"), h = main && main.querySelector("h1");
      if (++n > 40) return clearInterval(t);
      if (!h || !/Ajustes/.test(h.textContent) || document.getElementById("notionCaja")) return;
      clearInterval(t);
      main.querySelectorAll("p.mute").forEach(p => { if (/Aquí no van/.test(p.textContent)) p.textContent = "Aquí la IA va por la API (Haiku, céntimos por pregunta) y Notion, Garmin y Concept2 por los puentes de tu Supabase. La IA local y las actualizaciones siguen en el PC."; });   // 0.30.0 aún decía que no
      const d = document.createElement("div"); d.className = "tarjeta"; d.id = "notionCaja";
      d.innerHTML = "<h3>Notion</h3><p class=\"mute\">Mirando Notion…</p>";
      main.insertBefore(d, h.nextSibling);
      if (typeof window.pintaNotion === "function") {
        const obs = new MutationObserver(() => {   // la llave vive en Supabase: fuera los pasos para pegarla
          const det = d.querySelector("details"); if (det && !det.hidden) { det.hidden = true; const p = document.createElement("p"); p.className = "mute"; p.textContent = "En el móvil, Notion entra por el puente de tu Supabase: tu llave vive allí, no aquí."; det.after(p); }
        });
        obs.observe(d, { childList: true, subtree: true });
        window.pintaNotion();
      }
    }, 250);
  }
  window.addEventListener("hashchange", notionEnAjustes);
  window.addEventListener("load", notionEnAjustes);

  // al irse a otra app, se sube lo que quede
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && estado().pendiente) { clearTimeout(temporizador); subir(); } });

  window.CHE_NUBE = {
    subir,
    async salir() {
      if (estado().pendiente) await subir();
      await sb.auth.signOut();
      await caches.delete(CACHE);
      localStorage.removeItem("che-coach-estado");
      location.href = "../";
    },
  };
})();

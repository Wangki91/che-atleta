// CHE Coach · cargador: entra con la cuenta de entrenador, baja de la nube privada (Storage «coach») el programa
// (app.zip) y los datos (datos.zip), deja las pantallas en la caché del móvil y abre app/index.html (sw-coach.js).
"use strict";
const CACHE = "che-coach-app", APP = new URL("app/", location.href).href;
const $ = s => document.querySelector(s);
const sb = window.supabase.createClient(CHE_CONFIG.url, CHE_CONFIG.clave, { auth: { storageKey: "che-coach-auth", persistSession: true, autoRefreshToken: true } });
const cubo = () => sb.storage.from("coach");
const estado = () => JSON.parse(localStorage.getItem("che-coach-estado") || "{}");
const ponEstado = e => localStorage.setItem("che-coach-estado", JSON.stringify(Object.assign(estado(), e)));
const msg = (t, err) => { $("#msg").textContent = t; $("#msg").className = err ? "error" : "mute"; };
const paso = (t, pct) => { $("#cargando").hidden = false; $("#paso").textContent = t; if (pct != null) $("#progreso").style.width = pct + "%"; };

// ---------- zip (solo «guardado» y «deflate», que es lo que hace zipfile de Python) ----------
async function abrirZip(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), dec = new TextDecoder();
  let fin = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error("El paquete no es un zip");
  const n = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const archivos = {};
  for (let k = 0; k < n; k++) {
    const metodo = v.getUint16(p + 10, true), comp = v.getUint32(p + 20, true);
    const ln = v.getUint16(p + 28, true), lx = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true), loc = v.getUint32(p + 42, true);
    const nombre = dec.decode(buf.subarray(p + 46, p + 46 + ln));
    p += 46 + ln + lx + lc;
    if (nombre.endsWith("/")) continue;
    const ini = loc + 30 + v.getUint16(loc + 26, true) + v.getUint16(loc + 28, true);
    const crudo = buf.subarray(ini, ini + comp);
    archivos[nombre] = metodo === 0 ? crudo
      : new Uint8Array(await new Response(new Blob([crudo]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
  }
  return archivos;
}

const TIPOS = { html: "text/html", js: "text/javascript", css: "text/css", png: "image/png", svg: "image/svg+xml", json: "application/json", ttf: "font/ttf", txt: "text/plain" };

async function bajar(nombre) {
  const { data, error } = await cubo().download(nombre);
  if (error) {
    const t = String(error.message || error);
    if (/not.?found|404|400/i.test(t)) return null;
    throw new Error(t);
  }
  return new Uint8Array(await data.arrayBuffer());
}

async function subirPendiente(remoto) {
  const c = await caches.open(CACHE), r = await c.match(APP + "__datos.zip");
  if (!r) return;
  const zip = new Uint8Array(await r.arrayBuffer());
  let x = await cubo().upload("datos.zip", zip, { upsert: true, contentType: "application/zip", cacheControl: "0" });
  if (x.error) throw new Error(x.error.message);
  const v = (remoto.version || 0) + 1;
  x = await cubo().upload("estado.json", new TextEncoder().encode(JSON.stringify({ version: v, quien: "movil", fecha: new Date().toISOString().slice(0, 19) })), { upsert: true, contentType: "application/json", cacheControl: "0" });
  if (x.error) throw new Error(x.error.message);
  ponEstado({ base: v, pendiente: false, conflicto: null });
}

function preguntar(remoto) {
  return new Promise(res => {
    $("#cargando").hidden = true; $("#elegir").hidden = false;
    $("#quien").textContent = `${remoto.quien === "pc" ? "el PC" : "otro aparato"}, versión ${remoto.version}, ${remoto.fecha || ""}`;
    $("#quedarMovil").onclick = () => { $("#elegir").hidden = true; res("movil"); };
    $("#quedarNube").onclick = () => { $("#elegir").hidden = true; res("nube"); };
  });
}

async function cargar() {
  $("#entrar").hidden = true; msg("");
  paso("Mirando tu nube…", 5);
  let rem = await bajar("estado.json");
  if (!rem) {
    $("#cargando").hidden = true;
    return msg("Tu nube está vacía o esta cuenta no es de entrenador. En el PC: Ajustes → Coach en la nube → Activar.", true);
  }
  let remoto = JSON.parse(new TextDecoder().decode(rem));
  const e = estado(), sello = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  if (e.pendiente) {   // lo último del móvil no se subió
    if ((remoto.version || 0) === (e.base || 0)) { paso("Subiendo lo que quedó en el móvil…", 10); await subirPendiente(remoto); }
    else {
      const q = await preguntar(remoto);
      const c = await caches.open(CACHE), r = await c.match(APP + "__datos.zip");
      if (q === "movil") {
        const nube = await bajar("datos.zip");
        if (nube) await cubo().upload(`conflictos/datos_nube_${sello}.zip`, nube, { upsert: true, contentType: "application/zip" });
        await subirPendiente(remoto);
      } else {
        if (r) await cubo().upload(`conflictos/datos_movil_${sello}.zip`, new Uint8Array(await r.arrayBuffer()), { upsert: true, contentType: "application/zip" });
        ponEstado({ pendiente: false, conflicto: null });
      }
    }
    remoto = JSON.parse(new TextDecoder().decode(await bajar("estado.json")));
  }
  paso("Bajando el programa…", 20);
  const app = await bajar("app.zip");
  paso("Bajando tus datos…", 55);
  const datos = await bajar("datos.zip");
  if (!app || !datos) { $("#cargando").hidden = true; return msg("Falta el programa o los datos en la nube. En el PC: Ajustes → Coach en la nube → Sincronizar ahora.", true); }
  paso("Preparando las pantallas…", 75);
  const archivos = await abrirZip(app);
  await caches.delete(CACHE);
  const c = await caches.open(CACHE);
  for (const [nombre, b] of Object.entries(archivos)) {
    if (!nombre.startsWith("che/ui/")) continue;
    const ext = nombre.split(".").pop().toLowerCase();
    await c.put(APP + nombre.slice(7), new Response(b, { headers: { "Content-Type": (TIPOS[ext] || "application/octet-stream") + (/^(html|js|css|json|txt)$/.test(ext) ? "; charset=utf-8" : "") } }));
  }
  await c.put(APP + "__app.zip", new Response(app));
  await c.put(APP + "__datos.zip", new Response(datos));
  ponEstado({ base: remoto.version || 0, pendiente: false, conflicto: null, programa: remoto.programa });
  paso("Arrancando…", 90);
  // (serviceWorker.ready no vale aquí: esta página no está dentro de app/)
  const reg = await navigator.serviceWorker.register("sw-coach.js", { scope: "app/" });
  const sw = reg.installing || reg.waiting;
  if (!reg.active && sw) await new Promise(r => sw.addEventListener("statechange", () => sw.state === "activated" && r()));
  location.href = APP + (location.hash || "#hoy");
}

$("#entrar").onsubmit = async ev => {
  ev.preventDefault();
  msg("Entrando…");
  const { error } = await sb.auth.signInWithPassword({ email: $("#email").value.trim(), password: $("#clave").value });
  if (error) return msg(error.message === "Invalid login credentials" ? "Correo o contraseña no válidos." : error.message, true);
  cargar().catch(e => { $("#cargando").hidden = true; msg(e.message, true); });
};

(async () => {
  if (!("serviceWorker" in navigator) || !("DecompressionStream" in window)) return msg("Este navegador es demasiado antiguo para el coach (hace falta Chrome o Safari recientes).", true);
  const { data } = await sb.auth.getSession();
  if (data.session) cargar().catch(e => { $("#cargando").hidden = true; msg(e.message, true); $("#entrar").hidden = false; });
  else $("#entrar").hidden = false;
})();

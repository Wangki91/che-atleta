// Prueba de los puentes (IA por API, Concept2) del CHE Coach en un móvil simulado (Pixel 7) con Supabase simulado. Antes: servir el padre de che-atleta en :8099 y
// dejar en /tmp/claude-0/coachprueba/ app.zip y datos.zip hechos con che.nube.empaquetar_app/empaquetar_datos (che-app).
const { chromium, devices } = require("playwright");
const fs = require("fs");
const OUT = "/tmp/claude-0/e2e/";
const almacen = {
  "estado.json": Buffer.from(JSON.stringify({ version: 1, quien: "pc", fecha: "2026-12-27T16:00:00", programa: "0.29.0" })),
  "app.zip": fs.readFileSync("/tmp/claude-0/coachprueba/app.zip"),
  "datos.zip": fs.readFileSync("/tmp/claude-0/coachprueba/datos.zip"),
};
const subidas = [], puentes = [];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices["Pixel 7"] });
  const errores = [];
  await ctx.route("https://kmgmrhupokyobgdedint.supabase.co/**", async route => {
    const r = route.request(), u = new URL(r.url());
    if (u.pathname.startsWith("/auth/v1/token")) {
      return route.fulfill({ json: { access_token: "AT", refresh_token: "RT", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: "bearer", user: { id: "u1", email: "coach@x.com", aud: "authenticated", role: "authenticated" } } });
    }
    if (u.pathname.startsWith("/functions/v1/puente/")) {
      const h = r.headers(), cuerpo = r.postData() ? JSON.parse(r.postData()) : null;
      puentes.push({ ruta: u.pathname + u.search, auth: h["authorization"], destino: h["x-destino-authorization"], xapikey: h["x-api-key"] || null, modelo: cuerpo && cuerpo.model, formato: !!(cuerpo && cuerpo.output_config) });
      const cors = { "Access-Control-Allow-Origin": "*" };
      if (u.pathname === "/functions/v1/puente/anthropic/v1/messages") {
        const texto = cuerpo.output_config
          ? JSON.stringify({ tipo: "pedir", entendido: "Fuerza de pierna, 20 minutos", bloques: [{ cap: "?", minutos: 20, patrones: ["rodilla"] }], dudas: [] })
          : "Para el 2k, la clave es el ritmo constante desde el primer 500 [EXP-FIS#1].";
        return route.fulfill({ json: { id: "msg_1", type: "message", role: "assistant", content: [{ type: "text", text: texto }], stop_reason: cuerpo.output_config ? "end_turn" : "max_tokens", usage: { input_tokens: 10, output_tokens: 10 } }, headers: cors });
      }
      if (u.pathname.startsWith("/functions/v1/puente/concept2/api/users/me/results"))
        return route.fulfill({ json: { data: [{ id: 77, date: "2026-12-26 10:00:00", distance: 2000, time: 4200, type: "rower", workout_type: "FixedDistanceSplits", stroke_rate: 30 }], meta: { pagination: { total_pages: 1 } } }, headers: cors });
    }
    if (u.pathname.startsWith("/auth/v1/user")) return route.fulfill({ json: { id: "u1", email: "coach@x.com" } });
    const m = u.pathname.match(/\/storage\/v1\/object\/(?:authenticated\/)?coach\/(.+)$/);
    if (m) {
      const nombre = decodeURIComponent(m[1]);
      if (r.method() === "GET") return almacen[nombre] ? route.fulfill({ status: 200, body: almacen[nombre] }) : route.fulfill({ status: 400, json: { statusCode: "404", error: "not_found", message: "Object not found" } });
      if (r.method() === "POST" || r.method() === "PUT") {
        let cuerpo = r.postDataBuffer();
        const ct = r.headers()["content-type"] || "";
        if (ct.startsWith("multipart/form-data")) { // supabase-js manda FormData si el cuerpo es Blob en algunas versiones
          const s = cuerpo.toString("latin1"), i = s.indexOf("\r\n\r\n") + 4, j = s.lastIndexOf("\r\n--");
          cuerpo = Buffer.from(s.slice(i, j), "latin1");
        }
        almacen[nombre] = cuerpo; subidas.push(nombre);
        return route.fulfill({ json: { Key: "coach/" + nombre } });
      }
    }
    return route.fulfill({ status: 404, json: { error: "no simulado " + u.pathname } });
  });
  const p = await ctx.newPage();
  p.on("pageerror", e => errores.push("pageerror " + e.message));
  await p.goto("http://localhost:8099/che-atleta/coach/");
  await p.fill("#email", "coach@x.com"); await p.fill("#clave", "x");
  await p.click("button");
  await p.waitForURL(/\/coach\/app\//, { timeout: 30000 });
  await p.waitForSelector("main h1", { timeout: 60000 });
  const api = (ruta, cuerpo) => p.evaluate(async ([ruta, cuerpo]) => {
    const r = await fetch("/api/" + ruta, cuerpo ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) } : {});
    return { status: r.status, j: await r.json() };
  }, [ruta, cuerpo]);
  const est = await api("ia/estado");
  console.log("ia/estado:", est.status, JSON.stringify({ motor: est.j.ajustes.motor, modelo: est.j.ajustes.modelo_api, clave: est.j.ajustes.hay_clave, api: est.j.api }));
  let t0 = Date.now();
  const ini = await api("experto/preguntar", { pregunta: "¿Cómo planteo un 2k en remo?" });
  let e;
  for (let i = 0; i < 60; i++) { e = await api("experto/estado?id=" + ini.j.id); if (e.j.terminado) break; await p.waitForTimeout(300); }
  console.log("Experto:", (Date.now() - t0) / 1000, "s", e.j.error || (e.j.resultado.motor + " " + e.j.resultado.modelo + " → " + e.j.resultado.respuesta.slice(0, 80)));
  const int = await api("ia/interpretar", { texto: "quiero pierna fuerte, 20 minutos" });
  console.log("Dímelo con tus palabras:", int.status, int.j.error || (int.j.motor + " " + JSON.stringify(int.j.peticion.bloques)));
  const sc = await api("dispositivos/sincronizar", { atleta: "wangki" });
  console.log("Concept2:", sc.status, JSON.stringify(sc.j).slice(0, 200));
  console.log("subidas tras preguntar (deben ser solo las de Concept2):", subidas.length);
  console.log("puentes:", JSON.stringify(puentes, null, 1));
  await p.goto("http://localhost:8099/che-atleta/coach/app/#experto");
  await p.waitForSelector("main h1", { timeout: 30000 }); await p.waitForTimeout(800);
  await p.screenshot({ path: OUT + "9_experto.png" });
  console.log("errores:", errores.slice(0, 10));
  await b.close();
})().catch(e => { console.error("FALLO", e); process.exit(1); });

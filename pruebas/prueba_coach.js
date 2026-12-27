// Prueba de CHE Coach en un móvil simulado (Pixel 7) con Supabase simulado. Antes: servir el padre de che-atleta en :8099 y
// dejar en /tmp/claude-0/coachprueba/ app.zip y datos.zip hechos con che.nube.empaquetar_app/empaquetar_datos (che-app).
const { chromium, devices } = require("playwright");
const fs = require("fs");
const OUT = "/tmp/claude-0/e2e/";
const almacen = {
  "estado.json": Buffer.from(JSON.stringify({ version: 1, quien: "pc", fecha: "2026-12-27T16:00:00", programa: "0.29.0" })),
  "app.zip": fs.readFileSync("/tmp/claude-0/coachprueba/app.zip"),
  "datos.zip": fs.readFileSync("/tmp/claude-0/coachprueba/datos.zip"),
};
const subidas = [], notionPedidas = [];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices["Pixel 7"] });
  const errores = [];
  ctx.on("weberror", e => errores.push("weberror " + e.error().message));
  await ctx.route("https://kmgmrhupokyobgdedint.supabase.co/**", async route => {
    const r = route.request(), u = new URL(r.url());
    if (u.pathname.startsWith("/auth/v1/token")) {
      return route.fulfill({ json: { access_token: "AT", refresh_token: "RT", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, token_type: "bearer", user: { id: "u1", email: "coach@x.com", aud: "authenticated", role: "authenticated" } } });
    }
    if (u.pathname.startsWith("/functions/v1/notion/")) {
      notionPedidas.push({ ruta: u.pathname, auth: r.headers()["authorization"] });
      return route.fulfill({ json: { object: "list", results: [], has_more: false }, headers: { "Access-Control-Allow-Origin": "*" } });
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
  p.on("console", m => { if (m.type() === "error") errores.push("console " + m.text()); });
  p.on("pageerror", e => errores.push("pageerror " + e.message));
  await p.goto("http://localhost:8099/che-atleta/coach/");
  await p.fill("#email", "coach@x.com"); await p.fill("#clave", "x");
  await p.screenshot({ path: OUT + "1_entrar.png" });
  const t0 = Date.now();
  await p.click("button");
  await p.waitForURL(/\/coach\/app\//, { timeout: 30000 });
  await p.waitForSelector("main h1", { timeout: 60000 });
  console.log("abierto en", (Date.now() - t0) / 1000, "s:", await p.textContent("main h1"));
  await p.waitForTimeout(800);
  await p.screenshot({ path: OUT + "2_hoy.png" });
  await p.click("#menuBtn"); await p.waitForTimeout(400);
  await p.screenshot({ path: OUT + "3_menu.png" });
  await p.click('#menu a[href="#atletas"]'); await p.waitForSelector("main h1:has-text('Atletas')");
  await p.waitForTimeout(500);
  await p.screenshot({ path: OUT + "4_atletas.png" });
  await p.goto("http://localhost:8099/che-atleta/coach/app/#atletas/wangki");
  await p.waitForSelector("#fNombre", { timeout: 60000 });
  await p.fill("#fPeso", "86");
  await p.click("#guardarBtn");
  await p.waitForFunction(() => document.getElementById("cheNube") && /Guardado/.test(document.getElementById("cheNube").textContent), null, { timeout: 30000 });
  console.log("subidas", subidas, "estado", almacen["estado.json"].toString(), "datos.zip es zip:", almacen["datos.zip"].slice(0,2).toString()==="PK");
  await p.screenshot({ path: OUT + "5_guardado.png" });
  // choque: el PC sube la versión 9 mientras tanto
  almacen["estado.json"] = Buffer.from(JSON.stringify({ version: 9, quien: "pc", fecha: "2026-12-27T17:00:00" }));
  await p.fill("#fPeso", "87"); await p.click("#guardarBtn");
  await p.waitForFunction(() => document.getElementById("cheNube") && /PC cambió/.test(document.getElementById("cheNube").textContent), null, { timeout: 30000 });
  console.log("choque avisado; estado nube sigue", almacen["estado.json"].toString());
  await p.screenshot({ path: OUT + "6_choque.png" });
  p.once("dialog", d => d.accept());   // quedarme con lo del móvil
  await p.click("#cheNube");
  await p.waitForFunction(() => /Guardado/.test((document.getElementById("cheNube") || {}).textContent || ""), null, { timeout: 30000 });
  console.log("resuelto", almacen["estado.json"].toString(), Object.keys(almacen).filter(k => k.startsWith("conflictos/")));
  for (const ruta of ["#plan", "#ciclos", "#wods", "#biblioteca", "#protocolos", "#programar", "#metodo", "#ajustes"]) {
    const antes = await p.textContent("main h1");
    await p.evaluate(r => { location.hash = r; }, ruta);
    await p.waitForFunction(a => { const h = document.querySelector("main h1"); return h && h.textContent !== a; }, antes, { timeout: 60000 }).catch(() => {});
    await p.waitForTimeout(600);
    const err = await p.$$eval("main .error", xs => xs.map(x => x.textContent).filter(Boolean));
    console.log(ruta, "→", await p.textContent("main h1"), err.length ? "ERRORES " + err.join(" | ").slice(0, 200) : "");
    if (ruta === "#plan" || ruta === "#ajustes") await p.screenshot({ path: OUT + "7_" + ruta.slice(1) + ".png", fullPage: false });
  }
  await p.waitForSelector("#notionCaja", { timeout: 20000 });
  await p.waitForFunction(() => !/Mirando Notion/.test(document.getElementById("notionCaja").textContent), null, { timeout: 60000 });
  console.log("Notion en el móvil:", (await p.textContent("#notionCaja")).replace(/\s+/g, " ").slice(0, 300));
  console.log("pedidas al puente:", notionPedidas.length, notionPedidas[0]);
  await p.screenshot({ path: OUT + "8_notion.png", fullPage: true });
  console.log("errores:", errores.slice(0, 10));
  await b.close();
})().catch(e => { console.error("FALLO", e); process.exit(1); });

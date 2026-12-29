// CHE · puente para el coach del móvil (Supabase Edge Function «puente»): la IA por API, Garmin y Concept2.
// Ninguno de los tres se deja llamar desde un navegador (CORS), así que el móvil pide aquí y esta función pide por él.
//   /puente/anthropic/v1/messages  → api.anthropic.com con TU clave (secreto ANTHROPIC_API_KEY, nunca en el móvil)
//   /puente/concept2/api/…         → log.concept2.com con la clave del atleta (cabecera X-Destino-Authorization)
//   /puente/garmin/…               → personal.connectapi.garmin.com con la clave del atleta (igual)
// Solo responde a una cuenta de la tabla entrenadores (es_entrenador(), de sql/01_buzon.sql).
// Se pega en Supabase → Edge Functions → Deploy a new function → Via Editor, con el nombre «puente».
import { createClient } from "jsr:@supabase/supabase-js@2";

const ORIGEN = "https://wangki91.github.io";
const CORS = {
  "Access-Control-Allow-Origin": ORIGEN,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, accept, x-client-info, x-destino-authorization",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const DESTINOS: Record<string, { base: string; vale: (ruta: string, metodo: string) => boolean }> = {
  anthropic: { base: "https://api.anthropic.com", vale: (r, m) => m === "POST" && r === "/v1/messages" },
  concept2: { base: "https://log.concept2.com", vale: (r, m) => m === "GET" && r.startsWith("/api/") },
  garmin: { base: "https://personal.connectapi.garmin.com", vale: (r) => r.startsWith("/") },
};
const TOPE_TOKENS = 8000; // una respuesta del Experto pide 2000 y «Dímelo con tus palabras» 4000

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (!["GET", "POST"].includes(req.method)) return json({ message: "Método no permitido" }, 405);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: entrenador, error } = await sb.rpc("es_entrenador");
  if (error || entrenador !== true) return json({ message: "Solo para la cuenta de entrenador" }, 403);

  const u = new URL(req.url);
  const m = u.pathname.match(/\/puente\/([a-z0-9]+)(\/.*)?$/);
  const destino = m && DESTINOS[m[1]];
  const ruta = (m && m[2]) || "/";
  if (!destino || !destino.vale(ruta, req.method)) return json({ message: "Destino no permitido" }, 400);

  const cab: Record<string, string> = { "User-Agent": "CHE-coach", Accept: req.headers.get("Accept") ?? "*/*" };
  let cuerpo: string | undefined = req.method === "GET" ? undefined : await req.text();
  if (cuerpo !== undefined) cab["Content-Type"] = req.headers.get("Content-Type") ?? "application/json";
  if (m![1] === "anthropic") {
    const clave = Deno.env.get("ANTHROPIC_API_KEY");
    if (!clave) return json({ type: "error", error: { message: "Falta el secreto ANTHROPIC_API_KEY en Supabase" } }, 500);
    cab["x-api-key"] = clave;
    cab["anthropic-version"] = "2023-06-01";
    try {
      const p = JSON.parse(cuerpo ?? "{}");
      if (p.stream) return json({ type: "error", error: { message: "Sin streaming por el puente" } }, 400);
      if (!(p.max_tokens > 0 && p.max_tokens <= TOPE_TOKENS)) p.max_tokens = Math.min(p.max_tokens || 2000, TOPE_TOKENS);
      cuerpo = JSON.stringify(p);
    } catch {
      return json({ type: "error", error: { message: "Cuerpo que no es JSON" } }, 400);
    }
  } else {
    const llave = req.headers.get("X-Destino-Authorization");
    if (llave) cab["Authorization"] = llave;
  }

  const r = await fetch(destino.base + ruta + u.search, { method: req.method, headers: cab, body: cuerpo });
  const vuelta: Record<string, string> = { ...CORS, "Content-Type": r.headers.get("Content-Type") ?? "application/json" };
  const espera = r.headers.get("Retry-After");
  if (espera) vuelta["Retry-After"] = espera;
  // 204/304 no pueden llevar cuerpo (Deno lanza un error): Garmin da 204 en la VFC de relojes que no la miden
  const sinCuerpo = r.status === 204 || r.status === 304;
  return new Response(sinCuerpo ? null : await r.arrayBuffer(), { status: r.status, headers: vuelta });
});

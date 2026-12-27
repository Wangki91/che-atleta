// CHE · puente a Notion para el coach del móvil (Supabase Edge Function «notion»).
// Notion no deja leerse desde un navegador (CORS), así que el móvil pide aquí y esta función pide a Notion con TU llave,
// que vive solo en los secretos de Supabase (NOTION_TOKEN), nunca en el móvil ni en GitHub.
// Solo responde a una cuenta de la tabla entrenadores (es_entrenador(), de sql/01_buzon.sql).
// Se pega en Supabase → Edge Functions → Deploy a new function → Via Editor, con el nombre «notion».
import { createClient } from "jsr:@supabase/supabase-js@2";

const ORIGEN = "https://wangki91.github.io";
const CORS = {
  "Access-Control-Allow-Origin": ORIGEN,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, notion-version, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (!["GET", "POST", "PATCH"].includes(req.method)) return json({ message: "Método no permitido" }, 405);

  const auth = req.headers.get("Authorization") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: entrenador, error } = await sb.rpc("es_entrenador");
  if (error || entrenador !== true) return json({ message: "Solo para la cuenta de entrenador" }, 403);

  const token = Deno.env.get("NOTION_TOKEN");
  if (!token) return json({ message: "Falta el secreto NOTION_TOKEN en Supabase (Edge Functions → Secrets)" }, 500);

  const u = new URL(req.url);
  const ruta = u.pathname.replace(/^.*?\/notion(?=\/v1\/)/, "");
  if (!ruta.startsWith("/v1/")) return json({ message: "Ruta de Notion no válida" }, 400);

  const r = await fetch("https://api.notion.com" + ruta + u.search, {
    method: req.method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": req.headers.get("Notion-Version") ?? "2025-09-03",
      "Content-Type": "application/json",
    },
    body: req.method === "GET" ? undefined : await req.text(),
  });
  const cab: Record<string, string> = { ...CORS, "Content-Type": r.headers.get("Content-Type") ?? "application/json" };
  const espera = r.headers.get("Retry-After");
  if (espera) cab["Retry-After"] = espera;
  return new Response(await r.arrayBuffer(), { status: r.status, headers: cab });
});

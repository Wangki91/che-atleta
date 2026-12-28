// CHE Coach en la nube · el programa del PC (Python) corriendo en el navegador con Pyodide.
// Recibe app.zip (código + semilla, lo sube el PC) y datos.zip (che.db + conocimiento), y responde a /api/… igual que
// el servidor del PC (che/app.py: rutas_get / rutas_post). Las peticiones a la red del Python (buzón de Supabase)
// van por XMLHttpRequest síncrono, que en un worker está permitido.
import { loadPyodide } from "./pyodide/pyodide.mjs";

let py = null, listo = null, token = "";

const ARRANQUE = `
import sys, os, io, json, zipfile, traceback, urllib.request, urllib.error, email.message
from pathlib import Path
os.environ["CHE_DATOS"] = "/datos/CHE"
os.makedirs("/app", exist_ok=True)
zipfile.ZipFile(io.BytesIO(APP_ZIP.to_bytes())).extractall("/app")
if DATOS_ZIP is not None:
    os.makedirs("/datos/CHE", exist_ok=True)
    zipfile.ZipFile(io.BytesIO(DATOS_ZIP.to_bytes())).extractall("/datos/CHE")
sys.path.insert(0, "/app")

# --- urllib con XMLHttpRequest síncrono (solo lo que usan buzon.py y nube.py) ---
from js import XMLHttpRequest
class _Resp(io.BytesIO):
    def __init__(self, cuerpo, status, cab):
        super().__init__(cuerpo); self.status = status; self.code = status; self.headers = cab
    def getcode(self): return self.status
    def __enter__(self): return self
    def __exit__(self, *a): self.close()
# Lo que el navegador no deja llamar (CORS) va por los puentes de tu Supabase, con tu sesión de entrenador:
#   Notion → functions/v1/notion (pone tu llave de Notion)
#   API de Claude → functions/v1/puente/anthropic (pone tu clave de la API; aquí no viaja ninguna)
#   Concept2 y Garmin → functions/v1/puente/concept2|garmin (la clave del atleta va en X-Destino-Authorization)
PUENTES = (("https://api.notion.com/", "notion/"), ("https://api.anthropic.com/", "puente/anthropic/"),
           ("https://log.concept2.com/", "puente/concept2/"), ("https://personal.connectapi.garmin.com/", "puente/garmin/"))
def _urlopen(req, data=None, timeout=None, **kw):
    if isinstance(req, str):
        req = urllib.request.Request(req, data=data)
    url = req.full_url
    cab = {k: v for k, v in req.header_items() if k.lower() not in ("content-length", "host", "user-agent", "connection")}
    for base, puente in PUENTES:
        if url.startswith(base):
            url = BUZON["url"].rstrip("/") + "/functions/v1/" + puente + url[len(base):]
            cab = {k: v for k, v in cab.items() if k.lower() not in ("x-api-key", "anthropic-version")}
            llave = next((cab.pop(k) for k in list(cab) if k.lower() == "authorization"), None)
            if llave and not puente.startswith("notion"):
                cab["X-Destino-Authorization"] = llave
            cab.update({"Authorization": "Bearer " + TOKEN(), "apikey": BUZON["clave"]})
            break
    x = XMLHttpRequest.new()
    x.open(req.get_method(), url, False)
    x.overrideMimeType("text/plain; charset=x-user-defined")
    for k, v in cab.items():
        x.setRequestHeader(k, v)
    try:
        if req.data is not None:
            from js import Uint8Array
            from pyodide.ffi import to_js
            x.send(to_js(req.data if isinstance(req.data, (bytes, bytearray)) else bytes(req.data)))
        else:
            x.send()
    except Exception as e:
        raise urllib.error.URLError(str(e))
    if x.status == 0:
        raise urllib.error.URLError("sin conexión")
    cuerpo = bytes((ord(c) & 0xFF) for c in str(x.responseText))
    cab = email.message.Message()
    if x.status >= 400:
        raise urllib.error.HTTPError(req.full_url, x.status, str(x.statusText), cab, io.BytesIO(cuerpo))
    return _Resp(cuerpo, x.status, cab)
urllib.request.urlopen = _urlopen

# En el navegador no hay hilos: lo que el PC hace en segundo plano (el Experto) aquí se hace de una vez
import threading
threading.Thread.start = lambda self: self.run()

# El paquete «anthropic» no existe en el navegador: este hace lo mismo que usan ia.py y experto.py
# (messages.create y messages.stream) con una llamada normal a la API, que va por el puente
import types
anthropic = types.ModuleType("anthropic")
class APIError(Exception):
    pass
class _Bloque:
    def __init__(self, d): self.__dict__.update(d)
class _Mensajes:
    def create(self, **kw):
        kw.pop("stream", None)
        req = urllib.request.Request("https://api.anthropic.com/v1/messages", data=json.dumps(kw).encode("utf-8"),
                                     headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                d = json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            try:
                msg = json.loads(e.read().decode("utf-8")).get("error", {}).get("message")
            except Exception:
                msg = None
            raise APIError(f"{e.code} {msg or e.reason}") from None
        bloques = d.get("content") or []
        if d.get("stop_reason") not in (None, "end_turn") and not kw.get("output_config"):
            # que se vea si la API cortó la respuesta (antes salía a media frase sin decir nada)
            bloques = bloques + [{"type": "text", "text": f"\\n\\n(La API cortó aquí la respuesta: {d.get('stop_reason')}. Pregunta otra vez o pide «sigue».)"}]
        print("API:", d.get("stop_reason"), d.get("usage"))
        d["content"] = [_Bloque(b) for b in bloques]
        return _Bloque(d)
    def stream(self, **kw):
        r = self.create(**kw)
        class _Flujo:
            text_stream = [b.text for b in r.content if getattr(b, "type", "") == "text"]
            def __enter__(s): return s
            def __exit__(s, *a): return False
        return _Flujo()
class Anthropic:
    def __init__(self, api_key=None, **kw): self.messages = _Mensajes()
anthropic.Anthropic, anthropic.APIError = Anthropic, APIError
sys.modules["anthropic"] = anthropic

from che.api import API
from che.datos import Datos
from che import app as A, nube as N
from che.buzon import ErrorBuzon
from che.actualizar_app import ErrorActualizar
from che.notion import ErrorNotion
from che.nube import ErrorNube
api = API(Datos(Path("/datos/CHE")))

# El buzón usa la sesión del móvil (la da supabase-js): nunca un refresh token propio que la invalidaría
_bz = A.buzon(api)
_bz.conf.update(BUZON)
type(_bz)._acceso = lambda self: TOKEN()
type(_bz).guardar_conf = lambda self, **c: self.conf.update({k: v for k, v in c.items() if v is not None})

# Notion: la llave vive en el puente de Supabase, no en el móvil
from che.notion import Notion as _Notion
_Notion._llave = lambda self: "puente"

# La IA en el móvil va siempre por la API (Haiku, céntimos por pregunta): la IA local vive en el PC.
# La clave no está aquí: la pone el puente. Lo que guardes en Ajustes → IA no cambia el motor del PC.
from che import ia as _ia
_ajustes_pc = _ia.ajustes
def _ajustes_movil(api, con_clave=False):
    a = _ajustes_pc(api, con_clave=True)
    a.update(motor="api", reserva_api=True, modelo_api="claude-haiku-5-5", clave_api="puente")
    if not con_clave:
        a["hay_clave"] = bool(a.pop("clave_api"))
    return a
_ia.ajustes = _ajustes_movil

ERRORES = (ValueError, ErrorBuzon, ErrorActualizar, ErrorNotion, ErrorNube, KeyError)
def pedir(metodo, ruta, q, cuerpo):
    try:
        if metodo == "GET":
            r = A.rutas_get(api, ruta, dict(q))
        else:
            r = A.rutas_post(api, ruta, json.loads(cuerpo) if cuerpo else {})
        return 200, json.dumps(r, ensure_ascii=False)
    except ERRORES as e:
        return 400, json.dumps({"error": str(e).strip("'")}, ensure_ascii=False)
    except Exception as e:
        traceback.print_exc()
        return 500, json.dumps({"error": str(e)}, ensure_ascii=False)

def exportar():
    return N.empaquetar_datos(Path("/datos/CHE"))
`;

async function arrancar(m) {
  py = await loadPyodide({ indexURL: m.indexURL || new URL("./pyodide/", import.meta.url).href });
  token = m.token || "";
  py.globals.set("APP_ZIP", m.app);
  py.globals.set("DATOS_ZIP", m.datos || null);
  py.globals.set("BUZON", py.toPy(m.buzon || {}));
  py.globals.set("TOKEN", () => token);
  await py.runPythonAsync(ARRANQUE);
  return { version: py.runPython("from che import VERSION_PROGRAMA; VERSION_PROGRAMA") };
}

self.onmessage = async ev => {
  const m = ev.data;
  try {
    if (m.tipo === "arrancar") { listo = arrancar(m); self.postMessage({ id: m.id, ok: await listo }); return; }
    await listo;
    if (m.token) token = m.token;
    if (m.tipo === "api") {
      const [st, txt] = py.globals.get("pedir")(m.metodo, m.ruta, py.toPy(m.q || {}), m.cuerpo || "").toJs();
      self.postMessage({ id: m.id, ok: { status: st, cuerpo: txt } });
    } else if (m.tipo === "exportar") {
      const b = py.globals.get("exportar")().toJs();
      self.postMessage({ id: m.id, ok: b }, [b.buffer]);
    } else if (m.tipo === "token") {
      self.postMessage({ id: m.id, ok: true });
    }
  } catch (e) {
    self.postMessage({ id: m.id, error: String(e && e.message || e) });
  }
};

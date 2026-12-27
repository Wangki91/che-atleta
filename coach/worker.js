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
def _urlopen(req, data=None, timeout=None, **kw):
    if isinstance(req, str):
        req = urllib.request.Request(req, data=data)
    url, cab_extra = req.full_url, {}
    if url.startswith("https://api.notion.com/"):
        # Notion no se deja leer desde el navegador: va por el puente de tu Supabase (supabase/functions/notion),
        # que pone tu llave. Aquí solo viaja tu sesión de entrenador.
        url = BUZON["url"].rstrip("/") + "/functions/v1/notion" + url[len("https://api.notion.com"):]
        cab_extra = {"Authorization": "Bearer " + TOKEN(), "apikey": BUZON["clave"]}
    x = XMLHttpRequest.new()
    x.open(req.get_method(), url, False)
    x.overrideMimeType("text/plain; charset=x-user-defined")
    for k, v in req.header_items():
        if k.lower() not in ("content-length", "host", "user-agent", "connection") and k.title() not in cab_extra and k not in cab_extra:
            x.setRequestHeader(k, v)
    for k, v in cab_extra.items():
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

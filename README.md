# CHE Atleta

App del atleta para el móvil (web instalable). Ve su semana con sus kilos, apunta la sesión, comenta con su entrenador y lleva sus marcas.

- `index.html`: la app. Se **deriva** de CHE · Registro con `python3 herramientas/derivar.py <app_che/index.html> index.html`: el cálculo de kilos, aproximación, series y test de 1' es el mismo código; cambian el almacén (Supabase), el atleta (el que entra con su correo) y las pestañas.
- `config.js`: URL y clave pública (anon) del proyecto de Supabase.
- `sql/01_buzon.sql`: tablas y permisos del buzón (se pega una vez en Supabase → SQL Editor). Cada atleta solo ve y escribe lo suyo; el entrenador (tabla `entrenadores`) lo ve todo.
- Pruebas: `node pruebas/prueba_app.js` (app con Supabase simulado) y `node pruebas/permisos.mjs sql/01_buzon.sql` (permisos sobre Postgres real en memoria, con `@electric-sql/pglite`).
- Publicación: GitHub Pages con `.github/workflows/publicar.yml` (repositorio público; aquí no hay datos ni secretos).

## CHE Coach (coach/)

La app del entrenador (el programa del PC, che-app) en el móvil: `coach/index.html` entra con la cuenta de entrenador, baja de Supabase Storage (cubo privado `coach`, `sql/02_coach.sql`) el programa (`app.zip`, lo sube el PC) y los datos (`datos.zip` + `estado.json`), y abre `coach/app/` servido por `coach/sw-coach.js`. `coach/worker.js` corre el Python del PC con Pyodide (`coach/pyodide/`, MPL-2.0); `coach/puente.js` responde a `/api/` desde el worker y sube cada cambio con versión (si la nube cambió entretanto, pregunta). Aquí no hay código del método ni datos: llegan de la nube privada.

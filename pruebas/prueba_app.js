// Prueba de CHE Atleta con Supabase simulado: node pruebas/prueba_app.js [carpeta de capturas]
// Necesita plan.json, wods.json y ejercicios.json de la app CHE · Registro (ruta en CHE_APP, por defecto la del proyecto).
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const RAIZ = path.resolve(__dirname, '..'), APP = process.env.CHE_APP || '/mnt/project-files/plan/app_che';
const OUT = process.argv[2] || '/tmp/che_atleta_capturas'; fs.mkdirSync(OUT, { recursive: true });
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html';
  if (p === '/vendor/supabase.js') p = '/pruebas/simulado.js';
  if (p === '/config.js') { r.end('window.CHE_CONFIG={url:"https://simulado.supabase.co",clave:"x"}'); return; }
  const f = path.join(RAIZ, p); if (!f.startsWith(RAIZ) || !fs.existsSync(f)) { r.statusCode = 404; r.end(); return; }
  r.setHeader('Content-Type', tipos[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r); });
const leer = f => JSON.parse(fs.readFileSync(path.join(APP, f), 'utf8'));
const lunes = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); })();
const DB = {
  __session: { user: { email: 'ana@x.es' } },
  planes: [{ id: 'p1', nombre: 'CHE 24', plan: leer('plan.json'), wods: leer('wods.json'), ejercicios: leer('ejercicios.json'), version_metodo: 'CHE 1.0' }],
  atletas: [{ slug: 'bea', nombre: 'Bea (otra atleta)', email: 'bea@x.es', plan_id: 'p1', inicio_s1: lunes, maximos: { 'Pin Front Squat': 200 } }, { slug: 'ana', nombre: 'Ana Prueba', email: 'ana@x.es', plan_id: 'p1', inicio_s1: lunes,
    maximos: { 'Back Squat': 100, 'Bench Press': 60, 'Deadlift': 120, 'Pin Front Squat': 80, 'Power Clean': 60, 'Push Press': 50, 'Weighted Pull-Up': 40, _peso_corporal: 80 }, calibracion: null }],
  // el entrenador también puede ser atleta: el buzón le deja ver a todos, la app debe quedarse con lo suyo
  sesiones: [{ id: 'sb1', atleta_slug: 'bea', fecha: '2026-12-01', datos: { id: 'sb1', titulo: 'De Bea', creado: 1 } }], marcas: [{ id: 9, atleta_slug: 'bea', ejercicio: 'Deadlift', kg: 300, reps: 1, fecha: '2026-11-01', origen: 'x' }, { id: 1, atleta_slug: 'ana', ejercicio: 'Back Squat', kg: 95, reps: 1, fecha: '2026-11-01', origen: 'histórico' }], comentarios: [],
};
let fallos = 0; const ok = (c, m) => { console.log((c ? 'OK    ' : 'FALLO ') + m); if (!c) fallos++; };
(async () => {
  await new Promise(r => srv.listen(0, r)); const url = `http://127.0.0.1:${srv.address().port}/`;
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(db => { window.__DB = db; }, DB);
  // 1) Hoy: lunes de la semana 1 con kilos de SUS máximos
  await p.goto(url); await p.waitForTimeout(800);
  // ir al lunes de la semana 1
  await p.selectOption('#selW', '0'); await p.selectOption('#selD', '0'); await p.waitForTimeout(200);
  const hoyTxt = await p.textContent('#blocks');
  ok(/Pin Front Squat/.test(hoyTxt), 'Hoy enseña el lunes de la semana 1');
  ok(/60 kg/.test(hoyTxt), 'DE 75 % de Pin FS 80 = 60 kg (máximo de la atleta, no los de Wangki)');
  ok(!/112[,.]5 kg/.test(hoyTxt), 'No usa los máximos de Wangki');
  await p.screenshot({ path: OUT + '/1_hoy.png', fullPage: false });
  // 2) Apuntar
  await p.click('#goLog'); await p.waitForTimeout(200);
  ok(await p.locator('#sets .set').count() > 0, 'Apuntar trae las series prerrellenas');
  ok(await p.locator('#bhList input').count() > 0, 'Apuntar trae los bloques para marcar');
  await p.fill('#fMin', '70'); await p.click('#rpe button[data-r="7"]');
  const sets = p.locator('#sets .set'); const n = await sets.count();
  for (let i = 0; i < n; i++) { const inp = sets.nth(i).locator('input'); if (!(await inp.nth(2).inputValue())) await inp.nth(2).fill('50'); if (!(await inp.nth(3).inputValue())) await inp.nth(3).fill('1'); }
  await p.screenshot({ path: OUT + '/2_apuntar.png' });
  await p.click('#btnSave'); await p.waitForTimeout(300);
  ok(/Guardada/.test(await p.textContent('#logmsg')), 'Guarda la sesión: ' + (await p.textContent('#logmsg')));
  const up = await p.evaluate(() => window.__DB.sesiones.find(s => s.atleta_slug === 'ana'));
  ok(up && up.atleta_slug === 'ana' && up.version_metodo === 'CHE 1.0' && up.datos.series.length > 0 && up.srpe === 7, 'La sesión va al buzón con atleta, versión del método, series y sRPE');
  // 3) Historial y comentario
  await p.click('nav button[data-v="hist"]'); await p.waitForTimeout(200);
  ok(await p.locator('#hist li').count() === 1, 'Historial enseña la sesión');
  await p.click('#hist button[data-c]'); await p.fill('#hist [data-ct]', 'Me molestó la muñeca en el press'); await p.click('#hist [data-cs]'); await p.waitForTimeout(200);
  ok(/muñeca/.test(await p.textContent('#hist')), 'Comentario enviado y visible');
  const com = await p.evaluate(() => window.__DB.comentarios[0]);
  ok(com && com.autor === 'atleta', 'El comentario se guarda como del atleta');
  await p.screenshot({ path: OUT + '/3_historial.png' });
  // 4) Marcas
  await p.click('nav button[data-v="marcas"]'); await p.waitForTimeout(200);
  await p.selectOption('#cEj', 'Back Squat'); await p.fill('#cPct', '85'); await p.waitForTimeout(100);
  ok((await p.textContent('#cRes')).trim() === '85 kg', 'Calculadora: 85 % de 100 = 85 kg');
  await p.fill('#mEj', 'Back Squat'); await p.fill('#mKg', '102.5'); await p.fill('#mReps', '1'); await p.click('#btnMarca'); await p.waitForTimeout(200);
  ok(/Marca guardada/.test(await p.textContent('#mmsg')), 'Marca guardada');
  await p.click('.mk summary >> text=Back Squat'); await p.waitForTimeout(100);
  ok(await p.locator('.mk[open] svg path').count() === 1, 'Gráfica de la evolución');
  ok(/102,5 kg/.test(await p.textContent('.mk[open] summary')), 'Mejor marca 102,5 kg');
  await p.screenshot({ path: OUT + '/4_marcas.png', fullPage: true });
  // 5) Sin sesión: pantalla de entrada
  const p2 = await ctx.newPage(); await p2.addInitScript(db => { window.__DB = { ...db, __session: null }; }, DB);
  await p2.goto(url); await p2.waitForTimeout(500);
  ok(await p2.isVisible('#v-login') && !(await p2.isVisible('nav')), 'Sin entrar, pide el correo');
  await p2.fill('#lEmail', 'ana@x.es'); await p2.click('#btnLogin'); await p2.waitForTimeout(200);
  ok(/contraseña/.test(await p2.textContent('#lmsg')), 'Sin contraseña: la pide');
  await p2.fill('#lClave', 'mala'); await p2.click('#btnLogin'); await p2.waitForTimeout(200);
  ok(/incorrectos/.test(await p2.textContent('#lmsg')), 'Contraseña mala: lo dice');
  await p2.fill('#lClave', 'buena'); await Promise.all([p2.waitForEvent('load'), p2.click('#btnLogin')]);
  ok(true, 'Contraseña buena: entra (recarga)');
  await p2.screenshot({ path: OUT + '/5_entrar.png' });
  // 6) Correo sin alta
  const p3 = await ctx.newPage(); await p3.addInitScript(db => { window.__DB = { ...db, atletas: [], __session: { user: { email: 'otro@x.es' } } }; }, DB);
  await p3.goto(url); await p3.waitForTimeout(500);
  ok(/no está dado de alta/.test(await p3.textContent('#blocks')), 'Correo sin alta: lo dice');
  ok(errs.length === 0, 'Sin errores de JavaScript ' + JSON.stringify(errs));
  // MET-01 CHE 1.5 (Wangki 23-dic): ME de dominada lastrada en % de la carga total (80 kg + 40 de lastre máximo)
  await p.click('nav button[data-v="hoy"]'); await p.waitForTimeout(200);
  await p.selectOption('#selW', '13'); await p.selectOption('#selD', '4'); await p.waitForTimeout(200);
  const wpu = await p.textContent('#blocks');
  ok(/80 · 80 · 82,5 · 82,5 · 85 · 85 · 87,5 · 90%\s*≈ \+15 · \+15 · \+20 · \+20 · \+22,5 · \+22,5 · \+25 · \+27,5 kg/.test(wpu), 'WPU s13: lastre = % × (80 + 40) − 80 (16 → +15 … 28 → +27,5 con redondeo 2,5)');
  ok(/2x7 40%\s*sin lastre/.test(wpu) && /2x1 70%\s*≈ \+5 kg/.test(wpu), 'WPU aproximación: 40 % sin lastre, 70 % = 4 → +5 kg');
  await p.click('nav button[data-v="marcas"]'); await p.waitForTimeout(300);
  const mx = await p.textContent('#maxes'), opc = await p.textContent('#cEj');
  ok(/Weighted Pull-Up/.test(mx) && !/peso/i.test(mx + opc), 'El peso corporal no sale como máximo ni en la calculadora');
  await p.selectOption('#cEj', 'Weighted Pull-Up').catch(() => {}); await p.fill('#cPct', '97.5').catch(() => {}); await p.dispatchEvent('#cPct', 'input').catch(() => {});
  ok(/\+37,5 kg/.test(await p.textContent('#cRes').catch(() => '')), 'Calculadora: 97,5 % = 37 → +37,5 kg de lastre');
  // Rangos (0.23.0, igual que kg.js del PC): % de cualquier RM, reps de gimnasia, ritmos con margen y % de velocidad/vatios
  const rg = await p.evaluate(() => {
    const { blockLines, kgLine, aj } = window.__CHE_PRUEBA();
    const viejo = JSON.stringify(aj);
    Object.assign(aj, { maxes: { 'Back Squat': 100 }, rms: { 'Back Squat': { 3: 90 } }, bw: 80, refs: { cardio: { row: { 2000: 480 } }, gim: { 'Pull-ups': 25 } } });
    const t = ['A) Back Squat', '5x3 al 70-75 % del 3RM', '3x5 70 % - 80 %', 'Back Squat 5 a 70 %', '3 x 50-60% de su máx de pull-ups',
      '5 x remar 500m "2k + 5-10"', '5 x 1000 m row al 90 % de su ritmo de 2k', '6 x 500 m row 80-85 % de sus vatios de 2k'].join('\n');
    const out = blockLines(t).replace(/<[^>]+>/g, '').split('\n'); const kgForm = kgLine('5x3 al 70-75 % del 3RM Back Squat');
    Object.assign(aj, JSON.parse(viejo)); return { out, kgForm };
  });
  ok(/≈ 62,5-67,5 kg/.test(rg.out[1]) && /≈ 70-80 kg/.test(rg.out[2]) && /≈ 70 kg$/.test(rg.out[3]), 'Rangos de %: 70-75 % del 3RM (90) = 62,5-67,5 kg; «5 a 70 %» no es rango');
  ok(/≈ 13-15 reps/.test(rg.out[4]) && /≈ 2:05-2:10\/500 m · 500 m en 2:05-2:10/.test(rg.out[5]), 'Rangos de reps de gimnasia y de ritmo «2k + 5-10»');
  ok(/≈ 2:13\/500 m/.test(rg.out[6]) && /≈ 2:07-2:09\/500 m \(162-172 W\)/.test(rg.out[7]), '% de la velocidad y de los vatios de su 2 km');
  ok(rg.kgForm == null, 'Un rango no rellena los kilos de Apuntar (los elige el atleta)');
  // «Hecho como estaba» (0.29.0): registrar en 10 segundos, con bienestar (LEE-13)
  await p.click('nav button[data-v="hoy"]'); await p.selectOption('#selW', '0'); await p.selectOption('#selD', '1'); await p.waitForTimeout(200);
  const antesN = await p.evaluate(() => window.__DB.sesiones.filter(s => s.atleta_slug === 'ana').length);
  await p.click('#goRap'); await p.waitForTimeout(150);
  ok(await p.locator('#rapido .rq').count() === 1, 'Hecho como estaba abre la tarjeta rápida en Hoy');
  await p.click('#rqChips button[data-m="75"]'); await p.click('#rqRpe button[data-r="6"]');
  await p.click('#rqBien [data-bien="rqsueno"] button[data-n="2"]'); await p.click('#rqBien [data-bien="rqdolor"] button[data-n="5"]'); await p.click('#rqBien [data-bien="rqganas"] button[data-n="4"]'); await p.click('#rqBien [data-bien="rqestres"] button[data-n="3"]'); await p.click('#rqBien [data-bien="rqfatiga"] button[data-n="1"]');
  const kgs = p.locator('[data-rqkg]'); for (let i = 0; i < await kgs.count(); i++) await kgs.nth(i).fill('70');
  await p.screenshot({ path: OUT + '/5_rapido.png' });
  await p.click('#rqOk'); await p.waitForTimeout(300);
  const rap = await p.evaluate(() => window.__DB.sesiones.filter(s => s.atleta_slug === 'ana').map(s => s.datos).find(d => d.rapida));
  ok(rap && rap.min === 75 && rap.srpe === 6 && rap.incompleta === false && rap.bloques.length > 0, 'Guarda la sesión rápida: 75\', sRPE 6, todos los bloques hechos');
  ok(rap && rap.bienestar && rap.bienestar.sueno === 2 && rap.bienestar.dolor === 5 && rap.bienestar.ganas === 4 && rap.bienestar.estres === 3 && rap.bienestar.fatiga === 1, 'Bienestar 1-5 guardado con el Hooper completo (LEE-13, CHE 1.15)');
  ok(rap && rap.series.every(x => x.kg != null && x.reps != null), 'Las series del plan van con kilos y reps');
  ok(await p.evaluate(() => window.__DB.sesiones.filter(s => s.atleta_slug === 'ana').length) === antesN + 1, 'Una sola sesión nueva');
  await p.click('#goRap'); await p.waitForTimeout(150);
  ok(/Ya apuntaste/.test(await p.textContent('#rapido')), 'Si ya está apuntada hoy, ofrece editarla en vez de duplicar');
  await p.click('nav button[data-v="hist"]'); await p.waitForTimeout(150);
  ok(/como estaba/.test(await p.textContent('#hist')) && /bienestar sueño 2/.test(await p.textContent('#hist')), 'Historial marca «como estaba» y el bienestar');
  // Sin cobertura: se guarda en el móvil y se sube sola al volver la red
  await p.click('nav button[data-v="hoy"]'); await p.selectOption('#selD', '2'); await p.waitForTimeout(150);
  const nOff = await p.evaluate(() => window.__DB.sesiones.filter(s => s.atleta_slug === 'ana').length);
  await p.context().setOffline(true);
  await p.click('#goLog'); await p.waitForTimeout(150); await p.fill('#fMin', '50'); await p.evaluate(() => document.querySelectorAll('#sets .set').forEach(el => { const i = el.querySelectorAll('input'); if (!i[2].value) i[2].value = '60'; if (!i[3].value) i[3].value = '5'; })); await p.click('#btnSave'); await p.waitForTimeout(300);
  ok(/Guardada en el móvil/.test(await p.textContent('#logmsg')), 'Sin cobertura: avisa de que la sesión queda guardada en el móvil');
  ok(await p.evaluate(() => window.__DB.sesiones.filter(s => s.atleta_slug === 'ana').length) === nOff && await p.evaluate(() => JSON.parse(localStorage.getItem('che_cola')).length) === 1, 'Sin cobertura: no sube nada y la deja en la cola');
  await p.context().setOffline(false); await p.waitForTimeout(600);
  ok(await p.evaluate(() => window.__DB.sesiones.filter(s => s.atleta_slug === 'ana').length) === nOff + 1 && await p.evaluate(() => JSON.parse(localStorage.getItem('che_cola')).length) === 0, 'Al volver la red la sube sola y vacía la cola');
  ok(await p.evaluate(() => !window.__DB.sesiones.some(s => '_pend' in s.datos)), 'La marca interna «sin subir» no llega al buzón');
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('che_cache')).pl.plan.length > 0), 'Guarda plan y sesiones para abrir sin cobertura');
  ok(!errs.length, 'Sin errores de JavaScript: ' + errs.join(' | '));
  await b.close(); srv.close(); console.log(fallos ? `${fallos} FALLOS` : 'TODO OK'); process.exit(fallos ? 1 : 0);
})();

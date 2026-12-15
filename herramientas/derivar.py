"""Deriva index.html de CHE Atleta a partir de la app CHE · Registro (plan/app_che/index.html).

Reutiliza tal cual el cálculo de kilos, aproximación, series, test de 1', sesión cortada y dictado,
y cambia solo el almacén (Supabase en vez de claude.ai + Notion), el atleta (el que entra) y las pestañas.
Uso: python3 herramientas/derivar.py <ruta a app_che/index.html> index.html
"""
import re
import sys
from pathlib import Path

src = Path(sys.argv[1]).read_text(encoding="utf-8")
out = src


def rep(old, new, count=1):
    global out
    n = out.count(old)
    if n != count:
        raise SystemExit(f"Esperaba {count} vez/veces y hay {n}: {old[:80]!r}")
    out = out.replace(old, new)


def cut(start, end, new=""):
    """Sustituye desde start (incluido) hasta end (excluido)."""
    global out
    i = out.index(start)
    j = out.index(end, i)
    out = out[:i] + new + out[j:]


# ---------- cabecera ----------
rep("<title>CHE · Registro</title>", '<title>CHE Atleta</title>\n<meta name="theme-color" content="#d7261e">\n<link rel="manifest" href="manifest.json">\n<link rel="icon" href="icono-192.png">\n<link rel="apple-touch-icon" href="icono-192.png">')
out = re.sub(r'<link rel="preconnect" href="https://fonts.googleapis.com">\n<link href="https://fonts.googleapis.com[^\n]*\n', "", out)

# ---------- textos ----------
rep("Van a Notion sin RIR.", "Se guardan sin RIR.")
rep("«Series» las repite en Notion;", "«Series» las repite al guardar;")

# ---------- pantallas ----------
cut('  <section id="v-prog" hidden></section>', "</main>", """  <section id="v-marcas" hidden>
    <h1>Mis marcas</h1>
    <div id="mmsg"></div>
    <h2>Calculadora</h2>
    <div class="row2"><div><label for="cEj">Ejercicio</label><select id="cEj"></select></div><div><label for="cPct">%</label><input id="cPct" type="number" inputmode="decimal" value="80" min="1" max="120"></div></div>
    <p class="calc" id="cRes"></p>
    <h2>Máximos de referencia</h2>
    <p class="sub">Con ellos la app pasa los % del plan a kilos. Los pone tu entrenador.</p>
    <div class="scroll"><table><tbody id="maxes"></tbody></table></div>
    <h2>Apuntar una marca</h2>
    <div class="row2"><div><label for="mEj">Ejercicio o benchmark</label><input id="mEj" list="ejlist" placeholder="Back Squat, Fran…"></div><div><label for="mFecha">Fecha</label><input id="mFecha" type="date"></div></div>
    <div class="row2"><div><label for="mKg">Kg</label><input id="mKg" type="number" inputmode="decimal" step="0.5"></div><div><label for="mReps">Reps</label><input id="mReps" type="number" inputmode="numeric" value="1" min="1"></div></div>
    <label for="mRes">Resultado (si no es de kilos: tiempo, rondas…)</label><input id="mRes" placeholder="3:45 · 12+5">
    <div class="save"><button class="pri" id="btnMarca">Guardar marca</button></div>
    <h2>Historial por ejercicio</h2>
    <div id="mlist"></div>
    <p class="sub" id="quien"></p>
    <button class="ghost" id="btnSalir">Salir</button>
  </section>

  <section id="v-login" hidden>
    <h1>CHE Atleta</h1>
    <p class="sub">Entra con el correo que diste a tu entrenador y la contraseña que te ha pasado. Si la olvidas, pídesela a él.</p>
    <label for="lEmail">Correo</label><input id="lEmail" type="email" autocomplete="username" inputmode="email">
    <label for="lClave">Contraseña</label><input id="lClave" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false">
    <div class="save"><button class="pri" id="btnLogin">Entrar</button></div>
    <div id="lmsg"></div>
  </section>
""")
rep('<nav><button data-v="hoy" aria-current="page">Hoy</button><button data-v="log">Apuntar</button><button data-v="prog">Plan</button><button data-v="hist">Historial</button><button data-v="aj">Ajustes</button></nav>',
    '<nav><button data-v="hoy" aria-current="page">Hoy</button><button data-v="log">Apuntar</button><button data-v="hist">Historial</button><button data-v="marcas">Marcas</button></nav>')
rep("grid-template-columns:repeat(5,minmax(0,1fr));padding:6px", "grid-template-columns:repeat(4,minmax(0,1fr));padding:6px")
rep("</style>", """.calc{font-family:Archivo,sans-serif;font-size:28px;font-weight:800;color:var(--acc);margin:6px 0}
.mk{border-bottom:1px solid var(--line);padding:10px 0}.mk summary{display:flex;gap:8px;cursor:pointer;font-weight:600}.mk summary span{margin-left:auto;color:var(--acc)}
.mk svg{width:100%;height:90px;display:block;margin:8px 0}.mk svg path{fill:none;stroke:var(--acc);stroke-width:2}.mk svg circle{fill:var(--acc)}
.com{margin:8px 0 0;padding:8px 10px;background:var(--card);border-radius:10px;font-size:15px}.com b{font-size:13px;color:var(--mute);display:block}
nav[hidden]{display:none}
</style>""")

# ---------- estado ----------
cut("const DS_SES=", "const MAXDEF=")
out = re.sub(r"const MAXDEF=\{[^\n]*\};", "const MAXDEF={};", out, count=1)
rep("let PLAN=[],WODS={},EJ=[],EJID={},db=null,mcp=null,PLAN_BASE=[],WODS_BASE={},PROG=null;",
    "let PLAN=[],WODS={},EJ=[],EJID={},sb=null,ATL=null,PLANID=null,VMET=null,MARCAS=[],COMS={};")
rep("let aj={atleta:'Wangki',maxes:{...MAXDEF},w:null,d:null};", "let aj={atleta:'',maxes:{},w:0,d:0};")

# ---------- navegación ----------
rep("function show(v){for(const s of ['hoy','log','prog','hist','aj'])", "function show(v){for(const s of ['hoy','log','hist','marcas','login'])")
rep("if(v==='hist')renderHist();if(v==='prog')openProg()}", "$('nav').hidden=v==='login';if(v==='hist')renderHist();if(v==='marcas')renderMarcas()}")
cut("function openProg(){", "document.querySelectorAll('nav button')")

# ---------- guardar ----------
rep("  if(!db){msg('#logmsg','No hay conexión con el almacén de la app; no se ha guardado. Ábrela desde claude.ai con tu cuenta.','err');return}",
    "  if(!sb||!ATL){msg('#logmsg','No has entrado con tu correo; no se ha guardado.','err');return}")
cut("  if(editing&&editing.notion&&editing.notion.sesion&&editing.notion.estado==='ok')", "  const bh=bhRead();")
cut("  try{await db.doc('sesiones/'+s.id).set(s);", "  $('#btnSave').disabled=false;\n};", """  s.version_metodo=VMET;s.plan_id=PLANID;
  try{const {error}=await sb.from('sesiones').upsert({id:s.id,atleta_slug:ATL.slug,fecha:s.fecha,datos:s,srpe:s.srpe,version_metodo:VMET,actualizado:new Date().toISOString()});if(error)throw error;
    SES=[s,...SES.filter(x=>x.id!==s.id)].sort((a,b)=>(b.creado||0)-(a.creado||0));editing=s;
    msg('#logmsg',srpe==null?'Guardada. Pon el sRPE en 30\\' desde Historial.':'Guardada. Tu entrenador ya la ve.','ok');renderHoy()}
  catch(e){msg('#logmsg','No se pudo guardar ('+esc(e.message||e.code)+'). Revisa la conexión y vuelve a intentarlo.','err')}
""")
cut("function setProgram(Wk,quiet){", "function msg(sel,t,k)")
cut("function idsIn(payload){", "const NUM=")
rep("  claude.use('dictation').then(micSetup).catch(()=>{});\n", "")

# ---------- historial ----------
out = re.sub(r"  \$\('#hist'\)\.innerHTML=SES\.length\?SES\.map\(s=>\{const st=s\.notion&&s\.notion\.estado;.*?\.join\(''\):'<li class=\"empty\">Aún no hay sesiones\. Apunta la de hoy\.</li>';",
    lambda m: """  $('#hist').innerHTML=SES.length?SES.map(s=>{const lab=s.srpe==null?'<span class="st-p">falta sRPE</span>':'<span class="st-ok">guardada</span>';const cs=COMS[s.id]||[];
    return `<li><div><b>${esc(s.titulo)}</b><div class="meta">${esc(s.tipo)} · ${esc(s.min)}' · sRPE ${s.srpe??'—'} · carga ${s.srpe!=null&&s.min?s.srpe*s.min:'—'} UA${s.phi?' · PHI '+esc(s.phi):''}${s.incompleta?' · cortada':''}</div>${s.test&&s.test.valor!=null?`<div class="meta">${esc(testTxt(s))}</div>`:''}<div class="meta">${lab}</div>${cs.map(c=>`<div class="com"><b>${c.autor==='entrenador'?'Entrenador':'Tú'} · ${esc(c.creado.slice(0,10))}</b>${esc(c.texto)}</div>`).join('')}<div class="voz" style="margin-top:6px" hidden data-cbox="${esc(s.id)}"><input placeholder="Escribe a tu entrenador" data-ct="${esc(s.id)}"><button data-cs="${esc(s.id)}">Enviar</button></div></div><div><button class="ghost" data-e="${esc(s.id)}">${s.srpe==null?'sRPE':'Editar'}</button><button class="ghost" data-c="${esc(s.id)}">Comentar${cs.length?' ('+cs.length+')':''}</button></div></li>`}).join(''):'<li class="empty">Aún no hay sesiones. Apunta la de hoy.</li>';""",
    out, count=1, flags=re.S)
rep("$('#hist').onclick=e=>{const b=e.target.closest('button');if(!b)return;const s=SES.find(x=>x.id===(b.dataset.e||b.dataset.r));if(!s)return;if(b.dataset.e)openLog(s);else syncOne(s,'#histmsg')};",
    """$('#hist').onclick=async e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.c){const box=document.querySelector(`[data-cbox="${CSS.escape(b.dataset.c)}"]`);box.hidden=!box.hidden;if(!box.hidden)box.querySelector('input').focus();return}
  if(b.dataset.cs){const id=b.dataset.cs,inp=document.querySelector(`[data-ct="${CSS.escape(id)}"]`),t=inp.value.trim();if(!t)return;
    const {data,error}=await sb.from('comentarios').insert({sesion_id:id,autor:'atleta',texto:t}).select().single();
    if(error){msg('#histmsg','No se pudo enviar ('+esc(error.message)+').','err');return}(COMS[id]=COMS[id]||[]).push(data);renderHist();return}
  const s=SES.find(x=>x.id===b.dataset.e);if(s)openLog(s)};""")

# ---------- marcas y arranque ----------
cut("function renderAj(){", "boot();", r"""function saveAj(){try{localStorage.setItem('che_sel',JSON.stringify({w:PLAN[aj.w]&&PLAN[aj.w].id,d:aj.d,dia:hoy()}))}catch(_){}}
function semanaDeHoy(){const ini=ATL&&ATL.inicio_s1;if(!ini)return Math.max(0,PLAN.findIndex(x=>x.id==='1'));const a=new Date(ini+'T12:00:00'),h=new Date(hoy()+'T12:00:00');a.setDate(a.getDate()-((a.getDay()+6)%7));const n=Math.floor((h-a)/864e5/7);return Math.min(Math.max(n,0),PLAN.length-1)}
function grafica(pts){if(pts.length<2)return '';const W=300,H=80,P=6;const xs=pts.map(p=>+new Date(p.f)),ys=pts.map(p=>p.v);const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const X=x=>P+(x1===x0?0.5:(x-x0)/(x1-x0))*(W-2*P),Y=y=>H-P-(y1===y0?0.5:(y-y0)/(y1-y0))*(H-2*P);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución"><path d="${pts.map((p,i)=>(i?'L':'M')+X(+new Date(p.f)).toFixed(1)+' '+Y(p.v).toFixed(1)).join(' ')}"/>${pts.map(p=>`<circle r="3" cx="${X(+new Date(p.f)).toFixed(1)}" cy="${Y(p.v).toFixed(1)}"/>`).join('')}</svg>`}
function renderMarcas(){
  const ks=Object.keys(aj.maxes).filter(k=>aj.maxes[k]).sort();
  $('#maxes').innerHTML=ks.length?ks.map(k=>`<tr><td>${esc(k)}</td><td class="n">${esc(String(MX(k)).replace('.',','))} kg${MX(k)!==aj.maxes[k]?' <span class="tag">(calibrado C1)</span>':''}</td></tr>`).join(''):'<tr><td class="empty">Tu entrenador aún no ha puesto tus máximos.</td></tr>';
  const sel=$('#cEj').value;$('#cEj').innerHTML=ks.map(k=>`<option ${k===sel?'selected':''}>${esc(k)}</option>`).join('');calc();
  const por={};
  for(const m of MARCAS){const v=m.kg!=null?(m.reps>1?Math.round(m.kg*(1+m.reps/30)*2)/2:+m.kg):null;(por[m.ejercicio]=por[m.ejercicio]||[]).push({f:m.fecha,v,m})}
  for(const s of SES)for(const x of s.series||[]){const v=e1(x.kg,x.reps,x.rir);if(v)(por[x.ej]=por[x.ej]||[]).push({f:s.fecha,v,ses:true,m:{kg:x.kg,reps:x.reps,rir:x.rir}})}
  const nombres=Object.keys(por).sort();
  $('#mlist').innerHTML=nombres.length?nombres.map(n=>{const L=por[n].sort((a,b)=>a.f<b.f?-1:1);const conV=L.filter(p=>p.v!=null);const best=conV.reduce((a,p)=>!a||p.v>a.v?p:a,null);
    const filas=L.slice().reverse().map(p=>`<tr><td>${esc(p.f)}</td><td>${p.m.kg!=null?esc(String(p.m.kg).replace('.',','))+' kg × '+esc(p.m.reps)+(p.m.rir!=null&&p.ses?' · RIR '+esc(p.m.rir):''):esc(p.m.resultado||'')}</td><td class="n">${p.v!=null?(p.ses||p.m.reps>1?'≈':'')+esc(String(p.v).replace('.',','))+' kg':''}</td><td class="tag">${p.ses?'sesión':esc(p.m.origen||'')}</td></tr>`).join('');
    return `<details class="mk"><summary>${esc(n)}<span>${best?(best.ses||best.m.reps>1?'≈':'')+esc(String(best.v).replace('.',','))+' kg':esc(L[L.length-1].m.resultado||'')}</span></summary>${grafica(conV)}<table>${filas}</table></details>`}).join(''):'<p class="empty">Aún no hay marcas. Apunta la primera o registra series con RIR.</p>';
  $('#quien').textContent=ATL?('Has entrado como '+ATL.nombre+'.'):'';
}
function calc(){const k=$('#cEj').value,p=+$('#cPct').value;$('#cRes').textContent=k&&MX(k)&&p?String(r25(MX(k)*p/100)).replace('.',',')+' kg':''}
$('#cEj').onchange=calc;$('#cPct').oninput=calc;
$('#btnMarca').onclick=async()=>{const ej=$('#mEj').value.trim(),kg=$('#mKg').value===''?null:+$('#mKg').value,reps=+$('#mReps').value||1,res=$('#mRes').value.trim(),f=$('#mFecha').value||hoy();
  if(!ej||(kg==null&&!res)){msg('#mmsg','Pon el ejercicio y los kilos o el resultado.','err');return}
  const {data,error}=await sb.from('marcas').insert({atleta_slug:ATL.slug,ejercicio:findEj(ej)||ej,kg,reps,resultado:res||null,fecha:f,origen:'atleta'}).select().single();
  if(error){msg('#mmsg','No se pudo guardar ('+esc(error.message)+').','err');return}
  MARCAS.push(data);$('#mEj').value='';$('#mKg').value='';$('#mRes').value='';msg('#mmsg','Marca guardada.','ok');renderMarcas()};
$('#btnSalir').onclick=async()=>{await sb.auth.signOut();location.reload()};
$('#btnLogin').onclick=async()=>{const email=$('#lEmail').value.trim();if(!/^\S+@\S+\.\S+$/.test(email)){msg('#lmsg','Ese correo no parece válido.','err');return}
  const password=$('#lClave').value.trim();if(!password){msg('#lmsg','Escribe la contraseña.','err');return}
  $('#btnLogin').disabled=true;const {error}=await sb.auth.signInWithPassword({email:email.toLowerCase(),password});$('#btnLogin').disabled=false;
  if(error){msg('#lmsg',/invalid/i.test(error.message)?'Correo o contraseña incorrectos. Si no la recuerdas, pídesela a tu entrenador.':'No se pudo entrar ('+esc(error.message)+').','err');return}
  location.reload()};

async function boot(){
  const C=window.CHE_CONFIG||{};
  if(!C.url||!C.clave||!window.supabase){$('#blocks').innerHTML='<div class="msg err">Falta la configuración de la app (config.js).</div>';return}
  sb=window.supabase.createClient(C.url,C.clave,{auth:{persistSession:true,detectSessionInUrl:true,flowType:'implicit'}});
  const {data:{session}}=await sb.auth.getSession();
  if(!session){show('login');return}
  const {data:atl,error:e1r}=await sb.from('atletas').select('*').eq('email',(session.user.email||'').toLowerCase()).limit(1).maybeSingle();
  if(e1r||!atl){$('#blocks').innerHTML=`<div class="msg err">Tu correo (${esc(session.user.email)}) no está dado de alta. Pídeselo a tu entrenador.</div>`;$('#quien').textContent='Has entrado con '+session.user.email+'.';return}
  ATL=atl;aj.atleta=atl.nombre;aj.maxes={...(atl.maximos||{})};CAL=atl.calibracion||null;
  if(!atl.plan_id){$('#blocks').innerHTML='<div class="msg err">Tu entrenador aún no te ha asignado un plan.</div>';return}
  const {data:pl,error:e2}=await sb.from('planes').select('*').eq('id',atl.plan_id).single();
  if(e2||!pl){$('#blocks').innerHTML='<div class="msg err">No se pudo cargar tu plan. Recarga la página.</div>';return}
  PLAN=pl.plan;WODS=pl.wods;EJ=pl.ejercicios||[];PLANID=pl.id;VMET=pl.version_metodo;
  for(const [n,id] of EJ)EJID[n.toLowerCase()]=id;
  $('#ejlist').innerHTML=EJ.map(([n])=>`<option value="${esc(n)}">`).join('');
  aj.w=semanaDeHoy();aj.d=guessDay(aj.w);
  try{const g=JSON.parse(localStorage.getItem('che_sel')||'null');if(g&&g.dia===hoy()){const wi=PLAN.findIndex(x=>x.id===g.w);if(wi>=0){aj.w=wi;aj.d=PLAN[wi].days[g.d]?g.d:0}}}catch(_){}
  $('#mFecha').value=hoy();
  fillSelects();renderHoy();
  const [{data:ss},{data:mm},{data:cc}]=await Promise.all([
    sb.from('sesiones').select('id,datos').eq('atleta_slug',atl.slug).order('creado',{ascending:false}).limit(300),
    sb.from('marcas').select('*').eq('atleta_slug',atl.slug).order('fecha'),
    sb.from('comentarios').select('*').order('creado')]);
  SES=(ss||[]).map(r=>r.datos).sort((a,b)=>(b.creado||0)-(a.creado||0));MARCAS=mm||[];COMS={};const mias=new Set((ss||[]).map(r=>r.id));for(const c of cc||[])if(mias.has(c.sesion_id))(COMS[c.sesion_id]=COMS[c.sesion_id]||[]).push(c);
  renderHoy();
}
""")
rep("    const ps=d.blocks", "    const ps=d.blocks")  # comprobación de que openLog sigue igual

for prohibido in ["claude.use", "Notion", "MAXDEF[", "CHEAPP", "syncOne", "db.doc", "mcp"]:
    if prohibido in out:
        lineas = [l[:120] for l in out.splitlines() if prohibido in l]
        raise SystemExit(f"Queda «{prohibido}»: {lineas[:3]}")

out = out.replace("<script>\n{", '<script src="vendor/supabase.js"></script>\n<script src="config.js"></script>\n<script>\nif("serviceWorker" in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{});\n{', 1)
Path(sys.argv[2]).write_text(out, encoding="utf-8")
print("index.html derivado:", len(out), "caracteres")

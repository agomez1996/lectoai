'use strict';
/* LECTOAI: prototipo académico local. No es una evaluación clínica.
   El navegador almacena perfiles ficticios; no se guardan textos libres ni audio. */
const KEY = 'lectoai.mvp.v1';
const TIPOS = {
  letras_sonidos: 'Letras y sonidos',
  construccion_palabras: 'Construcción de palabras',
  lectura_escritura: 'Lectura y escritura'
};
const AVATARES = ['🧑‍🚀','🧙','🧑‍🎨','🦸'];
const MASCOTAS = {robot:['🤖','🤖✨','🤖🏅'],llama:['🦙','🦙✨','🦙🏅'],buho:['🦉','🦉✨','🦉🏅']};
const DEFAULT_PREF = {fuente:'Arial',tamano:20,letras:.04,palabras:.12,linea:1.5,tema:'crema',movimiento:true};
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const norm = s => String(s ?? '').normalize('NFC').trim().toLocaleLowerCase('es').replace(/\s+/g,' ');
let storageOK = true;
let state = load();
let banco = [], taxonomia = {}, sesion = null, actual = null, screen = 'inicio', adulto = false;
let avatarElegido = 0, mascotaElegida = 'robot';
let audioToken = 0, audioTimer = null, ready = false;

// Persistencia: si el navegador bloquea el almacenamiento, se avisa y se usa memoria.
function initialState(){return {version:1,perfiles:[],activo:null,preferencias:{...DEFAULT_PREF},accesoAdulto:null,consentimiento:null};}
function load(){
  try {
    const raw=localStorage.getItem(KEY);
    if(!raw) return initialState();
    const s=JSON.parse(raw);
    if(s.version!==1 || !Array.isArray(s.perfiles)) throw Error('Formato no compatible');
    return s;
  } catch(e){storageOK=false;return initialState();}
}
function save(){
  try {localStorage.setItem(KEY,JSON.stringify(state));storageOK=true;}
  catch(e){storageOK=false;}
  showStorageWarning();
}
function showStorageWarning(){
  const el=$('storage-warning');el.hidden=storageOK;
  el.textContent=storageOK?'':'No se pudo leer o guardar el almacenamiento local. El progreso podría perderse al cerrar o recargar.';
}
function profile(){return state.perfiles.find(p=>p.id===state.activo);}
function makeProfile(apodo){return {id:uid(),apodo,avatarId:avatarElegido,mascotaId:mascotaElegida,niveles:Object.fromEntries(Object.keys(TIPOS).map(t=>[t,1])),respuestas:[],gamificacion:{puntos:0,diasPracticados:[]},recomendacion:null};}
function today(){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/La_Paz',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  return ['year','month','day'].map(t=>parts.find(p=>p.type===t).value).join('-');
}
function previousDay(d){const date=new Date(`${d}T12:00:00Z`);date.setUTCDate(date.getUTCDate()-1);return date.toISOString().slice(0,10);}
function streak(p){const days=new Set(p.gamificacion.diasPracticados);let d=today(),n=0;if(!days.has(d)) d=previousDay(d);while(days.has(d)){n++;d=previousDay(d);}return n;}
// La mascota evoluciona por puntos, no por diagnóstico ni comparación entre niños.
function petStage(p){const n=p.gamificacion.puntos;return n>=100?2:n>=30?1:0;}
function pet(p){return MASCOTAS[p.mascotaId]?.[petStage(p)] || '🤖';}
function stageName(p){return ['Compañera inicial','Exploradora','Estrella lectora'][petStage(p)];}
function stats(p){return `<div class="row"><span class="pill">⭐ ${p.gamificacion.puntos} puntos</span><span class="pill">🔥 ${streak(p)} días de racha</span></div>`;}
function render(html,name){screen=name;document.body.dataset.screen=name;$('settings').hidden=!(adulto&&name==='adulto');$('view').innerHTML=html;$('view').setAttribute('aria-busy','false');$('main').focus({preventScroll:true});}
function btn(action,label,cls='',extra=''){return `<button type="button" data-action="${action}" class="${cls}" ${extra}>${label}</button>`;}
function stopAudio(){audioToken++;clearTimeout(audioTimer);if('speechSynthesis' in window) window.speechSynthesis.cancel();}
function goHome(){cancelarVoz();vozSesion=null;vozTrasPin=false;stopAudio();sesion=null;actual=null;adulto=false;if($('preferences').open)$('preferences').close();home();}

// Pantallas de inicio, selección de perfil y actividades.
function consentGranted(){return state.consentimiento?.version===1 && state.consentimiento?.aceptado===true && Boolean(state.accesoAdulto);}
function home(){
  if(!consentGranted())return pinForm();
  const p=profile();
  render(`<section class="card hero"><div class="pet" aria-hidden="true">${p?pet(p):'🤖'}</div><h1>${p?`¡Hola, ${esc(p.apodo)}!`:'¡Vamos a aprender!'}</h1><p>Aprender hoy, más posibilidades mañana.</p>${p?stats(p):''}</section>
  <section class="card stack"><h2>${p?'Tu aventura':'Elige tu perfil de práctica'}</h2>${p?btn('activities','Continuar practicando','primary'):''}
  ${state.perfiles.map(x=>btn('profile',`${AVATARES[x.avatarId]||'⭐'} ${esc(x.apodo)}`,'',`data-id="${esc(x.id)}"`)).join('')}
  ${btn('new-profile','Crear perfil ficticio',p?'':'primary')}${btn('adult','Soy adulto')}</section>`, 'inicio');
}
function profileForm(){
  if(!consentGranted()||adulto)return home();
  avatarElegido=0;mascotaElegida='robot';
  render(`<section class="card"><h1>Crea tu personaje</h1><p class="small">Usa un apodo inventado, no tu nombre real.</p><form id="profile-form"><label>Apodo ficticio<input id="nickname" type="text" maxlength="24" required autocomplete="off" placeholder="Ejemplo: Estrella"></label>
  <h2>Elige tu avatar</h2><div id="avatars" class="avatars">${AVATARES.map((a,i)=>btn('avatar',a,'',`data-index="${i}" aria-label="Avatar ${i+1}" aria-pressed="${i===0}"`)).join('')}</div>
  <h2>Elige tu mascota</h2><div id="pets" class="avatars">${Object.entries(MASCOTAS).map(([k,v])=>btn('pet',v[0],'',`data-id="${k}" aria-label="${k}" aria-pressed="${k==='robot'}"`)).join('')}</div><p id="profile-error" role="alert" class="small"></p><button class="primary" type="submit">¡Empezar!</button> ${btn('home','Volver')}</form></section>`,'perfil');
}
function selectChoice(button,container){document.querySelectorAll(`#${container} button`).forEach(b=>b.setAttribute('aria-pressed',String(b===button)));}
function activities(){
  if(!consentGranted()||adulto)return home();
  const p=profile();if(!p)return home();
  const rec=p.recomendacion=recommendation(p);
  render(`<section class="card hero"><div class="row between"><div><h1>Tu aventura, ${esc(p.apodo)}</h1>${stats(p)}</div><div class="pet" aria-hidden="true">${pet(p)}</div></div><p>Tu mascota: ${stageName(p)}. Metas: 30 y 100 puntos.</p></section>
  ${rec?`<section class="card"><h2>Tu práctica personalizada</h2><p>${esc(childAdaptiveMessage(rec))}</p>${btn('reinforce','Empezar sesión personalizada (10)' ,'primary')}</section>`:''}
  <h2>Elige una actividad</h2><div class="grid activities">${Object.entries(TIPOS).map(([t,n],i)=>`<section class="card stack"><span class="pet small-pet" aria-hidden="true">${['🔤','🧩','✏️'][i]}</span><h3>${n}</h3><p class="small">Nivel sugerido: ${p.niveles[t]}</p><label>Nivel<select id="level-${t}">${[1,2,3].map(l=>`<option value="${l}" ${p.niveles[t]===l?'selected':''}>${l} – ${['Básico','Intermedio','Avanzado'][l-1]}</option>`).join('')}</select></label>${btn('start','Practicar','primary',`data-type="${t}"`)}</section>`).join('')}</div>${btn('voz-entrada','Leer en voz alta con un adulto')}${btn('home','Cambiar perfil')}`,'actividades');
}
function startSession(tipo, nivel, refuerzo = null) {
  if(!consentGranted()||adulto)return home();
  const p = profile();
  if (!p) return home();
  const mixed = refuerzo !== null;
  const items = mixed ? mixedSession(p) : banco.filter(e => e.tipo === tipo && e.nivel === nivel).slice(0, 5);
  if (!items.length) return activities();
  sesion = {id: uid(), tipo, nivel, items, index: 0, mixed,
    initialPoints: p.gamificacion.puntos, initialStage: petStage(p), refuerzo};
  startItem();
}
function startItem(){
  stopAudio();
  if(sesion.index>=sesion.items.length)return finishSession();
  const e=sesion.items[sesion.index];
  actual={id:uid(),e,intento:0,started:performance.now(),seleccion:null,fichas:[],ayuda:false,audioReady:!e.audioObjetivo,answered:false,done:false,complete:false};
  exercise();
}
function exercise(){
  const a=actual,e=a.e,p=profile();
  render(`<section class="card"><div class="row between"><span class="pill">Nivel ${e.nivel}</span><span class="small">${TIPOS[e.tipo]}</span></div><label class="small" for="progress">Actividad ${sesion.index+1} de ${sesion.items.length}</label><progress id="progress" class="progress" max="${sesion.items.length}" value="${sesion.index}"></progress>
  <h1>${esc(e.enunciado)}</h1><div class="row">${btn('instruction','🔊 Leer instrucción')}${e.audioObjetivo?btn('audio','🔊 Escuchar palabra','primary'):''}</div>
  <p id="audio-status" class="small" role="status">${e.audioObjetivo?'Escucha la palabra antes de responder.':''}</p>
  ${e.estimulo?`<div class="stimulus">${esc(e.estimulo)}</div>`:''}<div id="answer-area">${answerMarkup(e)}</div>
  <p id="answer-error" class="small" role="alert"></p><div id="feedback" aria-live="polite"></div>
  <div class="row" id="exercise-actions">${btn('help','Necesito ayuda')}${btn('check','Comprobar','primary')}${btn('skip','Omitir actividad')}</div>
  <p class="small"><span aria-hidden="true">${pet(p)}</span> Cada intento te ayuda a aprender.</p></section>`, 'ejercicio');
}
function answerMarkup(e){
  if(e.modoRespuesta==='seleccion')return `<div class="choices">${e.opciones.map(o=>btn('option',esc(o.texto),'',`data-id="${esc(o.id)}" aria-pressed="false"`)).join('')}</div>`;
  if(e.modoRespuesta==='ordenar_silabas')return `<p class="small">Toca las sílabas en orden. Puedes quitar una ficha.</p><div class="tiles" id="placed" aria-label="Sílabas colocadas"></div><div class="row" id="available"></div>${btn('reset-tiles','Borrar orden')}`;
  return '<label>Escribe la palabra<input id="written" type="text" maxlength="40" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false"></label>';
}
function drawTiles(){
  if(actual?.e.modoRespuesta!=='ordenar_silabas'||!$('placed'))return;
  const a=actual,items=a.e.fichas;
  $('placed').innerHTML=a.fichas.map(i=>btn('remove-tile',esc(items[i]),'',`data-index="${i}" aria-label="Quitar ${esc(items[i])}"`)).join('');
  $('available').innerHTML=items.map((s,i)=>btn('tile',esc(s),'',`data-index="${i}" ${a.fichas.includes(i)?'disabled':''} aria-label="Añadir ${esc(s)}, ficha ${i+1}"`)).join('');
}
// Voz de salida: se pronuncian palabras completas; no se simulan fonemas aislados.
function speak(text,onEnd=()=>{},onFail=()=>{}){
  if(!('speechSynthesis' in window)||!('SpeechSynthesisUtterance' in window)){onFail();return;}
  stopAudio();const token=audioToken;
  try{
    const u=new SpeechSynthesisUtterance(text),voices=window.speechSynthesis.getVoices();
    const es=voices.filter(v=>v.lang.toLowerCase().startsWith('es'));
    // Preferir voces locales y de Bolivia cuando existen; solo texto pedagógico.
    const voice=es.find(v=>v.localService&&v.lang.toLowerCase()==='es-bo')||es.find(v=>v.localService)||es.find(v=>v.lang.toLowerCase()==='es-bo')||es[0];
    if(voice)u.voice=voice;u.lang=voice?.lang||'es-BO';u.rate=.85;
    const finish=callback=>{if(token!==audioToken)return;clearTimeout(audioTimer);audioToken++;callback();};
    u.onend=()=>finish(onEnd);u.onerror=()=>finish(onFail);
    audioTimer=setTimeout(()=>{finish(onFail);window.speechSynthesis.cancel();},20000);
    window.speechSynthesis.speak(u);
  }catch(e){onFail();}
}
function playAudio(instruction=false){
  const a=actual;if(!a)return;
  const status=$('audio-status');status.textContent='Reproduciendo…';
  speak(instruction?a.e.enunciado:a.e.audioObjetivo,()=>{
    if(actual!==a||!$('audio-status'))return;
    if(!instruction)a.audioReady=true;
    status.textContent=instruction?'Instrucción reproducida.':'Palabra reproducida. Puedes responder.';
  },()=>{
    if(actual!==a||!$('audio-status'))return;
    status.textContent='No se pudo reproducir el audio. Intenta de nuevo o elige Omitir actividad (fallo técnico).';
    a.audioFailed=true;
  });
}
function help(){
  const a=actual;a.ayuda=true;
  $('answer-error').textContent=a.e.audioObjetivo?'Escucha otra vez y piensa en la palabra.':'Observa las formas y compara las letras.';
  if(a.e.audioObjetivo)playAudio();else playAudio(true);
}
// Clasificación: primero los distractores del banco; luego patrones simples observables.
function isSubsequence(short,long){let i=0;for(const x of long)if(x===short[i])i++;return i===short.length;}
function sameBag(a,b){return a.length===b.length&&[...a].sort().join('|')===[...b].sort().join('|');}
function classify(e,value){
  const v=norm(value),correct=norm(e.respuestaCorrecta);
  if(v===correct)return {correcta:true,tipoError:null};
  const option=e.opciones.find(o=>norm(o.texto)===v);
  if(option)return {correcta:false,tipoError:option.tipoError||'OTRO'};
  let code='OTRO';
  if(e.modoRespuesta==='ordenar_silabas'){
    const x=v.split('-'),y=correct.split('-');
    if(x.length<y.length&&isSubsequence(x,y))code='SIL_OMI';
    else if(sameBag(x,y))code='SIL_INV';
    else if(x.length===y.length&&x.filter((s,i)=>s!==y[i]).length===1)code='SIL_SUB';
  }else if(e.modoRespuesta==='escritura'){
    const x=[...v],y=[...correct];
    if(x.length<y.length&&isSubsequence(x,y))code='LET_OMI';
    else if(sameBag(x,y))code='LET_INV';
    else if(x.length===y.length&&x.filter((s,i)=>s!==y[i]).length===1){
      const j=x.findIndex((s,i)=>s!==y[i]);const pair=[x[j],y[j]].sort().join('');code=pair==='bd'?'VIS_BD':pair==='pq'?'VIS_PQ':'LET_SUB';
    }
  }
  return {correcta:false,tipoError:code};
}
function readAnswer(){
  const a=actual,e=a.e;
  if(e.modoRespuesta==='seleccion')return e.opciones.find(o=>o.id===a.seleccion)?.texto||'';
  if(e.modoRespuesta==='ordenar_silabas')return a.fichas.map(i=>e.fichas[i]).join('-');
  return $('written').value;
}
function record(result,estado='RESPONDIDO'){
  const a=actual,p=profile(),e=a.e;
  if(estado==='RESPONDIDO')a.intento++;
  const r={id:uid(),sesionId:sesion.id,actividadId:a.id,ejercicioId:e.id,tipo:e.tipo,habilidad:e.habilidad,nivel:e.nivel,opcionId:e.modoRespuesta==='seleccion'?a.seleccion:null,intento:a.intento||1,correcta:result.correcta,tipoError:result.tipoError,estado,tiempoMs:Math.max(0,Math.round(performance.now()-a.started)),fecha:today(),fechaHora:new Date().toISOString(),usoAyuda:a.ayuda,puntosObtenidos:0,completada:false};
  p.respuestas.push(r);return r;
}
function completeActivity(){
  const a=actual,p=profile();if(a.complete)return;
  const first=p.respuestas.find(r=>r.actividadId===a.id&&r.estado==='RESPONDIDO');
  if(!first)return;
  first.completada=true;a.complete=true;
  const d=today();if(!p.gamificacion.diasPracticados.includes(d))p.gamificacion.diasPracticados.push(d);
}
function check(){
  const a=actual;if(!a||a.answered)return;
  const error=$('answer-error');error.textContent='';
  if(!a.audioReady){error.textContent='Primero escucha la palabra. Si el audio no funciona, puedes omitir la actividad.';return;}
  const value=readAnswer();if(!norm(value)){error.textContent='Elige o escribe una respuesta antes de comprobar.';return;}
  const result=classify(a.e,value),r=record(result);a.answered=true;a.done=result.correcta;
  if(result.correcta){r.puntosObtenidos=a.intento===1&&!a.ayuda?10:5;profile().gamificacion.puntos+=r.puntosObtenidos;completeActivity();}
  save();feedback(result,r.puntosObtenidos);
}
function feedback(result,points){
  const a=actual;stopAudio();
  $('answer-area').querySelectorAll('button,input').forEach(x=>x.disabled=true);
  $('exercise-actions').hidden=true;
  $('feedback').innerHTML=`<div class="feedback ${result.correcta?'':'retry'}"><h2>${result.correcta?'¡Muy bien!':'¡Buen intento!'}</h2><p>${esc(a.e.retroalimentacion||'Sigue practicando.')}</p>${result.correcta?`<p>⭐ +${points} puntos</p>`:'<p>Vamos a probar otra vez. No pierdes puntos.</p>'}<div class="row">${btn('feedback-audio','🔊 Escuchar explicación')}${result.correcta?'':btn('retry','Reintentar')}${btn('next','Continuar','primary')}</div></div>`;
  $('feedback').querySelector('[data-action="next"]').focus();
}
function retry(){
  if(!actual||actual.done||!actual.answered)return;
  actual.answered=false;actual.ayuda=true;actual.seleccion=null;actual.fichas=[];actual.started=performance.now();
  exercise();drawTiles();
}
function next(){if(!actual?.answered)return;completeActivity();save();sesion.index++;startItem();drawTiles();}
function skip(){
  if(!actual||actual.answered)return;
  record({correcta:null,tipoError:null},actual.audioFailed&&!actual.audioReady?'FALLO_TECNICO':'SIN_RESPUESTA');
  if(actual.intento>0)completeActivity();
  save();sesion.index++;startItem();drawTiles();
}
// Adaptación: últimas diez primeras respuestas válidas.
function validFirst(p) {
  const vistos = new Set();
  return p.respuestas.filter(r => {
    if (r.estado !== 'RESPONDIDO' || r.intento !== 1 ||
        typeof r.correcta !== 'boolean') return false;
    const id = r.actividadId || r.id;
    if (id && vistos.has(id)) return false;
    if (id) vistos.add(id);
    return true;
  });
}
function patterns(rows) {
  if (rows.length < 10) return [];
  const counts = new Map();
  for (const r of rows.slice(-10)) {
    if (r.correcta || !r.tipoError) continue;
    counts.set(r.tipoError, (counts.get(r.tipoError) || 0) + 1);
  }
  return [...counts].map(([codigo, casos]) => ({codigo, casos}))
    .filter(x => x.casos >= 3)
    .sort((a, b) => b.casos - a.casos || a.codigo.localeCompare(b.codigo));
}
function adapt(p, s) {
  const current = validFirst(p).filter(r => r.sesionId === s.id);
  updateLevels(p, s);
  p.recomendacion = recommendation(p);
  return current;
}
function finishSession(){
  const p=profile(),s=sesion,rows=adapt(p,s);save();
  const gained=p.gamificacion.puntos-s.initialPoints, evolved=petStage(p)>s.initialStage;
  const rec=p.recomendacion;actual=null;sesion=null;
  render(`<section class="card hero"><div class="pet" aria-hidden="true">${pet(p)}</div><h1>¡Misión terminada!</h1><p>${rows.length} de ${s.items.length} actividades respondidas.</p><p>⭐ Ganaste ${gained} puntos.</p>${stats(p)}<p>${evolved?'¡Tu mascota evolucionó! ':''}${stageName(p)}</p><p>Niveles sugeridos: ${Object.entries(TIPOS).map(([t,n])=>`${n}: ${p.niveles[t]}`).join(' · ')}.</p></section>${rec?`<section class="card"><h2>Tu próximo refuerzo</h2><p>${esc(childAdaptiveMessage(rec))}</p>${btn('reinforce','Empezar sesión personalizada (10)' ,'primary')}</section>`:''}<div class="stack">${btn('activities','Elegir otra actividad','primary')}${btn('home','Volver al inicio')}</div>`,'recompensa');
}
// PIN local: barrera de demostración, no autenticación real.
// Consentimiento explícito antes de habilitar perfiles o prácticas.
function privacyNotice(){return `<section class="privacy-note"><h2>Aviso de privacidad</h2><p>Prototipo universitario: utiliza únicamente apodos y perfiles ficticios. No introduzcas nombres reales, fotos, diagnósticos ni datos de contacto.</p><p>Se guardan en este navegador el apodo, avatar, mascota, preferencias y registros de práctica (resultados, errores, fechas y tiempo). Se usan para personalizar actividades y elaborar reportes. No hay cuenta en la nube ni sincronización. La lectura por voz del navegador puede usar servicios de voz externos; solo se envía contenido de ejercicios, no datos del perfil. El módulo experimental de voz solo permite pruebas con adultos voluntarios del equipo, con autorización explícita por sesión. El proveedor del navegador puede procesar el audio externamente. La práctica infantil se realiza sin micrófono; no se guardan grabaciones ni transcripciones en el almacenamiento local.</p><p>El adulto puede borrar un perfil o todos los datos locales. El PIN es una barrera de interfaz, no seguridad real ni cifrado de los registros. Evita usar dispositivos compartidos para datos reales.</p><p><strong>Apoyo educativo; no sustituye evaluación ni intervención profesional.</strong></p></section>`;}
function pinForm(){
  stopAudio();sesion=null;actual=null;adulto=false;
  const configured=Boolean(state.accesoAdulto), needsConsent=!consentGranted();
  render(`<section class="card"><h1>${needsConsent?'Bienvenida: primero el adulto responsable':'Área del adulto'}</h1>${needsConsent?privacyNotice():''}<p>${configured?'Introduce tu PIN de cuatro dígitos.':'Configura un PIN de cuatro dígitos para esta demostración.'}</p><p class="small">El PIN local no protege frente a quien acceda a las herramientas del navegador.</p><form id="pin-form"><label>PIN<input id="pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required autocomplete="off"></label>${needsConsent?'<label class="check"><input id="consent" type="checkbox" required> Soy adulto responsable, he leído el aviso y autorizo el uso de perfiles ficticios y el registro local de la práctica.</label>':''}<p id="pin-error" role="alert"></p><button class="primary" type="submit">${configured?'Ingresar':'Configurar e ingresar'}</button> ${needsConsent?'':btn('home','Volver')}</form></section>`,'pin');
}
function toHex(bytes){return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
async function hashPin(pin,salt){
  const encoder=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',encoder.encode(pin),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:encoder.encode(salt),iterations:120000,hash:'SHA-256'},key,256);
  return toHex(new Uint8Array(bits));
}
async function enterPin(form){
  if(screen!=='pin'||form!==$('pin-form'))return;
  const error=$('pin-error'),pin=$('pin').value,submit=form.querySelector('[type=submit]');
  const needsConsent=!consentGranted();
  if(!/^\d{4}$/.test(pin)){error.textContent='Introduce exactamente cuatro dígitos.';return;}
  if(needsConsent&&!$('consent')?.checked){error.textContent='Debes aceptar el aviso para continuar.';return;}
  if(!globalThis.crypto?.subtle){error.textContent='Usa localhost o una página HTTPS para configurar el PIN.';return;}
  submit.disabled=true;
  try{
    let credentials=state.accesoAdulto;
    if(!credentials){const salt=toHex(crypto.getRandomValues(new Uint8Array(16)));credentials={salt,hash:await hashPin(pin,salt)};}
    else if(await hashPin(pin,credentials.salt)!==credentials.hash){error.textContent='PIN incorrecto.';return;}
    // Evitar que una verificación antigua desbloquee otra pantalla.
    if(screen!=='pin'||form!==$('pin-form'))return;
    state.accesoAdulto=credentials;
    if(needsConsent)state.consentimiento={version:1,aceptado:true,fecha:new Date().toISOString()};
    save();adulto=true;if(vozTrasPin){vozTrasPin=false;menuVoz();}else adultPanel();
  }catch(e){error.textContent='No se pudo verificar el PIN.';}finally{submit.disabled=false;}
}
function percent(rows){return rows.length?`${Math.round(rows.filter(r=>r.correcta).length/rows.length*100)} %`:'Sin práctica';}

// Indicadores del panel: contar actividades únicas, no intentos repetidos.
function adultSummary(p){
  const rows=validFirst(p),valid=p.respuestas.filter(r=>r.estado==='RESPONDIDO'&&typeof r.correcta==='boolean');
  const completed=rows.filter(r=>r.completada);
  const days=new Set(p.gamificacion.diasPracticados);
  return {dias:days.size,racha:streak(p),tiempoMs:valid.reduce((sum,r)=>sum+Math.max(0,Number(r.tiempoMs)||0),0),realizados:rows.length,completados:completed.length};
}
function duration(ms){const seconds=Math.floor(ms/1000);return `${Math.floor(seconds/3600)} h ${Math.floor(seconds%3600/60)} min ${seconds%60} s`;}
function dayOffset(day,offset){const d=new Date(`${day}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);}
// Cuatro periodos consecutivos de siete días, incluido el día actual en Bolivia.
function weeklyEvolution(p){
  const rows=validFirst(p),end=today();
  return Array.from({length:4},(_,i)=>{
    const hasta=dayOffset(end,-7*(3-i)),desde=dayOffset(hasta,-6);
    const sample=rows.filter(r=>r.fecha>=desde&&r.fecha<=hasta);
    return {desde,hasta,n:sample.length,aciertos:sample.filter(r=>r.correcta).length,porcentaje:sample.length?100*sample.filter(r=>r.correcta).length/sample.length:null};
  });
}
function skillChart(skills){
  // Cada barra tiene etiqueta y valor textual; no depende solo del color.
  return `<div class="skill-chart">${skills.map(h=>`<div class="skill-row"><div class="row between"><span>${esc(skillName(h.habilidad))}</span><strong>${h.porcentaje===null?'Sin práctica':`${h.porcentaje.toFixed(1)} %`}</strong></div><svg viewBox="0 0 100 8" preserveAspectRatio="none" role="img" aria-label="${esc(skillName(h.habilidad))}: ${h.porcentaje===null?'sin práctica':h.porcentaje.toFixed(1)+' por ciento'}"><rect width="100" height="8" rx="2" fill="#dce2ef"/>${h.porcentaje===null?'':`<rect width="${h.porcentaje}" height="8" rx="2" fill="#4659b5"/>`}</svg><p class="small">${h.n}/10 primeras respuestas${h.n>0&&h.n<10?' · estimación provisional':''}</p></div>`).join('')}</div>`;
}
function weeklyChart(weeks){
  const x=i=>44+i*85,y=v=>132-v*1.02;
  const lines=weeks.map((w,i)=>i&&w.porcentaje!==null&&weeks[i-1].porcentaje!==null?`<line x1="${x(i-1)}" y1="${y(weeks[i-1].porcentaje)}" x2="${x(i)}" y2="${y(w.porcentaje)}" stroke="#267b59" stroke-width="2.5"/>`:'').join('');
  return `<svg class="weekly-svg" viewBox="0 0 350 165" role="img" aria-label="Evolución de aciertos al primer intento durante cuatro periodos de siete días">${[0,25,50,75,100].map(v=>`<line x1="36" y1="${y(v)}" x2="320" y2="${y(v)}" stroke="#cbd2dd"/><text x="31" y="${y(v)+3}" text-anchor="end" font-size="10" fill="#24364b">${v}%</text>`).join('')}${lines}${weeks.map((w,i)=>`${w.porcentaje===null?'':`<circle cx="${x(i)}" cy="${y(w.porcentaje)}" r="4" fill="#267b59"/><text x="${x(i)}" y="${y(w.porcentaje)-8}" font-size="10" text-anchor="middle" fill="#24364b">${Math.round(w.porcentaje)}%</text>`}<text x="${x(i)}" y="150" font-size="10" text-anchor="middle" fill="#24364b">S${i+1}</text>`).join('')}</svg><div class="table-wrap"><table><thead><tr><th>Periodo</th><th>Respuestas</th><th>Aciertos</th></tr></thead><tbody>${weeks.map((w,i)=>`<tr><td>S${i+1}: ${w.desde.slice(5)} a ${w.hasta.slice(5)}</td><td>${w.n}</td><td>${w.porcentaje===null?'Sin práctica':`${w.aciertos}/${w.n} (${Math.round(w.porcentaje)}%)`}</td></tr>`).join('')}</tbody></table></div>`;
}
const HOME_TIPS={
 VIS_BD:['Se eligió b en lugar de d o viceversa.','Dibuja b y d en tarjetas grandes. Pide señalar la letra igual a un modelo, sin prisa.'],
 VIS_PQ:['Se eligió p en lugar de q o viceversa.','Compara tarjetas de p y q y busca ejemplos en palabras conocidas.'],
 FON:['Se seleccionó una letra distinta de la esperada para el sonido inicial.','Di una palabra cotidiana como mesa y juega a identificar su primer sonido.'],
 SIL_INV:['Se cambió el orden de las sílabas.','Separa una palabra en fichas y ordénalas mientras la pronuncian.'],
 SIL_OMI:['Faltó una sílaba en la respuesta.','Den una palmada por cada sílaba de pa-lo-ma y cuenten juntos.'],
 SIL_SUB:['Se sustituyó una sílaba por otra.','Pronuncia la palabra despacio y comparen sus sílabas con fichas.'],
 LET_OMI:['Faltó una letra de la palabra esperada.','Completen juntos una letra ausente de palabras cortas.'],
 LET_INV:['Se cambió el orden de las letras.','Construyan palabras con letras móviles y léanlas de izquierda a derecha.'],
 LET_SUB:['Una letra fue sustituida por otra.','Comparen dos palabras cortas y señalen la letra que cambia.'],
 ORT:['Se eligió una escritura distinta de la forma convencional.','Lean una palabra conocida, cópienla y comparen con el modelo.'],
 OTRO:['La respuesta no coincidió con los patrones definidos.','Repasen la actividad con calma y observen qué apoyo resulta útil.']
};
function patternMarkup(rec){
  if(!rec.errores.length)return `<p>${rec.nPatrones<10?'Aún faltan respuestas para analizar patrones (se requieren 10).':'No se detectó un mismo tipo de error tres o más veces en las últimas diez primeras respuestas válidas.'}</p>`;
  return rec.errores.map(x=>{const [description,tip]=HOME_TIPS[x.codigo]||HOME_TIPS.OTRO;return `<article class="pattern-card"><h3>${esc(taxonomia[x.codigo]?.nombre||x.codigo)} · ${x.casos}/10</h3><p>${esc(description)}</p><p><strong>Para casa:</strong> ${esc(tip)}</p></article>`;}).join('');
}
function adultPanel(){
  if(!adulto||!consentGranted())return pinForm();const p=profile();
  render(`<section class="card no-print"><h1>Panel del adulto</h1><p>Apoyo educativo; no sustituye evaluación ni intervención profesional.</p><label>Perfil de práctica<select id="adult-profile"><option value="">Seleccionar perfil</option>${state.perfiles.map(x=>`<option value="${esc(x.id)}" ${p?.id===x.id?'selected':''}>${esc(x.apodo)}${x.esDemo?' (simulado)':''}</option>`).join('')}</select></label><div class="row">${btn('demo','Cargar datos de demostración','primary')}${btn('new-adult-profile','Crear perfil ficticio')}${btn('voz-menu','Lectura en voz alta · experimental')}</div><p class="small">Los datos de demostración son simulados y se mantienen separados de los demás perfiles.</p></section>${p?reportMarkup(p):'<section class="card no-print"><p>No hay un perfil seleccionado. Carga datos de demostración o crea un perfil para comenzar.</p></section>'}<section class="card stack no-print">${p?btn('print','Imprimir / guardar reporte como PDF','primary'):''}${p?btn('delete-profile','Borrar todos los datos de este perfil','danger'):''}${btn('delete-all','Borrar todos los datos de LECTOAI','danger')}${btn('home','Cerrar sesión y volver al inicio')}</section><details class="card no-print"><summary>Aviso de privacidad y consentimiento</summary>${privacyNotice()}<p class="small">Consentimiento local registrado: ${esc(state.consentimiento.fecha.slice(0,10))}</p></details>`,'adulto');
}
function reportMarkup(p){
  const rows=validFirst(p),rec=recommendation(p),summary=adultSummary(p);
  const levels=Object.entries(TIPOS).map(([t,n])=>`<p>${esc(n)}: nivel ${p.niveles[t]}</p>`).join('');
  return `<div id="adult-report"><section class="card"><p class="small">LECTOAI · Reporte de práctica · ${today()}</p><h2>${esc(p.apodo)}</h2>${p.esDemo?'<p class="notice"><strong>DATOS SIMULADOS — solo demostración</strong></p>':''}<div class="grid report-stats"><div class="stat">Días de práctica<strong>${summary.dias}</strong></div><div class="stat">Racha actual<strong>${summary.racha} días</strong></div><div class="stat">Tiempo total de respuesta<strong>${duration(summary.tiempoMs)}</strong></div><div class="stat">Ejercicios realizados<strong>${summary.realizados}</strong><small>${summary.completados} completados</small></div></div><p class="small">Tiempo estimado: suma de intentos respondidos, incluidos reintentos. Puede incluir pausas; no es tiempo de atención. Los ejercicios se cuentan una vez por actividad.</p><p>Aciertos al primer intento: <strong>${percent(rows)}</strong></p></section><section class="card"><h2>Perfil de habilidades</h2><p class="small">Hasta 10 primeras respuestas por habilidad, con mayor peso a las recientes.</p>${skillChart(skillProfile(p))}</section><section class="card"><h2>Evolución semanal</h2><p class="small">Últimos 28 días en cuatro periodos de siete días. Porcentaje simple de aciertos iniciales; los periodos sin práctica no se dibujan como cero.</p>${weeklyChart(weeklyEvolution(p))}</section><section class="card"><h2>Patrones observados</h2>${patternMarkup(rec)}<h3>Recomendación del tutor</h3><p>${esc(adultAdaptiveMessage(rec))}</p><h3>Niveles sugeridos</h3>${levels}<p><strong>Apoyo educativo; no sustituye evaluación ni intervención profesional.</strong></p></section></div>`;
}
// Datos ficticios reproducibles, con cuatro semanas y patrón b/d reciente.
function loadDemo(){
  if(!adulto||screen!=='adulto'||!consentGranted())return;
  const existing=state.perfiles.find(x=>x.esDemo===true);
  if(existing&&!confirm('¿Actualizar únicamente el perfil de demostración?'))return;
  const p=makeProfile('Estrella Demo');p.esDemo=true;p.avatarId=0;p.mascotaId='robot';
  const end=today();let seq=0;
  function add(e,correct,day,code){
    const id=`demo-act-${++seq}`,opt=e.opciones.find(o=>correct?o.tipoError===null:o.tipoError===code)||e.opciones.find(o=>o.tipoError);
    const r={id,actividadId:id,sesionId:`demo-${day}`,ejercicioId:e.id,tipo:e.tipo,habilidad:e.habilidad,nivel:e.nivel,opcionId:e.modoRespuesta==='seleccion'?opt?.id||null:null,intento:1,correcta:correct,tipoError:correct?null:opt?.tipoError||'OTRO',estado:'RESPONDIDO',tiempoMs:8000+(seq%5)*3000,fecha:day,fechaHora:`${day}T16:00:00Z`,usoAyuda:false,puntosObtenidos:correct?10:0,completada:true};
    p.respuestas.push(r);p.gamificacion.puntos+=r.puntosObtenidos;if(!p.gamificacion.diasPracticados.includes(day))p.gamificacion.diasPracticados.push(day);
  }
  const ids=[0,5,10,15,20,25,30,35,40,12];
  for(let w=0;w<3;w++)for(let i=0;i<10;i++){const e=banco[ids[i]],day=dayOffset(end,-(27-w*7-Math.floor(i/2)));add(e,i<4+w*2,day);}
  const visual=banco.filter(e=>e.etiquetasError.includes('VIS_BD')&&e.habilidad==='discriminacion_visual');
  for(let i=0;i<10;i++){const wrong=[1,4,7].includes(i),e=wrong?visual[i%visual.length]:banco[ids[i]],day=dayOffset(end,-(2-Math.floor(i/4)));add(e,!wrong,day,wrong?'VIS_BD':null);}
  p.niveles.letras_sonidos=3;p.recomendacion=recommendation(p);
  if(existing)state.perfiles=state.perfiles.filter(x=>x!==existing);
  state.perfiles.push(p);state.activo=p.id;save();adultPanel();
}
// Preferencias accesibles guardadas para el navegador.
function applyPreferences(){
  const p=state.preferencias||DEFAULT_PREF,r=document.documentElement;
  const themes={crema:'#f8f5eb',celeste:'#e6f0fa',verde:'#e5f2e5'};
  Object.entries({'--font':`${p.fuente}, sans-serif`,'--size':`${p.tamano}px`,'--letters':`${p.letras}em`,'--words':`${p.palabras}em`,'--line':p.linea,'--bg':themes[p.tema]||themes.crema}).forEach(([k,v])=>r.style.setProperty(k,v));
  r.classList.toggle('reduce-motion',p.movimiento);
}
function openPreferences(){
  if(!adulto||screen!=='adulto'||!consentGranted())return;
  const p=state.preferencias;
  $('font').value=p.fuente;$('size').value=p.tamano;$('spacing').value=p.letras;$('words').value=p.palabras;$('line').value=p.linea;$('theme').value=p.tema;$('motion').checked=p.movimiento;$('size-out').value=`${p.tamano} px`;
  $('preferences').showModal();
}
function updatePreferences(){
  if(!adulto||screen!=='adulto'||!consentGranted())return;
  state.preferencias={fuente:$('font').value,tamano:Number($('size').value),letras:Number($('spacing').value),palabras:Number($('words').value),linea:Number($('line').value),tema:$('theme').value,movimiento:$('motion').checked};
  $('size-out').value=`${state.preferencias.tamano} px`;applyPreferences();save();
}
// Motor adaptativo de la Parte 4.
function weightedScore(rows) {
  const ventana = rows.slice(-10);
  if (!ventana.length) return null;
  const total = ventana.length * (ventana.length + 1) / 2;
  const puntos = ventana.reduce((s, r, i) => s + (r.correcta ? i + 1 : 0), 0);
  return 100 * puntos / total;
}

function skillProfile(p) {
  const rows = validFirst(p);
  const habilidades = [...new Set(banco.map(e => e.habilidad))];
  return habilidades.map(habilidad => {
    const items = banco.filter(e => e.habilidad === habilidad);
    const recientes = rows.filter(r => r.habilidad === habilidad).slice(-10);
    return { habilidad, tipo: items[0].tipo, n: recientes.length,
      porcentaje: weightedScore(recientes) };
  });
}

function updateLevels(p, s) {
  p.adaptacionNivel ??= {};
  const current = validFirst(p).filter(r => r.sesionId === s.id);
  for (const tipo of Object.keys(TIPOS)) {
    const nivel = p.niveles[tipo];
    if (!current.some(r => r.tipo === tipo && r.nivel === nivel)) continue;
    const meta = p.adaptacionNivel[tipo] ?? {desde: 0};
    const rows = validFirst({respuestas: p.respuestas.slice(meta.desde)})
      .filter(r => r.tipo === tipo && r.nivel === nivel).slice(-10);
    if (rows.length < 10) continue;
    const aciertos = rows.filter(r => r.correcta).length;
    const nuevo = aciertos >= 8 ? Math.min(3, nivel + 1)
      : aciertos < 5 ? Math.max(1, nivel - 1) : nivel;
    p.niveles[tipo] = nuevo;
    p.adaptacionNivel[tipo] = {
      desde: nuevo !== nivel ? p.respuestas.length : meta.desde,
      aciertos, nivelEvaluado: nivel,
      decision: nuevo > nivel ? 'SUBIR' : nuevo < nivel ? 'BAJAR'
        : aciertos < 5 ? 'REPETIR' : 'MANTENER'
    };
  }
}

function skillName(h) {
  const nombres = {
    vocal_inicial: 'Vocal inicial', consonante_inicial: 'Consonante inicial',
    discriminacion_visual: 'Diferenciación visual de letras',
    orden_y_segmentacion_silabica: 'Orden y segmentación silábica',
    completar_letra: 'Completar letras', completar_silaba: 'Completar sílabas',
    escritura_palabra: 'Escritura de palabras'
  };
  return nombres[h] || h.replaceAll('_', ' ');
}

function recommendation(p) {
  const skills = skillProfile(p);
  const known = skills.filter(h => h.n > 0)
    .sort((a, b) => a.porcentaje - b.porcentaje ||
      b.n - a.n || a.habilidad.localeCompare(b.habilidad));
  const errores = patterns(validFirst(p));
  const debil = known[0] || null;
  // Si hay empate, la última habilidad es distinta de la primera.
  const fuerte = known.length >= 2 ? known[known.length - 1] : null;
  const tipo = debil?.tipo || Object.keys(TIPOS)[0];
  return {codigo: 'MIXTO', tipo, nivel: p.niveles[tipo], debil, fuerte,
    errores, nPatrones: Math.min(10, validFirst(p).length), exploratoria: known.length < 2};
}

function chooseAdaptiveItem(pool, p, chosen, rec) {
  const usados = new Map();
  const ultima = new Map();
  chosen.forEach(e => usados.set(e.id, (usados.get(e.id) || 0) + 1));
  validFirst(p).forEach((r, i) => ultima.set(r.ejercicioId, i));
  const priority = e => {
    const index = rec.errores.findIndex(x => e.etiquetasError.includes(x.codigo));
    return index < 0 ? rec.errores.length : index;
  };
  return [...pool].sort((a, b) =>
    (usados.get(a.id) || 0) - (usados.get(b.id) || 0) ||
    Number(b.nivel === p.niveles[b.tipo]) - Number(a.nivel === p.niveles[a.tipo]) ||
    priority(a) - priority(b) ||
    (ultima.get(a.id) ?? -1) - (ultima.get(b.id) ?? -1) || a.id.localeCompare(b.id)
  )[0];
}

function mixedSession(p, rec = recommendation(p)) {
  const chosen = [];
  if (rec.exploratoria) {
    // Sin dos habilidades observadas: práctica equilibrada por tipos, no 60/30/10.
    const tipos = Object.keys(TIPOS);
    for (let i = 0; i < 10; i++) {
      const pool = banco.filter(e => e.tipo === tipos[i % tipos.length]);
      chosen.push(chooseAdaptiveItem(pool, p, chosen, rec));
    }
    return chosen;
  }
  const weak = banco.filter(e => e.habilidad === rec.debil.habilidad);
  const strong = banco.filter(e => e.habilidad === rec.fuerte.habilidad);
  const review = banco.filter(e => e.habilidad !== rec.debil.habilidad &&
    e.habilidad !== rec.fuerte.habilidad);
  // Con el banco actual hay siete habilidades; el grupo de repaso no está vacío.
  const sequence = [weak, weak, review, weak, review, weak, strong, weak, review, weak];
  for (const pool of sequence) {
    chosen.push(chooseAdaptiveItem(pool, p, chosen, rec));
  }
  return chosen;
}

function childAdaptiveMessage(rec) {
  if (rec.exploratoria) return '¡Probemos actividades diferentes juntos!';
  return `¡Sigamos practicando! Hoy reforzaremos ${skillName(rec.debil.habilidad).toLowerCase()}.`;
}

function adultAdaptiveMessage(rec) {
  const frases = rec.errores.map(x => {
    const nombre = x.codigo === 'VIS_BD' ? 'confusiones entre b y d'
      : x.codigo === 'VIS_PQ' ? 'confusiones entre p y q'
      : (taxonomia[x.codigo]?.nombre || x.codigo).toLowerCase();
    return `Se observaron ${x.casos} respuestas con ${nombre} en las últimas 10 respuestas válidas.`;
  });
  if (!frases.length) frases.push(rec.nPatrones < 10 ? `Aún faltan ${10 - rec.nPatrones} respuestas válidas para evaluar patrones.` : 'No se observa un patrón recurrente de tres errores del mismo tipo.');
  if (rec.exploratoria) frases.push('Historial insuficiente para distinguir fortalezas y necesidades de refuerzo. Se recomienda práctica variada.');
  else frases.push(`Refuerzo: ${skillName(rec.debil.habilidad)} (60 %); repaso de otras habilidades (30 %); ${skillName(rec.fuerte.habilidad)} (10 %). Los porcentajes se basan en la práctica y son provisionales con menos de 10 respuestas por habilidad.`);
  return frases.join(' ');
}

// Parte 6: lectura oral experimental. No guarda audio ni transcripciones en localStorage.
const VOZ_PALABRAS = ['mano','papa','mesa','luna','sapo','paloma','pelota','camisa','tomate','zapato','choclo','plaza','chompa','brazo','estrella','quinua','llama','niño','camión','sol'];
const VOZ_SILABAS = ['ma','pa','la','sa','me','no','bra','pla','cho','qui'];
const VOZ_LABEL = {correcto:'Correcto',parcial:'Parcial',incorrecto:'Incorrecto'};
let vozSesion = null, vozActiva = null, vozTimer = null, vozTrasPin = false;
function normalizarVoz(texto) {
  // Quitar únicamente diacríticos de vocales; preservar ñ.
  return String(texto ?? '').normalize('NFC').toLocaleLowerCase('es')
    .replace(/[áéíóúü]/g,c=>({á:'a',é:'e',í:'i',ó:'o',ú:'u',ü:'u'}[c]))
    .trim().replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu,'').replace(/\s+/g,' ');
}
function distanciaVoz(a,b) {
  a=[...a]; b=[...b]; let prev=Array.from({length:b.length+1},(_,j)=>j);
  for(let i=1;i<=a.length;i++){
    const row=[i];
    for(let j=1;j<=b.length;j++) row[j]=Math.min(row[j-1]+1,prev[j]+1,prev[j-1]+Number(a[i-1]!==b[j-1]));
    prev=row;
  }
  return prev[b.length];
}
function clasificarVoz(esperado,reconocido) {
  const a=normalizarVoz(esperado),b=normalizarVoz(reconocido);
  if(!a||!b)return {categoria:null,similitud:null};
  const similitud=1-distanciaVoz(a,b)/Math.max([...a].length,[...b].length);
  return {categoria:a===b?'correcto':similitud>=.6?'parcial':'incorrecto',similitud:Math.round(similitud*1000)/10};
}
function resumenConcordancia(rows) {
  const pares=rows.filter(r=>VOZ_LABEL[r.app]&&VOZ_LABEL[r.humano]);
  const acuerdos=pares.filter(r=>r.app===r.humano).length;
  return {pares:pares.length,acuerdos,porcentaje:pares.length?100*acuerdos/pares.length:null};
}
function cancelarVoz() {
  clearTimeout(vozTimer); vozTimer=null;
  const anterior=vozActiva;vozActiva=null;
  if(anterior){try{anterior.abort();}catch(e){/* ya había terminado */}}
}
function vozConstructor(){return window.SpeechRecognition||window.webkitSpeechRecognition;}
function permisoVoz(){return adulto&&consentGranted()&&screen==='voz'&&Boolean(vozSesion);}
function menuVoz(){
  if(!adulto||!consentGranted())return pinForm();
  cancelarVoz();vozSesion=null;stopAudio();
  render(`<section class="card"><h1>Lectura en voz alta</h1><p>Practiquemos sílabas y palabras, sin prisa.</p><p class="small">Un adulto acompaña la actividad. En esta versión solo los adultos del equipo pueden usar el reconocimiento automático; la práctica infantil es manual, sin micrófono.</p><div class="stack">${btn('voz-silabas','Practicar sílabas','primary')}${btn('voz-palabras','Practicar palabras','primary')}${btn('voz-prueba','Prueba de concepto: 20 palabras')}${btn('voz-salir','Volver al panel')}</div></section><section class="card privacy-note"><h2>Privacidad del audio</h2><p>El navegador puede enviar el audio a su proveedor de reconocimiento y requerir internet. LECTOAI no graba audio ni conserva la transcripción. La prueba vive solo en memoria y se pierde al salir o recargar.</p><p>Apoyo educativo; no sustituye evaluación ni intervención profesional.</p></section>`,'voz-menu');
}
function comenzarVoz(modo){
  if(!adulto||!consentGranted()||screen!=='voz-menu')return;
  const items=modo==='silabas'?VOZ_SILABAS:modo==='palabras'?VOZ_PALABRAS.slice(0,10):VOZ_PALABRAS;
  vozSesion={modo,index:0,autoriza:false,lang:'es-BO',rows:items.map(palabra=>({palabra,app:null,humano:null,texto:null,similitud:null,tecnico:null}))};
  pantallaVoz();
}
function pantallaVoz(){
  if(!adulto||!vozSesion)return;
  cancelarVoz();const s=vozSesion,r=s.rows[s.index];
  if(!r)return finalVoz();
  render(`<section class="card"><p class="small">Actividad ${s.index+1} de ${s.rows.length}</p><progress class="progress" max="${s.rows.length}" value="${s.index}"></progress><h1>Lee en voz alta</h1><div class="stimulus voz-estimulo">${esc(r.palabra)}</div><p>¡Tómate tu tiempo! Cada intento cuenta.</p></section><section class="card"><h2>Adulto acompañante</h2><p class="small">Escucha la lectura y marca el resultado. En la prueba de concepto, evalúa sin ver primero la clasificación automática.</p><div class="stack">${btn('voz-humano','Lo leyó bien','', 'data-id="correcto"')}${btn('voz-humano','Con ayuda','', 'data-id="parcial"')}${btn('voz-humano','No pudo','', 'data-id="incorrecto"')}</div><p id="voz-humano" role="status"></p></section><section class="card"><h2>Micrófono experimental (solo adultos)</h2>${vozConstructor()?`<label class="check"><input id="voz-consent" type="checkbox" ${s.autoriza?'checked':''}> Soy adulto, usaré mi propia voz y acepto que el navegador pueda enviar el audio a su proveedor.</label><label>Idioma<select id="voz-lang"><option value="es-BO" ${s.lang==='es-BO'?'selected':''}>Español Bolivia (es-BO)</option><option value="es-419" ${s.lang==='es-419'?'selected':''}>Español latinoamericano (es-419)</option></select></label><div class="row">${btn('voz-grabar','🎙 Iniciar micrófono','primary')}${btn('voz-cancelar','Cancelar micrófono')}</div>`:'<p class="notice">Este navegador no admite SpeechRecognition. Utiliza la evaluación manual de arriba.</p>'}<p id="voz-status" role="status"></p><div id="voz-feedback" aria-live="polite"></div></section><div class="row">${btn('voz-next','Siguiente','primary')}${btn('voz-menu','Terminar / volver')}</div>`,'voz');
  actualizarVoz();
}
function actualizarVoz(){
  if(!permisoVoz())return;const s=vozSesion,r=s.rows[s.index];
  $('voz-humano').textContent=r.humano?`Evaluación del adulto: ${VOZ_LABEL[r.humano]}.`:'Aún no se ha registrado una evaluación humana.';
  document.querySelectorAll('[data-action="voz-humano"]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.id===r.humano));b.disabled=s.modo==='prueba'&&Boolean(r.humano);});
  $('voz-feedback').textContent=r.app?(s.modo==='prueba'&&!r.humano?'Resultado automático oculto hasta registrar la evaluación humana.':`Texto reconocido: ${r.texto}. Coincidencia: ${VOZ_LABEL[r.app]} (${r.similitud} %).`):r.tecnico?'Sin resultado automático válido. Puedes usar la evaluación manual.':'';
  $('voz-status').textContent=r.tecnico||'';
  const b=document.querySelector('[data-action="voz-grabar"]');if(b)b.disabled=Boolean(vozActiva)||!s.autoriza||(s.modo==='prueba'&&Boolean(r.app));
  const next=document.querySelector('[data-action="voz-next"]');if(next)next.disabled=Boolean(vozActiva)||!r.humano;
}
function grabarVoz(lang=vozSesion?.lang||'es-BO',fallback=true){
  if(!permisoVoz()||!vozSesion.autoriza||vozActiva)return;
  const C=vozConstructor();if(!C)return;
  const s=vozSesion,r=s.rows[s.index];if(s.modo==='prueba'&&r.app)return;
  stopAudio();r.tecnico=null;r.app=null;r.texto=null;r.similitud=null;
  let rec;try{rec=new C();}catch(e){r.tecnico='No se pudo abrir el reconocimiento.';actualizarVoz();return;}
  vozActiva=rec;rec.lang=lang;rec.continuous=false;rec.interimResults=false;rec.maxAlternatives=1;
  const vigente=()=>permisoVoz()&&vozSesion===s&&vozActiva===rec&&s.rows[s.index]===r;
  const cerrar=()=>{clearTimeout(vozTimer);vozTimer=null;vozActiva=null;try{rec.abort();}catch(e){};};
  rec.onresult=ev=>{
    if(!vigente())return;const texto=String(ev.results?.[ev.resultIndex||0]?.[0]?.transcript||'').slice(0,160);
    const result=clasificarVoz(r.palabra,texto);
    r.app=result.categoria;r.similitud=result.similitud;r.texto=result.categoria?texto:null;
    r.tecnico=result.categoria?null:'No se obtuvo texto reconocido.';cerrar();actualizarVoz();
  };
  rec.onerror=ev=>{
    if(!vigente())return;cerrar();
    if(['language-not-supported','language-unavailable'].includes(ev.error)&&lang==='es-BO'&&fallback){s.lang='es-419';$('voz-lang').value=s.lang;r.tecnico='Idioma no disponible. Reintenta con español latinoamericano.';actualizarVoz();grabarVoz('es-419',false);return;}
    const mensajes={'not-allowed':'Permiso de micrófono denegado.','service-not-allowed':'Servicio de voz no disponible.','no-speech':'No se detectó voz.','audio-capture':'No se pudo usar el micrófono.','network':'Error de red del servicio de voz.','language-not-supported':'Idioma no admitido.','language-unavailable':'Idioma no disponible.'};
    r.tecnico=mensajes[ev.error]||'El reconocimiento no pudo completarse.';actualizarVoz();
  };
  rec.onend=()=>{if(vigente()){cerrar();r.tecnico='La escucha terminó sin resultado.';actualizarVoz();}};
  try{rec.start();actualizarVoz();$('voz-status').textContent=`Escuchando (${lang})…`;vozTimer=setTimeout(()=>{if(vigente()){cerrar();r.tecnico='Tiempo de escucha agotado. Puedes repetir o usar la evaluación manual.';actualizarVoz();}},12000);}
  catch(e){cerrar();r.tecnico='No se pudo iniciar el micrófono. Usa la evaluación manual.';actualizarVoz();}
}
function tablaVoz(rows){
  const m=resumenConcordancia(rows);
  return `<div class="table-wrap"><table><thead><tr><th>Palabra</th><th>Reconocido por la app</th><th>Evaluación humana</th><th>Concordancia</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.palabra)}</td><td>${r.app?`${esc(r.texto)} — ${VOZ_LABEL[r.app]}`:'Sin resultado'}</td><td>${VOZ_LABEL[r.humano]||'Pendiente'}</td><td>${r.app&&r.humano?(r.app===r.humano?'Sí':'No'):'No evaluable'}</td></tr>`).join('')}</tbody></table></div><p>Concordancia: ${m.porcentaje===null?'No calculable':`${m.acuerdos}/${m.pares} × 100 = ${m.porcentaje.toFixed(1)} %`}.</p><p>Cobertura de comparación: ${m.pares}/${rows.length} pares válidos. Los fallos técnicos se excluyen del denominador.</p>`;
}
function finalVoz(){
  if(!adulto||!vozSesion)return;cancelarVoz();const s=vozSesion;
  render(`<section class="card"><h1>¡Práctica completada!</h1><p>Gracias por practicar con calma.</p><h2>${s.modo==='prueba'?'Resultados de prueba de concepto':'Resumen de la práctica oral'}</h2>${tablaVoz(s.rows)}<p class="small">Resultados temporales, separados del perfil adaptativo. No son una medición clínica.</p><div class="row">${btn('voz-imprimir','Imprimir / guardar PDF')}${btn('voz-menu','Nueva práctica','primary')}${btn('voz-salir','Volver al panel')}</div></section>`,'voz-resultado');
}
function eventoVoz(action,id){
  if(!adulto||!consentGranted())return;
  if(action==='voz-menu'){menuVoz();return;}
  if(action==='voz-salir'){cancelarVoz();vozSesion=null;adultPanel();return;}
  if(action==='voz-silabas'||action==='voz-palabras'||action==='voz-prueba'){comenzarVoz(action.slice(4));return;}
  if(action==='voz-imprimir'&&screen==='voz-resultado'){window.print();return;}
  if(!permisoVoz())return;const s=vozSesion,r=s.rows[s.index];
  if(action==='voz-humano'&&VOZ_LABEL[id]&&!(s.modo==='prueba'&&r.humano)){r.humano=id;actualizarVoz();}
  if(action==='voz-grabar')grabarVoz();
  if(action==='voz-cancelar'){cancelarVoz();r.tecnico='Escucha cancelada.';actualizarVoz();}
  if(action==='voz-next'&&r.humano&&!vozActiva){s.index++;pantallaVoz();}
}

// Delegación de eventos: evita listeners duplicados al cambiar de pantalla.
$('view').addEventListener('submit',ev=>{
  ev.preventDefault();
  if(ev.target.id==='profile-form'&&screen==='perfil'&&!adulto&&consentGranted()){
    const name=$('nickname').value.trim();if(!name){$('profile-error').textContent='Escribe un apodo ficticio.';return;}
    const p=makeProfile(name);state.perfiles.push(p);state.activo=p.id;save();activities();
  }else if(ev.target.id==='pin-form'&&screen==='pin')enterPin(ev.target);
});
$('view').addEventListener('change',ev=>{if(permisoVoz()&&ev.target.id==='voz-consent'){vozSesion.autoriza=ev.target.checked;if(!vozSesion.autoriza){cancelarVoz();vozSesion.rows[vozSesion.index].tecnico='Autorización retirada.';}actualizarVoz();}if(permisoVoz()&&ev.target.id==='voz-lang'){cancelarVoz();vozSesion.lang=ev.target.value;actualizarVoz();}if(ev.target.id==='adult-profile'&&adulto){state.activo=ev.target.value||null;save();adultPanel();}});
$('view').addEventListener('click',ev=>{
  const b=ev.target.closest('button[data-action]');if(!b||b.disabled)return;
  const {action,id,index,type}=b.dataset;
  if(action==='voz-entrada'){if(!adulto&&consentGranted()&&screen==='actividades'){pinForm();vozTrasPin=true;}return;}
  if(action.startsWith('voz-')){eventoVoz(action,id);return;}
  const adultActions=['demo','new-adult-profile','print','delete-profile','delete-all'];
  if(adultActions.includes(action)&&(!adulto||screen!=='adulto'||!consentGranted()))return;
  if(!consentGranted()&&action!=='home')return;
  if(adulto&&!adultActions.includes(action)&&action!=='home')return;
  switch(action){
    case 'home':goHome();break;
    case 'new-profile':profileForm();break;
    case 'profile':state.activo=id;save();activities();break;
    case 'avatar':avatarElegido=Number(index);selectChoice(b,'avatars');break;
    case 'pet':mascotaElegida=id;selectChoice(b,'pets');break;
    case 'activities':stopAudio();sesion=null;actual=null;activities();break;
    case 'start':startSession(type,Number($(`level-${type}`).value));drawTiles();break;
    case 'reinforce':{const rec=profile().recomendacion;if(rec){startSession(rec.tipo,rec.nivel,rec.codigo);drawTiles();}break;}
    case 'option':if(!actual.answered){actual.seleccion=id;document.querySelectorAll('[data-action="option"]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));}break;
    case 'tile':if(!actual.answered&&!actual.fichas.includes(Number(index))){actual.fichas.push(Number(index));drawTiles();}break;
    case 'remove-tile':if(!actual.answered){actual.fichas=actual.fichas.filter(i=>i!==Number(index));drawTiles();}break;
    case 'reset-tiles':if(!actual.answered){actual.fichas=[];drawTiles();}break;
    case 'audio':if(!actual.answered)playAudio();break;
    case 'instruction':if(!actual.answered)playAudio(true);break;
    case 'help':help();break;
    case 'check':check();break;
    case 'feedback-audio':speak(actual.e.retroalimentacion);break;
    case 'retry':retry();break;
    case 'next':next();break;
    case 'skip':skip();break;
    case 'adult':vozTrasPin=false;pinForm();break;
    case 'demo':loadDemo();break;
    case 'new-adult-profile':adulto=false;profileForm();break;
    case 'print':if(adulto&&profile())window.print();break;
    case 'delete-profile':if(adulto&&profile()&&confirm('¿Eliminar este perfil y todos sus registros?')){state.perfiles=state.perfiles.filter(x=>x.id!==state.activo);state.activo=null;sesion=null;actual=null;save();adultPanel();}break;
    case 'delete-all':if(adulto&&confirm('¿Eliminar todos los datos locales de LECTOAI?')){state=initialState();try{localStorage.removeItem(KEY);storageOK=true;}catch(e){storageOK=false;}applyPreferences();showStorageWarning();goHome();}break;
  }
});
$('home').addEventListener('click',()=>{if(ready)goHome();});
$('settings').addEventListener('click',openPreferences);
$('pref-form').addEventListener('input',updatePreferences);
// Carga relativa: funciona en el subdirectorio de GitHub Pages.
async function boot(){
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    showStorageWarning();
    state.preferencias={...DEFAULT_PREF,...state.preferencias};
    applyPreferences();
    const response=await fetch('./data/ejercicios.json',{signal:controller.signal,cache:'no-cache'});
    if(!response.ok)throw Error(`HTTP ${response.status} al cargar data/ejercicios.json`);
    const data=await response.json();
    if(!Array.isArray(data.ejercicios)||!data.ejercicios.length)throw Error('Banco vacío o formato incorrecto');
    banco=data.ejercicios;taxonomia=data.taxonomia||{};ready=true;home();
  }catch(e){
    ready=false;
    console.error('LECTOAI: error de inicio',e);
    render(`<section class="card"><h1>No se pudo iniciar LECTOAI</h1><p>Verifica que la carpeta data esté junto a index.html y usa Live Server.</p><p class="small" role="alert">Detalle: ${esc(e.name==='AbortError'?'La carga excedió 12 segundos.':e.message)}</p><button id="reload" class="primary">Reintentar carga</button></section>`,'error');
    $('reload').addEventListener('click',()=>location.reload());
  }finally{clearTimeout(timeout);}
}
boot();

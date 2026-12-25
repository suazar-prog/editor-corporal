/* Interfaz, historial, zonas, pincel, seguimiento y exportación */
'use strict';
(function(){
const $=id=>document.getElementById(id);
const video=$('vid'),cv=$('cv'),ov=$('ov'),stage=$('stage'),octx=ov.getContext('2d');
let full=false,W=0,H=0,ready=false,exporting=false,comparing=false,sliding=false;
let tab='shape',tool='none',selId=-1,nextId=1,drag=null,newPrev=null;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const clone=o=>JSON.parse(JSON.stringify(o));

/* ---------- Estado (todo lo que se puede deshacer) ---------- */
const AUTO0={waist:0,chest:0,shL:0,shR:0,arL:0,arR:0,waistY:0};
const VER=16;
const fresh=()=>({items:[],auto:{...AUTO0},link:true,soft:50,tol:50,light:0,gloss:55,skinOnly:true,recog:3,body:[],bg:[],strokes:[],tiles:{}});
let S=fresh();
const brush={mode:'s',size:16,power:26};
let past=[],future=[],lastJ=JSON.stringify(S);
function commit(){
  const j=JSON.stringify(S);if(j===lastJ)return;
  past.push(lastJ);if(past.length>80)past.shift();future=[];lastJ=j;histUI();polish();
}
function jump(from,to){
  if(!from.length||exporting)return;
  to.push(lastJ);lastJ=from.pop();S=JSON.parse(lastJ);
  if(!S.items.some(i=>i.id===selId))selId=-1;
  rebuildPaint();resolve();refresh();histUI();
}
const undo=()=>jump(past,future),redo=()=>jump(future,past);
function histUI(){$('undo').disabled=!past.length||exporting;$('redo').disabled=!future.length||exporting;}
$('undo').onclick=()=>{undo();if(ready)say(past.length?'Deshecho.':'Deshecho: vídeo original.');};$('redo').onclick=()=>{redo();say('Rehecho.');};
addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey))return;const k=e.key.toLowerCase();
  if(k==='z'){e.preventDefault();e.shiftKey?redo():undo();}else if(k==='y'){e.preventDefault();redo();}
});
/* ---------- Avisos ---------- */
let sayT=0;
function say(t,warn,hold){
  if(!ready){$('heroMsg').textContent=t;if(!document.body.classList.contains('start')){$('status').textContent=t;}else return;}
  clearTimeout(sayT);const b=$('toast');if(!t){b.classList.add('off');return;}
  $('status').textContent=t;b.classList.toggle('warn',!!warn);b.classList.remove('off');
  if(!hold)sayT=setTimeout(()=>b.classList.add('off'),warn?7000:4000);
}

/* ---------- Tiempo ---------- */
let mediaT=0;const rvfc='requestVideoFrameCallback' in HTMLVideoElement.prototype;
let lastR=0,idle=0,tickC=0;
if(rvfc){const f=(n,m)=>{mediaT=m.mediaTime;video.requestVideoFrameCallback(f);if(ready&&!video.paused){render();lastR=performance.now();}};video.requestVideoFrameCallback(f);}
// en algunos vídeos la hora del fotograma no empieza en cero: si no cuadra con la del reproductor, manda la del reproductor
const curT=()=>(video.paused||!rvfc||Math.abs(mediaT-video.currentTime)>.35)?video.currentTime:mediaT;

/* ---------- Posición de cada edición ---------- */
const geo=g=>({cx:g.cx,cy:g.cy,rx:g.rx,ry:g.ry,ang:g.ang});
const sel=()=>S.items.find(i=>i.id===selId)||null;
const PART={T:'al torso',AL:'al brazo izq.',AR:'al brazo der.',FL:'al antebrazo izq.',FR:'al antebrazo der.',GL:'a la pierna izq.',GR:'a la pierna der.'};
const JC=new WeakMap();
function job(it){let j=JC.get(it.kf);if(!j||j.part!==it.part||j.id!==it.id){const t=it.tpl==null?'':Engine.TPL[it.tpl].id;j=Body.job({id:it.id,part:it.part||'free',m:t==='biceps'?1:t==='triceps'?-1:0,kf:it.kf});j.part=it.part||'free';JC.set(it.kf,j);}return j;}
/* tramo de una zona: entera entre su principio y su final, y un quinto de segundo de entrada y salida para que no dé un salto */
const span=(it,t)=>it.a==null?1:1-clamp(Math.max(it.a-t,t-it.b)/.2,0,1);
/* lleva el vídeo dentro del tramo de la zona: fuera de él, mover sus controles no se vería */
function into(it){if(!it||it.a==null)return;const t=curT();if(t<it.a-.01||t>it.b+.01){video.pause();video.currentTime=clamp(t,it.a,Math.min(it.b,Math.max(0,video.duration-.04)));}}
/* geometría en el instante t, con su visibilidad */
function geom(it,t){
  if(it.pin)return {...geo(it.kf[0]),o:span(it,t),turn:0};
  const g=Body.where(job(it),t),F=it.part&&it.part!=='free'?Body.frame(t):null;
  if(F&&it.see!=='a')g.o*=it.see==='f'?F.front:F.back;return g;
}
/* recolocar: corrige aquí; entre dos correcciones se pasa suavemente de una a otra */
function put(it,g){
  if(it.pin){it.kf=[{t:it.kf[0].t,...geo(g)}];return;}
  const t=curT(),r={t,...geo(g)};if(it.auto||it.kf.length===1&&Math.abs(it.kf[0].t-t)<.35){it.auto=false;it.kf=[r];return;}
  const k=it.kf.filter(q=>Math.abs(q.t-t)>=.35);k.push(r);k.sort((a,b)=>a.t-b.t);it.kf=k;
}
/* medidas de partida de cada músculo sobre el cuerpo */
const PRE={abs:['T',0,.575,.29,.29],vline:['T',0,.60,.35,.30],chest:['T',0,.165,.38,.155],back:['T',0,.40,.42,.42],delt:['A',0,.05,.13,.34],biceps:['A',0,.56,.12,.36],triceps:['A',0,.54,.12,.38],quads:['G',0,.45,.17,.44]};
const tplPart=(id,nth)=>{const p=PRE[id][0];return p==='T'?'T':p+(nth%2?'R':'L');};
/* asigna cada edición a su parte del cuerpo en cuanto se conoce */
function resolve(){
  let ch=false;
  for(const it of S.items)if(!it.part&&!it.pin){
    const k=it.kf[0],F=Body.frame(k.t);
    if(F){
      const id=it.kind==='muscle'?Engine.TPL[it.tpl].id:null;
      if(it.auto){const nth=S.items.filter(q=>q.tpl===it.tpl&&q.id<it.id).length,[,u,v,r,q]=PRE[id];it.part=tplPart(id,nth);it.kf=[{t:k.t,...geo(Body.fwd(F,it.part,{u,v,r,q,a:0},id==='biceps'?1:id==='triceps'?-1:0))}];}
      else it.part=!id?Body.nearest({x:k.cx,y:k.cy},k.t):PRE[id][0]==='T'?'T':Body.nearest({x:k.cx,y:k.cy},k.t,[PRE[id][0]+'L',PRE[id][0]+'R']);
      ch=true;
    }else if(Body.covers(k.t)||bodyState==='none'){it.part='free';ch=true;}
  }
  if(ch&&!drag)lastJ=JSON.stringify(S);if(ch)refresh();polish();
}
const polish=()=>Body.polish([...S.items.filter(i=>i.part).map(job),...Object.keys(S.tiles).map(i=>tileJob(+i))]);

/* ---------- Reconocer el cuerpo ---------- */
let bodyState='load',skinRef=null,looking=false,lookT=-1,loadF=0;
async function startBody(url){
  bodyState='load';skinRef=null;lookT=-1;loadF=0;chip();Wait.loading(0);await trial();if(video.src!==url)return;
  try{
    await Body.analyse(url,W,H,video.duration||1,(k,f,x)=>{
      if(k==='frame')return Wait.frame(f,x);
      if(k==='load'){loadF=f;Wait.loading(f);}else if(k==='run'){bodyState='run';if(!skinRef)measureSkin();resolve();}
      else{bodyState=f>.12?'done':'none';resolve();const ok=f>.12;Wait.done(ok).then(()=>{if(video.src!==url)return;const b=$('cvbox');b.style.display='none';b.offsetHeight;b.style.display='';fitView();checkT=0;fine=0;if(why.trim())say(why,true,true);else if(compat()){}else say(ok?'Listo. Elige qué quieres mejorar.':'No veo un cuerpo claro en este vídeo. Las ediciones seguirán la textura de la zona.',!ok);polish();});}
      chip();if($('exp').open&&!exporting)expUI();
    });
  }catch(e){console.error(e);if(video.src!==url)return;Wait.close();if(!Body.done){bodyState='none';say('No he podido cargar el reconocimiento del cuerpo. Revisa la conexión y vuelve a abrir el vídeo.',true);resolve();}chip();}
}
function chip(){const c=$('chip'),t=bodyState==='load'?(loadF>0&&loadF<1?'Descargando detector '+Math.round(loadF*100)+' %':'Preparando detector'):bodyState==='run'?'Reconociendo tu cuerpo '+Math.round(Body.frac*100)+' %':Body.pending()?'Ajustando a tu piel':'';c.hidden=!t;c.textContent=t;}
/* tono de la piel medido en el torso o los brazos */
const skC=document.createElement('canvas'),skX=skC.getContext('2d',{willReadFrequently:true});
function measureSkin(){
  const t=curT(),F=Body.frame(t);if(!F||video.readyState<2)return;const q=240/Math.max(W,H);skC.width=Math.round(W*q);skC.height=Math.round(H*q);skX.drawImage(video,0,0,skC.width,skC.height);
  const d=skX.getImageData(0,0,skC.width,skC.height).data,P=[[],[],[]];
  const add=(x,y)=>{x=Math.round(x*q);y=Math.round(y*q);if(x<0||y<0||x>=skC.width||y>=skC.height)return;const i=(y*skC.width+x)*4,c=[d[i]/255,d[i+1]/255,d[i+2]/255];if(skinJs(...c))c.forEach((v,k)=>P[k].push(v));};
  for(let i=-3;i<=3;i++)for(let j=0;j<8;j++){const g=Body.fwd(F,'T',{u:i*.05,v:.12+j*.08,r:.1,q:.1,a:0},0);add(g.cx,g.cy);}
  for(const p of ['AL','AR'])for(let j=2;j<9;j++){const g=Body.fwd(F,p,{u:0,v:j/10,r:.1,q:.1,a:0},0);if(g.o>.5)add(g.cx,g.cy);}
  if(P[0].length>14)skinRef=P.map(a=>a.sort((x,y)=>x-y)[a.length>>1]);
}
/* mientras el recorrido no llega a este punto, reconoce el fotograma que se está viendo */
function lookNow(){
  const t=curT();if(looking||bodyState==='none'||Body.covers(t)||exporting||(video.paused&&Math.abs(t-lookT)<.02)||!Body.ready)return;
  looking=true;lookT=t;Body.look(video,W,H,t).then(()=>{if(!skinRef)measureSkin();resolve();}).catch(()=>{}).finally(()=>{looking=false;});
}

/* ---------- Piezas de interfaz ---------- */
const el=(tag,cls,...kids)=>{const e=document.createElement(tag);if(cls)e.className=cls;e.append(...kids);return e;};
const ico=n=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg'),u=document.createElementNS('http://www.w3.org/2000/svg','use');u.setAttribute('href','#i-'+n);s.append(u);return s;};
const btn=(t,f,c,i)=>{const b=el('button',c||'');if(i)b.append(ico(i));b.append(t);b.onclick=f;return b;};
const bind=(o,k)=>({get:()=>o()[k],set:v=>{o()[k]=v;}});
const active={};let syncs=[];
/* Fila de ajustes (anillos) con un único control grande debajo */
function params(host,group,list){
  const strip=el('div','strip rings'),dial=el('div','dial'),r=el('input'),out=el('output'),hint=el('small');
  r.type='range';r.id='dial-'+group;dial.append(r,out,hint);let cur=list.find(p=>p.key===active[group])||list[0];
  const rings=list.map(p=>{
    const i=el('i',p.orb?'orb':''),b=el('button','ring',i,p.label);
    b.onclick=()=>{cur=p;active[group]=p.key;sync();b.scrollIntoView({inline:'center',block:'nearest',behavior:'smooth'});};
    strip.append(b);return {p,i,b};
  });
  function show(){
    for(const {p,i,b} of rings){
      const v=p.get(),m=v<0?p.min:p.max,a=Math.abs(v/m)*360;
      if(p.orb){const t=v*Math.PI/180;i.style.setProperty('--lx',50+Math.sin(t)*34+'%');i.style.setProperty('--ly',50-Math.cos(t)*34+'%');}
      else{i.textContent=v;i.style.setProperty('--p',a+'deg');i.style.setProperty('--f',(v<0?360-a:0)+'deg');}
      b.classList.toggle('cur',p===cur);b.setAttribute('aria-pressed',p===cur);
    }
    const v=cur.get(),at=x=>'calc(14px + (100% - 28px)*'+((x-cur.min)/(cur.max-cur.min)).toFixed(4)+')',z=Math.max(cur.min,Math.min(cur.max,0));
    r.style.setProperty('--lo',v<z?at(v):z===cur.min?'0%':at(z));r.style.setProperty('--hi',v<z?at(z):at(v));
    out.textContent=(v>0&&cur.min<0?'+':'')+v+(cur.unit||'');
  }
  function sync(){r.min=cur.min;r.max=cur.max;r.value=cur.get();r.setAttribute('aria-label',cur.label);hint.textContent=cur.hint||'';show();}
  r.oninput=()=>{if(group==='warp')into(sel());let v=+r.value;if(cur.min<0&&Math.abs(v)<=2){v=0;r.value=0;}sliding=!cur.keep;cur.set(v);show();};
  r.onchange=()=>{sliding=false;commit();};
  for(const k of ['pointerup','pointercancel'])r.addEventListener(k,()=>{sliding=false;});
  host.append(strip,dial);sync();syncs.push(sync);
}
function toggle(label,get,set){const c=el('input');c.type='checkbox';c.id='t-'+label.replace(/\W+/g,'-');const l=el('label','chk',label,c);c.onchange=()=>{set(c.checked);};const s=()=>{c.checked=get();};s();syncs.push(s);return l;}
const pLight=()=>({key:'light',label:'Luz',orb:1,min:-180,max:180,unit:'°',hint:'Ponla donde está en tu vídeo: 0° es desde arriba',...bind(()=>S,'light')});
const pGloss=()=>({key:'gloss',label:'Brillo',min:0,max:100,hint:'Bájalo para un acabado más mate',...bind(()=>S,'gloss')});

/* ---------- Aplicar o descartar ---------- */
let editJ=null,painting=false,bodyView=false;
const beginEdit=()=>{editJ=lastJ;};
function endEdit(msg){selId=-1;bodyView=false;painting=false;editJ=null;setTool('none');refresh();say(msg);}
function discard(){
  const j=editJ;selId=-1;bodyView=false;painting=false;editJ=null;drag=null;setTool('none');
  if(j&&j!==lastJ){past.push(lastJ);future=[];lastJ=j;S=JSON.parse(j);rebuildPaint();resolve();histUI();polish();}
  refresh();say('Cambios descartados.');
}
/* tramo de la zona en el tiempo */
const secs=t=>t<60?t.toFixed(1).replace('.',',')+' s':fmt(t);
const whole=it=>it.a<.05&&it.b>(video.duration||0)-.05;
const spanTxt=it=>whole(it)?'Fija, todo el vídeo':'Fija, de '+secs(it.a)+' a '+secs(it.b);
const least=()=>Math.min(.3,(video.duration||1)/3);
function edge(k){
  const it=sel(),t=curT(),d=video.duration||0,m=least();if(!it)return;video.pause();
  if(k==='a'){if(t>d-m)return say('Aquí se acaba el vídeo. Ve a un momento anterior.',true);it.a=t<.05?0:t;if(it.b<t+m)it.b=d;}
  else{if(t<m)return say('Aquí empieza el vídeo. Ve a un momento posterior.',true);it.b=t>d-.05?d:t;if(it.a>t-m)it.a=0;}
  commit();refresh();say(nameOf(it)+': '+(whole(it)?'todo el vídeo.':'de '+secs(it.a)+' a '+secs(it.b)+'.'));
}
/* fija en la pantalla (lo normal) o pegada a la parte del cuerpo sobre la que está ahora */
function follow(it,on){
  into(it);const t=curT();it.kf=[{t,...geo(geom(it,t))}];it.part=null;it.pin=!on;if(on)resolve();
  say(on?'La zona intenta moverse con tu cuerpo. Dale a reproducir para ver si acierta.':'La zona se queda fija en este punto.');
}
/* cabecera de edición: descartar, nombre y estado, aplicar */
function editBar(t,sub,done){
  const x=btn('',discard,'x','x'),ok=btn('Listo',done,'ok','check');x.setAttribute('aria-label','Descartar cambios');
  return el('div','edit',x,el('div','',el('h2','',t),el('span','',sub||'')),ok);
}

/* ---------- Paneles ---------- */
const DEF={
 warp:[['aW','Ensanchar','Hacia la izquierda, estrecha',-100,100],['aH','Alargar','Hacia la izquierda, acorta',-100,100],['aG','Agrandar','En todas direcciones',-100,100]],
 muscle:[['k','Definición','Entre 15 y 40 suele parecer natural',0,100],['detail','Realzar','Acentúa tu músculo real: lo más natural',0,100],['soft','Suavidad','Líneas más difusas',0,100],['turn','Giro','Mueve la línea central si estás de lado',-100,100]]
};
const AUTO=[['waist','Cintura','Hacia la derecha, estrecha'],['chest','Pecho','Más o menos volumen'],['shL','Hombro izq.','Izquierda de la pantalla','shR'],['shR','Hombro der.','Derecha de la pantalla','shL'],['arL','Brazo izq.','Izquierda de la pantalla','arR'],['arR','Brazo der.','Derecha de la pantalla','arL']];
let rebuilt='';
const nameOf=it=>{const L=S.items.filter(q=>q.kind===it.kind&&q.tpl===it.tpl),n=L.indexOf(it)+1;return it.kind==='warp'?'Zona '+n:Engine.TPL[it.tpl].name+(L.length>1?' '+n:'');};
const pick=id=>{selId=id;if(id>=0){beginEdit();into(sel());}setTool('none');refresh();};
function editItem(P,it){
  const kind=it.kind;
  P.append(editBar(nameOf(it),it.pin?spanTxt(it):!it.part?'Buscando tu cuerpo':(it.part==='free'?'Sigue la zona':'Pegado '+PART[it.part])+(it.kf.length>1?', '+it.kf.length+' ajustes':''),()=>endEdit(nameOf(it)+(kind==='warp'?' aplicada. ':' aplicado. ')+(kind==='muscle'?'Elige otro músculo o guarda el vídeo.':'Dibuja otra zona o guarda el vídeo.'))));
  const list=DEF[kind].map(([key,label,hint,min,max])=>({key,label,hint,min,max,...bind(()=>sel()||it,key)}));
  if(kind==='warp')list.push({key:'soft',label:'Borde',hint:'Transición más suave con el resto',min:0,max:100,...bind(()=>S,'soft')});else list.push(pLight(),pGloss());
  params(P,kind,list);
  const A=el('div','acts');
  if(kind==='muscle'&&it.part!=='free'){const N={f:'De frente',b:'De espaldas',a:'Siempre'};A.append(btn(N[it.see],()=>{const z=sel();z.see={f:'b',b:'a',a:'f'}[z.see];commit();refresh();say({f:'Se verá solo cuando estés de frente.',b:'Se verá solo cuando estés de espaldas.',a:'Se verá siempre.'}[z.see]);},'','eye'));}
  if(it.kf.length>1)A.append(btn('Quitar ajustes',()=>{const z=sel(),t=curT();z.kf=[z.kf.reduce((a,b)=>Math.abs(b.t-t)<Math.abs(a.t-t)?b:a)];commit();refresh();say('Se queda solo el ajuste más cercano a este momento.');},'','undo'));
  if(kind==='warp')A.append(btn('Empieza aquí',()=>edge('a'),'','from'),btn('Acaba aquí',()=>edge('b'),'','to'));
  if(kind==='muscle')A.append(btn('Voltear',()=>{sel().flip*=-1;commit();},'','flip'));
  A.append(btn('Duplicar',()=>{
    const z=sel();if(S.items.filter(q=>q.kind===z.kind).length>=6)return say('Máximo 6 zonas de cada tipo.',true);
    const c=clone(z);c.id=nextId++;c.kf.forEach(k=>{k.cx+=W*.06;k.cy+=H*.03;});S.items.push(c);selId=c.id;commit();refresh();},'','dup'),
    btn('Borrar',()=>{S.items=S.items.filter(q=>q.id!==selId);selId=-1;commit();refresh();},'','del'));
  P.append(A);
  if(kind==='warp')P.append(toggle('Dejar quieto el fondo',()=>!!(sel()||it).hold,v=>{hold(sel()||it,v);commit();refresh();}),
    toggle('Seguir al cuerpo',()=>!(sel()||it).pin,v=>{follow(sel()||it,v);commit();refresh();}));
}
/* lo que ya está aplicado: tocar para volver a editarlo */
function applied(kind){const s=el('div','strip');S.items.filter(i=>i.kind===kind).forEach(it=>s.append(btn(nameOf(it),()=>pick(it.id),'pill done','check')));return [el('h3','','Aplicado: toca para retocar'),s];}
const BUILD={
 shape(P){
  const it=sel();if(it&&it.kind==='warp')return editItem(P,it);
  if(bodyView){
    const ok=bodyState!=='none';
    P.append(editBar('Cuerpo entero',ok?(bodyState==='done'?'Cuerpo reconocido':'Reconociendo'):'',()=>endEdit('Cambios aplicados.')));
    if(ok){
      params(P,'auto',[...AUTO.map(([key,label,hint,pair])=>({key,label,hint,min:-100,max:100,get:()=>S.auto[key],set:v=>{S.auto[key]=v;if(pair&&S.link)S.auto[pair]=v;}})),
        {key:'waistY',label:'Altura',hint:'Dónde cae la cintura',min:-30,max:30,unit:'%',get:()=>S.auto.waistY,set:v=>{S.auto.waistY=v;}}]);
      P.append(toggle('Izquierda y derecha a la vez',()=>S.link,v=>{S.link=v;commit();}));
    }else P.append(el('p','','En este vídeo no reconozco el cuerpo entero. Usa «Nueva zona» para trabajar por partes.'));
    return;
  }
  const n=S.items.some(i=>i.kind==='warp');
  P.append(el('h2','ttl','Forma'),el('p','','Dibuja una zona y ensánchala, afínala o alárgala.'),
    el('div','row',btn('Nueva zona',newZone,'pill'+(tool==='new'?' on':' go'),'plus'),btn('Cuerpo entero',()=>{bodyView=true;beginEdit();const F=Body.frame(curT());if(F&&S.recog===3){let n=0;for(const v of [.3,.45,.6]){const g=Body.fwd(F,'T',{u:0,v,r:.1,q:.1,a:0},0);if(skinHere({x:g.cx,y:g.cy}))n++;}if(n<2)dress();}refresh();},'pill','body')));
  if(n)P.append(...applied('warp'));
 },
 muscle(P){
  const it=sel();if(it&&it.kind==='muscle')return editItem(P,it);
  P.append(el('h2','ttl','Elige un músculo'));
  const s=el('div','strip');Engine.TPL.forEach((t,i)=>{const b=el('button','tpl'+(S.items.some(q=>q.tpl===i)?' used':''),thumbs[i],t.name);b.onclick=()=>addMuscle(i);s.append(b);});P.append(s);
  if(S.items.some(i=>i.kind==='muscle')){P.append(...applied('muscle'));params(P,'light',[pLight(),pGloss()]);}
  P.append(toggle('Pintar solo sobre la piel',()=>S.skinOnly,v=>{S.skinOnly=v;commit();}));
 },
 brush(P){
  if(!painting){
    const n=S.strokes.length;P.append(el('h2','ttl','Pincel'),el('p','',n?(n===1?'1 trazo aplicado, pegado a tu cuerpo.':n+' trazos aplicados, pegados a tu cuerpo.'):'Dibuja tus propias líneas de sombra y de luz. Se pegan a la parte del cuerpo que toques.'));
    const r=el('div','row',btn(n?'Seguir pintando':'Empezar a pintar',()=>{if(!need())return;painting=true;beginEdit();setTool('paint');refresh();},'pill go'));
    if(n)r.append(btn('Borrar todos',()=>{S.strokes=[];S.tiles={};rebuildPaint();commit();refresh();},'pill','del'));P.append(r);return;
  }
  P.append(editBar('Pincel',S.strokes.length?(S.strokes.length===1?'1 trazo':S.strokes.length+' trazos'):'Dibuja sobre el vídeo',()=>endEdit('Trazos aplicados.')));
  const g=el('div','seg');[['s','Sombra'],['l','Luz'],['e','Borrar']].forEach(([k,t])=>g.append(btn(t,()=>{brush.mode=k;setTool('paint');refresh();},brush.mode===k?'on':'')));
  P.append(g);
  params(P,'brush',[{key:'size',label:'Grosor',hint:'Amplía con dos dedos para trazar con precisión',keep:1,min:4,max:70,...bind(()=>brush,'size')},{key:'power',label:'Intensidad',hint:'La sombra marca el surco; la luz, el músculo de al lado',keep:1,min:5,max:100,...bind(()=>brush,'power')},{...pLight(),keep:0,label:'Luz'}].slice(0,2));
 },
 body(P){
  const g=el('div','seg');[[3,'Piel'],[4,'Silueta'],[1,'Colores'],[0,'Nada']].forEach(([k,t])=>g.append(btn(t,()=>{S.recog=k;setTool('none');commit();refresh();},S.recog===k?'on':'')));
  P.append(el('h2','ttl','Qué es cuerpo y qué es fondo'),g,
    el('p','',{0:'Todo cuenta como cuerpo: el fondo también se mueve.',4:'Cambia todo tu cuerpo, ropa incluida. El fondo, las máquinas y la gente de alrededor se quedan quietos.',1:'Marca tú qué es cuerpo y qué es fondo. Úsalo si las otras opciones fallan. Sin marcas funciona como Piel.',3:'Solo cambia tu piel. La ropa y todo lo demás se quedan quietos.'}[S.recog]+' Vale para «Cuerpo entero» y para las zonas con «Dejar quieto el fondo».'));
  if(S.recog===1){
    const sw=(arr,k,t)=>{const r=el('div','sw',btn(t,()=>{if(!need())return;setTool(tool===k?'none':k);refresh();if(tool===k)say(k==='body'?'Toca varios puntos de piel o ropa.':'Toca varios puntos del fondo, cerca del cuerpo.');},'pill'+(tool===k?' on':''),'plus'));
      arr.forEach((c,i)=>{const b=btn('',()=>{arr.splice(i,1);commit();refresh();},'c');b.style.background='rgb('+c.map(v=>Math.round(v*255)).join(',')+')';b.setAttribute('aria-label','Quitar esta muestra de '+t.toLowerCase());r.append(b);});return r;};
    P.append(el('div','two',sw(S.body,'body','Cuerpo'),sw(S.bg,'bg','Fondo')));
    if(S.body.length)params(P,'tol',[{key:'tol',label:'Tolerancia',hint:'Más alta: más cosas cuentan como cuerpo',keep:1,min:0,max:100,...bind(()=>S,'tol')}]);
  }
  P.append(toggle('Ver qué reconoce (verde: cuerpo)',()=>showMask,v=>{showMask=v;}));
 }
};
let showMask=false;
/* ---------- Plantillas: miniaturas ---------- */
Engine.buildAtlas();
const thumbs=Engine.TPL.map((t,i)=>{const c=document.createElement('canvas');Engine.thumb(c,i);return c;});
function refresh(){
  const P=$('p-'+tab),keep=[...P.querySelectorAll('.strip')].map(s=>s.scrollLeft),key=tab+selId+bodyView+painting,top=$('panel').scrollTop;
  syncs=[];P.textContent='';BUILD[tab](P);
  if(key===rebuilt){[...P.querySelectorAll('.strip')].forEach((s,i)=>{s.scrollLeft=keep[i]||0;});$('panel').scrollTop=top;}else $('panel').scrollTop=0;
  rebuilt=key;toolUI();
}
function toolUI(){stage.classList.toggle('marking',tool!=='none');}
function setTool(t){tool=t;if(t!=='none')video.pause();toolUI();}
function setTab(t){
  tab=t;for(const s of ['shape','muscle','brush','body'])$('p-'+s).hidden=s!==t;
  document.querySelectorAll('#tabs button').forEach(b=>{b.classList.toggle('cur',b.dataset.t===t);b.setAttribute('aria-current',b.dataset.t===t?'true':'false');});
  const it=sel();if(it&&!((t==='shape'&&it.kind==='warp')||(t==='muscle'&&it.kind==='muscle')))selId=-1;
  if(t!=='body')showMask=false;editJ=null;painting=t==='brush'&&ready&&!S.strokes.length;if(painting)beginEdit();setTool(painting?'paint':'none');refresh();
}
document.querySelectorAll('#tabs button').forEach(b=>b.onclick=()=>{if(tab===b.dataset.t&&editJ)return;bodyView=false;setTab(b.dataset.t);});
const need=()=>{if(!ready){say('Primero elige un vídeo.',true);return false;}return !exporting;};
function newZone(){
  if(!need())return;if(S.items.filter(i=>i.kind==='warp').length>=6)return say('Máximo 6 zonas. Borra alguna.',true);
  selId=-1;setTool(tool==='new'?'none':'new');refresh();if(tool==='new')say('Arrastra sobre el cuerpo, empezando por el centro de la zona.',false,true);else say('');
}
function addMuscle(i){
  if(!need())return;if(S.items.filter(q=>q.kind==='muscle').length>=6)return say('Máximo 6 zonas de músculo. Borra alguna.',true);
  video.pause();beginEdit();const t=Engine.TPL[i],nth=S.items.filter(q=>q.tpl===i).length,m=Math.min(W,H)*1.15;
  const it={id:nextId++,kind:'muscle',tpl:i,k:30,detail:25,soft:45,turn:0,flip:nth%2?-1:1,part:null,auto:true,see:t.id==='back'?'b':PRE[t.id][0]==='A'?'a':'f',kf:[{t:curT(),cx:W/2+nth*W*.08,cy:H/2,rx:t.rx*m,ry:t.ry*m,ang:0}]};
  S.items.push(it);selId=it.id;setTool('none');commit();resolve();refresh();
  const F=Body.frame(curT());
  if(F&&it.see!=='a'&&(it.see==='f'?F.front:F.back)<.35)say(it.see==='f'?'Aquí no estás de frente: se verá cuando lo estés. Ve a otro momento para ajustarlo.':'Aquí no estás de espaldas: se verá cuando lo estés. Ve a otro momento para ajustarlo.');
  else say(F?'Ajústalo si hace falta y pulsa «Listo».':bodyState==='none'?'Arrástralo a su sitio: seguirá la textura de la zona.':'En cuanto reconozca tu cuerpo lo coloco en su sitio.');
}

/* ---------- Pincel: cada trazo se pega a la parte que tocas ---------- */
const TILE=['T','T','AL','AR','FL','FR','GL','GR','free'],TREL={T:{u:0,v:.46,r:.62,q:.8,a:0},A:{u:0,v:.5,r:.24,q:.74,a:0},F:{u:0,v:.55,r:.2,q:.85,a:0},G:{u:0,v:.5,r:.3,q:.76,a:0}};
const PT=Engine.PT,tBase=[],pLive=document.createElement('canvas');pLive.width=pLive.height=PT;const pl=pLive.getContext('2d');let dirty=new Set(),TJ=new WeakMap();
function tileJob(i){
  const o=S.tiles[i],st=S.strokes.filter(s=>s.k===i);let j=TJ.get(o);if(j&&j.n===st.length)return j;
  let a=1,b=1,c=-1,d=-1;for(const s of st)for(let n=0;n<s.p.length;n+=2){a=Math.min(a,s.p[n]);c=Math.max(c,s.p[n]);b=Math.min(b,s.p[n+1]);d=Math.max(d,s.p[n+1]);}
  const x=(a+c)/2||0,y=(b+d)/2||0,rx=clamp((c-a)/2+.08,.2,1),ry=clamp((d-b)/2+.08,.15,1),f=v=>v.toFixed(2);
  j=Body.job({id:'p'+i+[x,y,rx,ry].map(f),part:TILE[i],m:0,kf:[o],region:g=>{const C=Math.cos(g.ang),D=Math.sin(g.ang);return {cx:g.cx+C*x*g.rx-D*y*g.ry,cy:g.cy+D*x*g.rx+C*y*g.ry,rx:rx*g.rx,ry:ry*g.ry,ang:g.ang};}});j.n=st.length;TJ.set(o,j);return j;
}
function tileGeom(i,t){const g=Body.where(tileJob(i),t),F=i<2?Body.frame(t):null;if(F)g.o*=i?F.back:F.front;return g;}
/* baldosa que corresponde a un punto; la crea si hace falta */
function tileAt(p){
  const t=curT(),F=Body.frame(t);let i=8;
  if(F){const n=Body.nearest(p,t);i=n==='T'?(F.sc<0?1:0):TILE.indexOf(n);}else if(bodyState!=='none')return -1;
  if(!S.tiles[i])S.tiles[i]={t,...(F?geo(Body.fwd(F,TILE[i],TREL[TILE[i][0]],0)):{cx:W/2,cy:H/2,rx:W/2,ry:H/2,ang:0})};
  return i;
}
const stamps={};
function stamp(mode,power){
  const k=mode+power;if(stamps[k])return stamps[k];
  const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);
  for(let i=0;i<=10;i++){const u=i/10,f=Math.exp(-u*u*4.2)-(u===1?Math.exp(-4.2):0),v=Math.round(255*power/100*f);
    g.addColorStop(u,mode==='e'?'rgb('+[0,0,0].map(()=>255-v)+')':mode==='s'?'rgb('+v+',0,0)':'rgb(0,'+v+',0)');}
  x.fillStyle=g;x.fillRect(0,0,64,64);return stamps[k]=c;
}
function strokeOn(c,s){
  const P=s.p,n=P.length/2;if(!n)return;
  const pts=[];for(let i=0;i<n;i++){let x=0,y=0,k=0;const r=Math.min(2,i,n-1-i);for(let j=i-r;j<=i+r;j++){x+=P[j*2];y+=P[j*2+1];k++;}pts.push([(x/k*.5+.5)*PT,(y/k*.5+.5)*PT]);}
  let L=0;for(let i=1;i<n;i++)L+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);
  const A=s.w*PT/2,B=s.h*PT/2,R=Math.min(A,B),st=stamp(s.m,s.a);c.globalCompositeOperation=s.m==='e'?'multiply':'lighten';
  // extremos afinados: un trazo de grosor constante delata que está pintado
  const dot=(x,y,d)=>{const f=(s.m==='e'||L<R)?1:.35+.65*Math.min(1,Math.min(d,L-d)/Math.max(R*1.6,L*.28)),a=Math.max(1.2,A*f),b=Math.max(1.2,B*f);c.drawImage(st,x-a,y-b,2*a,2*b);};
  if(n===1||L<1)dot(pts[0][0],pts[0][1],0);
  else{let d=0,next=0;const step=Math.max(.7,R*.16);
    for(let i=1;i<n;i++){const [x0,y0]=pts[i-1],[x1,y1]=pts[i],l=Math.hypot(x1-x0,y1-y0);while(next<=d+l&&l>0){const u=(next-d)/l;dot(x0+(x1-x0)*u,y0+(y1-y0)*u,next);next+=step;}d+=l;}}
  c.globalCompositeOperation='source-over';
}
function tCtx(i){if(!tBase[i]){const c=document.createElement('canvas');c.width=c.height=PT;tBase[i]=c.getContext('2d');tBase[i].fillStyle='#000';tBase[i].fillRect(0,0,PT,PT);}return tBase[i];}
function rebuildPaint(){for(let i=0;i<9;i++){const st=S.strokes.filter(s=>s.k===i);if(!tBase[i]&&!st.length)continue;const c=tCtx(i);c.globalCompositeOperation='source-over';c.fillStyle='#000';c.fillRect(0,0,PT,PT);st.forEach(s=>strokeOn(c,s));dirty.add(i);}}
function toLocal(p,i){const g=tileGeom(i,curT()),c=Math.cos(g.ang),s=Math.sin(g.ang),x=p.x-g.cx,y=p.y-g.cy;let u=(c*x+s*y)/g.rx;u-=(g.turn||0)*(1-u*u);return [u,(-s*x+c*y)/g.ry];}

/* ---------- Muestras de color ---------- */
const scr=document.createElement('canvas'),sctx=scr.getContext('2d',{willReadFrequently:true});
function sample(p){
  scr.width=7;scr.height=7;const k=video.videoWidth/W;
  sctx.drawImage(video,(p.x-3)*k,(p.y-3)*k,7*k,7*k,0,0,7,7);
  const d=sctx.getImageData(0,0,7,7).data;let r=0,g=0,b=0;for(let i=0;i<196;i+=4){r+=d[i];g+=d[i+1];b+=d[i+2];}
  const a=tool==='body'?S.body:S.bg;if(a.length>=6)a.shift();a.push([r,g,b].map(v=>+(v/49/255).toFixed(4)));commit();refresh();
}
/* sobre ropa, «Piel» no movería nada: pasa a Silueta */
function dress(){S.recog=4;commit();say('Aquí llevas ropa: he puesto Fondo en «Silueta» para que cambie también la tela.');}
function skinHere(p){scr.width=9;scr.height=9;const k=video.videoWidth/W,z=Math.max(9,W*.03)*k;sctx.drawImage(video,p.x*k-z/2,p.y*k-z/2,z,z,0,0,9,9);const d=sctx.getImageData(0,0,9,9).data;let n=0;for(let i=0;i<324;i+=4)if(skinJs(d[i]/255,d[i+1]/255,d[i+2]/255))n++;return n>30;}
const skinJs=(r,g,b)=>(-.169*r-.331*g+.5*b)<-.014&&(.5*r-.419*g-.081*b)>.022;

/* ---------- Dibujo ---------- */
function landmarks(){
  const k=Body.kps(curT());if(!k)return null;const L={};for(const [a,b] of [[11,5],[12,6],[23,11],[24,12],[13,7],[14,8]])L[a]={x:k[b*3],y:k[b*3+1],v:k[b*3+2]>.22?1:0};return L;
}
function autoZones(){
  const L=landmarks(),a=S.auto,out=[];if(!L)return out;
  const ok=i=>L[i]&&L[i].v>.4,cs=s=>clamp(s,.55,1.6);if(!(ok(11)&&ok(12)))return out;
  const s0=L[11],s1=L[12],sm={x:(s0.x+s1.x)/2,y:(s0.y+s1.y)/2},sw=Math.hypot(s0.x-s1.x,s0.y-s1.y);if(sw<8)return out;
  let t,len,ang;const hips=ok(23)&&ok(24);
  if(hips){t={x:(L[23].x+L[24].x)/2-sm.x,y:(L[23].y+L[24].y)/2-sm.y};len=Math.hypot(t.x,t.y);ang=Math.atan2(t.y,t.x)-Math.PI/2;}
  else{const l=s0.x<s1.x?s0:s1,r=l===s0?s1:s0;ang=Math.atan2(r.y-l.y,r.x-l.x);len=sw*1.5;t={x:-Math.sin(ang)*len,y:Math.cos(ang)*len};}
  const Z=(cx,cy,rx,ry,an,sx,sy,tor)=>out.push({cx,cy,rx,ry,ang:an,sx:cs(sx),sy:cs(sy),tor});
  const wy=.62+a.waistY/100;
  if(a.waist&&hips)Z(sm.x+t.x*wy,sm.y+t.y*wy,sw*.95,len*.3,ang,1-a.waist*.003,1,true);
  if(a.chest){const f=1+a.chest*.0025;Z(sm.x+t.x*.26,sm.y+t.y*.26,sw*.8,len*.2,ang,f,f,true);}
  (s0.x<=s1.x?[[11,13,'shL','arL'],[12,14,'shR','arR']]:[[12,14,'shL','arL'],[11,13,'shR','arR']]).forEach(([si,ei,sk,ak])=>{
    const P=L[si];if(a[sk])Z(P.x,P.y,sw*.32,sw*.3,ang,1+a[sk]*.003,1);
    if(a[ak]&&ok(ei)){const v={x:L[ei].x-P.x,y:L[ei].y-P.y},al=Math.hypot(v.x,v.y);if(al>10)Z(P.x+v.x*.5,P.y+v.y*.5,al*.3,al*.5,Math.atan2(v.y,v.x)-Math.PI/2,1+a[ak]*.0035,1);}
  });
  return out.slice(0,6);
}
/* ---------- Vigilante del dibujo ----------
   En algunos móviles el sistema retira la memoria gráfica o entrega fotogramas vacíos y el visor se queda negro.
   Se compara lo dibujado con el propio vídeo y, si no coincide, se prueba otro camino, del más barato al más drástico. */
let gcv=cv,via='gl',step=0,checkT=0,fine=0,badN=0,lostT=0,nudged=0,dark=[],why='',reopening=false;
const flat=document.createElement('canvas'),probe=document.createElement('canvas');probe.width=probe.height=4;const px4=probe.getContext('2d',{willReadFrequently:true});
function healthy(){proven=0;step=0;fine=0;badN=0;nudged=0;dark=[];why='';checkT=0;document.body.classList.remove('crudo');}
function feed(){
  try{
    if(via==='gl'){Engine.upload('v',video);return true;}
    if(flat.width!==W||flat.height!==H){flat.width=W;flat.height=H;}flat.getContext('2d').drawImage(video,0,0,W,H);Engine.upload('v',flat);return true;
  }catch(e){if(via==='gl'){via='2d';return feed();}return false;}
}
/* brillo del vídeo por zonas */
function truth(){px4.drawImage(video,0,0,4,4);const d=px4.getImageData(0,0,4,4).data,r=[];for(let j=1;j<4;j++)for(let i=1;i<4;i++){let m=0;for(const a of[0,1])for(const b of[0,1]){const k=((j-a)*4+i-b)*4;m+=d[k]+d[k+1]+d[k+2];}r.push(m/12);}return r;}
const avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
function watch(){
  const n=performance.now();if(exporting||n-checkT<(fine>2?4000:220))return;checkT=n;
  let g,v;try{g=Engine.peek();v=avg(truth());}catch(e){return;}
  if(g>7){fine++;badN=0;dark=[];if(why){why='';document.body.classList.remove('crudo');}return;}
  if(v<=9){ // el propio vídeo sale negro: o es una toma oscura o no está llegando el fotograma; lo aclara la tira de abajo
    const t=video.currentTime;if(Wait.open||filmLight(t)<22)return;
    if(++badN>4&&video.paused&&nudged<2){ // lo despierta con un instante de reproducción; si no basta, lo abre de nuevo
      badN=0;const m=video.muted,end=()=>{video.pause();video.currentTime=t;video.muted=m;};if(++nudged===2){reopening=true;video.load();}video.muted=true;video.play().then(end).catch(end);
    }else if(nudged>1&&badN>4){document.body.classList.add('crudo');if(!why)why=' ';if(!dark.some(x=>Math.abs(x-t)<.25)){dark.push(t);if(dark.length>2)repair(true);}}
    return;
  }
  if(++badN>=3)repair();
}
function filmLight(t){const n=frames.length,f=n&&frames[Math.min(n-1,Math.floor(t/(video.duration||1)*n))];if(!f)return 0;px4.drawImage(f,0,0,4,4);const d=px4.getImageData(0,0,4,4).data;let m=0;for(let i=0;i<64;i++)if(i%4<3)m+=d[i];return m/48;}
function repair(last){
  if(step>3)return;badN=0;fine=0;step=last?4:step+1;const er=Engine.fault();if(er)faults.push(step+':'+er);console.warn('visor: reparación',step,er,Engine.lost(),Engine.levels);
  if(step===1)via='2d';else if(step===2)Engine.safer();else if(step===3)rebuild();
  else{document.body.classList.add('crudo');why='No puedo dibujar los cambios en este vídeo. Hazme una captura de este mensaje. Código: '+code(last?'V':'G');say(why,true,true);}
}
/* resumen técnico para poder diagnosticar un móvil que no tengo delante */
let faults=[],told=false;
const code=k=>[k+VER,Engine.lost()?'L':'ok',Engine.levels,Engine.report||'0',faults.join(',')||'0',video.videoWidth+'x'+video.videoHeight,video.readyState,((navigator.userAgent.match(/OS (\d+_\d+)/)||[])[1]||'?').replace('_','.')].join(' / ');
let tested=null;
/* prueba los programas gráficos una vez por lienzo, con la pantalla de carga delante */
async function trial(){if(tested===gcv)return;try{await Engine.check();tested=gcv;}catch(e){console.warn(e);}}
/* lienzo nuevo: el de siempre sigue debajo del dedo, pero dibuja otro */
function rebuild(){
  const n=document.createElement('canvas');n.className='gl';n.width=W||2;n.height=H||2;n.setAttribute('aria-hidden','true');
  const old=gcv;gcv=n;guard(n);if(old!==cv)old.remove();$('cvbox').insertBefore(n,cv);cv.style.opacity=0;
  try{Engine.init(n,true);for(let i=0;i<9;i++)if(tBase[i])dirty.add(i);ready=!!(W&&video.videoWidth);}catch(e){ready=!!W;step=3;repair();}
}
function guard(c){
  c.addEventListener('webglcontextlost',e=>{if(c!==gcv)return;e.preventDefault();ready=false;clearTimeout(lostT);lostT=setTimeout(()=>{if(c===gcv&&Engine.lost())rebuild();},1300);});
  c.addEventListener('webglcontextrestored',()=>{if(c!==gcv)return;clearTimeout(lostT);try{Engine.init(c);for(let i=0;i<9;i++)if(tBase[i])dirty.add(i);ready=!!(W&&video.videoWidth);}catch(e){rebuild();}});
}
/* con la primera forma aplicada, comprueba en este móvil que de verdad se mueve la parte del cuerpo; si no, Engine cambia de camino */
let proven=0,proveT=0,proveK='';
function prove(D){
  const k=D.recog+':'+!!D.mask+':'+D.shade+':'+D.warps.map(z=>+!!z.free).join(''),n=performance.now();if(k!==proveK){proveK=k;proven=0;}if(proven>1||exporting||Wait.open||n-proveT<450)return;proveT=n;
  let q=null;try{q=Engine.verify(D);}catch(e){console.warn(e);}if(q===null)return Engine.draw(D);if(q){proven=0;Engine.draw(D);console.warn('forma: reserva',q);if(/^x/.test(q)){proven=9;say('No consigo mover esta zona en tu móvil. Mándame una captura de este mensaje: '+code('Z'),true,true);}else compat();}else proven++;
}
function compat(){if(told||!Engine.report)return false;told=true;say('Uso el modo compatible con tu móvil. Si algo se ve raro, mándame una captura de esto: '+code('C'),false,true);setTimeout(()=>say(''),20000);return true;}
/* parte de una zona que cae sobre el cuerpo con cada tipo de fondo */
const cover=(g,rc)=>{const t=curT();try{return Engine.cover({recog:rc,mask:Body.mask(t),bones:Body.bones(t),body:S.body,bg:S.bg,ref:skinRef,tol:S.tol/100},via==='gl'?video:flat,g);}catch(e){return 1;}};
/* «Dejar quieto el fondo» necesita reconocer el cuerpo en esa zona. Si no puede, lo quita y lo dice, para que la zona nunca se quede sin efecto */
function hold(it,on){
  it.hold=on;if(!on){say('La zona mueve todo lo que cae dentro.');return;}
  if(!S.recog)S.recog=3;const g=geom(it,curT()),c=cover(g,S.recog);
  if(S.recog===3&&(c<.25||!skinHere({x:g.cx,y:g.cy}))){const q=cover(g,4);if(q>c+.1||q>.3){S.recog=4;return say('Hecho. Aquí llevas ropa, así que también cambia la tela.');}}
  if(c<.06){it.hold=false;return say(S.recog===1?'Con tus muestras de color, aquí no hay cuerpo. La zona sigue moviéndolo todo.':'Aquí no reconozco tu cuerpo: la zona sigue moviéndolo todo.',true);}
  say(c>.96?'Hecho. Agranda la zona hasta que coja el borde del cuerpo: así se nota más.':'Hecho: solo cambia tu cuerpo.');
}
/* fuerza de una zona: entera en el momento en que la dibujaste, aunque ahí el esqueleto se vea mal; en el resto baja si esa parte deja de verse */
function power(it,g,t){
  if(it.pin)return g.o;const w=span(it,t);if(w<1)return w&&w*power({...it,a:null},g,t);
  const k=it.kf.reduce((a,b)=>Math.abs(b.t-t)<Math.abs(a.t-t)?b:a);if(Math.abs(k.t-t)<.02)return 1;if(g.o>=.99)return g.o;
  const z=geom(it,k.t).o;return z<.1?(g.lost?0:1):clamp(g.o/z,0,1);
}
function render(){
  const t=curT(),off=comparing&&!exporting;
  if(!feed())return;
  if(dirty.size){dirty.forEach(i=>Engine.tile(i,tCtx(i).canvas));dirty.clear();}
  const warps=off?[]:autoZones(),muscles=[],paint=[];
  if(!off){
    for(const it of S.items){
      const g=geom(it,t);
      if(it.kind==='warp'){const o=power(it,g,t);if(o<.05)continue;const f=a=>1+a*.008*o;warps.push({...geo(g),free:!it.hold,tor:!!it.hold&&it.part==='T',sx:clamp(f(it.aW)*f(it.aG),.3,2.6),sy:clamp(f(it.aH)*f(it.aG),.3,2.6)});}
      else if(g.o>.01)muscles.push({...geo(g),o:g.o,tor:it.part==='T',tile:it.tpl,k:it.k/100*1.7,turn:clamp(it.turn/100*.45+(g.turn||0),-.48,.48),flip:it.flip,soft:it.soft/100,detail:it.detail/100*1.5});
    }
    for(const i in S.tiles){const g=tileGeom(+i,t);if(g.o>.01&&(S.strokes.some(s=>s.k===+i)||drag&&drag.type==='paint'))paint.push({...geo(g),o:g.o,turn:g.turn||0,tor:i<2,tile:+i});}
  }
  const held=warps.some(z=>!z.free);
  const D={src:via==='gl'?video:flat,warps,muscles,paint,mask:held||muscles.length||paint.length||showMask?Body.mask(t):null,caps:muscles.length||paint.length||held?Body.arms(t):[],shade:muscles.length>0||paint.length>0,body:S.body,bg:S.bg,light:S.light*Math.PI/180,gloss:S.gloss/55,ref:skinRef,
    bones:held||showMask?Body.bones(t):[],inner:.8-.45*S.soft/100,recog:S.recog,tol:S.tol/100,skinOnly:S.skinOnly,debug:showMask&&!full&&S.recog>0&&!exporting&&!off};
  Engine.draw(D);if(warps.length)prove(D);
  watch();
  overlay(t);
}
const hsize=()=>{const r=cv.getBoundingClientRect();return r.width?W/r.width:1;};
function handles(g){
  const c=Math.cos(g.ang),s=Math.sin(g.ang),o=26*hsize();
  return {rx:{x:g.cx+c*g.rx,y:g.cy+s*g.rx},ry:{x:g.cx-s*g.ry,y:g.cy+c*g.ry},rot:{x:g.cx+s*(g.ry+o),y:g.cy-c*(g.ry+o)}};
}
function overlay(t){
  octx.clearRect(0,0,W,H);
  if(full||exporting||comparing||sliding||(!video.paused))return;
  const px=hsize();
  for(const it of S.items){
    const on=it.id===selId;if(!on&&!(tab==='shape'&&it.kind==='warp'))continue;
    const g=geom(it,t);if(!on&&it.a!=null&&span(it,t)<.1)continue;octx.save();octx.globalAlpha=.3+.7*g.o;octx.translate(g.cx,g.cy);octx.rotate(g.ang);
    octx.lineWidth=(on?1.6:1.1)*px;octx.strokeStyle=on?'rgba(255,255,255,.95)':'rgba(255,255,255,.7)';octx.setLineDash(on?[]:[5*px,5*px]);
    octx.beginPath();
    if(it.kind==='muscle'){octx.rect(-g.rx,-g.ry,2*g.rx,2*g.ry);octx.moveTo(0,-g.ry);octx.lineTo(0,g.ry);octx.lineWidth=px;octx.strokeStyle='rgba(255,255,255,.5)';}
    else octx.ellipse(0,0,g.rx,g.ry,0,0,7);
    octx.stroke();octx.restore();
    if(on){const h=handles(g);octx.setLineDash([]);for(const k of ['rx','ry','rot']){octx.beginPath();octx.arc(h[k].x,h[k].y,8*px,0,7);octx.fillStyle=k==='rot'?'#ff6b4e':'#fff';octx.fill();octx.lineWidth=1.2*px;octx.strokeStyle='rgba(0,0,0,.6)';octx.stroke();}}
  }
  octx.setLineDash([]);
  if(newPrev){octx.strokeStyle='#fff';octx.lineWidth=1.6*px;octx.beginPath();octx.arc(newPrev.x,newPrev.y,newPrev.r,0,7);octx.stroke();}
}
const fmt=t=>{t=Math.max(0,t||0);return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');};
function loop(){
  requestAnimationFrame(loop);
  if(!ready||video.readyState<2)return;
  if(!Wait.open)lookNow();headUI();if(bodyState==='done'&&!(tickC++%20))chip();
  if(!video.paused&&rvfc&&performance.now()-lastR<160)return;          // ya se dibuja con cada fotograma
  if(video.paused&&!drag&&!sliding&&!comparing&&!dirty.size&&++idle%4)return; // en reposo no gasta gráficos
  render();
}

/* ---------- Gestos sobre el vídeo ---------- */
const xy=e=>{const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width*W,y:(e.clientY-r.top)/r.height*H};};
const local=(g,p)=>{const c=Math.cos(g.ang),s=Math.sin(g.ang),x=p.x-g.cx,y=p.y-g.cy;return {x:c*x+s*y,y:-s*x+c*y};};
const inside=(it,g,p)=>{const q=local(g,p),u=q.x/g.rx,v=q.y/g.ry;return it.kind==='muscle'?Math.abs(u)<=1&&Math.abs(v)<=1:u*u+v*v<=1;};
const fingers=new Map();let lastTap=0;
const grab=e=>{try{cv.setPointerCapture(e.pointerId);}catch(_){}e.preventDefault();};
cv.addEventListener('pointerdown',e=>{
  if(!ready||exporting)return;const p=xy(e);
  p.sx=e.clientX;p.sy=e.clientY;fingers.set(e.pointerId,p);
  if(full){const f=[...fingers.values()];drag=f.length===2?{type:'view',a:f[0],b:f[1],v:{...V}}:f.length===1?{type:'pan',tap:performance.now(),sx:e.clientX,sy:e.clientY,v:{...V}}:drag;return grab(e);}
  if(fingers.size===2&&sel()&&tool==='none'){const [a,b]=[...fingers.values()];drag={type:'pinch',a,b,g0:geo(geom(sel(),curT()))};return grab(e);}
  if(fingers.size===2){if(drag&&drag.type==='paint')rebuildPaint();newPrev=null;const [a,b]=[...fingers.values()];drag={type:'view',a,b,v:{...V}};return grab(e);}
  if(fingers.size>1)return;
  if(tool==='new'){drag={type:'new',x:p.x,y:p.y};newPrev={...p,r:4};return grab(e);}
  if(tool==='body'||tool==='bg'){sample(p);return e.preventDefault();}
  if(tool==='paint'){
    if(!video.paused)video.pause();
    const k=tileAt(p);if(k<0)return say('Un momento: estoy reconociendo tu cuerpo para que el trazo te siga.');
    const g=tileGeom(k,curT()),R=brush.size*hsize();drag={type:'paint',s:{k,m:brush.mode,a:brush.power,w:+(R/g.rx).toFixed(4),h:+(R/g.ry).toFixed(4),p:toLocal(p,k)}};drawLive();return grab(e);
  }
  const it=sel(),hit=20*hsize();
  if(it){
    const g=geo(geom(it,curT())),h=handles(g),dc=Math.hypot(p.x-g.cx,p.y-g.cy);
    // en zonas pequeñas las asas quedan juntas: gana la más cercana, y el centro siempre mueve
    let type=null,bd=hit;for(const k of ['rot','rx','ry']){const d=Math.hypot(p.x-h[k].x,p.y-h[k].y);if(d<=bd&&d<dc*.7){bd=d;type=k;}}
    if(!type&&(inside(it,g,p)||dc<=hit))type='move';
    if(type){video.pause();into(it);drag={type,start:p,g0:g};return grab(e);}
  }
  const hitIt=!it&&!bodyView&&[...S.items].reverse().find(q=>{const g=geom(q,curT());return (!q.pin||g.o>.1)&&inside(q,g,p);});
  if(hitIt){const w=hitIt.kind==='warp'?'shape':'muscle';if(tab!==w)setTab(w);pick(hitIt.id);}
  else{
    if(performance.now()-lastTap<320&&V.k>1){V.k=1;V.x=V.y=0;fitView();}lastTap=performance.now();
    if(V.k>1){drag={type:'pan',sx:e.clientX,sy:e.clientY,v:{...V}};return grab(e);}
  }
});
function drawLive(){const k=drag.s.k;pl.globalCompositeOperation='copy';pl.drawImage(tCtx(k).canvas,0,0);pl.globalCompositeOperation='source-over';strokeOn(pl,drag.s);Engine.tile(k,pLive);dirty.delete(k);}
cv.addEventListener('pointermove',e=>{
  if(fingers.has(e.pointerId)){const q=xy(e);q.sx=e.clientX;q.sy=e.clientY;fingers.set(e.pointerId,q);}if(!drag)return;
  if(drag.type==='pan'){V.x=drag.v.x+e.clientX-drag.sx;V.y=drag.v.y+e.clientY-drag.sy;return fitView();}
  if(drag.type==='view'){
    if(fingers.size<2)return;const [a,b]=[...fingers.values()],A=drag.a,B=drag.b,r=stage.getBoundingClientRect(),ox=r.left+r.width/2,oy=r.top+r.height/2;
    V.k=clamp(drag.v.k*Math.hypot(b.sx-a.sx,b.sy-a.sy)/(Math.hypot(B.sx-A.sx,B.sy-A.sy)||1),1,6);const q=V.k/drag.v.k;
    V.x=(a.sx+b.sx)/2-ox-((A.sx+B.sx)/2-ox-drag.v.x)*q;V.y=(a.sy+b.sy)/2-oy-((A.sy+B.sy)/2-oy-drag.v.y)*q;return fitView();
  }
  const p=xy(e);
  if(drag.type==='new'){newPrev={x:drag.x,y:drag.y,r:Math.max(4,Math.hypot(p.x-drag.x,p.y-drag.y))};return;}
  if(drag.type==='paint'){for(const q of (e.getCoalescedEvents?e.getCoalescedEvents():[e])){const l=toLocal(xy(q),drag.s.k),P=drag.s.p,n=P.length;if(Math.hypot((l[0]-P[n-2])*W,(l[1]-P[n-1])*H)>3)P.push(+l[0].toFixed(4),+l[1].toFixed(4));}drawLive();return;}
  const it=sel();if(!it)return;const g=drag.g0,n={...g};
  if(drag.type==='pinch'){
    if(fingers.size<2)return;const [a,b]=[...fingers.values()],A=drag.a,B=drag.b;
    const d0=Math.hypot(B.x-A.x,B.y-A.y)||1,k=clamp(Math.hypot(b.x-a.x,b.y-a.y)/d0,.2,6),da=Math.atan2(b.y-a.y,b.x-a.x)-Math.atan2(B.y-A.y,B.x-A.x);
    const c=Math.cos(da)*k,s=Math.sin(da)*k,mx=(A.x+B.x)/2,my=(A.y+B.y)/2,x=g.cx-mx,y=g.cy-my;
    n.cx=(a.x+b.x)/2+c*x-s*y;n.cy=(a.y+b.y)/2+s*x+c*y;n.rx=Math.max(8,g.rx*k);n.ry=Math.max(8,g.ry*k);n.ang=g.ang+da;
  }else{
    const q=local(g,p);
    if(drag.type==='move'){n.cx+=p.x-drag.start.x;n.cy+=p.y-drag.start.y;}
    else if(drag.type==='rx')n.rx=Math.max(8,Math.abs(q.x));
    else if(drag.type==='ry')n.ry=Math.max(8,Math.abs(q.y));
    else n.ang=Math.atan2(p.y-g.cy,p.x-g.cx)+Math.PI/2;
  }
  put(it,n);
});
function up(e){
  fingers.delete(e.pointerId);if(!drag)return;const d=drag;drag=null;if(d.type==='view'||d.type==='pan'){if(d.tap&&performance.now()-d.tap<350&&Math.hypot(e.clientX-d.sx,e.clientY-d.sy)<9)chrome(document.body.classList.contains('quiet'));if(V.k<1.05){V.k=1;V.x=V.y=0;fitView();}return;}
  if(d.type==='new'){
    const p=xy(e);let r=Math.hypot(p.x-d.x,p.y-d.y);if(r<10*hsize())r=Math.min(W,H)*.1;newPrev=null;
    const t=curT(),D=video.duration||1,a=t<.5||t>D-.5?0:t,it={id:nextId++,kind:'warp',aW:30,aH:0,aG:0,part:null,pin:true,a,b:D,see:'a',kf:[{t,cx:d.x,cy:d.y,rx:r,ry:r,ang:0}]};
    beginEdit();S.items.push(it);selId=it.id;setTool('none');commit();resolve();refresh();say(a?'Se queda fija en este punto, desde aquí hasta el final.':'Se queda fija en este punto todo el vídeo.');
  }else if(d.type==='paint'){S.strokes.push(d.s);strokeOn(tCtx(d.s.k),d.s);dirty.add(d.s.k);commit();refresh();}
  else{commit();refresh();}
}
cv.addEventListener('pointerup',up);
cv.addEventListener('pointercancel',e=>{fingers.delete(e.pointerId);if(drag&&drag.type==='paint'){drag=null;rebuildPaint();}else if(drag){drag=null;newPrev=null;commit();}});
function seekTo(t){return new Promise(res=>{
  let done=false;const fin=()=>{if(done)return;done=true;clearTimeout(to);video.removeEventListener('seeked',sk);res();};
  const sk=()=>requestAnimationFrame(()=>requestAnimationFrame(fin)),to=setTimeout(fin,1500);video.addEventListener('seeked',sk);video.currentTime=t;});}

/* ---------- Vídeo ---------- */
/* vuelve a la portada: carga cancelada o vídeo que no se puede abrir */
function leave(){
  Wait.close();Body.stop();filmRun++;ready=false;bodyState='load';$('chip').hidden=true;$('cvbox').hidden=true;$('heroMsg').textContent='';
  if(video.src){URL.revokeObjectURL(video.src);video.pause();video.removeAttribute('src');video.load();}document.body.classList.add('start');Hero.go();renew();
}
/* la app instalada puede quedarse abierta días con una versión antigua: en la portada, si hay otra más nueva, se recarga sola */
async function renew(){
  const idle=()=>!window.claude&&!document.hidden&&document.body.classList.contains('start')&&$('fotoApp').hidden&&$('resume').hidden&&!Wait.open;if(!idle()||location.protocol!=='https:'&&location.hostname!=='127.0.0.1')return;
  try{const v=+((await(await fetch('index.html',{cache:'no-store'})).text()).match(/app\.js\?v=(\d+)/)||[])[1];if(v>VER&&idle()&&sessionStorage.renew!==String(v)){sessionStorage.renew=v;location.reload();}}catch(e){}
}
document.addEventListener('visibilitychange',renew);$('ver').textContent='Versión '+VER;
$('wX').onclick=()=>Wait.cancel();addEventListener('resize',()=>Wait.resize());
$('file').addEventListener('change',e=>{
  const f=e.target.files[0];if(!f)return;if(exporting)return;
  if(video.src)URL.revokeObjectURL(video.src);ready=false;reopening=false;$('heroMsg').textContent='';$('toast').classList.add('off');Wait.start(leave);
  video.src=URL.createObjectURL(f);video.muted=true;video.load();
  // iOS no entrega fotogramas hasta que el vídeo se ha reproducido un instante
  const p=video.play();if(p)p.then(()=>{video.pause();video.currentTime=0;}).catch(()=>{}).finally(()=>{video.muted=false;});
  e.target.value='';
});
video.addEventListener('error',()=>{if(video.src){leave();$('heroMsg').textContent='Este vídeo no se puede abrir en el navegador. Prueba con otro formato (MP4).';}});
video.addEventListener('loadedmetadata',()=>{
  if(reopening){reopening=false;return;}
  if(!video.videoWidth){leave();$('heroMsg').textContent='No se ha encontrado imagen en ese archivo.';return;}
  const s=Math.min(1,1920/Math.max(video.videoWidth,video.videoHeight));W=Math.round(video.videoWidth*s)&~1;H=Math.round(video.videoHeight*s)&~1;
  gcv.width=cv.width=ov.width=W;gcv.height=cv.height=ov.height=H;Engine.size(W,H);healthy();
  const keep={recog:S.recog,gloss:S.gloss,skinOnly:S.skinOnly};S={...fresh(),...keep};past=[];future=[];lastJ=JSON.stringify(S);selId=-1;blob=null;Body.stop();bodyState='load';loadF=0;
  rebuildPaint();$('cvbox').hidden=false;document.body.classList.remove('start');Hero.stop();bodyView=false;V.k=1;V.x=V.y=0;fitView();{const u=video.src;makeFilm(u).then(()=>{if(video.src===u)startBody(u);});}chip();
  ready=true;histUI();setTab(tab);icon();
});
const icon=()=>$('playIcon').setAttribute('d',video.paused?'M8 5.200v13.600a1 1 0 0 0 1.500.86l11-6.800a1 1 0 0 0 0-1.720l-11-6.800A1 1 0 0 0 8 5.200Z':'M7 4.500h3v15H7ZM14 4.500h3v15h-3Z');
video.addEventListener('play',icon);video.addEventListener('pause',icon);
video.addEventListener('ended',()=>{icon();if(exporting)stopRec();});
$('play').onclick=()=>{if(exporting)return;if(video.paused)video.play().catch(()=>{});else video.pause();};
$('seek').oninput=e=>{if(exporting||!video.duration)return;video.pause();video.currentTime=video.duration*e.target.value/1000;};
$('seek').onchange=e=>e.target.blur();

/* ---------- Exportar ---------- */
let rec=null,chunks=[],blob=null,ext='mp4',ac=null,srcNode=null,dest=null,wake=null,aborted=false;
function mime(){
  if(!window.MediaRecorder)return null;
  for(const [m,x] of [['video/mp4;codecs=avc1.640028,mp4a.40.2','mp4'],['video/mp4','mp4'],['video/webm;codecs=vp9,opus','webm'],['video/webm;codecs=vp8,opus','webm'],['video/webm','webm']])if(MediaRecorder.isTypeSupported(m))return [m,x];
  return null;
}
let blobJ='';
function expUI(){
  const used=S.items.length||S.strokes.length||Object.values(S.auto).some(v=>v),busy=!exporting&&used&&(bodyState==='load'||bodyState==='run'||Body.pending());
  const done=blob&&blobJ===lastJ&&!exporting;
  $('expT').textContent=exporting?'Creando tu vídeo':done?'Tu vídeo está listo':'Guardar el vídeo';
  if(!exporting)$('expStatus').textContent=done?(blob.size/1048576).toFixed(1)+' MB, con sonido':'Se crea a velocidad real: tarda lo que dura el vídeo. No salgas de la app mientras tanto.';
  if(busy)$('expStatus').textContent=bodyState==='run'?'Termino de reconocer tu cuerpo para que todo te siga: '+Math.round(Body.frac*100)+' %':bodyState==='load'?'Preparando el reconocimiento del cuerpo…':'Ajustando los músculos a tu piel…';
  $('export').disabled=!!busy;if(busy){clearTimeout(expUI.t);expUI.t=setTimeout(()=>{if($('exp').open&&!exporting)expUI();},350);}
  $('expBar').hidden=!exporting;$('save').hidden=!done;$('export').hidden=!!done;$('export').textContent=exporting?'Cancelar':'Crear vídeo';$('export').classList.toggle('alt',exporting);$('expClose').hidden=exporting;
}
$('toExport').onclick=()=>{if(!need())return;video.pause();expUI();$('exp').showModal();};
$('expClose').onclick=()=>$('exp').close();
$('exp').addEventListener('cancel',e=>{if(exporting)e.preventDefault();});
$('exp').onclick=e=>{if(e.target===$('exp')&&!exporting)$('exp').close();};
const expSay=(t,w)=>{$('expStatus').textContent=t;$('expStatus').style.color=w?'#ff9c85':'';};
$('export').onclick=async()=>{
  if(exporting){aborted=true;return stopRec();}
  if(!need())return;const m=mime();if(!m||!gcv.captureStream)return expSay('Este navegador no puede crear vídeos desde la página.',true);
  ext=m[1];setTool('none');selId=-1;video.pause();
  // sonido por Web Audio: en iPhone el vídeo no ofrece captureStream
  let audio=[];
  try{
    if(!ac){ac=new (window.AudioContext||window.webkitAudioContext)();srcNode=ac.createMediaElementSource(video);srcNode.connect(ac.destination);dest=ac.createMediaStreamDestination();srcNode.connect(dest);}
    ac.resume();audio=dest.stream.getAudioTracks();
  }catch(e){}
  exporting=true;aborted=false;histUI();refresh();expSay('Preparando…');expUI();$('play').disabled=$('seek').disabled=true;
  try{wake=await navigator.wakeLock.request('screen');}catch(e){}
  await seekTo(0);
  const st=new MediaStream([...gcv.captureStream(30).getVideoTracks(),...audio]);chunks=[];blob=null;
  const end=()=>{exporting=false;$('play').disabled=$('seek').disabled=false;histUI();try{wake&&wake.release();}catch(e){}wake=null;expUI();};
  try{rec=new MediaRecorder(st,{mimeType:m[0],videoBitsPerSecond:clamp(W*H*7,4e6,16e6)});}catch(e){end();return expSay('No se pudo empezar a grabar: '+e.message,true);}
  rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data);};
  rec.onstop=()=>{if(aborted){end();return expSay('Cancelado. Puedes volver a crearlo cuando quieras.');}
    blob=chunks.length?new Blob(chunks,{type:m[0].split(';')[0]}):null;blobJ=lastJ;end();if(!blob)expSay('El vídeo salió vacío. Inténtalo otra vez.',true);};
  rec.start(1000);
  try{await video.play();}catch(e){aborted=true;stopRec();return expSay('El navegador ha bloqueado la reproducción.',true);}
  const tick=()=>{if(!exporting)return;const q=Math.round(video.currentTime/(video.duration||1)*100);expSay(q+' %');$('expBar').firstElementChild.style.width=q+'%';setTimeout(tick,250);};tick();
};
function stopRec(){video.pause();if(rec&&rec.state!=='inactive')setTimeout(()=>{if(rec.state!=='inactive')rec.stop();},120);}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&exporting){aborted=true;stopRec();}});
$('save').onclick=async()=>{
  if(!blob)return;const name='video-editado.'+ext;
  if(window.claude&&window.claude.use){
    let d=null;try{d=await window.claude.use('downloads');}catch(e){}
    if(!d)return expSay('Aquí no se puede guardar. Usa la app instalada.',true);
    try{await d.save({filename:name,data:blob});expSay('Guardado.');}catch(e){expSay(e&&e.code==='declined'?'Guardado cancelado.':'No se pudo guardar ('+((e&&e.code)||'error')+').',true);}
    return;
  }
  const f=new File([blob],name,{type:blob.type});
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]});}catch(e){if(e.name!=='AbortError')dl(f,name);}return;}
  dl(f,name);
};
function dl(f,name){const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);}

/* ---------- Altura en la app instalada ----------
   En iPhone, los iconos creados con la barra translúcida dejan una franja inferior del alto de la barra
   en la que no se puede dibujar: se le da el color del panel y no se duplica el margen de abajo. */
function fitScreen(){
  const s=navigator.standalone||matchMedia('(display-mode:standalone)').matches,port=innerHeight>innerWidth,full=port?Math.max(screen.width,screen.height):Math.min(screen.width,screen.height);
  const p=el('div');p.style.cssText='position:fixed;top:0;height:env(safe-area-inset-top,0px)';document.body.append(p);const top=p.offsetHeight;p.remove();
  document.documentElement.classList.toggle('corto',!!s&&top>20&&full-innerHeight>20);
}
fitScreen();addEventListener('resize',fitScreen);

/* ---------- Encaje y zoom ---------- */
const V={k:1,x:0,y:0};
function fitView(){
  const r=stage.getBoundingClientRect();if(!W||!r.width)return;const s=Math.min(r.width/W,r.height/H),w=W*s,h=H*s,b=$('cvbox');
  b.style.width=w+'px';b.style.height=h+'px';V.k=clamp(V.k,1,6);
  const mx=Math.max(0,(w*V.k-r.width)/2)+(V.k>1?r.width*.15:0),my=Math.max(0,(h*V.k-r.height)/2)+(V.k>1?r.height*.15:0);
  V.x=clamp(V.x,-mx,mx);V.y=clamp(V.y,-my,my);
  $('unzoom').hidden=V.k<=1;$('unzoom').textContent=V.k.toFixed(1).replace('.',',')+'×';
  b.style.transform=V.k>1?`translate(${V.x}px,${V.y}px) scale(${V.k})`:'none';
}
$('unzoom').onclick=()=>{V.k=1;V.x=V.y=0;fitView();};
new ResizeObserver(()=>{fitView();drawFilm();}).observe(stage);

/* ---------- Tira de fotogramas ---------- */
let frames=[],filmRun=0;
function drawFilm(){
  const c=$('film'),r=c.getBoundingClientRect(),d=Math.min(2,devicePixelRatio||1);if(!r.width)return;
  c.width=r.width*d;c.height=r.height*d;const x=c.getContext('2d'),n=frames.length;if(!n)return;
  const w=c.width/n;frames.forEach((f,i)=>{if(!f)return;const s=Math.max(w/f.width,c.height/f.height),a=w/s,b=c.height/s;x.drawImage(f,(f.width-a)/2,(f.height-b)*.35,a,b,i*w,0,w+1,c.height);});
}
async function makeFilm(url){
  const run=++filmRun,v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';v.src=url;frames=[];drawFilm();
  const wait=(e,ms)=>new Promise(r=>{const f=()=>{clearTimeout(t);v.removeEventListener(e,f);r();},t=setTimeout(f,ms);v.addEventListener(e,f);});
  try{
    await wait('loadeddata',4000);try{await v.play();v.pause();}catch(e){}
    const n=clamp(Math.round($('film').getBoundingClientRect().width/36),6,14);frames=new Array(n).fill(null);
    for(let i=0;i<n;i++){
      if(run!==filmRun)return;while(exporting)await new Promise(r=>setTimeout(r,400));
      const p=wait('seeked',1500);v.currentTime=(i+.5)/n*(v.duration||1);await p;
      const c=document.createElement('canvas'),k=100/Math.max(1,v.videoHeight);c.width=Math.max(1,v.videoWidth*k);c.height=100;c.getContext('2d').drawImage(v,0,0,c.width,c.height);frames[i]=c;drawFilm();if(url===video.src)Wait.opening((i+1)/n,c);
    }
  }catch(e){}finally{v.removeAttribute('src');v.load();}
}
function headUI(){
  const d=video.duration||0,p=d?clamp(video.currentTime/d,0,1):0;$('head').style.left=p*100+'%';if(document.activeElement!==$('seek')||!video.paused)$('seek').value=Math.round(p*1000);
  $('tlabel').textContent=fmt(video.currentTime)+' / '+fmt(d);laneUI(p);
  const it=sel(),ks=it&&it.kf.length>1&&d?it.kf.map(k=>k.t/d*100):[],K=$('keys');
  if(K.dataset.k!==String(ks)){K.dataset.k=String(ks);K.replaceChildren(...ks.map(x=>{const i=el('i');i.style.left=x+'%';return i;}));}
}

/* ---------- Línea de cada zona en el tiempo ---------- */
const lane=$('lane'),bar=$('bar');let trim=null;
function laneUI(p){
  const d=video.duration||0,it=sel(),L=tab==='shape'&&d&&!exporting?S.items.filter(i=>i.a!=null):[],on=it&&it.a!=null,k=!L.length?'':(on?'s'+it.id:'t')+L.map(i=>[i.id,i.a,i.b]).join('|')+d;
  $('head2').style.left=p*100+'%';if(lane.dataset.k===k)return;lane.dataset.k=k;lane.hidden=!L.length;if(!L.length)return;
  bar.hidden=!on;$('lines').replaceChildren(...(on?[]:L).map((i,n)=>{const e=el('i');e.style.cssText=`left:${i.a/d*100}%;width:${(i.b-i.a)/d*100}%;top:${(n+.5)/L.length*100}%`;return e;}));
  if(!on)return;bar.style.left=it.a/d*100+'%';bar.style.width=(it.b-it.a)/d*100+'%';$('barT').textContent=whole(it)?'Todo el vídeo':secs(it.a)+' – '+secs(it.b);
  for(const [id,v] of [['gripA',it.a],['gripB',it.b]]){const g=$(id);g.setAttribute('aria-valuemin',0);g.setAttribute('aria-valuemax',d.toFixed(1));g.setAttribute('aria-valuenow',v.toFixed(1));g.setAttribute('aria-valuetext',secs(v));}
}
function trimTo(it,k,v,o){
  const d=video.duration,m=least();
  if(k==='a')it.a=clamp(v,0,it.b-m);else if(k==='b')it.b=clamp(v,it.a+m,d);else{const l=o.b-o.a;it.a=clamp(v,0,d-l);it.b=it.a+l;}
  video.currentTime=clamp(k==='b'?it.b:it.a,0,Math.max(0,d-.04));       // se ve el fotograma en el que empieza o acaba
}
bar.addEventListener('pointerdown',e=>{const it=sel();if(!it||exporting||trim)return;video.pause();trim={id:e.pointerId,k:e.target.dataset.k||'m',x:e.clientX,a:it.a,b:it.b,t:curT(),go:false};try{bar.setPointerCapture(e.pointerId);}catch(_){}e.preventDefault();});
bar.addEventListener('pointermove',e=>{
  if(!trim||e.pointerId!==trim.id)return;const it=sel();if(!it)return;const d=video.duration,w=lane.getBoundingClientRect().width,dx=e.clientX-trim.x;if(!trim.go&&Math.abs(dx)<4)return;trim.go=true;
  let v=(trim.k==='b'?trim.b:trim.a)+dx/w*d;for(const q of [0,d,trim.t])if(trim.k!=='m'&&Math.abs(v-q)<7/w*d){v=q;break;}      // imán: principio, final y donde estaba el vídeo
  trimTo(it,trim.k,v,trim);
});
for(const k of ['pointerup','pointercancel'])bar.addEventListener(k,e=>{if(!trim||e.pointerId!==trim.id)return;const go=trim.go;trim=null;if(go){commit();refresh();}});
bar.addEventListener('keydown',e=>{const it=sel(),k=e.target.dataset.k,q={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];if(!it||!k||!q)return;e.preventDefault();video.pause();trimTo(it,k,it[k]+q*.1);commit();refresh();});

/* ---------- Pantalla completa ---------- */
let quietT=0;
/* muestra los controles y, si se está reproduciendo, los esconde al rato */
function chrome(on){clearTimeout(quietT);document.body.classList.toggle('quiet',!on);if(on&&full)quietT=setTimeout(()=>{if(full&&!video.paused&&!comparing)document.body.classList.add('quiet');else if(full)chrome(true);},2600);}
function setFull(on){if(on&&!need())return;full=on;document.body.classList.toggle('full',on);V.k=1;V.x=V.y=0;video.loop=on;chrome(true);if(on){say('');video.play().catch(()=>{});}else{clearTimeout(quietT);video.pause();}requestAnimationFrame(()=>{fitView();drawFilm();render();});}
$('toFull').onclick=()=>setFull(true);$('fullX').onclick=()=>setFull(false);
addEventListener('keydown',e=>{if(e.key==='Escape'&&full)setFull(false);});
for(const i of ['play','seek','cmp'])$(i).addEventListener('pointerdown',()=>{if(full)chrome(true);});

/* ---------- Volver al inicio ---------- */
window.Ask=(t,p,yes,go)=>{$('askT').textContent=t;$('askP').textContent=p;$('askYes').textContent=yes;$('askYes').onclick=()=>{$('ask').close();go();};$('ask').showModal();};
$('askNo').onclick=()=>$('ask').close();window.Download=dl;
$('home').onclick=()=>{if(exporting)return;video.pause();const used=S.items.length||S.strokes.length||Object.values(S.auto).some(v=>v);if(used&&!blob)Ask('¿Salir sin guardar?','Se pierden los cambios de este vídeo.','Salir',leave);else leave();};

/* ---------- Ver el original ---------- */
{const c=$('cmp');let t0=0;
 const on=e=>{e.preventDefault();t0=performance.now();comparing=true;c.classList.add('held');$('badge').hidden=false;try{c.setPointerCapture(e.pointerId);}catch(_){}};
 const off=()=>{if(!comparing)return;comparing=false;c.classList.remove('held');$('badge').hidden=true;if(performance.now()-t0<220)say('Mantén pulsado «Original» para ver el vídeo sin cambios.');};
 c.addEventListener('pointerdown',on);for(const k of ['pointerup','pointercancel','blur'])c.addEventListener(k,off);
 c.addEventListener('contextmenu',e=>e.preventDefault());c.addEventListener('touchstart',e=>e.preventDefault(),{passive:false});
 c.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat)on(e);});c.addEventListener('keyup',off);}

/* ---------- Portada ---------- */
Hero.start($('hero'),c=>{ // sin WebGL: el torso de siempre, dibujado en 2D
 c.className='plain';let a=-.5,q=0;const size=()=>{const h=Math.min(760,innerHeight*.78*Math.min(1.5,devicePixelRatio||1));c.height=Math.round(h);c.width=Math.round(h*.66);Engine.hero(c,a);};
 size();c.onpointermove=e=>{if(e.pointerType==='mouse'||e.buttons){const r=c.getBoundingClientRect();a=clamp(((e.clientX-r.left)/r.width-.5)*2.6,-1.4,1.4);if(!q)q=requestAnimationFrame(()=>{q=0;if(!ready)Engine.hero(c,a);});}};});

/* ---------- Arranque ---------- */
guard(cv);
try{Engine.init(cv);setTab('muscle');requestAnimationFrame(loop);}catch(e){say('Error de gráficos: '+e.message,true);}
if('serviceWorker' in navigator&&!window.claude&&(location.protocol==='https:'||location.hostname==='127.0.0.1'))navigator.serviceWorker.register('sw.js').catch(()=>{});
window.__app={VER,state:()=>S,size:()=>[W,H],view:V,render,geom,tileGeom,get body(){return bodyState;}};
})();

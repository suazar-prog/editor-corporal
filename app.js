/* Interfaz, historial, zonas, pincel, seguimiento y exportación */
'use strict';
(function(){
const $=id=>document.getElementById(id);
const video=$('vid'),cv=$('cv'),ov=$('ov'),stage=$('stage'),octx=ov.getContext('2d');
let W=0,H=0,ready=false,exporting=false,tracking=false,cancelTrack=false,comparing=false,sliding=false;
let tab='shape',tool='none',selId=-1,nextId=1,drag=null,newPrev=null,lm=null,hasMask=false;
let detOn=false,detBusy=false,detReady=false,needPose=true,pose=null,markIdx=-1,marks=[];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const clone=o=>JSON.parse(JSON.stringify(o));

/* ---------- Estado (todo lo que se puede deshacer) ---------- */
const AUTO0={waist:0,chest:0,shL:0,shR:0,arL:0,arR:0,waistY:0};
const fresh=()=>({items:[],auto:{...AUTO0},link:true,soft:50,prot:70,tol:50,light:0,gloss:55,skinOnly:true,recog:1,body:[],bg:[],strokes:[],paintKf:null,pts:null});
let S=fresh();
const brush={mode:'s',size:16,power:26};
let past=[],future=[],lastJ=JSON.stringify(S);
function commit(){
  const j=JSON.stringify(S);if(j===lastJ)return;
  past.push(lastJ);if(past.length>80)past.shift();future=[];lastJ=j;histUI();
}
function jump(from,to){
  if(!from.length||tracking||exporting)return;
  to.push(lastJ);lastJ=from.pop();S=JSON.parse(lastJ);
  if(!S.items.some(i=>i.id===selId))selId=-1;
  rebuildPaint();refresh();histUI();
}
const undo=()=>jump(past,future),redo=()=>jump(future,past);
function histUI(){$('undo').disabled=!past.length||tracking||exporting;$('redo').disabled=!future.length||tracking||exporting;}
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
if(rvfc){const f=(n,m)=>{mediaT=m.mediaTime;video.requestVideoFrameCallback(f);};video.requestVideoFrameCallback(f);}
const curT=()=>(video.paused||!rvfc)?video.currentTime:mediaT;

/* ---------- Geometría y fotogramas clave ---------- */
const geo=g=>({cx:g.cx,cy:g.cy,rx:g.rx,ry:g.ry,ang:g.ang});
function at(kf,t){
  const n=kf.length;if(n===1||t<=kf[0].t)return kf[0];if(t>=kf[n-1].t)return kf[n-1];
  let a=0,b=n-1;while(b-a>1){const m=(a+b)>>1;if(kf[m].t<=t)a=m;else b=m;}
  const p=kf[a],q=kf[b],u=(t-p.t)/Math.max(1e-6,q.t-p.t),m=(x,y)=>x+(y-x)*u;
  const d=Math.atan2(Math.sin(q.ang-p.ang),Math.cos(q.ang-p.ang));
  return {cx:m(p.cx,q.cx),cy:m(p.cy,q.cy),rx:m(p.rx,q.rx),ry:m(p.ry,q.ry),ang:p.ang+d*u};
}
/* it.follow: ''=fija, 'auto'=seguida, 'man'=a mano */
function put(it,g){
  const t=curT(),k=it.kf;
  if(!it.follow){it.kf=[{t:0,...geo(g)}];return;}
  if(it.follow==='auto'&&t>=k[0].t-.05&&t<=k[k.length-1].t+.05){
    // en una zona seguida, corregirla aquí la corrige en todo el recorrido
    const o=at(k,t),fx=g.rx/o.rx,fy=g.ry/o.ry,da=g.ang-o.ang,c=Math.cos(o.ang),s=Math.sin(o.ang),dx=g.cx-o.cx,dy=g.cy-o.cy;
    const lx=(c*dx+s*dy)/o.rx,ly=(-s*dx+c*dy)/o.ry;
    it.kf=k.map(q=>{const C=Math.cos(q.ang),D=Math.sin(q.ang),X=lx*q.rx,Y=ly*q.ry;return {t:q.t,cx:q.cx+C*X-D*Y,cy:q.cy+D*X+C*Y,rx:q.rx*fx,ry:q.ry*fy,ang:q.ang+da};});
    return;
  }
  const r={t,...geo(g)},i=k.findIndex(q=>Math.abs(q.t-t)<.12);
  const c=k.slice();if(i>=0)c[i]=r;else{c.push(r);c.sort((a,b)=>a.t-b.t);}it.kf=c;
}
const sel=()=>S.items.find(i=>i.id===selId)||null;
const idT=()=>({cx:W/2,cy:H/2,rx:W/2,ry:H/2,ang:0});
const paintG=t=>S.paintKf?at(S.paintKf,t):idT();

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
  r.oninput=()=>{let v=+r.value;if(cur.min<0&&Math.abs(v)<=2){v=0;r.value=0;}sliding=!cur.keep;cur.set(v);show();};
  r.onchange=()=>{sliding=false;commit();};
  for(const k of ['pointerup','pointercancel'])r.addEventListener(k,()=>{sliding=false;});
  host.append(strip,dial);sync();syncs.push(sync);
}
function toggle(label,get,set){const c=el('input');c.type='checkbox';c.id='t-'+label.replace(/\W+/g,'-');const l=el('label','chk',label,c);c.onchange=()=>{set(c.checked);};const s=()=>{c.checked=get();};s();syncs.push(s);return l;}
function header(t,state,live,back){const h=el('div','hd');if(back){const b=btn('',back,'','back');b.setAttribute('aria-label','Volver');h.append(b);}h.append(el('h2','',t));if(state)h.append(el('span',live?'live':'',state));return h;}
const pLight=()=>({key:'light',label:'Luz',orb:1,min:-180,max:180,unit:'°',hint:'Ponla donde está en tu vídeo: 0° es desde arriba',...bind(()=>S,'light')});
const pGloss=()=>({key:'gloss',label:'Brillo',min:0,max:100,hint:'Bájalo para un acabado más mate',...bind(()=>S,'gloss')});

/* ---------- Paneles ---------- */
const DEF={
 warp:[['aW','Ensanchar','Hacia la izquierda, estrecha',-100,100],['aH','Alargar','Hacia la izquierda, acorta',-100,100],['aG','Agrandar','En todas direcciones',-100,100]],
 muscle:[['k','Definición','Entre 15 y 40 suele parecer natural',0,100],['detail','Realzar','Acentúa tu músculo real: lo más natural',0,100],['soft','Suavidad','Líneas más difusas',0,100],['turn','Giro','Mueve la línea central si estás de lado',-100,100]]
};
const AUTO=[['waist','Cintura','Hacia la derecha, estrecha'],['chest','Pecho','Más o menos volumen'],['shL','Hombro izq.','Izquierda de la pantalla','shR'],['shR','Hombro der.','Derecha de la pantalla','shL'],['arL','Brazo izq.','Izquierda de la pantalla','arR'],['arR','Brazo der.','Derecha de la pantalla','arL']];
let bodyView=false,rebuilt='';
const nameOf=it=>{const L=S.items.filter(q=>q.kind===it.kind&&q.tpl===it.tpl),n=L.indexOf(it)+1;return it.kind==='warp'?'Zona '+n:Engine.TPL[it.tpl].name+(L.length>1?' '+n:'');};
const pick=id=>{selId=id;setTool('none');refresh();};
function followActs(o){
  const a=[btn('Seguir',()=>runTrack([o.target]),o.mode?'':'hot','follow')];
  if(o.manual&&!o.mode)a.push(btn('A mano',o.manual,'','hand'));
  if(o.mode)a.push(btn('Dejar fija',o.fix,'','pin'));return a;
}
function editItem(P,it){
  const kind=it.kind;
  P.append(header(nameOf(it),it.follow==='auto'?'Sigue el movimiento':it.follow==='man'?'Animada a mano: '+it.kf.length+(it.kf.length===1?' punto':' puntos'):'Fija',!!it.follow,()=>pick(-1)));
  const list=DEF[kind].map(([key,label,hint,min,max])=>({key,label,hint,min,max,...bind(()=>sel()||it,key)}));
  if(kind==='warp')list.push({key:'soft',label:'Borde',hint:'Transición más suave con el resto',min:0,max:100,...bind(()=>S,'soft')});else list.push(pLight(),pGloss());
  params(P,kind,list);
  const A=el('div','acts');
  A.append(...followActs({target:it.id,mode:it.follow,
    manual:()=>{const z=sel(),g=at(z.kf,curT());z.follow='man';z.kf=[{t:curT(),...geo(g)}];commit();refresh();say('Ve a otro momento del vídeo y recoloca la zona: se animará entre los puntos.');},
    fix:()=>{const z=sel(),g=at(z.kf,curT());z.follow='';z.kf=[{t:0,...geo(g)}];commit();refresh();}}));
  if(kind==='muscle')A.append(btn('Voltear',()=>{sel().flip*=-1;commit();},'','flip'));
  A.append(btn('Duplicar',()=>{
    const z=sel();if(S.items.filter(q=>q.kind===z.kind).length>=6)return say('Máximo 6 zonas de cada tipo.',true);
    const c=clone(z);c.id=nextId++;c.kf.forEach(k=>{k.cx+=W*.06;k.cy+=H*.03;});S.items.push(c);selId=c.id;commit();refresh();},'','dup'),
    btn('Borrar',()=>{S.items=S.items.filter(q=>q.id!==selId);selId=-1;commit();refresh();},'','del'));
  P.append(A);
}
const itemPills=kind=>{const s=el('div','strip');S.items.filter(i=>i.kind===kind).forEach(it=>s.append(btn(nameOf(it),()=>pick(it.id),'pill')));return s;};
const BUILD={
 shape(P){
  const it=sel();if(it&&it.kind==='warp')return editItem(P,it);
  if(bodyView){
    P.append(header('Cuerpo entero',detOn?'Detector activo':S.pts?'6 puntos':'',detOn,()=>{bodyView=false;refresh();}));
    if(detOn||S.pts){
      params(P,'auto',[...AUTO.map(([key,label,hint,pair])=>({key,label,hint,min:-100,max:100,get:()=>S.auto[key],set:v=>{S.auto[key]=v;if(pair&&S.link)S.auto[pair]=v;}})),
        {key:'waistY',label:'Altura',hint:'Dónde cae la cintura',min:-30,max:30,unit:'%',get:()=>S.auto.waistY,set:v=>{S.auto.waistY=v;}},{key:'prot',label:'Fondo',hint:'Protege lo que rodea al cuerpo',min:0,max:100,unit:'%',...bind(()=>S,'prot')}]);
      P.append(toggle('Izquierda y derecha a la vez',()=>S.link,v=>{S.link=v;commit();}),btn('Quitar',()=>{detOn=false;S.pts=null;S.auto={...AUTO0};commit();refresh();},'pill'));
    }else P.append(el('p','','Ajusta cintura, pecho, hombros y brazos de una vez. Necesita que se vea el cuerpo entero.'),
      el('div','row',btn('Detectar mi cuerpo',startDetector,'pill go'),btn('Marcar 6 puntos',startMarks,'pill')));
    return;
  }
  const n=S.items.some(i=>i.kind==='warp');
  P.append(el('h2','ttl','Forma'),el('p','','Dibuja una zona sobre tu cuerpo y ensánchala, afínala o alárgala.'),
    el('div','row',btn('Nueva zona',newZone,'pill'+(tool==='new'?' on':' go'),'plus'),btn('Cuerpo entero',()=>{bodyView=true;refresh();},'pill','body')));
  if(n)P.append(itemPills('warp'));
 },
 muscle(P){
  const it=sel();if(it&&it.kind==='muscle')return editItem(P,it);
  P.append(el('h2','ttl','Elige un músculo'));
  const s=el('div','strip');Engine.TPL.forEach((t,i)=>{const b=el('button','tpl'+(S.items.some(q=>q.tpl===i)?' used':''),thumbs[i],t.name);b.onclick=()=>addMuscle(i);s.append(b);});P.append(s);
  if(S.items.some(i=>i.kind==='muscle')){P.append(itemPills('muscle'));params(P,'light',[pLight(),pGloss()]);}
  P.append(toggle('Pintar solo sobre la piel',()=>S.skinOnly,v=>{S.skinOnly=v;commit();}));
 },
 brush(P){
  const g=el('div','seg');[['s','Sombra'],['l','Luz'],['e','Borrar']].forEach(([k,t])=>g.append(btn(t,()=>{brush.mode=k;if(ready)setTool('paint');refresh();},brush.mode===k?'on':'')));
  P.append(g);
  params(P,'brush',[{key:'size',label:'Grosor',hint:'Amplía con dos dedos para trazar con precisión',keep:1,min:4,max:70,...bind(()=>brush,'size')},{key:'power',label:'Intensidad',hint:'La sombra marca el surco; la luz, el músculo de al lado',keep:1,min:5,max:100,...bind(()=>brush,'power')},{...pLight(),keep:0,label:'Luz'}].slice(0,2));
  if(S.strokes.length){const A=el('div','acts');A.append(...followActs({target:'paint',mode:S.paintKf&&S.paintKf.length>1?'auto':'',fix:()=>{S.paintKf=[{t:0,...geo(paintG(curT()))}];commit();refresh();}}),
    btn('Vaciar',()=>{S.strokes=[];S.paintKf=null;rebuildPaint();commit();refresh();},'','del'));P.querySelector('.rings').append(A);}
 },
 body(P){
  const g=el('div','seg');[[1,'Colores'],[3,'Piel'],[2,'IA'],[0,'Nada']].forEach(([k,t])=>g.append(btn(t,()=>{S.recog=k;setTool('none');commit();refresh();},S.recog===k?'on':'')));
  P.append(el('h2','ttl','Qué es cuerpo y qué es fondo'),g,
    el('p','',{0:'Las zonas mueven todo lo que cae dentro, fondo incluido.',1:'Toca unos puntos de piel o ropa y otros del fondo. Así el fondo no se mueve ni se pinta.',2:detReady?'Usa la silueta del detector automático.':'Necesita el detector: actívalo en Forma, «Cuerpo entero».',3:'Reconoce la piel por su tono. La ropa cuenta como fondo.'}[S.recog]));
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
  const P=$('p-'+tab),keep=[...P.querySelectorAll('.strip')].map(s=>s.scrollLeft),key=tab+selId+bodyView,top=$('panel').scrollTop;
  syncs=[];P.textContent='';BUILD[tab](P);
  if(key===rebuilt){[...P.querySelectorAll('.strip')].forEach((s,i)=>{s.scrollLeft=keep[i]||0;});$('panel').scrollTop=top;}else $('panel').scrollTop=0;
  rebuilt=key;toolUI();
}
function toolUI(){stage.classList.toggle('marking',tool!=='none'||markIdx>=0);}
function setTool(t){tool=t;if(t!=='none'){video.pause();if(t!=='paint')markIdx=-1;}toolUI();}
function setTab(t){
  tab=t;for(const s of ['shape','muscle','brush','body'])$('p-'+s).hidden=s!==t;
  document.querySelectorAll('#tabs button').forEach(b=>{b.classList.toggle('cur',b.dataset.t===t);b.setAttribute('aria-current',b.dataset.t===t?'true':'false');});
  const it=sel();if(it&&!((t==='shape'&&it.kind==='warp')||(t==='muscle'&&it.kind==='muscle')))selId=-1;
  markIdx=-1;if(t!=='body')showMask=false;setTool(t==='brush'&&ready?'paint':'none');refresh();
}
document.querySelectorAll('#tabs button').forEach(b=>b.onclick=()=>{if(tab===b.dataset.t){selId=-1;bodyView=false;}setTab(b.dataset.t);});
const need=()=>{if(!ready){say('Primero elige un vídeo.',true);return false;}return !tracking&&!exporting;};
function newZone(){
  if(!need())return;if(S.items.filter(i=>i.kind==='warp').length>=6)return say('Máximo 6 zonas. Borra alguna.',true);
  selId=-1;setTool(tool==='new'?'none':'new');refresh();if(tool==='new')say('Arrastra sobre el cuerpo, empezando por el centro de la zona.',false,true);else say('');
}
function placeOn(L,id,nth){
  const ok=i=>L&&L[i]&&L[i].v>.4;if(!(ok(11)&&ok(12)&&ok(23)&&ok(24)))return null;
  const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2}),s=mid(L[11],L[12]),h=mid(L[23],L[24]),t={x:h.x-s.x,y:h.y-s.y};
  const len=Math.hypot(t.x,t.y),sw=Math.hypot(L[11].x-L[12].x,L[11].y-L[12].y),ang=Math.atan2(t.y,t.x)-Math.PI/2;
  const T=(u,rx,ry)=>({cx:s.x+t.x*u,cy:s.y+t.y*u,rx,ry,ang});
  if(id==='abs')return T(.66,sw*.34,len*.32);if(id==='vline')return T(.76,sw*.46,len*.33);
  if(id==='chest')return T(.2,sw*.5,len*.19);if(id==='back')return T(.36,sw*.54,len*.42);
  const [si,ei,hi]=nth%2?[12,14,24]:[11,13,23];
  if(id==='delt')return {cx:L[si].x,cy:L[si].y+sw*.08,rx:sw*.18,ry:sw*.24,ang};
  if((id==='biceps'||id==='triceps')&&ok(ei)){const a={x:L[ei].x-L[si].x,y:L[ei].y-L[si].y},al=Math.hypot(a.x,a.y);return {cx:L[si].x+a.x*.58,cy:L[si].y+a.y*.58,rx:al*.24,ry:al*.4,ang:Math.atan2(a.y,a.x)-Math.PI/2};}
  if(id==='quads')return {cx:L[hi].x,cy:L[hi].y+len*.45,rx:sw*.22,ry:len*.42,ang:0};
  return null;
}
function addMuscle(i){
  if(!need())return;if(S.items.filter(q=>q.kind==='muscle').length>=6)return say('Máximo 6 zonas de músculo. Borra alguna.',true);
  video.pause();const t=Engine.TPL[i],nth=S.items.filter(q=>q.tpl===i).length,m=Math.min(W,H)*1.15;
  const g=placeOn(landmarks(),t.id,nth)||{cx:W/2+nth*W*.08,cy:H/2,rx:t.rx*m,ry:t.ry*m,ang:0};
  const it={id:nextId++,kind:'muscle',tpl:i,k:30,detail:25,soft:45,turn:0,flip:nth%2?-1:1,follow:'',kf:[{t:0,...g}]};
  S.items.push(it);selId=it.id;setTool('none');commit();refresh();
  say('Arrástralo a su sitio. Ajusta el tamaño con las asas o con dos dedos.');
}

/* ---------- Pincel ---------- */
const pCv=document.createElement('canvas'),pBase=document.createElement('canvas');let pc,pb,paintDirty=true;
const stamps={};
function stamp(mode,power){
  const k=mode+power;if(stamps[k])return stamps[k];
  const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);
  for(let i=0;i<=10;i++){const u=i/10,f=Math.exp(-u*u*4.2)-(u===1?Math.exp(-4.2):0),v=Math.round(255*power/100*f);
    g.addColorStop(u,mode==='e'?'rgb('+[0,0,0].map(()=>255-v)+')':mode==='s'?'rgb('+v+',0,0)':'rgb(0,'+v+',0)');}
  x.fillStyle=g;x.fillRect(0,0,64,64);return stamps[k]=c;
}
function strokeOn(c,s){
  const P=s.p,n=P.length/2,w=pCv.width,h=pCv.height;if(!n)return;
  const pts=[];for(let i=0;i<n;i++){const a=Math.max(0,i-2),b=Math.min(n-1,i+2);let x=0,y=0,k=0;const r=Math.min(i-a,b-i);for(let j=i-r;j<=i+r;j++){x+=P[j*2];y+=P[j*2+1];k++;}pts.push([(x/k*.5+.5)*w,(y/k*.5+.5)*h]);}
  let L=0;for(let i=1;i<n;i++)L+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);
  const R=s.w*w/2,st=stamp(s.m,s.a);c.globalCompositeOperation=s.m==='e'?'multiply':'lighten';
  // extremos afinados: un trazo de grosor constante delata que está pintado
  const dot=(x,y,d)=>{const f=(s.m==='e'||L<R)?1:.35+.65*Math.min(1,Math.min(d,L-d)/Math.max(R*1.6,L*.28)),r=Math.max(1.2,R*f);c.drawImage(st,x-r,y-r,2*r,2*r);};
  if(n===1||L<1){dot(pts[0][0],pts[0][1],0);c.globalCompositeOperation='source-over';return;}
  let d=0,next=0;const step=Math.max(.7,R*.16);
  for(let i=1;i<n;i++){const [x0,y0]=pts[i-1],[x1,y1]=pts[i],l=Math.hypot(x1-x0,y1-y0);while(next<=d+l&&l>0){const u=(next-d)/l;dot(x0+(x1-x0)*u,y0+(y1-y0)*u,next);next+=step;}d+=l;}
  c.globalCompositeOperation='source-over';
}
function black(c){c.globalCompositeOperation='source-over';c.fillStyle='#000';c.fillRect(0,0,pCv.width,pCv.height);}
function rebuildPaint(){if(!pb)return;black(pb);S.strokes.forEach(s=>strokeOn(pb,s));pc.globalCompositeOperation='copy';pc.drawImage(pBase,0,0);pc.globalCompositeOperation='source-over';paintDirty=true;}
function sizePaint(){const k=Math.min(1,900/Math.max(W,H));for(const c of [pCv,pBase]){c.width=Math.round(W*k);c.height=Math.round(H*k);}pc=pCv.getContext('2d');pb=pBase.getContext('2d');rebuildPaint();}
function toLocal(p){const g=paintG(curT()),c=Math.cos(g.ang),s=Math.sin(g.ang),x=p.x-g.cx,y=p.y-g.cy;return [(c*x+s*y)/g.rx,(-s*x+c*y)/g.ry];}

/* ---------- Muestras de color ---------- */
const scr=document.createElement('canvas'),sctx=scr.getContext('2d',{willReadFrequently:true});
function sample(p){
  scr.width=7;scr.height=7;const k=video.videoWidth/W;
  sctx.drawImage(video,(p.x-3)*k,(p.y-3)*k,7*k,7*k,0,0,7,7);
  const d=sctx.getImageData(0,0,7,7).data;let r=0,g=0,b=0;for(let i=0;i<196;i+=4){r+=d[i];g+=d[i+1];b+=d[i+2];}
  const a=tool==='body'?S.body:S.bg;if(a.length>=6)a.shift();a.push([r,g,b].map(v=>+(v/49/255).toFixed(4)));commit();refresh();
}
const skinJs=(r,g,b)=>(-.169*r-.331*g+.5*b)<-.014&&(.5*r-.419*g-.081*b)>.022;
function colorBody(r,g,b){
  if(S.recog===1&&S.body.length){
    const D=c=>{const x=r-c[0],y=g-c[1],z=b-c[2],l=x*.299+y*.587+z*.114;return Math.hypot(x-l,y-l,z-l)+.5*Math.abs(l);};
    const m=a=>Math.min(9,...a.map(D));return S.bg.length?m(S.bg)*(.6+S.tol/100*1.2)>m(S.body):m(S.body)<.03+S.tol/100*.25;
  }
  return skinJs(r,g,b);
}

/* ---------- Dibujo ---------- */
const landmarks=()=>(detOn&&lm)||S.pts;
function autoZones(){
  const L=landmarks(),a=S.auto,out=[];if(!L)return out;
  const ok=i=>L[i]&&L[i].v>.4,cs=s=>clamp(s,.55,1.6);if(!(ok(11)&&ok(12)))return out;
  const s0=L[11],s1=L[12],sm={x:(s0.x+s1.x)/2,y:(s0.y+s1.y)/2},sw=Math.hypot(s0.x-s1.x,s0.y-s1.y);if(sw<8)return out;
  let t,len,ang;const hips=ok(23)&&ok(24);
  if(hips){t={x:(L[23].x+L[24].x)/2-sm.x,y:(L[23].y+L[24].y)/2-sm.y};len=Math.hypot(t.x,t.y);ang=Math.atan2(t.y,t.x)-Math.PI/2;}
  else{const l=s0.x<s1.x?s0:s1,r=l===s0?s1:s0;ang=Math.atan2(r.y-l.y,r.x-l.x);len=sw*1.5;t={x:-Math.sin(ang)*len,y:Math.cos(ang)*len};}
  const Z=(cx,cy,rx,ry,an,sx,sy)=>out.push({cx,cy,rx,ry,ang:an,sx:cs(sx),sy:cs(sy)});
  const wy=.62+a.waistY/100;
  if(a.waist&&hips)Z(sm.x+t.x*wy,sm.y+t.y*wy,sw*.95,len*.3,ang,1-a.waist*.003,1);
  if(a.chest){const f=1+a.chest*.0025;Z(sm.x+t.x*.26,sm.y+t.y*.26,sw*.8,len*.2,ang,f,f);}
  (s0.x<=s1.x?[[11,13,'shL','arL'],[12,14,'shR','arR']]:[[12,14,'shL','arL'],[11,13,'shR','arR']]).forEach(([si,ei,sk,ak])=>{
    const P=L[si];if(a[sk])Z(P.x,P.y,sw*.32,sw*.3,ang,1+a[sk]*.003,1);
    if(a[ak]&&ok(ei)){const v={x:L[ei].x-P.x,y:L[ei].y-P.y},al=Math.hypot(v.x,v.y);if(al>10)Z(P.x+v.x*.5,P.y+v.y*.5,al*.3,al*.5,Math.atan2(v.y,v.x)-Math.PI/2,1+a[ak]*.0035,1);}
  });
  return out.slice(0,6);
}
let maskDirty=false;const mCv=document.createElement('canvas'),mctx=mCv.getContext('2d');
function render(){
  const t=curT(),off=comparing&&!exporting;
  try{Engine.upload('v',video);}catch(e){return;}
  if(maskDirty){Engine.upload('m',mCv);maskDirty=false;}
  if(paintDirty){Engine.upload('p',pCv);paintDirty=false;}
  const warps=off?[]:autoZones(),muscles=[];
  if(!off)for(const it of S.items){
    const g=at(it.kf,t);
    if(it.kind==='warp'){const f=a=>1+a*.008;warps.push({...geo(g),free:1,sx:clamp(f(it.aW)*f(it.aG),.3,2.6),sy:clamp(f(it.aH)*f(it.aG),.3,2.6)});}
    else muscles.push({...geo(g),tile:it.tpl,k:it.k/100*1.7,turn:it.turn/100*.45,flip:it.flip,soft:it.soft/100,detail:it.detail/100*1.5});
  }
  const painting=!off&&(S.strokes.length||(drag&&drag.type==='paint'));
  Engine.draw({warps,muscles,paint:painting?paintG(t):null,shade:muscles.length>0||painting,body:S.body,bg:S.bg,light:S.light*Math.PI/180,gloss:S.gloss/55,
    prot:detOn?S.prot/100:0,hasMask:detOn&&hasMask,inner:.8-.45*S.soft/100,recog:S.recog,tol:S.tol/100,skinOnly:S.skinOnly,debug:showMask&&S.recog>0&&!exporting&&!off});
  overlay(t);
}
const hsize=()=>{const r=cv.getBoundingClientRect();return r.width?W/r.width:1;};
function handles(g){
  const c=Math.cos(g.ang),s=Math.sin(g.ang),o=26*hsize();
  return {rx:{x:g.cx+c*g.rx,y:g.cy+s*g.rx},ry:{x:g.cx-s*g.ry,y:g.cy+c*g.ry},rot:{x:g.cx+s*(g.ry+o),y:g.cy-c*(g.ry+o)}};
}
function overlay(t){
  octx.clearRect(0,0,W,H);
  if(exporting||comparing||sliding||(!video.paused&&!tracking))return;
  const px=hsize();
  for(const it of S.items){
    const on=it.id===selId;if(!on&&!(tab==='shape'&&it.kind==='warp'))continue;
    const g=at(it.kf,t);octx.save();octx.translate(g.cx,g.cy);octx.rotate(g.ang);
    octx.lineWidth=(on?1.6:1.1)*px;octx.strokeStyle=on?'rgba(255,255,255,.95)':'rgba(255,255,255,.7)';octx.setLineDash(on?[]:[5*px,5*px]);
    octx.beginPath();
    if(it.kind==='muscle'){octx.rect(-g.rx,-g.ry,2*g.rx,2*g.ry);octx.moveTo(0,-g.ry);octx.lineTo(0,g.ry);octx.lineWidth=px;octx.strokeStyle='rgba(255,255,255,.5)';}
    else octx.ellipse(0,0,g.rx,g.ry,0,0,7);
    octx.stroke();octx.restore();
    if(on){const h=handles(g);octx.setLineDash([]);for(const k of ['rx','ry','rot']){octx.beginPath();octx.arc(h[k].x,h[k].y,8*px,0,7);octx.fillStyle=k==='rot'?'#ff6b4e':'#fff';octx.fill();octx.lineWidth=1.2*px;octx.strokeStyle='rgba(0,0,0,.6)';octx.stroke();}}
  }
  octx.setLineDash([]);
  if(newPrev){octx.strokeStyle='#fff';octx.lineWidth=1.6*px;octx.beginPath();octx.arc(newPrev.x,newPrev.y,newPrev.r,0,7);octx.stroke();}
  if(markIdx>=0){octx.fillStyle='#fff';marks.forEach(p=>{octx.beginPath();octx.arc(p.x,p.y,6*px,0,7);octx.fill();});}
}
const fmt=t=>{t=Math.max(0,t||0);return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');};
function loop(){
  requestAnimationFrame(loop);
  if(!ready||video.readyState<2)return;
  if(detOn&&detReady&&!detBusy&&(needPose||!video.paused)){needPose=false;detBusy=true;pose.send({image:video}).catch(e=>say('Error del detector: '+e.message,true)).finally(()=>{detBusy=false;});}
  render();
  headUI();
}

/* ---------- Gestos sobre el vídeo ---------- */
const xy=e=>{const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width*W,y:(e.clientY-r.top)/r.height*H};};
const local=(g,p)=>{const c=Math.cos(g.ang),s=Math.sin(g.ang),x=p.x-g.cx,y=p.y-g.cy;return {x:c*x+s*y,y:-s*x+c*y};};
const inside=(it,g,p)=>{const q=local(g,p),u=q.x/g.rx,v=q.y/g.ry;return it.kind==='muscle'?Math.abs(u)<=1&&Math.abs(v)<=1:u*u+v*v<=1;};
const fingers=new Map();let lastTap=0;
const grab=e=>{try{cv.setPointerCapture(e.pointerId);}catch(_){}e.preventDefault();};
cv.addEventListener('pointerdown',e=>{
  if(!ready||exporting||tracking)return;const p=xy(e);
  if(markIdx>=0){e.preventDefault();return markPoint(p);}
  p.sx=e.clientX;p.sy=e.clientY;fingers.set(e.pointerId,p);
  if(fingers.size===2&&sel()&&tool==='none'){const [a,b]=[...fingers.values()];drag={type:'pinch',a,b,g0:geo(at(sel().kf,curT()))};return grab(e);}
  if(fingers.size===2){if(drag&&drag.type==='paint')rebuildPaint();newPrev=null;const [a,b]=[...fingers.values()];drag={type:'view',a,b,v:{...V}};return grab(e);}
  if(fingers.size>1)return;
  if(tool==='new'){drag={type:'new',x:p.x,y:p.y};newPrev={...p,r:4};return grab(e);}
  if(tool==='body'||tool==='bg'){sample(p);return e.preventDefault();}
  if(tool==='paint'){
    if(!video.paused)video.pause();
    drag={type:'paint',s:{m:brush.mode,a:brush.power,w:brush.size*hsize()/paintG(curT()).rx,p:toLocal(p)}};drawLive();return grab(e);
  }
  const it=sel(),hit=20*hsize();
  if(it){
    const g=geo(at(it.kf,curT())),h=handles(g),near=q=>Math.hypot(p.x-q.x,p.y-q.y)<=hit;
    const type=near(h.rot)?'rot':near(h.rx)?'rx':near(h.ry)?'ry':(inside(it,g,p)||near({x:g.cx,y:g.cy}))?'move':null;
    if(type){video.pause();drag={type,start:p,g0:g};return grab(e);}
  }
  const hitIt=[...S.items].reverse().find(q=>inside(q,at(q.kf,curT()),p));
  if(hitIt){selId=hitIt.id;const w=hitIt.kind==='warp'?'shape':'muscle';if(tab!==w)setTab(w);else refresh();}
  else{
    if(selId>=0){selId=-1;refresh();}
    if(performance.now()-lastTap<320&&V.k>1){V.k=1;V.x=V.y=0;fitView();}lastTap=performance.now();
    if(V.k>1){drag={type:'pan',sx:e.clientX,sy:e.clientY,v:{...V}};return grab(e);}
  }
});
function drawLive(){pc.globalCompositeOperation='copy';pc.drawImage(pBase,0,0);pc.globalCompositeOperation='source-over';strokeOn(pc,drag.s);paintDirty=true;}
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
  if(drag.type==='paint'){for(const q of (e.getCoalescedEvents?e.getCoalescedEvents():[e])){const l=toLocal(xy(q)),P=drag.s.p,n=P.length;if(Math.hypot((l[0]-P[n-2])*W,(l[1]-P[n-1])*H)>3)P.push(+l[0].toFixed(4),+l[1].toFixed(4));}drawLive();return;}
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
  fingers.delete(e.pointerId);if(!drag)return;const d=drag;drag=null;if(d.type==='view'||d.type==='pan'){if(V.k<1.05){V.k=1;V.x=V.y=0;fitView();}return;}
  if(d.type==='new'){
    const p=xy(e);let r=Math.hypot(p.x-d.x,p.y-d.y);if(r<10*hsize())r=Math.min(W,H)*.1;newPrev=null;
    const it={id:nextId++,kind:'warp',aW:30,aH:0,aG:0,follow:'',kf:[{t:0,cx:d.x,cy:d.y,rx:r,ry:r,ang:0}]};
    S.items.push(it);selId=it.id;setTool('none');commit();refresh();say('Ajusta la zona con las asas o con dos dedos.');
  }else if(d.type==='paint'){S.strokes.push(d.s);strokeOn(pb,d.s);commit();refresh();}
  else{commit();const it=sel();if(it&&it.follow==='man')refresh();}
}
cv.addEventListener('pointerup',up);
cv.addEventListener('pointercancel',e=>{fingers.delete(e.pointerId);if(drag&&drag.type==='paint'){drag=null;rebuildPaint();}else if(drag){drag=null;newPrev=null;commit();}});
/* ---------- Seguir el movimiento ---------- */
const gc=document.createElement('canvas'),gx=gc.getContext('2d',{willReadFrequently:true});let rgba=null;
function gray(){
  gx.drawImage(video,0,0,gc.width,gc.height);const d=gx.getImageData(0,0,gc.width,gc.height).data,n=gc.width*gc.height,o=new Float32Array(n);
  for(let i=0;i<n;i++)o[i]=d[i*4]*.299+d[i*4+1]*.587+d[i*4+2]*.114;rgba=d;return Engine.pyramid(o,gc.width,gc.height);
}
function seekTo(t){return new Promise(res=>{
  let mt=null,done=false;const fin=()=>{if(done)return;done=true;clearTimeout(to);video.removeEventListener('seeked',sk);res(mt==null?video.currentTime:mt);};
  const sk=()=>requestAnimationFrame(()=>requestAnimationFrame(fin)),to=setTimeout(fin,1500);
  if(rvfc)video.requestVideoFrameCallback((n,m)=>{mt=m.mediaTime;});
  video.addEventListener('seeked',sk);video.currentTime=t;});}
function strokeBox(){
  let a=1,b=1,c=-1,d=-1;for(const s of S.strokes)for(let i=0;i<s.p.length;i+=2){a=Math.min(a,s.p[i]);c=Math.max(c,s.p[i]);b=Math.min(b,s.p[i+1]);d=Math.max(d,s.p[i+1]);}
  return {x:(a+c)/2,y:(b+d)/2,rx:Math.max(.12,(c-a)/2+.05),ry:Math.max(.12,(d-b)/2+.05)};
}
async function runTrack(ids){
  if(!need())return;if(tracking)return;
  video.pause();tracking=true;cancelTrack=false;histUI();setTool('none');
  const D=video.duration,t0=clamp(video.currentTime,0,D),k=Math.min(1,400/Math.max(W,H));gc.width=Math.round(W*k);gc.height=Math.round(H*k);
  const bar=$('cancelTrack');bar.hidden=false;bar.onclick=()=>{cancelTrack=true;};say('Siguiendo el movimiento…',false,true);
  const jobs=ids.map(id=>{
    if(id==='paint'){const g=geo(paintG(t0)),b=strokeBox(),c=Math.cos(g.ang),s=Math.sin(g.ang);
      return {id,g0:g,again:!!S.paintKf&&S.paintKf.length>1,old:S.paintKf||[],reg:{cx:g.cx+c*b.x*g.rx-s*b.y*g.ry,cy:g.cy+s*b.x*g.rx+c*b.y*g.ry,rx:b.rx*g.rx,ry:b.ry*g.ry,ang:g.ang},out:[]};}
    const it=S.items.find(i=>i.id===id),g=geo(at(it.kf,t0));return {id,g0:g,again:it.follow==='auto',old:it.kf,reg:g,out:[]};
  });
  const fps=12,isBody=(x,y)=>{const i=(y*gc.width+x)*4;return colorBody(rgba[i]/255,rgba[i+1]/255,rgba[i+2]/255);};
  const move=(g,M)=>{const c=Engine.app(M,{x:g.cx*k,y:g.cy*k}),s=Math.hypot(M.a,M.b);return {cx:c.x/k,cy:c.y/k,rx:g.rx*s,ry:g.ry*s,ang:g.ang+Math.atan2(M.b,M.a)};};
  const small=g=>({cx:g.cx*k,cy:g.cy*k,rx:g.rx*k,ry:g.ry*k,ang:g.ang});
  let lost=null,noTex=false;const forwardOnly=jobs[0].again;
  const total=(D-t0)+(forwardOnly?0:t0);let doneT=0;
  async function pass(dir){
    const mt=await seekTo(t0);let prev=gray();
    const J=jobs.map(j=>({j,ref:prev,G:j.g0,Reg:j.reg,P:Engine.pick(prev,small(j.reg),isBody),M:{a:1,b:0,tx:0,ty:0},alive:true,weak:0}));
    J.forEach(o=>{if(o.P.length<8){o.alive=false;noTex=true;}else if(dir>0)o.j.out.push({t:mt,...o.G});});
    let t=t0;
    while(!cancelTrack&&J.some(o=>o.alive)){
      const nt=clamp(t+dir/fps,0,D-.001);if(Math.abs(nt-t)<1e-3)break;doneT+=Math.abs(nt-t);t=nt;
      const ft=await seekTo(t),cur=gray();
      for(const o of J)if(o.alive){
        const from=o.P.map(p=>Engine.app(o.M,p)),Q=from.map(p=>{const r=Engine.lk(prev,cur,p.x,p.y,p.x,p.y,4);return r&&r.err<14?r:null;});
        const r1=Engine.robust(o.P,Q,o.M);
        if(!r1){o.alive=false;if(!lost||dir>0)lost=t;continue;}
        o.M=r1.M;
        // se compara también con el fotograma de partida para no acumular deriva
        const Q2=o.P.map(p=>{const e=Engine.app(o.M,p),r=Engine.lk(o.ref,cur,p.x,p.y,e.x,e.y,1);return r&&r.err<12&&Math.hypot(r.x-e.x,r.y-e.y)<3?r:null;});
        const r2=Engine.robust(o.P,Q2,o.M);
        if(r2&&r2.n>=Math.max(8,o.P.length*.35)){o.M=r2.M;o.weak=0;}else o.weak++;
        o.j.out.push({t:ft,...move(o.G,o.M)});
        if(o.weak>3||r1.n<o.P.length*.35){
          const G=move(o.G,o.M),Reg=move(o.Reg,o.M),P=Engine.pick(cur,small(Reg),isBody);
          if(P.length>=8)Object.assign(o,{ref:cur,G,Reg,P,M:{a:1,b:0,tx:0,ty:0},weak:0});
        }
      }
      prev=cur;say('Siguiendo el movimiento… '+Math.min(99,Math.round(doneT/Math.max(.01,total)*100))+' %',false,true);
    }
  }
  try{
    await pass(1);if(!forwardOnly&&t0>.05&&!cancelTrack)await pass(-1);
    if(!cancelTrack)for(const j of jobs){
      if(j.out.length<2)continue;j.out.sort((a,b)=>a.t-b.t);
      let o=j.out.filter((q,i,a)=>!i||q.t-a[i-1].t>.004);
      o=o.map((q,i)=>{const a=o[Math.max(0,i-1)],b=o[Math.min(o.length-1,i+1)],f=n=>+((a[n]+2*q[n]+b[n])/4).toFixed(3);return {t:+q.t.toFixed(4),cx:f('cx'),cy:f('cy'),rx:f('rx'),ry:f('ry'),ang:+((a.ang+2*q.ang+b.ang)/4).toFixed(5)};});
      if(j.again)o=j.old.filter(q=>q.t<o[0].t-.01).concat(o);
      if(j.id==='paint')S.paintKf=o;else{const it=S.items.find(i=>i.id===j.id);if(it){it.kf=o;it.follow='auto';}}
    }
  }catch(e){say('No se pudo seguir: '+e.message,true);}
  bar.hidden=true;const c=cancelTrack;tracking=false;await seekTo(t0);commit();refresh();histUI();
  if(c)say('Seguimiento cancelado.');
  else if(noTex&&jobs.every(j=>j.out.length<2))say('Ahí no hay detalle suficiente para seguirlo. Agranda la zona o anímala a mano.',true);
  else if(lost!=null)say('Se perdió en '+fmt(lost)+'. Ve a ese punto, recoloca la zona y pulsa «Seguir».',true);
  else{say(ids.length>1?'Listo: todo sigue el movimiento.':'Listo: la zona sigue el movimiento.');return true;}
}

/* ---------- Detector automático (opcional) ---------- */
const CDN='https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/';
async function startDetector(){
  if(!need())return;if(detReady){detOn=true;needPose=true;return refresh();}
  say('Descargando el detector…',false,true);
  try{
    if(!window.Pose)await new Promise((ok,no)=>{const s=document.createElement('script');s.src=CDN+'pose.js';s.crossOrigin='anonymous';s.onload=ok;s.onerror=()=>no(new Error('sin conexión con el servidor'));document.head.append(s);});
    pose=new window.Pose({locateFile:f=>CDN+f});
    pose.setOptions({modelComplexity:1,smoothLandmarks:true,enableSegmentation:true,smoothSegmentation:true,minDetectionConfidence:.5,minTrackingConfidence:.5});
    pose.onResults(r=>{
      lm=r.poseLandmarks?r.poseLandmarks.map(p=>({x:p.x*W,y:p.y*H,v:p.visibility==null?1:p.visibility})):null;
      if(r.segmentationMask){mCv.width=W;mCv.height=H;mctx.globalCompositeOperation='source-over';mctx.drawImage(r.segmentationMask,0,0,W,H);
        mctx.globalCompositeOperation='source-in';mctx.fillStyle='#fff';mctx.fillRect(0,0,W,H);mctx.globalCompositeOperation='destination-over';mctx.fillStyle='#000';mctx.fillRect(0,0,W,H);maskDirty=hasMask=true;}
    });
    await Promise.race([pose.initialize(),new Promise((_,no)=>setTimeout(()=>no(new Error('tarda demasiado')),40000))]);
    detReady=detOn=true;needPose=true;say('Detector activo.');
  }catch(e){say('El detector no se ha podido cargar aquí ('+e.message+'). Las zonas a mano no lo necesitan.',true);}
  refresh();
}
const ASK=['hombro izquierdo (de la pantalla)','hombro derecho','cadera izquierda','cadera derecha','codo izquierdo','codo derecho'],IDX=[11,12,23,24,13,14];
function startMarks(){if(!need())return;video.pause();setTool('none');selId=-1;marks=[];markIdx=0;toolUI();say('Toca: '+ASK[0]+'.',false,true);}
function markPoint(p){marks.push({x:p.x,y:p.y,v:1});markIdx++;
  if(markIdx<6)return say('Toca: '+ASK[markIdx]+'.',false,true);
  S.pts={};IDX.forEach((id,i)=>S.pts[id]=marks[i]);marks=[];markIdx=-1;commit();refresh();say('Puntos guardados. Ahora los músculos también se colocan solos.');}

/* ---------- Vídeo ---------- */
$('file').addEventListener('change',e=>{
  const f=e.target.files[0];if(!f)return;if(tracking||exporting)return;
  if(video.src)URL.revokeObjectURL(video.src);ready=false;say('Cargando vídeo…',false,true);
  video.src=URL.createObjectURL(f);video.muted=true;video.load();
  // iOS no entrega fotogramas hasta que el vídeo se ha reproducido un instante
  const p=video.play();if(p)p.then(()=>{video.pause();video.currentTime=0;}).catch(()=>{}).finally(()=>{video.muted=false;});
  e.target.value='';
});
video.addEventListener('error',()=>{if(video.src)say('Este vídeo no se puede abrir en el navegador. Prueba con otro formato (MP4).',true);});
video.addEventListener('loadedmetadata',()=>{
  if(!video.videoWidth)return say('No se ha encontrado imagen en ese archivo.',true);
  const s=Math.min(1,1920/Math.max(video.videoWidth,video.videoHeight));W=Math.round(video.videoWidth*s)&~1;H=Math.round(video.videoHeight*s)&~1;
  cv.width=ov.width=W;cv.height=ov.height=H;Engine.size(W,H);
  const keep={recog:S.recog,gloss:S.gloss};S={...fresh(),...keep};past=[];future=[];lastJ=JSON.stringify(S);selId=-1;lm=null;hasMask=false;blob=null;
  sizePaint();$('cvbox').hidden=false;document.body.classList.remove('start');bodyView=false;V.k=1;V.x=V.y=0;fitView();makeFilm(video.src);
  ready=true;needPose=true;histUI();setTab(tab);say('Amplía con dos dedos cuando lo necesites.');icon();
});
video.addEventListener('seeked',()=>{needPose=true;});
const icon=()=>$('playIcon').setAttribute('d',video.paused?'M8 5.200v13.600a1 1 0 0 0 1.500.86l11-6.800a1 1 0 0 0 0-1.720l-11-6.800A1 1 0 0 0 8 5.200Z':'M7 4.500h3v15H7ZM14 4.500h3v15h-3Z');
video.addEventListener('play',icon);video.addEventListener('pause',icon);
video.addEventListener('ended',()=>{icon();if(exporting)stopRec();});
$('play').onclick=()=>{if(exporting||tracking)return;if(video.paused)video.play().catch(()=>{});else video.pause();};
$('seek').oninput=e=>{if(exporting||tracking||!video.duration)return;video.pause();video.currentTime=video.duration*e.target.value/1000;};
$('seek').onchange=e=>e.target.blur();

/* ---------- Exportar ---------- */
let rec=null,chunks=[],blob=null,ext='mp4',ac=null,srcNode=null,dest=null,wake=null,aborted=false;
function mime(){
  if(!window.MediaRecorder)return null;
  for(const [m,x] of [['video/mp4;codecs=avc1.640028,mp4a.40.2','mp4'],['video/mp4','mp4'],['video/webm;codecs=vp9,opus','webm'],['video/webm;codecs=vp8,opus','webm'],['video/webm','webm']])if(MediaRecorder.isTypeSupported(m))return [m,x];
  return null;
}
let blobJ='';
const fixed=()=>[...S.items.filter(i=>!i.follow).map(i=>i.id),...(S.strokes.length&&!S.paintKf?['paint']:[])];
function expUI(){
  const loose=!exporting&&fixed().length>0;
  const done=blob&&blobJ===lastJ&&!exporting;
  $('expT').textContent=exporting?'Creando tu vídeo':done?'Tu vídeo está listo':'Guardar el vídeo';
  if(!exporting)$('expStatus').textContent=done?(blob.size/1048576).toFixed(1)+' MB, con sonido':'Se crea a velocidad real: tarda lo que dura el vídeo. No salgas de la app mientras tanto.';
  if(loose&&!done)$('expStatus').textContent='Hay cambios que están fijos: si te mueves en el vídeo, no te seguirán.';
  $('expFollow').hidden=!loose||!!done;
  $('expBar').hidden=!exporting;$('save').hidden=!done;$('export').hidden=!!done;$('export').textContent=exporting?'Cancelar':'Crear vídeo';$('export').classList.toggle('alt',exporting||(loose&&!done));if(loose&&!done)$('export').textContent='Crear así';$('expClose').hidden=exporting;
}
$('toExport').onclick=()=>{if(!need())return;video.pause();expUI();$('exp').showModal();};
$('expFollow').onclick=async()=>{$('exp').close();if(await runTrack(fixed())){expUI();$('exp').showModal();}};
$('expClose').onclick=()=>$('exp').close();
$('exp').addEventListener('cancel',e=>{if(exporting)e.preventDefault();});
$('exp').onclick=e=>{if(e.target===$('exp')&&!exporting)$('exp').close();};
const expSay=(t,w)=>{$('expStatus').textContent=t;$('expStatus').style.color=w?'#ff9c85':'';};
$('export').onclick=async()=>{
  if(exporting){aborted=true;return stopRec();}
  if(!need())return;const m=mime();if(!m||!cv.captureStream)return expSay('Este navegador no puede crear vídeos desde la página.',true);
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
  const st=new MediaStream([...cv.captureStream(30).getVideoTracks(),...audio]);chunks=[];blob=null;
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
      if(run!==filmRun)return;while(tracking||exporting)await new Promise(r=>setTimeout(r,400));
      const p=wait('seeked',1500);v.currentTime=(i+.5)/n*(v.duration||1);await p;
      const c=document.createElement('canvas'),k=100/Math.max(1,v.videoHeight);c.width=Math.max(1,v.videoWidth*k);c.height=100;c.getContext('2d').drawImage(v,0,0,c.width,c.height);frames[i]=c;drawFilm();
    }
  }catch(e){}finally{v.removeAttribute('src');v.load();}
}
function headUI(){
  const d=video.duration||0,p=d?clamp(video.currentTime/d,0,1):0;$('head').style.left=p*100+'%';if(document.activeElement!==$('seek')||!video.paused)$('seek').value=Math.round(p*1000);
  $('tlabel').textContent=fmt(video.currentTime)+' / '+fmt(d);
  // tramo del vídeo en el que la zona elegida está seguida
  const it=sel(),k=it?(it.follow==='auto'?it.kf:null):(tab==='brush'&&S.paintKf&&S.paintKf.length>1?S.paintKf:null),c=$('cover');c.hidden=!k||!d;
  if(k&&d){const a=k[0].t/d*100;c.style.left=a+'%';c.style.width=clamp(k[k.length-1].t/d*100-a,0,100-a)+'%';}
}

/* ---------- Ver el original ---------- */
{const c=$('cmp');let t0=0;
 const on=e=>{e.preventDefault();t0=performance.now();comparing=true;c.classList.add('held');$('badge').hidden=false;try{c.setPointerCapture(e.pointerId);}catch(_){}};
 const off=()=>{if(!comparing)return;comparing=false;c.classList.remove('held');$('badge').hidden=true;if(performance.now()-t0<220)say('Mantén pulsado «Original» para ver el vídeo sin cambios.');};
 c.addEventListener('pointerdown',on);for(const k of ['pointerup','pointercancel','blur'])c.addEventListener(k,off);
 c.addEventListener('contextmenu',e=>e.preventDefault());c.addEventListener('touchstart',e=>e.preventDefault(),{passive:false});
 c.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat)on(e);});c.addEventListener('keyup',off);}

/* ---------- Portada ---------- */
{const c=$('hero');let a=-.5,q=0;
 const size=()=>{const h=Math.min(760,innerHeight*.78*Math.min(1.5,devicePixelRatio||1));c.height=Math.round(h);c.width=Math.round(h*.66);Engine.hero(c,a);};
 size();c.onpointermove=e=>{if(e.pointerType==='mouse'||e.buttons){const r=c.getBoundingClientRect();a=clamp(((e.clientX-r.left)/r.width-.5)*2.6,-1.4,1.4);if(!q)q=requestAnimationFrame(()=>{q=0;if(!ready)Engine.hero(c,a);});}};}

/* ---------- Arranque ---------- */
cv.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;});
cv.addEventListener('webglcontextrestored',()=>{try{Engine.init(cv);paintDirty=true;maskDirty=hasMask;ready=!!W;}catch(e){say('Error de gráficos: '+e.message,true);}});
try{Engine.init(cv);setTab('muscle');requestAnimationFrame(loop);}catch(e){say('Error de gráficos: '+e.message,true);}
if('serviceWorker' in navigator&&!window.claude&&(location.protocol==='https:'||location.hostname==='127.0.0.1'))navigator.serviceWorker.register('sw.js').catch(()=>{});
window.__app={state:()=>S,size:()=>[W,H],view:V};
})();

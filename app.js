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
$('undo').onclick=undo;$('redo').onclick=redo;
addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey))return;const k=e.key.toLowerCase();
  if(k==='z'){e.preventDefault();e.shiftKey?redo():undo();}else if(k==='y'){e.preventDefault();redo();}
});
function say(t,warn){for(const id of ['status','expStatus']){$(id).textContent=t;$(id).classList.toggle('warn',!!warn);}}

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

/* ---------- Controles deslizantes ---------- */
function slider(host,o){
  const d=document.createElement('div');d.className='ctl';
  const l=document.createElement('label'),n=document.createElement('span'),b=document.createElement('b'),r=document.createElement('input');
  n.textContent=o.label;l.append(n,b);r.type='range';r.min=o.min;r.max=o.max;r.setAttribute('aria-label',o.label);
  const show=()=>{const v=o.get();b.textContent=(v>0&&o.min<0?'+':'')+v+(o.unit||'');};
  const sync=()=>{r.value=o.get();show();};
  r.oninput=()=>{sliding=true;o.set(+r.value);show();if(o.after)o.after();};
  r.onchange=()=>{sliding=false;commit();};
  r.addEventListener('pointerup',()=>{sliding=false;});r.addEventListener('pointercancel',()=>{sliding=false;});
  d.append(l,r);if(o.hint){const h=document.createElement('small');h.textContent=o.hint;d.append(h);}
  host.append(d);sync();return sync;
}
const bind=(o,k)=>({get:()=>o()[k],set:v=>{o()[k]=v;}});
const syncs=[];
[['light','Dirección de la luz',-180,180,'0 = desde arriba · negativo, izquierda · positivo, derecha','°'],['gloss','Brillo de la piel',0,100,'Bájalo para un acabado más mate','']]
  .forEach(([k,label,min,max,hint,unit])=>syncs.push(slider($('c-light'),{label,min,max,hint,unit,...bind(()=>S,k)})));
{const l=document.createElement('label');l.className='chk';const c=document.createElement('input');c.type='checkbox';l.append(c,'Pintar solo sobre la piel');
 c.onchange=()=>{S.skinOnly=c.checked;commit();};$('c-light').append(l);syncs.push(()=>{c.checked=S.skinOnly;});}
[['mode'],['size','Grosor',4,70,''],['power','Intensidad',5,100,'']].slice(1).forEach(([k,label,min,max])=>slider($('c-brush'),{label,min,max,...bind(()=>brush,k)}));
syncs.push(slider($('c-tol'),{label:'Tolerancia',min:0,max:100,hint:'Más alta: más cosas cuentan como cuerpo',...bind(()=>S,'tol')}));
const autoSync=[];
[['waist','Cintura','+ estrecha · − ensancha'],['chest','Pecho / torso',''],['shL','Hombro izquierdo (pantalla)','','shR'],['shR','Hombro derecho (pantalla)','','shL'],['arL','Brazo izquierdo (pantalla)','','arR'],['arR','Brazo derecho (pantalla)','','arL']]
  .forEach(([k,label,hint,pair])=>autoSync.push(slider($('c-auto'),{label,hint,min:-100,max:100,get:()=>S.auto[k],set:v=>{S.auto[k]=v;if(pair&&S.link)S.auto[pair]=v;},after:()=>autoSync.forEach(f=>f())})));
{const l=document.createElement('label');l.className='chk';const c=document.createElement('input');c.type='checkbox';l.append(c,'Izquierdo y derecho a la vez');
 c.onchange=()=>{S.link=c.checked;commit();};$('c-auto').append(l);autoSync.push(()=>{c.checked=S.link;});}
autoSync.push(slider($('c-auto'),{label:'Altura de la cintura',min:-30,max:30,unit:'%',get:()=>S.auto.waistY,set:v=>{S.auto.waistY=v;}}));
autoSync.push(slider($('c-auto'),{label:'Protección del fondo (con detector)',min:0,max:100,unit:'%',...bind(()=>S,'prot')}));

/* ---------- Paneles de zona ---------- */
const DEF={
 warp:[['aW','Ensanchar','+ más ancho · − más estrecho',-100,100],['aH','Alargar','+ más alto · − más bajo',-100,100],['aG','Agrandar todo','',-100,100]],
 muscle:[['k','Definición','Entre 15 y 40 suele parecer natural',0,100],['detail','Realzar tu músculo real','Acentúa las sombras que ya tienes; es lo más natural',0,100],['soft','Suavidad','',0,100],['turn','Giro del torso','Mueve la línea central si estás de lado',-100,100]]
};
const btn=(t,f,c)=>{const b=document.createElement('button');b.textContent=t;if(c)b.className=c;b.onclick=f;return b;};
function followUI(host,o){
  const f=document.createElement('div');f.className='follow';
  const n=document.createElement('p');n.className='note';n.style.margin='8px 0 0';
  n.textContent=o.mode==='auto'?'Sigue el movimiento. Si la recolocas, se corrige en todo el vídeo.':o.mode==='man'?'Animada a mano: '+o.n+(o.n===1?' punto.':' puntos.')+' Para el vídeo en otro momento y recolócala.':'Ahora está fija. Si te mueves en el vídeo, haz que te siga.';
  const r=document.createElement('div');r.className='row';
  r.append(btn(o.mode==='auto'?'Volver a seguir desde aquí':'Seguir movimiento',()=>runTrack([o.target]),o.mode?'':'primary'));
  if(o.manual&&o.mode!=='man')r.append(btn('Animar a mano',o.manual));
  if(o.mode)r.append(btn('Dejar fija',o.fix));
  f.append(n,r);host.append(f);
}
function refresh(){
  syncs.forEach(f=>f());autoSync.forEach(f=>f());
  for(const kind of ['warp','muscle']){
    const L=$('l-'+kind),C=$('c-'+kind);L.textContent='';C.textContent='';
    const list=S.items.filter(i=>i.kind===kind);
    list.forEach((it,i)=>{
      const b=btn(kind==='warp'?'Zona '+(i+1):Engine.TPL[it.tpl].name+(list.filter(q=>q.tpl===it.tpl).length>1?' '+(list.filter(q=>q.tpl===it.tpl).indexOf(it)+1):''),()=>{selId=selId===it.id?-1:it.id;setTool('none');refresh();},'chip'+(it.id===selId?' on':''));
      L.append(b);
    });
    const it=sel();if(!it||it.kind!==kind)continue;
    DEF[kind].forEach(([k,label,hint,min,max])=>slider(C,{label,hint,min,max,...bind(()=>sel()||it,k)}));
    if(kind==='warp')slider(C,{label:'Suavidad del borde',min:0,max:100,...bind(()=>S,'soft')});
    const r=document.createElement('div');r.className='row';
    if(kind==='muscle')r.append(btn('Voltear',()=>{sel().flip*=-1;commit();}));
    r.append(btn('Duplicar',()=>{
      const z=sel();if(S.items.filter(q=>q.kind===z.kind).length>=6)return say('Máximo 6 zonas de cada tipo.',true);
      const c=clone(z);c.id=nextId++;c.kf.forEach(k=>{k.cx+=W*.06;k.cy+=H*.03;});S.items.push(c);selId=c.id;commit();refresh();}),
      btn('Borrar',()=>{S.items=S.items.filter(q=>q.id!==selId);selId=-1;commit();refresh();}));
    C.append(r);
    followUI(C,{target:it.id,mode:it.follow,n:it.kf.length,
      manual:()=>{const z=sel(),g=at(z.kf,curT());z.follow='man';z.kf=[{t:curT(),...geo(g)}];commit();refresh();},
      fix:()=>{const z=sel(),g=at(z.kf,curT());z.follow='';z.kf=[{t:0,...geo(g)}];commit();refresh();}});
  }
  const P=$('c-paint');P.textContent='';
  if(S.strokes.length)followUI(P,{target:'paint',mode:S.paintKf?'auto':'',n:0,fix:()=>{
    // fija los trazos donde se ven ahora
    S.paintKf=[{t:0,...geo(paintG(curT()))}];commit();refresh();}});
  $('bClear').disabled=!S.strokes.length;
  document.querySelectorAll('#rseg button').forEach(b=>b.classList.toggle('on',+b.dataset.r===S.recog));
  $('colorTools').hidden=S.recog!==1;
  $('rnote').textContent={0:'Las zonas mueven todo lo que cae dentro, fondo incluido.',1:'Toca puntos de piel o ropa y puntos del fondo. Sin muestras, el músculo busca la piel solo y la forma mueve todo.',2:detReady?'Usa la silueta del detector automático.':'Necesita el detector: actívalo en Forma, en «Detección automática del cuerpo».',3:'Reconoce la piel por su tono, sin marcar nada. La ropa cuenta como fondo.'}[S.recog];
  [['swBody',S.body],['swBg',S.bg]].forEach(([id,arr])=>{const h=$(id);h.textContent='';arr.forEach((c,i)=>{
    const b=document.createElement('button');b.style.background='rgb('+c.map(v=>Math.round(v*255)).join(',')+')';b.setAttribute('aria-label','Quitar muestra');b.onclick=()=>{arr.splice(i,1);commit();refresh();};h.append(b);});});
  $('aOff').hidden=!(detOn||S.pts);$('c-auto').hidden=!(detOn||S.pts);
  toolUI();
}
function toolUI(){
  $('zNew').classList.toggle('on',tool==='new');$('tBody').classList.toggle('on',tool==='body');$('tBg').classList.toggle('on',tool==='bg');
  document.querySelectorAll('#bseg button').forEach(b=>b.classList.toggle('on',b.dataset.b===brush.mode));
  stage.classList.toggle('marking',tool!=='none'||markIdx>=0);
  cv.style.touchAction=(tool!=='none'||selId>=0||markIdx>=0)?'none':'pan-y';
}
function setTool(t){tool=t;if(t!=='none'){video.pause();if(t!=='paint')markIdx=-1;}toolUI();}
function setTab(t){
  if(tab!==t)document.querySelector('.right').scrollTop=0;
  tab=t;for(const s of ['shape','muscle','brush','body','export'])$('p-'+s).hidden=s!==t;
  document.querySelectorAll('#tabs button').forEach(b=>{b.classList.toggle('cur',b.dataset.t===t);b.setAttribute('aria-current',b.dataset.t===t?'true':'false');});
  const it=sel();if(it&&!((t==='shape'&&it.kind==='warp')||(t==='muscle'&&it.kind==='muscle')))selId=-1;
  markIdx=-1;setTool(t==='brush'&&ready?'paint':'none');refresh();
}
document.querySelectorAll('#tabs button').forEach(b=>b.onclick=()=>setTab(b.dataset.t));
document.querySelectorAll('#bseg button').forEach(b=>b.onclick=()=>{brush.mode=b.dataset.b;if(ready)setTool('paint');else toolUI();});
document.querySelectorAll('#rseg button').forEach(b=>b.onclick=()=>{S.recog=+b.dataset.r;setTool('none');commit();refresh();});
const need=()=>{if(!ready){say('Primero elige un vídeo.',true);return false;}return !tracking&&!exporting;};
$('zNew').onclick=()=>{if(!need())return;if(S.items.filter(i=>i.kind==='warp').length>=6)return say('Máximo 6 zonas. Borra alguna.',true);
  selId=-1;setTool(tool==='new'?'none':'new');refresh();if(tool==='new')say('Arrastra sobre el cuerpo, empezando por el centro de la zona.');};
$('tBody').onclick=()=>{if(need()){setTool(tool==='body'?'none':'body');say(tool==='body'?'Toca varios puntos de piel o ropa.':'');}};
$('tBg').onclick=()=>{if(need()){setTool(tool==='bg'?'none':'bg');say(tool==='bg'?'Toca varios puntos del fondo, cerca del cuerpo.':'');}};
$('bClear').onclick=()=>{S.strokes=[];S.paintKf=null;rebuildPaint();commit();refresh();};

/* ---------- Plantillas de músculo ---------- */
Engine.buildAtlas();
Engine.TPL.forEach((t,i)=>{
  const b=document.createElement('button');b.className='tpl';const c=document.createElement('canvas');Engine.thumb(c,i);
  b.append(c,t.name);b.onclick=()=>addMuscle(i);$('tpls').append(b);
});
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
  say('Encaja «'+t.name+'» sobre tu cuerpo: arrastra para mover, asas o dos dedos para ajustar.');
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
    prot:detOn?S.prot/100:0,hasMask:detOn&&hasMask,inner:.8-.45*S.soft/100,recog:S.recog,tol:S.tol/100,skinOnly:S.skinOnly,debug:$('dbg').checked&&S.recog>0&&!exporting&&!off});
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
    octx.lineWidth=(on?1.6:1.1)*px;octx.strokeStyle=on?'rgba(255,190,90,.95)':'rgba(255,255,255,.7)';octx.setLineDash(on?[]:[5*px,5*px]);
    octx.beginPath();
    if(it.kind==='muscle'){octx.rect(-g.rx,-g.ry,2*g.rx,2*g.ry);octx.moveTo(0,-g.ry);octx.lineTo(0,g.ry);octx.lineWidth=px;octx.strokeStyle='rgba(255,190,90,.65)';}
    else octx.ellipse(0,0,g.rx,g.ry,0,0,7);
    octx.stroke();octx.restore();
    if(on){const h=handles(g);octx.setLineDash([]);for(const k of ['rx','ry','rot']){octx.beginPath();octx.arc(h[k].x,h[k].y,8*px,0,7);octx.fillStyle=k==='rot'?'#fff':'#ffb454';octx.fill();octx.lineWidth=1.5*px;octx.strokeStyle='#000';octx.stroke();}}
  }
  octx.setLineDash([]);
  if(newPrev){octx.strokeStyle='#ffb454';octx.lineWidth=1.6*px;octx.beginPath();octx.arc(newPrev.x,newPrev.y,newPrev.r,0,7);octx.stroke();}
  if(markIdx>=0){octx.fillStyle='#ffb454';marks.forEach(p=>{octx.beginPath();octx.arc(p.x,p.y,6*px,0,7);octx.fill();});}
}
const fmt=t=>{t=Math.max(0,t||0);return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');};
function loop(){
  requestAnimationFrame(loop);
  if(!ready||video.readyState<2)return;
  if(detOn&&detReady&&!detBusy&&(needPose||!video.paused)){needPose=false;detBusy=true;pose.send({image:video}).catch(e=>say('Error del detector: '+e.message,true)).finally(()=>{detBusy=false;});}
  render();
  if(!exporting){const d=video.duration||0;if(d&&document.activeElement!==$('seek')||!video.paused)$('seek').value=Math.round(video.currentTime/d*1000);$('tlabel').textContent=fmt(video.currentTime)+' / '+fmt(d);}
}

/* ---------- Gestos sobre el vídeo ---------- */
const xy=e=>{const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width*W,y:(e.clientY-r.top)/r.height*H};};
const local=(g,p)=>{const c=Math.cos(g.ang),s=Math.sin(g.ang),x=p.x-g.cx,y=p.y-g.cy;return {x:c*x+s*y,y:-s*x+c*y};};
const inside=(it,g,p)=>{const q=local(g,p),u=q.x/g.rx,v=q.y/g.ry;return it.kind==='muscle'?Math.abs(u)<=1&&Math.abs(v)<=1:u*u+v*v<=1;};
const fingers=new Map();
const grab=e=>{try{cv.setPointerCapture(e.pointerId);}catch(_){}e.preventDefault();};
cv.addEventListener('pointerdown',e=>{
  if(!ready||exporting||tracking)return;const p=xy(e);
  if(markIdx>=0){e.preventDefault();return markPoint(p);}
  fingers.set(e.pointerId,p);
  if(fingers.size===2&&sel()&&tool==='none'){const [a,b]=[...fingers.values()];drag={type:'pinch',a,b,g0:geo(at(sel().kf,curT()))};return grab(e);}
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
  else if(selId>=0){selId=-1;refresh();}
});
function drawLive(){pc.globalCompositeOperation='copy';pc.drawImage(pBase,0,0);pc.globalCompositeOperation='source-over';strokeOn(pc,drag.s);paintDirty=true;}
cv.addEventListener('pointermove',e=>{
  if(fingers.has(e.pointerId))fingers.set(e.pointerId,xy(e));if(!drag)return;const p=xy(e);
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
  fingers.delete(e.pointerId);if(!drag)return;const d=drag;drag=null;
  if(d.type==='new'){
    const p=xy(e);let r=Math.hypot(p.x-d.x,p.y-d.y);if(r<10*hsize())r=Math.min(W,H)*.1;newPrev=null;
    const it={id:nextId++,kind:'warp',aW:30,aH:0,aG:0,follow:'',kf:[{t:0,cx:d.x,cy:d.y,rx:r,ry:r,ang:0}]};
    S.items.push(it);selId=it.id;setTool('none');commit();refresh();say('Ajusta la zona con las asas y mueve «Ensanchar».');
  }else if(d.type==='paint'){S.strokes.push(d.s);strokeOn(pb,d.s);commit();refresh();}
  else{commit();const it=sel();if(it&&it.follow==='man')refresh();}
}
cv.addEventListener('pointerup',up);
cv.addEventListener('pointercancel',e=>{fingers.delete(e.pointerId);if(drag&&drag.type==='paint'){drag=null;rebuildPaint();}else if(drag){drag=null;newPrev=null;commit();}});
{const c=$('cmp'),on=e=>{e.preventDefault();comparing=true;},off=()=>{comparing=false;};
 c.addEventListener('pointerdown',on);for(const k of ['pointerup','pointerleave','pointercancel','blur'])c.addEventListener(k,off);
 c.addEventListener('contextmenu',e=>e.preventDefault());
 c.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter')on(e);});c.addEventListener('keyup',off);}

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
  const bar=btn('Cancelar',()=>{cancelTrack=true;});bar.id='cancelTrack';$('status').after(bar);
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
      prev=cur;say('Siguiendo el movimiento… '+Math.min(99,Math.round(doneT/Math.max(.01,total)*100))+' %');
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
  bar.remove();const c=cancelTrack;tracking=false;await seekTo(t0);commit();refresh();histUI();
  if(c)say('Seguimiento cancelado.');
  else if(noTex&&jobs.every(j=>j.out.length<2))say('Ahí no hay detalle suficiente para seguirlo. Agranda la zona o anímala a mano.',true);
  else if(lost!=null)say('Se perdió en '+fmt(lost)+'. Ve a ese punto, recoloca la zona y pulsa «Volver a seguir desde aquí».',true);
  else say('Listo: la zona sigue el movimiento.');
}

/* ---------- Detector automático (opcional) ---------- */
const CDN='https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/';
$('aOn').onclick=async()=>{
  if(!need())return;if(detReady){detOn=true;needPose=true;return refresh();}
  $('aOn').disabled=true;say('Descargando el detector…');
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
  $('aOn').disabled=false;refresh();
};
$('aOff').onclick=()=>{detOn=false;S.pts=null;S.auto={...AUTO0};commit();refresh();};
const ASK=['hombro izquierdo (de la pantalla)','hombro derecho','cadera izquierda','cadera derecha','codo izquierdo','codo derecho'],IDX=[11,12,23,24,13,14];
$('mark').onclick=()=>{if(!need())return;video.pause();setTool('none');selId=-1;marks=[];markIdx=0;toolUI();say('Toca: '+ASK[0]+'.');};
function markPoint(p){marks.push({x:p.x,y:p.y,v:1});markIdx++;
  if(markIdx<6)return say('Toca: '+ASK[markIdx]+'.');
  S.pts={};IDX.forEach((id,i)=>S.pts[id]=marks[i]);marks=[];markIdx=-1;commit();refresh();say('Puntos guardados. Ahora los músculos también se colocan solos.');}

/* ---------- Vídeo ---------- */
$('file').addEventListener('change',e=>{
  const f=e.target.files[0];if(!f)return;if(tracking||exporting)return;
  if(video.src)URL.revokeObjectURL(video.src);ready=false;say('Cargando vídeo…');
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
  const keep={recog:S.recog,gloss:S.gloss};S={...fresh(),...keep};past=[];future=[];lastJ=JSON.stringify(S);selId=-1;lm=null;hasMask=false;blob=null;$('save').hidden=true;
  sizePaint();$('cvbox').hidden=false;$('empty').hidden=true;for(const i of ['play','seek','export','cmp'])$(i).disabled=false;
  ready=true;needPose=true;histUI();setTab(tab);say('Elige una herramienta abajo.');
});
video.addEventListener('seeked',()=>{needPose=true;});
const icon=()=>$('playIcon').setAttribute('d',video.paused?'M7 4v16l13-8Z':'M8 5v14M16 5v14');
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
$('export').onclick=async()=>{
  if(exporting){aborted=true;return stopRec();}
  if(!need())return;const m=mime();if(!m||!cv.captureStream)return say('Este navegador no puede crear vídeos desde la página.',true);
  ext=m[1];setTool('none');selId=-1;video.pause();
  // sonido por Web Audio: en iPhone el vídeo no ofrece captureStream
  let audio=[];
  try{
    if(!ac){ac=new (window.AudioContext||window.webkitAudioContext)();srcNode=ac.createMediaElementSource(video);srcNode.connect(ac.destination);dest=ac.createMediaStreamDestination();srcNode.connect(dest);}
    ac.resume();audio=dest.stream.getAudioTracks();
  }catch(e){}
  exporting=true;aborted=false;histUI();refresh();$('export').textContent='Cancelar';$('export').classList.remove('primary');$('save').hidden=true;$('play').disabled=$('seek').disabled=true;
  try{wake=await navigator.wakeLock.request('screen');}catch(e){}
  await seekTo(0);
  const st=new MediaStream([...cv.captureStream(30).getVideoTracks(),...audio]);chunks=[];blob=null;
  const end=()=>{exporting=false;$('export').textContent='Crear vídeo';$('export').classList.add('primary');$('play').disabled=$('seek').disabled=false;histUI();try{wake&&wake.release();}catch(e){}wake=null;};
  try{rec=new MediaRecorder(st,{mimeType:m[0],videoBitsPerSecond:clamp(W*H*7,4e6,16e6)});}catch(e){end();return say('No se pudo empezar a grabar: '+e.message,true);}
  rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data);};
  rec.onstop=()=>{end();if(aborted)return say('Creación cancelada.');
    blob=chunks.length?new Blob(chunks,{type:m[0].split(';')[0]}):null;if(!blob)return say('El vídeo salió vacío. Inténtalo otra vez.',true);
    $('save').hidden=false;$('export').classList.remove('primary');say('Vídeo creado ('+(blob.size/1048576).toFixed(1)+' MB).');};
  rec.start(1000);
  try{await video.play();}catch(e){aborted=true;stopRec();return say('El navegador ha bloqueado la reproducción.',true);}
  const tick=()=>{if(!exporting)return;say('Creando vídeo… '+Math.round(video.currentTime/(video.duration||1)*100)+' %');setTimeout(tick,400);};tick();
};
function stopRec(){video.pause();if(rec&&rec.state!=='inactive')setTimeout(()=>{if(rec.state!=='inactive')rec.stop();},120);}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&exporting){aborted=true;stopRec();}});
$('save').onclick=async()=>{
  if(!blob)return;const name='video-editado.'+ext;
  if(window.claude&&window.claude.use){
    let d=null;try{d=await window.claude.use('downloads');}catch(e){}
    if(!d)return say('Aquí no se puede guardar. Usa la app instalada.',true);
    try{await d.save({filename:name,data:blob});say('Guardado.');}catch(e){say(e&&e.code==='declined'?'Guardado cancelado.':'No se pudo guardar ('+((e&&e.code)||'error')+').',true);}
    return;
  }
  const f=new File([blob],name,{type:blob.type});
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]});}catch(e){if(e.name!=='AbortError')dl(f,name);}return;}
  dl(f,name);
};
function dl(f,name){const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);}

/* ---------- Arranque ---------- */
cv.addEventListener('webglcontextlost',e=>{e.preventDefault();ready=false;});
cv.addEventListener('webglcontextrestored',()=>{try{Engine.init(cv);paintDirty=true;maskDirty=hasMask;ready=!!W;}catch(e){say('Error de gráficos: '+e.message,true);}});
$('dbg').onchange=()=>{};
try{Engine.init(cv);setTab('shape');requestAnimationFrame(loop);}catch(e){say('Error de gráficos: '+e.message,true);}
if('serviceWorker' in navigator&&!window.claude&&(location.protocol==='https:'||location.hostname==='127.0.0.1'))navigator.serviceWorker.register('sw.js').catch(()=>{});
window.__app={state:()=>S,size:()=>[W,H]};
})();

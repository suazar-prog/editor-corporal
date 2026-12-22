/* Pantalla de la foto con IA */
'use strict';
{
const F=Foto,$=F.$,app=$('fotoApp'),cv=$('fCv'),x=cv.getContext('2d'),stage=$('fStage'),V={k:1,x:0,y:0};
let A=null,W=0,H=0,S=null,vers=[],cur=-1,ctl=null,zones=new Set(['all']),level='ath',agree=false,saved=true,comparing=false,toT=0;
const el=(t,c,s)=>{const e=document.createElement(t);if(c)e.className=c;if(s)e.textContent=s;return e;};
function say(t,warn,ms){clearTimeout(toT);const b=$('fToast');if(!t){b.classList.add('off');return;}b.firstElementChild.textContent=t;b.classList.toggle('warn',!!warn);b.classList.remove('off');toT=setTimeout(()=>b.classList.add('off'),ms||(warn?9000:5000));}
const pause=()=>new Promise(r=>setTimeout(r,40));

/* ---------- Visor ---------- */
function fit(){
  const r=stage.getBoundingClientRect(),b=$('fBox');if(!W||!r.width)return;const s=Math.min(r.width/W,r.height/H),w=W*s,h=H*s;b.style.width=w+'px';b.style.height=h+'px';
  V.k=F.cl(V.k,1,8);const mx=Math.max(0,(w*V.k-r.width)/2),my=Math.max(0,(h*V.k-r.height)/2);V.x=F.cl(V.x,-mx,mx);V.y=F.cl(V.y,-my,my);b.style.transform=V.k>1?`translate(${V.x}px,${V.y}px) scale(${V.k})`:'none';
}
new ResizeObserver(fit).observe(stage);
function show(){
  if(!A)return;const c=comparing||cur<0?A:vers[cur].c;if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}x.drawImage(c,0,0);
  $('fUndo').disabled=cur<0;$('fRedo').disabled=cur>=vers.length-1;$('fSave').disabled=cur<0;$('fCmp').disabled=cur<0;$('fInfo').textContent=cur<0?'Original':'Versión '+(cur+1)+' de '+vers.length;
  $('fGo').textContent=vers.length?'Crear otra versión':'Crear con IA';
}
{ // pellizco y arrastre
  const P=new Map();let d=null;
  stage.addEventListener('pointerdown',e=>{if(!A)return;P.set(e.pointerId,{x:e.clientX,y:e.clientY});try{stage.setPointerCapture(e.pointerId);}catch(_){}const p=[...P.values()];d=p.length===2?{q:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y),mx:(p[0].x+p[1].x)/2,my:(p[0].y+p[1].y)/2,v:{...V}}:p.length===1?{mx:e.clientX,my:e.clientY,v:{...V}}:null;});
  stage.addEventListener('pointermove',e=>{if(!d||!P.has(e.pointerId))return;P.set(e.pointerId,{x:e.clientX,y:e.clientY});const p=[...P.values()],r=stage.getBoundingClientRect(),ox=r.left+r.width/2,oy=r.top+r.height/2;
    if(p.length===2&&d.q){const q=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)/d.q;V.k=F.cl(d.v.k*q,1,8);const f=V.k/d.v.k;V.x=(p[0].x+p[1].x)/2-ox-(d.mx-ox-d.v.x)*f;V.y=(p[0].y+p[1].y)/2-oy-(d.my-oy-d.v.y)*f;fit();}
    else if(p.length===1&&!d.q){V.x=d.v.x+e.clientX-d.mx;V.y=d.v.y+e.clientY-d.my;fit();}});
  const up=e=>{P.delete(e.pointerId);d=null;if(P.size===1){const p=[...P.values()][0];d={mx:p.x,my:p.y,v:{...V}};}if(V.k<1.05){V.k=1;V.x=V.y=0;fit();}};stage.addEventListener('pointerup',up);stage.addEventListener('pointercancel',up);
}
{const c=$('fCmp');let t0=0;const on=e=>{if(c.disabled)return;e.preventDefault();t0=performance.now();comparing=true;c.classList.add('held');$('fBadge').hidden=false;try{c.setPointerCapture(e.pointerId);}catch(_){}show();},off=()=>{if(!comparing)return;comparing=false;c.classList.remove('held');$('fBadge').hidden=true;show();if(performance.now()-t0<220)say('Mantén pulsado «Original» para ver tu foto sin cambios.');};
 c.addEventListener('pointerdown',on);for(const k of['pointerup','pointercancel','lostpointercapture'])c.addEventListener(k,off);c.addEventListener('contextmenu',e=>e.preventDefault());c.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat)on(e);});c.addEventListener('keyup',off);}
$('fUndo').onclick=()=>{cur--;show();};$('fRedo').onclick=()=>{cur++;show();};

/* ---------- Opciones ---------- */
for(const[id,name]of F.ZONES){const b=el('button','pill',name);b.dataset.z=id;b.onclick=()=>{if(id==='all'){zones=new Set(['all']);}else{zones.delete('all');zones.has(id)?zones.delete(id):zones.add(id);if(!zones.size)zones.add('all');}opts();};$('fZones').append(b);}
for(const[id,name]of F.LEVELS){const b=el('button','',name);b.dataset.l=id;b.onclick=()=>{level=id;opts();};$('fLevel').append(b);}
function opts(){for(const b of $('fZones').children){const on=zones.has(b.dataset.z);b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);}for(const b of $('fLevel').children){const on=b.dataset.l===level;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);}$('fGo').disabled=!agree;$('fOk').checked=agree;}
$('fOk').onchange=e=>{agree=e.target.checked;opts();};opts();

/* ---------- Abrir y salir ---------- */
$('foto').addEventListener('change',async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;const u=URL.createObjectURL(f);$('heroMsg').textContent='';
  try{
    const i=await F.pic(u),q=Math.min(1,F.MAXE/Math.max(i.naturalWidth,i.naturalHeight));if(Math.min(i.naturalWidth,i.naturalHeight)<320)throw new Error('chica');
    W=Math.round(i.naturalWidth*q);H=Math.round(i.naturalHeight*q);if(Math.max(W/H,H/W)>2.9)throw new Error('larga');A=F.mk(W,H);const c=F.X(A,1);c.imageSmoothingQuality='high';c.drawImage(i,0,0,W,H);
  }catch(err){const m=err.message==='chica'?'Esa foto es muy pequeña. Prueba con una de más calidad.':err.message==='larga'?'Esa foto es demasiado alargada. Recórtala y vuelve a probar.':'No puedo abrir esa imagen. Prueba con otra foto.';if(app.hidden)$('heroMsg').textContent=m;else say(m,true);return;}finally{URL.revokeObjectURL(u);}
  S=null;vers=[];cur=-1;agree=false;saved=true;V.k=1;V.x=V.y=0;document.body.classList.remove('start');Hero.stop();app.hidden=false;opts();fit();show();say('');
});
function leave(){app.hidden=true;A=null;S=null;vers=[];cur=-1;cv.width=cv.height=1;document.body.classList.add('start');Hero.go();}
$('fBack').onclick=()=>{if(saved||!vers.length)return leave();Ask('¿Salir sin guardar?','Se pierden las versiones que has creado.','Salir',leave);};

/* ---------- Clave ---------- */
let after=null;
function keyDialog(msg,next){after=next||null;$('kMsg').textContent=msg||'';$('kMsg').hidden=!msg;$('kIn').value='';$('kDel').hidden=!F.store.get('openai');$('kDlg').showModal();}
$('kSave').onclick=()=>{const k=$('kIn').value.trim();if(!/^sk-[\w-]{20,}$/.test(k)){$('kMsg').textContent='Esa clave no parece completa. Empieza por «sk-».';$('kMsg').hidden=false;return;}F.store.set('openai',k);$('kIn').value='';$('kDlg').close();const n=after;after=null;if(n)n();};
$('kDel').onclick=()=>{F.store.set('openai','');$('kDlg').close();say('Clave borrada de este móvil.');};
$('kNo').onclick=()=>$('kDlg').close();$('fKey').onclick=()=>keyDialog();

/* ---------- Crear ---------- */
$('fGo').onclick=()=>{if(!agree||Wait.open)return;const k=F.store.get('openai');if(!k)return keyDialog('',create);create();};
async function create(){
  const me=ctl=new AbortController(),zs=new Set(zones),lv=level;say('');let tick=0,limit=0;
  Wait.start(()=>{me.abort();clearInterval(tick);clearTimeout(limit);},F.TIPS);Wait.step('Preparando tu foto','',.03,.07);Wait.view(A,W,H);await pause();
  try{
    if(!S){S=await Body.still(A,W,H,f=>Wait.loading(f));}if(me.signal.aborted)return;
    if(!S.ok||!S.M){S=null;throw new F.AIError('No veo un cuerpo claro en esta foto. Prueba con otra en la que se te vea el torso.');}
    Wait.view(A,W,H,S.k,S.M);
    const z=Math.min(1,448/Math.max(W,H)),gw=Math.round(W*z),gh=Math.round(H*z),an=F.anatomy(S.k),sil=F.toGrid(S.M,W,H,gw,gh),hd=F.headMask(an,W,H,gw,gh),zn=F.zoneMask(an,zs,W,H,gw,gh),big=F.grow(sil.map(v=>v>.3?1:0),gw,gh,Math.round(Math.max(gw,gh)*.035)),edit=big.map((v,i)=>v*(1-hd[i])*zn[i]),still=big.map((v,i)=>Math.max(1-v,hd[i]));
    Wait.step('Enviando la foto a la IA','',.19,.28);let t0=0;limit=setTimeout(()=>me.abort('tiempo'),260000);
    const r=await F.ask(F.store.get('openai'),A,W,H,edit,gw,gh,F.prompt(zs,lv),me.signal,(b,i)=>{F.pic('data:image/jpeg;base64,'+b).then(p=>{if(me.signal.aborted)return;const c=F.mk(W,H);F.X(c).drawImage(p,0,0,W,H);Wait.view(c,W,H);Wait.step('Dibujando el músculo',null,.5+.18*i,.92,.02);}).catch(()=>{});},
      ()=>{t0=performance.now();const f=()=>Wait.step(null,'Llevo '+Math.round((performance.now()-t0)/1000)+' s. Suele tardar menos de 2 minutos.');Wait.step('Esculpiendo el músculo','',.3,.86,.022);f();tick=setInterval(f,1000);});
    clearInterval(tick);clearTimeout(limit);if(me.signal.aborted)return;
    const im=await F.pic('data:image/jpeg;base64,'+r.b64),B=F.mk(W,H),bx=F.X(B,1);bx.imageSmoothingQuality='high';bx.drawImage(im,0,0,W,H);Wait.view(B,W,H);Wait.step('Encajándolo en tu foto','Tu cara y el fondo vuelven a ser los originales',.93,.99,.3);await pause();
    const al=F.align(A,B,W,H,still,gw,gh);await pause();const MB=await Body.outline(al.c,W,H,S.k);if(me.signal.aborted)return;const o=F.blend(A,al.c,W,H,S.k,S.M,MB,zs);
    vers.length=Math.min(vers.length,cur+1);vers.push({c:o.c,g:o.grain});if(vers.length>5)vers.shift();cur=vers.length-1;saved=false;show();
    const m=F.money(r.usage);await Wait.done(true,'Listo');say(al.weak?'La IA ha movido algo el encuadre. Mira bien los bordes o crea otra versión.':m?'Versión lista. Ha costado '+m+' en tu cuenta de OpenAI.':'Versión lista.',al.weak,7000);
  }catch(e){
    clearInterval(tick);clearTimeout(limit);if(me.signal.aborted&&me.signal.reason!=='tiempo')return;Wait.close();console.warn(e);
    const m=me.signal.reason==='tiempo'?'Ha tardado demasiado y lo he parado. Vuelve a probar.':e instanceof F.AIError?e.message:'Algo ha fallado al crear la foto. Vuelve a probar. Código: '+String(e&&e.message||e).slice(0,60);
    if(e&&e.fix==='key')keyDialog(m,create);else say(m,true,12000);
  }
}

/* ---------- Guardar ---------- */
$('fSave').onclick=async()=>{
  if(cur<0)return;const b=await F.tag(await F.toBlob(vers[cur].c,'image/jpeg',.95)),n='foto-editada.jpg',f=new File([b],n,{type:'image/jpeg'});
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]});saved=true;}catch(e){if(e.name!=='AbortError'){Download(f,n);saved=true;}}return;}
  Download(f,n);saved=true;say('Guardada en Descargas.');
};
if(window.claude)$('fotoBtn').addEventListener('click',e=>{e.preventDefault();$('heroMsg').textContent='La foto con IA funciona en la app de tu pantalla de inicio.';});
window.__foto={state:()=>({W,H,cur,n:vers.length,zones:[...zones],level}),orig:()=>A,out:()=>cur<0?A:vers[cur].c,body:()=>S,info:()=>vers[cur]&&vers[cur].g};
}

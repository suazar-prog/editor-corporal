/* Pantalla de la foto con IA */
'use strict';
{
const F=Foto,$=F.$,app=$('fotoApp'),cv=$('fCv'),x=cv.getContext('2d'),stage=$('fStage'),V={k:1,x:0,y:0};
let A=null,W=0,H=0,S=null,S2=null,vers=[],cur=-1,ctl=null,mode='body',agree=false,saved=true,comparing=false,toT=0;
const pick={body:{zones:new Set(['all']),level:'ath'},hair:{zones:new Set(['temples']),level:'nat'}};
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
const pressed=(b,on)=>{b.classList.toggle('on',on);b.setAttribute('aria-pressed',on);};
function build(){ // zonas y niveles de lo que se esté editando
  const h=mode==='hair',o=pick[mode],zs=$('fZones'),ls=$('fLevel');zs.replaceChildren();ls.replaceChildren();zs.scrollLeft=0;
  for(const[id,name]of h?F.HAIR:F.ZONES){const b=el('button','pill',name);b.dataset.z=id;b.onclick=()=>{const z=o.zones;if(id==='all'){z.clear();z.add('all');}else{z.delete('all');z.has(id)?z.delete(id):z.add(id);if(!z.size)z.add(h?id:'all');}opts();};zs.append(b);}
  for(const[id,name]of h?F.HLEVELS:F.LEVELS){const b=el('button','',name);b.dataset.l=id;b.onclick=()=>{o.level=id;opts();};ls.append(b);}
  $('fNote').textContent=(h?'Al crear, se envía a OpenAI solo la zona de la cabeza.':'Al crear, la foto se envía a OpenAI.')+' Cada versión gasta saldo de tu cuenta.';opts();
}
function opts(){const o=pick[mode];for(const b of $('fZones').children)pressed(b,o.zones.has(b.dataset.z));for(const b of $('fLevel').children)pressed(b,b.dataset.l===o.level);for(const b of $('fMode').children)pressed(b,b.dataset.m===mode);$('fGo').disabled=!agree;$('fOk').checked=agree;}
for(const b of $('fMode').children)b.onclick=()=>{if(mode===b.dataset.m)return;mode=b.dataset.m;build();if(mode==='hair'&&S2)look(S2.box);else look();};
/* acerca la vista a una parte de la foto, o la vuelve a mostrar entera */
function look(b){if(!b){V.k=1;V.x=V.y=0;}else{const r=stage.getBoundingClientRect(),s=Math.min(r.width/W,r.height/H);V.k=F.cl(Math.min(r.width/(b.w*s),r.height/(b.h*s)),1,6);V.x=-(b.x+b.w/2-W/2)*s*V.k;V.y=-(b.y+b.h/2-H/2)*s*V.k;}const e=$('fBox');e.style.transition='transform .45s cubic-bezier(.3,.7,.2,1)';fit();setTimeout(()=>{e.style.transition='';},480);}
$('fOk').onchange=e=>{agree=e.target.checked;opts();};build();

/* ---------- Abrir y salir ---------- */
$('foto').addEventListener('change',async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;const u=URL.createObjectURL(f);$('heroMsg').textContent='';
  try{
    const i=await F.pic(u),q=Math.min(1,F.MAXE/Math.max(i.naturalWidth,i.naturalHeight));if(Math.min(i.naturalWidth,i.naturalHeight)<320)throw new Error('chica');
    W=Math.round(i.naturalWidth*q);H=Math.round(i.naturalHeight*q);if(Math.max(W/H,H/W)>2.9)throw new Error('larga');A=F.mk(W,H);const c=F.X(A,1);c.imageSmoothingQuality='high';c.drawImage(i,0,0,W,H);
  }catch(err){const m=err.message==='chica'?'Esa foto es muy pequeña. Prueba con una de más calidad.':err.message==='larga'?'Esa foto es demasiado alargada. Recórtala y vuelve a probar.':'No puedo abrir esa imagen. Prueba con otra foto.';if(app.hidden)$('heroMsg').textContent=m;else say(m,true);return;}finally{URL.revokeObjectURL(u);}
  S=S2=null;vers=[];cur=-1;agree=false;saved=true;V.k=1;V.x=V.y=0;document.body.classList.remove('start');Hero.stop();app.hidden=false;opts();fit();show();say('');
});
function leave(){app.hidden=true;A=null;S=S2=null;vers=[];cur=-1;cv.width=cv.height=1;document.body.classList.add('start');Hero.go();}
$('fBack').onclick=()=>{if(saved||!vers.length)return leave();Ask('¿Salir sin guardar?','Se pierden las versiones que has creado.','Salir',leave);};

/* ---------- Clave ---------- */
let after=null;
function keyDialog(msg,next){after=next||null;$('kMsg').textContent=msg||'';$('kMsg').hidden=!msg;$('kIn').value='';$('kDel').hidden=!F.store.get('openai');$('kDlg').showModal();}
$('kSave').onclick=()=>{const k=$('kIn').value.trim();if(!/^sk-[\w-]{20,}$/.test(k)){$('kMsg').textContent='Esa clave no parece completa. Empieza por «sk-».';$('kMsg').hidden=false;return;}F.store.set('openai',k);$('kIn').value='';$('kDlg').close();const n=after;after=null;if(n)n();};
$('kDel').onclick=()=>{F.store.set('openai','');$('kDlg').close();say('Clave borrada de este móvil.');};
$('kNo').onclick=()=>$('kDlg').close();$('fKey').onclick=()=>keyDialog();

/* ---------- Crear ---------- */
$('fGo').onclick=()=>{if(!agree||Wait.open)return;const k=F.store.get('openai');if(!k)return keyDialog('',create);create();};
/* cuerpo y pelo son capas independientes: cambiar una conserva la otra */
function compose(body,hair){const c=F.mk(W,H),q=F.X(c);q.drawImage(body||A,0,0);if(hair)q.drawImage(hair.c,hair.x,hair.y);return c;}
async function create(){
  const me=ctl=new AbortController(),m=mode,hair=m==='hair',zs=new Set(pick[m].zones),lv=pick[m].level,key=F.store.get('openai'),base=cur<0?{}:vers[cur];say('');let tick=0,limit=0;
  const stop=()=>{clearInterval(tick);clearTimeout(limit);},gone=()=>me.signal.aborted;
  Wait.start(()=>{me.abort();stop();},hair?F.HTIPS:F.TIPS);Wait.step('Preparando tu foto','',.03,.07);Wait.view(A,W,H);await pause();
  /* envía, espera y devuelve la imagen de la IA al tamaño w x h */
  const draw=async(src,w,h,edit,gw,gh,text,t1,t2)=>{
    let t0=0;Wait.step(hair?'Enviando el primer plano':'Enviando la foto a la IA','',.19,.28);limit=setTimeout(()=>me.abort('tiempo'),260000);
    const get=b=>F.pic('data:image/jpeg;base64,'+b).then(p=>{const c=F.mk(w,h),q=F.X(c,1);q.imageSmoothingQuality='high';q.drawImage(p,0,0,w,h);return c;});
    const r=await F.ask(key,src,w,h,edit,gw,gh,text,me.signal,(b,i)=>{get(b).then(c=>{if(gone())return;Wait.view(c,w,h);Wait.step(t2,null,.5+.18*i,.92,.02);}).catch(()=>{});},
      ()=>{t0=performance.now();const f=()=>Wait.step(null,'Llevo '+Math.round((performance.now()-t0)/1000)+' s. Suele tardar menos de 2 minutos.');Wait.step(t1,'',.3,.86,.022);f();tick=setInterval(f,1000);});
    stop();if(gone())return null;const c=await get(r.b64);Wait.view(c,w,h);Wait.step('Encajándolo en tu foto',hair?'Tu cara vuelve a ser la original':'Tu cara y el fondo vuelven a ser los originales',.93,.99,.3);await pause();return {c,usage:r.usage};
  };
  const grid=(w,h)=>{const z=Math.min(1,448/Math.max(w,h));return [Math.round(w*z),Math.round(h*z)];};
  try{
    let v,al,usage;
    if(hair){
      if(!S2){
        const k=await Body.head(A,W,H,f=>Wait.loading(f)),f=k&&F.headFrame(k);if(gone())return;
        if(!f)throw new F.AIError('No encuentro bien la cabeza en esta foto. Prueba con una de frente, sin gorra y con buena luz.');
        if(f.s<24)throw new F.AIError('Se te ve desde muy lejos para dibujar el pelo con detalle. Prueba con una foto más cercana.');
        const b=F.headBox(f,W,H),c=F.mk(b.w,b.h);F.X(c,1).drawImage(A,-b.x,-b.y);f.E={x:f.E.x-b.x,y:f.E.y-b.y};S2={f,box:b,c,M:await Body.square(c,b.w,b.h)};
      }
      const {f,box:b,c}=S2,[gw,gh]=grid(b.w,b.h),zone=F.hairZone(f,b.w,b.h,gw,gh);if(gone())return;Wait.view(c,b.w,b.h,null,S2.M);
      const r=await draw(c,b.w,b.h,zone.map(q=>q>.12?1:0),gw,gh,F.hairPrompt(zs,lv),'Dibujando el pelo','Afinando pelo a pelo');if(!r)return;usage=r.usage;
      // primero se fija en la cara; si no hay bastantes detalles, en todo lo que no es pelo
      al=F.align(c,r.c,b.w,b.h,F.faceZone(f,zone,b.w,b.h,gw,gh),gw,gh);if(al.weak||!al.n)al=F.align(c,r.c,b.w,b.h,F.grow(zone,gw,gh,4).map(q=>q<.02?1:0),gw,gh);await pause();
      const MB=await Body.square(al.c,b.w,b.h);if(gone())return;const o=F.blend(c,al.c,b.w,b.h,S2.M,MB,{hair:{f,zone}});v={body:base.body||null,hair:{c:o.c,x:b.x,y:b.y},g:o.grain};
    }else{
      if(!S){S=await Body.still(A,W,H,f=>Wait.loading(f));}if(gone())return;
      if(!S.ok||!S.M){S=null;throw new F.AIError('No veo un cuerpo claro en esta foto. Prueba con otra en la que se te vea el torso.');}
      Wait.view(A,W,H,S.k,S.M);
      const [gw,gh]=grid(W,H),an=F.anatomy(S.k),sil=F.toGrid(S.M,W,H,gw,gh),hd=F.headMask(an,W,H,gw,gh),zn=F.zoneMask(an,zs,W,H,gw,gh),big=F.grow(sil.map(v=>v>.3?1:0),gw,gh,Math.round(Math.max(gw,gh)*.035)),edit=big.map((v,i)=>v*(1-hd[i])*zn[i]),still=big.map((v,i)=>Math.max(1-v,hd[i]));
      const r=await draw(A,W,H,edit,gw,gh,F.prompt(zs,lv),'Esculpiendo el músculo','Dibujando el músculo');if(!r)return;usage=r.usage;
      al=F.align(A,r.c,W,H,still,gw,gh);await pause();const MB=await Body.outline(al.c,W,H,S.k);if(gone())return;const o=F.blend(A,al.c,W,H,S.M,MB,{k:S.k,zones:zs});v={body:o.c,hair:base.hair||null,g:o.grain};
    }
    v.c=compose(v.body,v.hair);v.al={n:al.n,moved:al.moved};vers.length=Math.min(vers.length,cur+1);vers.push(v);if(vers.length>5)vers.shift();cur=vers.length-1;saved=false;show();if(hair)look(S2.box);else look();
    const p=F.money(usage);await Wait.done(true,'Listo');say(al.weak?'La IA ha movido algo el encuadre. Mira bien los bordes o crea otra versión.':p?'Versión lista. Ha costado '+p+' en tu cuenta de OpenAI.':'Versión lista.',al.weak,7000);
  }catch(e){
    stop();const late=me.signal.reason==='tiempo';if(gone()&&!late)return;Wait.close();console.warn(e);
    const t=late?'Ha tardado demasiado y lo he parado. Vuelve a probar.':hair&&e&&e.fix==='mod'?'OpenAI no acepta esta foto. Prueba con otra. No se ha cambiado nada.':e instanceof F.AIError?e.message:'Algo ha fallado al crear la foto. Vuelve a probar. Código: '+String(e&&e.message||e).slice(0,60);
    if(e&&e.fix==='key')keyDialog(t,create);else say(t,true,12000);
  }
}

/* ---------- Guardar ---------- */
$('fSave').onclick=async()=>{
  if(cur<0)return;const b=await F.tag(await F.toBlob(vers[cur].c,'image/jpeg',.95)),n='foto-editada.jpg',f=new File([b],n,{type:'image/jpeg'});
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]});saved=true;}catch(e){if(e.name!=='AbortError'){Download(f,n);saved=true;}}return;}
  Download(f,n);saved=true;say('Guardada en Descargas.');
};
if(window.claude)$('fotoBtn').addEventListener('click',e=>{e.preventDefault();$('heroMsg').textContent='La foto con IA funciona en la app de tu pantalla de inicio.';});
window.__foto={state:()=>({W,H,cur,n:vers.length,mode,zones:[...pick[mode].zones],level:pick[mode].level}),orig:()=>A,out:()=>cur<0?A:vers[cur].c,body:()=>S,info:()=>vers[cur]&&[vers[cur].g,vers[cur].al],head:()=>S2,layers:()=>vers[cur]&&[!!vers[cur].body,!!vers[cur].hair]};
}

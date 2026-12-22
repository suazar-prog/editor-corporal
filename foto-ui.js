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
  note();opts();
}
const way=()=>F.store.get('foto-via');
function note(){const h=mode==='hair',w=way();$('fNote').textContent=(h?'Al crear, se envía a OpenAI solo la zona de la cabeza.':'Al crear, la foto se envía a OpenAI.')+(w==='free'?' Gratis, con tu ChatGPT.':w==='api'?' Gasta saldo de tu clave.':'');$('fKey').hidden=!w;}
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
    W=Math.round(i.naturalWidth*q);H=Math.round(i.naturalHeight*q);if(Math.max(W/H,H/W)>2.9)throw new Error('larga');const n=F.mk(W,H),c=F.X(n,1);c.imageSmoothingQuality='high';c.drawImage(i,0,0,W,H);DB.del('encargo');$('resume').hidden=true;enter(n);
  }catch(err){const m=err.message==='chica'?'Esa foto es muy pequeña. Prueba con una de más calidad.':err.message==='larga'?'Esa foto es demasiado alargada. Recórtala y vuelve a probar.':'No puedo abrir esa imagen. Prueba con otra foto.';if(app.hidden)$('heroMsg').textContent=m;else say(m,true);return;}finally{URL.revokeObjectURL(u);}
});
function enter(c){A=c;W=c.width;H=c.height;S=S2=null;vers=[];cur=-1;agree=false;saved=true;V.k=1;V.x=V.y=0;document.body.classList.remove('start');Hero.stop();app.hidden=false;opts();fit();show();say('');}
function leave(){DB.del('encargo');app.hidden=true;A=null;S=S2=null;vers=[];cur=-1;cv.width=cv.height=1;document.body.classList.add('start');Hero.go();}
$('fBack').onclick=()=>{if(saved||!vers.length)return leave();Ask('¿Salir sin guardar?','Se pierden las versiones que has creado.','Salir',leave);};

/* ---------- Clave ---------- */
let after=null;
function keyDialog(msg,next){after=next||null;$('kMsg').textContent=msg||'';$('kMsg').hidden=!msg;$('kIn').value='';$('kDel').hidden=!F.store.get('openai');$('kDlg').showModal();}
$('kSave').onclick=()=>{const k=$('kIn').value.trim();if(!/^sk-[\w-]{20,}$/.test(k)){$('kMsg').textContent='Esa clave no parece completa. Empieza por «sk-».';$('kMsg').hidden=false;return;}F.store.set('openai',k);$('kIn').value='';$('kDlg').close();const n=after;after=null;if(n)n();};
$('kDel').onclick=()=>{F.store.set('openai','');$('kDlg').close();say('Clave borrada de este móvil.');};
$('kNo').onclick=()=>$('kDlg').close();$('fKey').onclick=()=>chooseWay();
/* gratis con ChatGPT o directo con clave */
let then=null;
function chooseWay(next){then=next||null;$('wKey').hidden=!F.store.get('openai');$('wDlg').showModal();}
const setWay=w=>{F.store.set('foto-via',w);$('wDlg').close();note();const n=then;then=null;if(n)n();};
$('wFree').onclick=()=>setWay('free');$('wApi').onclick=()=>{setWay('api');if(!F.store.get('openai')&&!$('kDlg').open)keyDialog();};$('wNo').onclick=()=>{then=null;$('wDlg').close();};$('wKey').onclick=()=>{then=null;$('wDlg').close();keyDialog();};

/* ---------- Crear ---------- */
$('fGo').onclick=()=>{if(!agree||Wait.open)return;go();};
function go(){const w=way();if(!w)return chooseWay(go);if(w==='free')return free();if(!F.store.get('openai'))return keyDialog('',create);create();}
/* cuerpo y pelo son capas independientes: cambiar una conserva la otra */
function compose(body,hair){const c=F.mk(W,H),q=F.X(c);q.drawImage(body||A,0,0);if(hair)q.drawImage(hair.c,hair.x,hair.y);return c;}
const grid=(w,h)=>{const z=Math.min(1,448/Math.max(w,h));return [Math.round(w*z),Math.round(h*z)];};
/* detecta lo que haga falta y deja listo el encargo: qué se envía, con qué texto y cómo se encaja lo que vuelva */
async function prep(m,zs,lv,gone){
  if(m==='hair'){
    if(!S2){
      const k=await Body.head(A,W,H,f=>Wait.loading(f)),f=k&&F.headFrame(k);if(gone())return null;
      if(!f)throw new F.AIError('No encuentro bien la cabeza en esta foto. Prueba con una de frente, sin gorra y con buena luz.');
      if(f.s<24)throw new F.AIError('Se te ve desde muy lejos para dibujar el pelo con detalle. Prueba con una foto más cercana.');
      const b=F.headBox(f,W,H),c=F.mk(b.w,b.h);F.X(c,1).drawImage(A,-b.x,-b.y);f.E={x:f.E.x-b.x,y:f.E.y-b.y};S2={f,box:b,c,M:await Body.square(c,b.w,b.h)};
    }
    const {f,box:b,c}=S2,w=b.w,h=b.h,[gw,gh]=grid(w,h),zone=F.hairZone(f,w,h,gw,gh),wide=F.grow(zone,gw,gh,4).map(q=>q<.02?1:0);if(gone())return null;Wait.view(c,w,h,null,S2.M);
    return {hair:true,src:c,w,h,gw,gh,edit:zone.map(q=>q>.12?1:0),still:wide,text:F.hairPrompt(zs,lv),
      // primero se fija en la cara; si no hay bastantes detalles, en todo lo que no es pelo
      align(B){let al=F.align(c,B,w,h,F.faceZone(f,zone,w,h,gw,gh),gw,gh);if(al.weak||!al.n)al=F.align(c,B,w,h,wide,gw,gh);return al;},
      async layer(al,base,cov){const MB=await Body.square(al.c,w,h),o=F.blend(c,al.c,w,h,S2.M,MB,{hair:{f,zone},cov});return {body:base.body||null,hair:{c:o.c,x:b.x,y:b.y},g:o.grain};}};
  }
  if(!S)S=await Body.still(A,W,H,f=>Wait.loading(f));if(gone())return null;
  if(!S.ok||!S.M){S=null;throw new F.AIError('No veo un cuerpo claro en esta foto. Prueba con otra en la que se te vea el torso.');}
  Wait.view(A,W,H,S.k,S.M);
  const [gw,gh]=grid(W,H),an=F.anatomy(S.k),sil=F.toGrid(S.M,W,H,gw,gh),hd=F.headMask(an,W,H,gw,gh),zn=F.zoneMask(an,zs,W,H,gw,gh),big=F.grow(sil.map(v=>v>.3?1:0),gw,gh,Math.round(Math.max(gw,gh)*.035)),still=big.map((v,i)=>Math.max(1-v,hd[i]));
  return {hair:false,src:A,w:W,h:H,gw,gh,edit:big.map((v,i)=>v*(1-hd[i])*zn[i]),still,text:F.prompt(zs,lv),align:B=>F.align(A,B,W,H,still,gw,gh),
    async layer(al,base,cov){const MB=await Body.outline(al.c,W,H,S.k),o=F.blend(A,al.c,W,H,S.M,MB,{k:S.k,zones:zs,cov});return {body:o.c,hair:base.hair||null,g:o.grain};}};
}
const fitting=h=>Wait.step('Encajándolo en tu foto',h?'Tu cara vuelve a ser la original':'Tu cara y el fondo vuelven a ser los originales',.93,.99,.3);
/* encaja la imagen y la guarda como versión nueva */
async function finish(job,al,gone,msg,cov){
  const base=cur<0?{}:vers[cur],v=await job.layer(al,base,cov);if(gone())return;
  v.c=compose(v.body,v.hair);v.al={n:al.n,moved:al.moved};vers.length=Math.min(vers.length,cur+1);vers.push(v);if(vers.length>5)vers.shift();cur=vers.length-1;saved=false;show();if(job.hair)look(S2.box);else look();
  await Wait.done(true,'Listo');say(al.weak?'La IA ha movido algo el encuadre. Mira bien los bordes o crea otra versión.':msg||'Versión lista.',al.weak,7000);
}
function fail(e,hair,late,retry){
  Wait.close();console.warn(e);
  const t=late?'Ha tardado demasiado y lo he parado. Vuelve a probar.':hair&&e&&e.fix==='mod'?'OpenAI no acepta esta foto. Prueba con otra. No se ha cambiado nada.':e instanceof F.AIError?e.message:'Algo ha fallado al crear la foto. Vuelve a probar. Código: '+String(e&&e.message||e).slice(0,60);
  if(e&&e.fix==='key')keyDialog(t,retry);else say(t,true,12000);
}

/* ---- directo, con la clave ---- */
async function create(){
  const me=ctl=new AbortController(),m=mode,hair=m==='hair',gone=()=>me.signal.aborted;say('');let tick=0,limit=0;const stop=()=>{clearInterval(tick);clearTimeout(limit);};
  Wait.start(()=>{me.abort();stop();},hair?F.HTIPS:F.TIPS);Wait.step('Preparando tu foto','',.03,.07);Wait.view(A,W,H);await pause();
  try{
    const job=await prep(m,new Set(pick[m].zones),pick[m].level,gone);if(!job||gone())return;const {w,h}=job;let t0=0;
    Wait.step(hair?'Enviando el primer plano':'Enviando la foto a la IA','',.19,.28);limit=setTimeout(()=>me.abort('tiempo'),260000);
    const get=b=>F.pic('data:image/jpeg;base64,'+b).then(p=>{const c=F.mk(w,h),q=F.X(c,1);q.imageSmoothingQuality='high';q.drawImage(p,0,0,w,h);return c;});
    const r=await F.ask(F.store.get('openai'),job.src,w,h,job.edit,job.gw,job.gh,job.text,me.signal,(b,i)=>{get(b).then(c=>{if(gone())return;Wait.view(c,w,h);Wait.step(hair?'Afinando pelo a pelo':'Dibujando el músculo',null,.5+.18*i,.92,.02);}).catch(()=>{});},
      ()=>{t0=performance.now();const f=()=>Wait.step(null,'Llevo '+Math.round((performance.now()-t0)/1000)+' s. Suele tardar menos de 2 minutos.');Wait.step(hair?'Dibujando el pelo':'Esculpiendo el músculo','',.3,.86,.022);f();tick=setInterval(f,1000);});
    stop();if(gone())return;const B=await get(r.b64);Wait.view(B,w,h);fitting(hair);await pause();const al=job.align(B);await pause();const p=F.money(r.usage);
    await finish(job,al,gone,p&&'Versión lista. Ha costado '+p+' en tu cuenta de OpenAI.');
  }catch(e){stop();const late=me.signal.reason==='tiempo';if(gone()&&!late)return;fail(e,hair,late,create);}
}

/* ---- gratis, pasando por ChatGPT ----
   El iPhone puede cerrar la app mientras se está en la otra, así que el encargo se guarda en el móvil hasta que vuelve. */
const DB=(()=>{let d=null;const open=()=>d||(d=new Promise((r,j)=>{const q=indexedDB.open('cuerpo',1);q.onupgradeneeded=()=>q.result.createObjectStore('s');q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error);})),
  run=(m,f)=>open().then(b=>new Promise((r,j)=>{const t=b.transaction('s',m),q=f(t.objectStore('s'));t.oncomplete=()=>r(q.result);t.onerror=t.onabort=()=>j(t.error);}));
  return {get:k=>run('readonly',s=>s.get(k)).catch(()=>null),set:(k,v)=>run('readwrite',s=>s.put(v,k)).catch(e=>console.warn(e)),del:k=>run('readwrite',s=>s.delete(k)).catch(()=>{})};})();
let out=null;
async function free(){
  const m=mode,hair=m==='hair',o=pick[m],zs=new Set(o.zones),lv=o.level;let off=false;say('');
  Wait.start(()=>{off=true;},hair?F.HTIPS:F.TIPS);Wait.step('Preparando tu foto','',.05,.2);Wait.view(A,W,H);await pause();
  try{
    const job=await prep(m,zs,lv,()=>off);if(!job||off)return;Wait.step('Dejándolo listo para ChatGPT','',.6,.95,.4);
    // los primeros planos pequeños se amplían para que la IA tenga sitio donde dibujar cada pelo
    const q=Math.max(1,Math.min(3,1536/Math.max(job.w,job.h))),c=F.mk(job.w*q,job.h*q),x=F.X(c);x.imageSmoothingQuality='high';x.drawImage(job.src,0,0,c.width,c.height);
    const f=new File([await F.toBlob(c,'image/jpeg',.96)],'foto.jpg',{type:'image/jpeg'}),text='Edit the attached photo. Do not create a new image from scratch.\n\n'+job.text+'\n\nReturn one single image with exactly the same framing, crop and aspect ratio as the attached photo ('+c.width+' x '+c.height+' pixels). Answer only with the image.';
    out={f,text,m,zs,lv};const b=cur<0?{}:vers[cur],png=k=>F.toBlob(k,'image/png');
    await DB.set('encargo',{t:Date.now(),a:await F.toBlob(A,'image/png'),body:b.body?await png(b.body):null,hair:b.hair?{b:await png(b.hair.c),x:b.hair.x,y:b.hair.y}:null,mode:m,zones:[...zs],level:lv,text,f:new Blob([f],{type:f.type})});
    if(off)return;Wait.close();sheet(false);
  }catch(e){if(!off)fail(e,hair,false,free);}
}
function sheet(sent){const a=$('gSend'),b=$('gBack');a.className='big'+(sent?' alt':'');b.className='big'+(sent?'':' alt');(sent?a:b).before(sent?b:a);$('gMsg').hidden=true;if(!$('gDlg').open)$('gDlg').showModal();}
const gsay=t=>{$('gMsg').textContent=t;$('gMsg').hidden=false;};
const copy=()=>navigator.clipboard&&navigator.clipboard.writeText?navigator.clipboard.writeText(out.text).then(()=>true,()=>false):Promise.resolve(false);
$('gSend').onclick=async()=>{
  const ok=copy(),d={files:[out.f]};
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare&&navigator.canShare(d)){try{await navigator.share(d);}catch(e){if(e.name==='AbortError')return;Download(out.f,'foto.jpg');}}else{Download(out.f,'foto.jpg');window.open('https://chatgpt.com/','_blank','noopener');}
  sheet(true);if(!await ok)gsay('No he podido copiar las instrucciones. Toca «Copiar las instrucciones».');
};
$('gCopy').onclick=async()=>gsay(await copy()?'Copiadas. Pégalas en ChatGPT junto a la foto.':'Tu navegador no me deja copiar. Prueba otra vez.');
$('gBack').onclick=()=>$('gIn').click();$('gNo').onclick=()=>$('gDlg').close();
$('gIn').addEventListener('change',async e=>{
  const f=e.target.files[0];e.target.value='';if(!f||!out||!A)return;const u=URL.createObjectURL(f),{m,zs,lv}=out,hair=m==='hair';let off=false;$('gDlg').close();if(mode!==m){mode=m;build();}
  Wait.start(()=>{off=true;$('gDlg').showModal();},hair?F.HTIPS:F.TIPS);Wait.step('Abriendo el resultado','',.05,.2);await pause();
  const again=t=>{Wait.close();sheet(true);gsay(t);};
  try{
    let im;try{im=await F.pic(u);}catch(_){return again('No puedo abrir esa imagen. Prueba a guardarla otra vez desde ChatGPT.');}
    const job=await prep(m,zs,lv,()=>off);if(!job||off)return;fitting(hair);await pause();
    const p=F.place(job.src,im,job.w,job.h,job.still,job.gw,job.gh);if(off)return;
    if(p.bad)return again('Esa imagen no se parece a tu foto. Elige la que te ha devuelto ChatGPT.');
    Wait.view(p.c,job.w,job.h);if(F.change(job.src,p.al.c,job.w,job.h,job.edit,job.gw,job.gh)<1.6)return again('Esa imagen es igual que tu foto. Elige la que te ha devuelto ChatGPT.');
    await pause();let al=p.al;if(hair&&!al.weak){const z=job.align(p.c);if(!z.weak&&z.n)al=z;}
    await finish(job,al,()=>off,'',p.cov);DB.del('encargo');
  }catch(err){if(!off)fail(err,hair,false,free);}finally{URL.revokeObjectURL(u);}
});
/* si el iPhone cerró la app mientras tanto, la portada ofrece retomarlo */
const unblob=async b=>{const u=URL.createObjectURL(b);try{const i=await F.pic(u),c=F.mk(i.naturalWidth,i.naturalHeight);F.X(c,1).drawImage(i,0,0);return c;}finally{URL.revokeObjectURL(u);}};
DB.get('encargo').then(j=>{if(!j)return;if(Date.now()-j.t>864e5)return DB.del('encargo');$('resume').hidden=false;$('resume').onclick=async()=>{
  try{const a=await unblob(j.a),body=j.body&&await unblob(j.body),hr=j.hair&&{c:await unblob(j.hair.b),x:j.hair.x,y:j.hair.y};enter(a);mode=j.mode;pick[mode]={zones:new Set(j.zones),level:j.level};agree=true;build();if(body||hr){vers=[{body:body||null,hair:hr||null,c:compose(body,hr)}];cur=0;saved=false;show();}
    out={f:new File([j.f],'foto.jpg',{type:'image/jpeg'}),text:j.text,m:j.mode,zs:new Set(j.zones),lv:j.level};sheet(true);}catch(e){console.warn(e);$('heroMsg').textContent='No he podido recuperar esa foto. Empieza de nuevo con «Foto con IA».';DB.del('encargo');}
  $('resume').hidden=true;};});

/* ---------- Guardar ---------- */
$('fSave').onclick=async()=>{
  if(cur<0)return;const b=await F.tag(await F.toBlob(vers[cur].c,'image/jpeg',.95)),n='foto-editada.jpg',f=new File([b],n,{type:'image/jpeg'});
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]});saved=true;}catch(e){if(e.name!=='AbortError'){Download(f,n);saved=true;}}return;}
  Download(f,n);saved=true;say('Guardada en Descargas.');
};
if(window.claude)$('fotoBtn').addEventListener('click',e=>{e.preventDefault();$('heroMsg').textContent='La foto con IA funciona en la app de tu pantalla de inicio.';});
window.__foto={state:()=>({W,H,cur,n:vers.length,mode,zones:[...pick[mode].zones],level:pick[mode].level}),orig:()=>A,out:()=>cur<0?A:vers[cur].c,body:()=>S,info:()=>vers[cur]&&[vers[cur].g,vers[cur].al],head:()=>S2,layers:()=>vers[cur]&&[!!vers[cur].body,!!vers[cur].hair]};
}

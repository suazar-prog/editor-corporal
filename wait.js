/* Pantalla de carga: bloquea la app mientras se abre el vídeo y se reconoce el cuerpo.
   La aguja y el pulso son animaciones CSS de transform/opacity: siguen girando aunque el hilo principal esté ocupado. */
'use strict';
const Wait=(()=>{
const $=i=>document.getElementById(i),N=60,BONES=[[5,6],[11,12],[5,11],[6,12],[5,7],[7,9],[6,8],[8,10],[11,13],[13,15],[12,14],[14,16]];
const TIPS=['Todo lo que edites seguirá al cuerpo en cada pose.','Mantén pulsado «Original» para ver el antes y el después.','Puedes ampliar con dos dedos para pintar con detalle.','El fondo se queda quieto aunque cambies la forma.','Si algo no te convence, siempre puedes deshacer.'];
const mk=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
// bloquea los controles, pero no el visor: algunos navegadores dejan de dibujar lo que está inerte
const block=v=>document.querySelectorAll('.app>*:not(.stage)').forEach(e=>{e.inert=v;});
let tips=[],creep=.05,pt=0,bl=null,open=false,goal=0,cap=0,p=0,last=0,raf=0,tipT=0,tip=0,phase='',t0=0,rate=0,rt=0,rf=0,eta=-1,etaT=0,cam=null,lens,lx,D=0,mc=null,ec=null,pc=null,lock=null,shownP=-1,onCancel=null,ending=0;
const SPAN={open:[0,.07],load:[.07,.17],run:[.17,1]};
function size(){const r=lens.getBoundingClientRect(),d=Math.min(2,devicePixelRatio||1);D=Math.max(64,Math.min(640,Math.round(r.width*d)));lens.width=lens.height=D;pc=mk(D,D);const t=$('ticks'),q=t.getBoundingClientRect();t.width=t.height=Math.round(q.width*d);shownP=-1;}
function ticks(v){
  const t=$('ticks'),x=t.getContext('2d'),R=t.width/2,u=t.width/300;x.clearRect(0,0,t.width,t.height);x.lineCap='round';
  for(let i=0;i<N;i++){const a=i/N*Math.PI*2-Math.PI/2,big=i%5===0,on=Math.max(0,Math.min(1,v*N-i)),r1=R-2.5*u,r0=r1-(big?14:8.5)*u-on*2.5*u,c=Math.cos(a),s=Math.sin(a);
    const line=(col,w)=>{x.strokeStyle=col;x.lineWidth=w*u;x.beginPath();x.moveTo(R+c*r0,R+s*r0);x.lineTo(R+c*r1,R+s*r1);x.stroke();};
    line(big?'rgba(246,243,239,.34)':'rgba(246,243,239,.17)',big?2.3:1.8);
    if(on>0){const near=Math.max(0,1-(v*N-i)/9);x.globalAlpha=on;line(`rgb(255,${107+Math.round(near*82)},${78+Math.round(near*92)})`,big?3:2.5);x.globalAlpha=1;}}
}
/* fotograma dentro de la lente: el cuerpo encendido, el resto en penumbra, y el esqueleto encima */
function paint(src,W,H,k,M){
  if(!D)return;const m0=Math.min(W,H);let bx=W/2,by=H/2,s=m0;
  if(k){let a=1e9,b=1e9,c=-1e9,d=-1e9,n=0;for(let i=0;i<13;i++)if(k[i*3+2]>.3){a=Math.min(a,k[i*3]);c=Math.max(c,k[i*3]);b=Math.min(b,k[i*3+1]);d=Math.max(d,k[i*3+1]);n++;}
    if(n>4){bx=(a+c)/2;by=(b+d)/2;s=Math.max(m0*.5,Math.min(m0,Math.max(c-a,d-b)*1.35));}}
  // cámara en proporción al vídeo: sigue al cuerpo con suavidad y nunca enseña fuera de la imagen
  if(!cam)cam={x:.5,y:.5,s:1};const e=k?.12:1;cam.x+=(bx/W-cam.x)*e;cam.y+=(by/H-cam.y)*e;cam.s+=(s/m0-cam.s)*e;
  const cs=cam.s*m0,cl=(v,a,b)=>Math.max(a,Math.min(b,v)),q=D/cs,ox=D/2-cl(cam.x*W,cs/2,W-cs/2)*q,oy=D/2-cl(cam.y*H,cs/2,H-cs/2)*q;
  lx.globalCompositeOperation='source-over';lx.globalAlpha=1;lx.fillStyle='#050505';lx.fillRect(0,0,D,D);lx.globalAlpha=M?.36:.72;lx.drawImage(src,ox,oy,W*q,H*q);lx.globalAlpha=1;
  if(M){
    const n=M.n;if(!mc||mc.width!==n){mc=mk(n,n);ec=mk(n,n);}
    const a=mc.getContext('2d'),b=ec.getContext('2d'),A=a.createImageData(n,n),B=b.createImageData(n,n),m=M.m,da=new Uint32Array(A.data.buffer),db=new Uint32Array(B.data.buffer);
    if(!bl||bl.length!==n*n)bl=new Uint16Array(n*n);const K=n>200?2:1;
    for(let i=0;i<n*n;i++)da[i]=m[i]<<24|0xffffff;
    for(let y=1;y<n-1;y++)for(let i=y*n+1,z=i+n-2;i<z;i++)bl[i]=m[i]*4+(m[i-1]+m[i+1]+m[i-n]+m[i+n])*2+m[i-n-1]+m[i-n+1]+m[i+n-1]+m[i+n+1];
    for(let y=3;y<n-3;y++)for(let i=y*n+3,z=i+n-6;i<z;i++){const g=(Math.abs(bl[i+K]-bl[i-K])+Math.abs(bl[i+K*n]-bl[i-K*n]))*.075-26;if(g>0)db[i]=(g>255?255:g)<<24|0x6e8fff;}   // ABGR
    a.putImageData(A,0,0);b.putImageData(B,0,0);
    const px=pc.getContext('2d'),X=ox+M.x*q,Y=oy+M.y*q,Z=M.s*q;px.globalCompositeOperation='source-over';px.clearRect(0,0,D,D);px.drawImage(mc,X,Y,Z,Z);px.globalCompositeOperation='source-in';px.drawImage(src,ox,oy,W*q,H*q);
    lx.drawImage(pc,0,0);lx.globalCompositeOperation='lighter';lx.globalAlpha=.8;lx.drawImage(ec,X,Y,Z,Z);lx.globalCompositeOperation='source-over';lx.globalAlpha=1;
  }
  if(k){
    const u=D/300,P=i=>[ox+k[i*3]*q,oy+k[i*3+1]*q];lx.lineCap='round';lx.strokeStyle='rgba(255,255,255,.62)';lx.lineWidth=1.5*u;lx.beginPath();
    for(const[a,b]of BONES)if(k[a*3+2]>.3&&k[b*3+2]>.3){lx.moveTo(...P(a));lx.lineTo(...P(b));}lx.stroke();
    for(let i=5;i<17;i++)if(k[i*3+2]>.3){const[x,y]=P(i);lx.fillStyle='#fff';lx.beginPath();lx.arc(x,y,2.9*u,0,7);lx.fill();lx.strokeStyle='rgba(255,107,78,.95)';lx.lineWidth=1.7*u;lx.beginPath();lx.arc(x,y,5.2*u,0,7);lx.stroke();}
  }
  const g=$('aura').getContext('2d');g.globalAlpha=.25;g.drawImage(src,0,0,16,16);
}
const txt=(i,t)=>{const e=$(i);if(e.textContent!==t)e.textContent=t;};
function setPhase(n,title,sub){if(phase!==n){phase=n;t0=performance.now();}txt('wT',title);if(sub!=null)txt('wS',sub);}
function left(s){return s<3?'Ya casi está':s<60?'Quedan unos '+(s<12?Math.ceil(s):Math.ceil(s/5)*5)+' segundos':s<95?'Queda alrededor de 1 minuto':'Quedan unos '+Math.round(s/60)+' minutos';}
function tick(n){
  raf=0;if(!open)return;const dt=Math.min(.1,(n-last)/1000);last=n;
  // si una fase no sabe medir su avance, el número avanza despacio sin pasarse de su tramo
  goal=Math.max(goal,Math.min(cap,goal+(cap-goal)*dt*creep));p+=(goal-p)*(1-Math.exp(-dt*(ending?14:5)));if(ending&&goal-p<.004)p=goal;
  if(Math.abs(p-shownP)>.0008||shownP<0){ticks(p);shownP=p;txt('wP',String(Math.min(ending?100:99,Math.round(p*100))));$('wait').setAttribute('aria-valuenow',Math.round(p*100));}
  if(n-tipT>5200){tipT=n;const e=$('wTip');e.classList.add('off');setTimeout(()=>{tip=(tip+1)%tips.length;e.textContent=tips[tip];e.classList.remove('off');},420);}
  raf=requestAnimationFrame(tick);
}
return {
  get open(){return open;},
  start(cancel,list){
    onCancel=cancel;tips=list||TIPS;creep=.05;open=true;ending=0;p=goal=0;cap=SPAN.open[1]*.9;cam=null;rate=0;rt=0;eta=-1;phase='';const w=$('wait');w.hidden=false;w.classList.remove('out');block(true);document.querySelector('.hero').inert=true;
    lens=$('lens');lx=lens.getContext('2d');size();$('aura').getContext('2d').clearRect(0,0,16,16);tip=Math.floor(Math.random()*tips.length);txt('wTip',tips[tip]);setPhase('open','Abriendo tu vídeo','');
    w.focus({preventScroll:true});last=tipT=performance.now();if(!raf)raf=requestAnimationFrame(tick);
    try{navigator.wakeLock&&navigator.wakeLock.request('screen').then(l=>{if(open)lock=l;else l.release();}).catch(()=>{});}catch(e){}
  },
  opening(f,src){if(!open)return;goal=Math.max(goal,SPAN.open[1]*f);if(src)paint(src,src.width,src.height);},
  /* fase libre: título, subtítulo, avance alcanzado, tope al que puede acercarse sola y a qué ritmo */
  step(t,s,g,c,k){if(!open||ending)return;if(t)setPhase(t,t,s);else if(s!=null)txt('wS',s);if(g!=null){goal=Math.max(goal,g);cap=Math.max(goal,c==null?g:c);creep=k||.05;}},
  view(c,W,H,k,M){if(open)paint(c,W,H,k,M);},
  loading(f){ // 0..1 mientras se descarga; 1 = arrancando
    if(!open)return;const[a,b]=SPAN.load;cap=b*.97;goal=Math.max(goal,a+(b-a)*.8*f);
    if(f>0&&f<1&&(phase==='down'||performance.now()-t0>600))setPhase('down','Descargando el detector',Math.round(f*12)+' de 12 MB, solo la primera vez');else if(phase!=='down'||f>=1)setPhase('load','Preparando el detector','Un momento');
  },
  frame(f,s){
    if(!open)return;const n=performance.now(),[a,b]=SPAN.run;goal=Math.max(goal,a+(b-a)*f);cap=goal;
    setPhase('run','Reconociendo tu cuerpo');if(!rt){rt=n;rf=f;txt('wS','Fotograma a fotograma');}
    const el=(n-rt)/1000;if(el>1.6&&f>rf){const r=(f-rf)/el,x=(1-f)/r;eta=eta<0?x:eta+(x-eta)*.35;if(n-etaT>900){etaT=n;txt('wS',left(eta));}}
    if(n-pt>50){pt=n;paint(s.c,s.W,s.H,s.k,s.M);} // como mucho 20 veces por segundo, para no frenar el reconocimiento
  },
  done(ok,text){
    if(!open||ending)return Promise.resolve();ending=1;goal=cap=1;if(ok){setPhase('fin',text||'Cuerpo reconocido','');}
    return new Promise(r=>setTimeout(()=>{if(!open)return r();$('wait').classList.add('out');setTimeout(()=>{this.close();r();},480);},ok?760:0));
  },
  close(){open=false;if(raf)cancelAnimationFrame(raf);raf=0;$('wait').hidden=true;block(false);document.querySelector('.hero').inert=false;if(lock){lock.release().catch(()=>{});lock=null;}},
  cancel(){if(open&&!ending){this.close();if(onCancel)onCancel();}},
  resize(){if(open)size();}
};
})();

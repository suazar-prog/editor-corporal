/* Cuerpo: reconoce el esqueleto en todo el vídeo y convierte cada edición en algo pegado a una parte del cuerpo */
'use strict';
const Body=(()=>{
const N=256,K=17,LS=5,RS=6,LE=7,RE=8,LW=9,RW=10,LH=11,RH=12,LK=13,RK=14;
const cl=(v,a,b)=>v<a?a:v>b?b:v,ss=(a,b,x)=>{x=cl((x-a)/(b-a),0,1);return x*x*(3-2*x);};
let tf,model,segm,loading=null;const cc=document.createElement('canvas');cc.width=cc.height=N;const cx=cc.getContext('2d',{willReadFrequently:true});

/* ---------- Detector ---------- */
let onLoad=null;const BYTES=12477112;
/* descarga contando los bytes, para poder enseñar el avance real */
async function get(u,o){
  const r=await fetch(u,o);if(!r.ok||!r.body||!/thunder\.bin/.test(String(u)))return r;
  const R=r.body.getReader(),A=[];let n=0;for(;;){const x=await R.read();if(x.done)break;A.push(x.value);n+=x.value.length;if(onLoad)onLoad(Math.min(.999,n/BYTES));}
  return new Response(new Blob(A));
}
function load(prog){
  onLoad=prog;
  if(!loading)loading=(async()=>{
    tf=await import('./pose/tfjs.esm.js');await tf.setBackend('webgl');await tf.ready();
    model=await tf.loadGraphModel('pose/movenet-thunder.json',{fetchFunc:get});
    segm=await tf.loadGraphModel('pose/selfie.json');if(onLoad)onLoad(1);await new Promise(r=>setTimeout(r,60)); // deja pintar antes de compilar
    tf.tidy(()=>{model.execute(tf.zeros([1,N,N,3],'int32'));segm.execute(tf.zeros([1,N,N,3]));});
  })().catch(e=>{loading=null;throw e;});
  return loading;
}
async function infer(src,W,H,box){
  const b=box||{x:(W-Math.max(W,H))/2,y:(H-Math.max(W,H))/2,s:Math.max(W,H)},q=N/b.s;
  cx.fillStyle='#000';cx.fillRect(0,0,N,N);cx.drawImage(src,-b.x*q,-b.y*q,W*q,H*q);
  const r=tf.tidy(()=>model.execute(tf.cast(tf.expandDims(tf.browser.fromPixels(cc)),'int32'))),d=await r.data();r.dispose();
  const o=new Float32Array(K*3);for(let i=0;i<K;i++){o[i*3]=d[i*3+1]*b.s+b.x;o[i*3+1]=d[i*3]*b.s+b.y;o[i*3+2]=d[i*3+2];}return o;
}
/* silueta de la persona, con ropa, en un recorte cuadrado a su alrededor */
const mc=document.createElement('canvas');mc.width=mc.height=N;const mcx=mc.getContext('2d',{willReadFrequently:true});let mid=0;
async function shape(src,W,H,k,small,box){
  const b=box||boxOf(k,W,H);if(!b||!segm)return null;const q=N/b.s;mcx.fillStyle='#000';mcx.fillRect(0,0,N,N);mcx.drawImage(src,-b.x*q,-b.y*q,W*q,H*q);
  const r=tf.tidy(()=>segm.execute(tf.div(tf.expandDims(tf.cast(tf.browser.fromPixels(mc),'float32')),255))),d=await r.data();r.dispose();
  const st=small?2:1,n=N/st,o=new Uint8Array(n*n);for(let y=0;y<n;y++)for(let x=0;x<n;x++)o[y*n+x]=Math.max(0,Math.min(255,d[y*st*N+x*st]*255));return {m:o,n,x:b.x,y:b.y,s:b.s,id:++mid};
}
const good=k=>k&&(k[LS*3+2]+k[RS*3+2]+Math.max(k[LH*3+2],k[RH*3+2]))/3>.28;
/* recorta alrededor de la persona: el modelo ve el cuerpo más grande y acierta mejor */
function boxOf(k,W,H){
  let a=1e9,b=1e9,c=-1e9,d=-1e9,n=0;for(let i=0;i<K;i++)if(k[i*3+2]>.25){a=Math.min(a,k[i*3]);c=Math.max(c,k[i*3]);b=Math.min(b,k[i*3+1]);d=Math.max(d,k[i*3+1]);n++;}
  if(n<5)return null;const s=Math.min(Math.max(W,H),Math.max(c-a,d-b)*1.4);return {x:(a+c)/2-s/2,y:(b+d)/2-s/2,s};
}
async function choose(src,W,H){
  const M=Math.max(W,H),m=Math.min(W,H),B=[null];for(const f of [0,.5,1])B.push(W>H?{x:(W-m)*f,y:0,s:m}:{x:0,y:(H-m)*f,s:m});let best=null,bs=0;
  for(const b of B){let k=await infer(src,W,H,b);if(!good(k))continue;const z=boxOf(k,W,H);if(z)k=await infer(src,W,H,z);if(!good(k))continue;const f=raw(k,.68);if(!f)continue;
    const s=f.conf*Math.pow(f.L/M,.8)*(1-.5*Math.min(1,Math.hypot(f.S.x-W/2,(f.S.y-H/2)*.5)/(M/2)));if(s>bs){bs=s;best=k;}}
  return best||infer(src,W,H,null);
}
/* ¿es la misma persona que hace un instante? */
function same(a,b,dt){const p=raw(a,.68),q=raw(b,.68);if(!p||!q)return true;const L=Math.max(p.L,q.L),j=Math.hypot(p.H.x-q.H.x,p.H.y-q.H.y)/L,z=p.L/q.L,m=Math.min(1,dt/.4);return j<.35+.6*m&&z<1.3+.4*m&&z>1/(1.3+.4*m);}
async function detect(src,W,H,prev){
  let box=good(prev)?boxOf(prev,W,H):null,k=await infer(src,W,H,box);
  if(!box&&good(k)){box=boxOf(k,W,H);if(box)k=await infer(src,W,H,box);}else if(box&&!good(k))k=await infer(src,W,H,null);
  return k;
}

/* ---------- Referencias que no dependen del detector ----------
   Borde izquierdo y derecho del torso a varias alturas y línea donde acaba la piel (pantalón).
   Se miden en la imagen, así que no se mueven aunque suban los brazos. */
const LV=[.34,.42,.5,.58,.66,.74,.82,.9];
function outline(d,w,h,q,k){
  if(!good(k))return null;const f=raw(k,.7);if(!f)return null;const U=f.L,S=f.S,ex=f.ex,ey={x:-ex.y,y:ex.x};
  const at=(u,v)=>{const x=Math.round((S.x+ex.x*u*U+ey.x*v*U)*q),y=Math.round((S.y+ex.y*u*U+ey.y*v*U)*q);if(x<0||y<0||x>=w||y>=h)return null;const i=(y*w+x)*4,m=(d[i]+d[i+1]+d[i+2])/3+10;return [d[i]/m,d[i+1]/m,d[i+2]/m,m];};
  const C=[[],[],[],[]];for(let u=-.14;u<=.141;u+=.04)for(let v=.3;v<=.72;v+=.03){const c=at(u,v);if(c)c.forEach((x,i)=>C[i].push(x));}
  if(C[0].length<40)return null;const R=C.map(a=>a.sort((x,y)=>x-y)[a.length>>1]);
  const inn=c=>c&&Math.hypot(c[0]-R[0],c[1]-R[1],c[2]-R[2])<.23&&c[3]>R[3]*.3&&c[3]<R[3]*2.6;
  const px=1/(U*q),run=Math.max(3,Math.round(.035/px)),e=[];
  for(const v of LV){
    const side=g=>{let n=0;for(let u=.06;u<.5;u+=px){if(inn(at(g*u,v)))n=0;else if(++n>=run)return g*(u-(n-1)*px);}return null;};
    const l=side(-1),r=side(1);e.push(l!=null&&r!=null&&r-l>.24&&r-l<.86?[(l+r)/2,r-l]:null);
  }
  const b=[];for(let u=-.1;u<=.101;u+=.04){let n=0,z=null;for(let v=.55;v<1.35;v+=px){if(inn(at(u,v)))n=0;else if(++n>=run*1.6){z=v-(n-1)*px;break;}}if(z!=null)b.push(z);}
  b.sort((x,y)=>x-y);return {e,b:b.length>=4&&b[b.length-1]-b[0]<.12?b[b.length>>1]:null};
}
const lift=(k,f)=>{const g=(s,e)=>k[e*3+2]<.2?0:cl(((k[s*3]-k[e*3])*-f.ex.y+(k[s*3+1]-k[e*3+1])*f.ex.x)/f.L/.55+1,0,1.2);return (g(LS,LE)+g(RS,RE))/2;};
/* hombros y caderas corregidos con esas referencias */
function anchor(){
  const n=T.t.length,F=T.k.map((k,i)=>good(k)?raw(k,T.R0):null),V=new Array(n);
  for(let i=0;i<n;i++){
    const o=T.o[i],f=F[i];if(!o||!f)continue;let p=null;
    // línea media: recta por los centros del torso a cada altura
    let a=.5,b=.5,c=.5,x=0,y=0,m=0;LV.forEach((v,j)=>{if(!o.e[j])return;const u=o.e[j][0];a+=(1-v)*(1-v);b+=v*v;c+=v*(1-v);x+=u*(1-v);y+=u*v;m++;});c-=.5;
    if(m>=4){const D=a*b-c*c;p=[(x*b-y*c)/D,(y*a-x*c)/D];}
    V[i]={p,b:o.b};
  }
  // cada referencia se compara con su valor habitual: solo cuenta lo que cambia
  const med=a=>{a=a.filter(v=>v!=null).sort((x,y)=>x-y);return a.length>4?a[a.length>>1]:null;};
  const front=i=>F[i]&&F[i].w>0,M=[true,false].map(z=>({s:med(V.map((v,i)=>v&&v.p&&front(i)===z?v.p[0]:null)),h:med(V.map((v,i)=>v&&v.p&&front(i)===z?v.p[1]:null)),b:med(V.map((v,i)=>v&&v.b!=null&&front(i)===z?v.b:null))}));
  const E3=[[],[],[]];
  for(let i=0;i<n;i++){const v=V[i],m=M[front(i)?0:1];E3[0].push(v&&v.p&&m.s!=null?cl(v.p[0]-m.s,-.1,.1):null);E3[1].push(v&&v.p&&m.h!=null?cl(v.p[1]-m.h,-.1,.1):null);E3[2].push(v&&v.b!=null&&m.b!=null&&Math.abs(v.b-m.b)<.16?v.b-m.b:null);}
  const fill=a=>a.map((v,i)=>{if(v!=null)return v;let s=0,w=0;for(const d of [-1,1])for(let j=i;j>=0&&j<n;j+=d){const u=(T.t[j]-T.t[i])/.35;if(Math.abs(u)>3)break;if(a[j]==null)continue;const g=Math.exp(-u*u/2);s+=a[j]*g;w+=g;}return w>.02?s/w*Math.min(1,w):0;});
  const [es,eh,eb]=E3.map(fill);T.cov=[E3[1].filter(v=>v!=null).length/n,E3[2].filter(v=>v!=null).length/n];
  return F.map((f,i)=>{
    if(!f)return null;const ex=f.ex,ey={x:-ex.y,y:ex.x},up=lift(T.k[i],f)*.05,L=f.L;
    return [f.S.x+ex.x*es[i]*L+ey.x*up*L,f.S.y+ex.y*es[i]*L+ey.y*up*L,f.H.x+ex.x*eh[i]*L+ey.x*eb[i]*L,f.H.y+ex.y*eh[i]*L+ey.y*eb[i]*L];
  });
}

/* ---------- Recorrido completo del vídeo ---------- */
let T=null,run=0,ver=0,live=null;
const fresh=(W,H,D)=>({W,H,D,t:[],k:[],g:[],o:[],m:[],s:null,R0:.68,done:false,frac:0,gw:0,gh:0,q:1});
async function analyse(url,W,H,D,on){
  const me=++run;T=fresh(W,H,D);live=null;ver++;E.clear();pyr.clear();
  await load(f=>on('load',f));if(me!==run)return;
  const fps=cl(560/D,6,20),q=T.q=Math.min(1,384/Math.max(W,H),Math.sqrt(8e7/(fps*D*W*H)));T.gw=Math.round(W*q);T.gh=Math.round(H*q);
  const gc=document.createElement('canvas');gc.width=T.gw;gc.height=T.gh;const gx=gc.getContext('2d',{willReadFrequently:true});
  const v=document.createElement('video');v.muted=true;v.playsInline=true;v.setAttribute('playsinline','');v.preload='auto';v.src=url;
  v.style.cssText='position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none';document.body.append(v);
  const wait=(e,ms)=>new Promise(r=>{const f=()=>{clearTimeout(t);v.removeEventListener(e,f);r();},t=setTimeout(f,ms);v.addEventListener(e,f);});
  const step=1/fps;let prev=null,pt=0;
  const sq=Math.min(1,960/Math.max(W,H)),sc=document.createElement('canvas');sc.width=Math.round(W*sq);sc.height=Math.round(H*sq);const sx=sc.getContext('2d');
  const take=async mt=>{
    sx.drawImage(v,0,0,sc.width,sc.height);gx.drawImage(sc,0,0,T.gw,T.gh);const d=gx.getImageData(0,0,T.gw,T.gh).data,g=new Uint8Array(T.gw*T.gh);for(let i=0;i<g.length;i++)g[i]=(d[i*4]*77+d[i*4+1]*150+d[i*4+2]*29)>>8;
    let k=prev?await detect(sc,W,H,prev):await choose(sc,W,H);if(me!==run)return false;
    if(prev&&good(k)&&good(prev)&&!same(prev,k,mt-pt)&&mt-pt<.7){ // se ha cruzado alguien: insiste donde estaba la persona
      const b=boxOf(prev,W,H),k2=b?await infer(sc,W,H,{x:b.x+b.s*.1,y:b.y+b.s*.1,s:b.s*.8}):null;if(me!==run)return false;
      if(k2&&good(k2)&&same(prev,k2,mt-pt)){k=k2;prev=k;pt=mt;}else k=k.map((v,i)=>i%3===2?0:prev[i]);
    }else if(good(k)||!prev){prev=k;pt=mt;}
    const M=good(k)?await shape(sc,W,H,k,fps*D>700):null;if(me!==run)return false;const an=outline(d,T.gw,T.gh,q,k);
    const n=T.t.length;if(n&&mt<=T.t[n-1]+1e-3)return true;
    T.t.push(mt);T.k.push(k);T.g.push(g);T.o.push(an);T.m.push(M);T.frac=mt/D;on('frame',T.frac,{c:sc,W,H,k:good(k)?k:null,M});if(T.t.length%(T.t.length>96?24:8)===0||T.t.length===2){smooth();on('run',T.frac);}return true;
  };
  try{
    if(v.readyState<2)await wait('loadeddata',6000);
    try{await v.play();v.pause();}catch(e){}
    let sk=wait('seeked',1500);v.currentTime=0;await sk;await take(0);
    let t0=performance.now();sk=wait('seeked',1500);v.currentTime=step;await sk;await take(step);const cost=(performance.now()-t0)/1000;
    let last=step;
    // si el dispositivo es rápido, reproduce y va tomando fotogramas; si no, avanza a saltos
    if('requestVideoFrameCallback' in v&&cost<.16){
      let played=true;try{v.playbackRate=1;await v.play();}catch(e){played=false;}
      if(played){
        let ema=.06,stall=0;
        while(me===run&&!v.ended&&stall<2){
          const mt=await new Promise(r=>{let dn=0;const f=x=>{if(!dn){dn=1;clearTimeout(to);r(x);}},to=setTimeout(()=>f(null),900);v.requestVideoFrameCallback((n,m)=>f(Math.abs(m.mediaTime-v.currentTime)>.35?v.currentTime:m.mediaTime));});
          if(mt==null){if(v.ended)break;stall++;v.play().catch(()=>{});continue;}stall=0;if(mt-last<step*.75)continue;
          const a=performance.now();if(!await take(mt))break;last=mt;ema=ema*.85+(performance.now()-a+16)/1000*.15;
          const r=cl(step/ema*.9,.5,2);if(Math.abs(r-v.playbackRate)>.15)v.playbackRate=r;
        }
        v.pause();
      }
    }
    // termina a saltos lo que falte
    for(let t=last+step;me===run&&t<D-.02;t+=step){sk=wait('seeked',1500);v.currentTime=t;await sk;await new Promise(r=>requestAnimationFrame(r));if(!await take(Math.max(t,0)))break;}
  }finally{v.pause();v.removeAttribute('src');v.load();v.remove();}
  if(me!==run)return;T.done=true;T.frac=1;smooth();on('done',T.k.filter(good).length/Math.max(1,T.k.length));
}
/* quita saltos sueltos y suaviza sin retraso (se conoce el futuro) */
function smooth(){
  const n=T.t.length,o=T.s=new Array(n);for(let i=0;i<n;i++)o[i]=new Float32Array(K*3+6);const AN=anchor(),pt=(i,j,c)=>j<K?T.k[i][j*3+c]:AN[i]?(c===2?1:AN[i][(j-K)*2+c]):0;
  const sig=.085,med=a=>{a.sort((x,y)=>x-y);return a[a.length>>1];};
  for(let j=0;j<K+2;j++){
    const X=new Float32Array(n),Y=new Float32Array(n);
    for(let i=0;i<n;i++){const a=[],b=[];for(let d=-2;d<=2;d++){const m=cl(i+d,0,n-1);if(pt(m,j,2)>.12){a.push(pt(m,j,0));b.push(pt(m,j,1));}}
      const x=pt(i,j,0),y=pt(i,j,1),mx=a.length?med(a):x,my=b.length?med(b):y,far=Math.hypot(x-mx,y-my)>Math.max(T.W,T.H)*.035;X[i]=far?mx:x;Y[i]=far?my:y;}
    for(let i=0;i<n;i++){let a=0,b=0,s=0,w=0,ws=0;for(let d=-5;d<=5;d++){const m=i+d;if(m<0||m>=n)continue;const u=(T.t[m]-T.t[i])/sig,g=Math.exp(-u*u/2),c=pt(m,j,2),z=g*(c*c+(j<K?.002:1e-6));a+=X[m]*z;b+=Y[m]*z;w+=z;s+=c*g;ws+=g;}
      o[i][j*3]=a/w;o[i][j*3+1]=b/w;o[i][j*3+2]=s/ws;}
  }
  const R=[];for(const k of o){const f=raw(k,.68);if(f&&f.w>0&&f.conf>.4)R.push(f.w/f.L/(1-.15*lift(k,f)));}
  if(R.length>5){R.sort((a,b)=>a-b);T.R0=cl(R[Math.floor(R.length*.8)],.5,.85);}
  ver++;
}
function kps(t){
  if(live&&Math.abs(live.t-t)<.3&&!covers(t)){const p=live.p,dt=p?live.t-p.t:0;if(!p||dt<.02||dt>.3||Math.abs(live.t-t)<.01)return live.k;const u=cl((t-live.t)/dt,-1,2.2)*.85;return live.k.map((v,i)=>i%3===2?v:v+(v-p.k[i])*u);}
  if(!T||!T.s||!covers(t))return null;const a=T.t,n=a.length;
  if(t<=a[0])return T.s[0];if(t>=a[n-1])return T.s[n-1];
  let l=0,h=n-1;while(h-l>1){const m=(l+h)>>1;if(a[m]<=t)l=m;else h=m;}
  const p=T.s[l],q=T.s[h],dt=a[h]-a[l],u=(t-a[l])/dt,p0=T.s[Math.max(0,l-1)],q1=T.s[Math.min(n-1,h+1)],o=new Float32Array(K*3+6);
  const t0=a[h]-a[Math.max(0,l-1)]||dt,t1=a[Math.min(n-1,h+1)]-a[l]||dt,u2=u*u,u3=u2*u;
  for(let i=0;i<o.length;i++){const m0=(q[i]-p0[i])/t0*dt,m1=(q1[i]-p[i])/t1*dt;o[i]=i%3===2?p[i]+(q[i]-p[i])*u:(2*u3-3*u2+1)*p[i]+(u3-2*u2+u)*m0+(-2*u3+3*u2)*q[i]+(u3-u2)*m1;}
  return o;
}
const covers=t=>!!T&&T.t.length>1&&(T.done||t<=T.t[T.t.length-1]+.03);
const idx=t=>{const a=T.t;let l=0,h=a.length-1;while(h-l>1){const m=(l+h)>>1;if(a[m]<=t)l=m;else h=m;}return t-a[l]<a[h]-t?l:h;};

/* ---------- Marco del cuerpo ---------- */
function raw(k,R0){
  const P=i=>({x:k[i*3],y:k[i*3+1],s:k[i*3+2]}),a=P(LS),b=P(RS),c=P(LH),d=P(RH),fix=k.length>K*3&&k[K*3+2]>.5,S=fix?P(K):{x:(a.x+b.x)/2,y:(a.y+b.y)/2};let H=fix?P(K+1):{x:(c.x+d.x)/2,y:(c.y+d.y)/2};
  const sw=Math.hypot(a.x-b.x,a.y-b.y),hs=Math.max(c.s,d.s);
  if(hs<.14&&!fix){const n=sw||1,sg=a.x>b.x?1:-1;H={x:S.x-(a.y-b.y)/n*sg*sw/R0,y:S.y+(a.x-b.x)/n*sg*sw/R0};}
  const dx=H.x-S.x,dy=H.y-S.y,L=Math.hypot(dx,dy);if(L<8)return null;
  const ang=Math.atan2(dy,dx)-Math.PI/2,ex={x:Math.cos(ang),y:Math.sin(ang)};
  return {P,S,H,L,ang,w:(a.x-b.x)*ex.x+(a.y-b.y)*ex.y,conf:(a.s+b.s+(hs<.14?.3:hs))/3,ex};
}
let mt=-1,mv=-1,mf=null;
function frame(t){
  if(t===mt&&mv===ver)return mf;mt=t;mv=ver;const k=kps(t);if(!k)return mf=null;
  const f=raw(k,.68);if(!f)return mf=null;const R0=(T?T.R0:.68)*(1-.15*lift(k,f)),RU=T?T.R0:.68;
  const U=f.U=Math.max(f.L,Math.abs(f.w)/R0);f.R0=RU;f.sc=cl(f.w/(f.U*R0*.86),-1,1);f.c=Math.max(.22,Math.abs(f.sc));
  // hacia qué lado gira: lo dice la cabeza respecto a los hombros
  let nx=0,nw=0;for(let i=0;i<5;i++){const p=f.P(i),w=(i?1:2)*p.s;nx+=((p.x-f.S.x)*f.ex.x+(p.y-f.S.y)*f.ex.y)*w;nw+=w;}
  const side=nw>1?cl(nx/nw/(U*.12),-1,1):0;f.sn=Math.sqrt(1-f.c*f.c)*side*(f.sc>=0?1:-1);
  f.vis=ss(.18,.32,f.conf);f.front=ss(.28,.62,f.sc);f.back=ss(.28,.62,-f.sc);return mf=f;
}
const SEG={AL:[LS,LE],AR:[RS,RE],FL:[LE,LW],FR:[RE,RW],GL:[LH,LK],GR:[RH,RK]};
function seg(F,part){
  const [i,j]=SEG[part],a=F.P(i);let b=F.P(j);
  if(part[0]==='G'&&b.s<.2)b={x:a.x-F.ex.y*F.L*.85,y:a.y+F.ex.x*F.L*.85,s:a.s};
  return {a,b,s:Math.min(a.s,b.s),l:Math.max(F.U*.1,Math.hypot(b.x-a.x,b.y-a.y))};
}
/* bíceps y tríceps cambian de lado al doblar el brazo */
function flex(F,part,m){
  if(!m||part[0]!=='A')return 0;const g=seg(F,part),w=F.P(part==='AL'?LW:RW);if(w.s<.25)return 0;
  const ax=(g.b.x-g.a.x)/g.l,ay=(g.b.y-g.a.y)/g.l,bx=w.x-g.b.x,by=w.y-g.b.y,n=Math.hypot(bx,by)||1;return -(ax*by-ay*bx)/n*m*.055*F.U;
}
const depth=(F,X)=>{const A=.8*F.R0*F.U;return Math.abs(X)<A?.30*F.R0*F.U*(1-X*X/(A*A)):0;};
const fx=(F,X)=>X*F.c+depth(F,X)*F.sn;
function ifx(F,x){if(Math.abs(F.sn)<.02)return x/F.c;let a=-4*F.U,b=4*F.U;for(let i=0;i<26;i++){const m=(a+b)/2;if(fx(F,m)<x)a=m;else b=m;}return (a+b)/2;}
const turned=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
/* posición relativa a la parte del cuerpo -> píxeles, y al revés */
function fwd(F,part,r,m){
  if(part==='T'){
    const l=fx(F,(r.u-r.r)*F.U),h=fx(F,(r.u+r.r)*F.U),c=fx(F,r.u*F.U),x=(l+h)/2,rx=Math.max(2,(h-l)/2),y=r.v*F.L;
    return {cx:F.S.x+F.ex.x*x-F.ex.y*y,cy:F.S.y+F.ex.y*x+F.ex.x*y,rx,ry:r.q*F.L,ang:F.ang+r.a,turn:cl((c-x)/rx,-.45,.45),o:F.vis};
  }
  const g=seg(F,part),ang=Math.atan2(g.b.y-g.a.y,g.b.x-g.a.x)-Math.PI/2,c=Math.cos(ang),s=Math.sin(ang),x=r.u*F.U+flex(F,part,m),y=r.v*g.l;
  return {cx:g.a.x+c*x-s*y,cy:g.a.y+s*x+c*y,rx:r.r*F.U,ry:r.q*g.l,ang:ang+r.a,turn:0,o:ss(.14,.3,g.s)*ss(.12,.24,g.l/F.U)};
}
function inv(F,part,g,m){
  if(part==='T'){const dx=g.cx-F.S.x,dy=g.cy-F.S.y,x=F.ex.x*dx+F.ex.y*dy,y=-F.ex.y*dx+F.ex.x*dy,a=ifx(F,x-g.rx),b=ifx(F,x+g.rx);return {u:(a+b)/2/F.U,r:(b-a)/2/F.U,v:y/F.L,q:g.ry/F.L,a:turned(g.ang,F.ang)};}
  const q=seg(F,part),ang=Math.atan2(q.b.y-q.a.y,q.b.x-q.a.x)-Math.PI/2,c=Math.cos(ang),s=Math.sin(ang),dx=g.cx-q.a.x,dy=g.cy-q.a.y;
  return {u:(c*dx+s*dy-flex(F,part,m))/F.U,v:(-s*dx+c*dy)/q.l,r:g.rx/F.U,q:g.ry/q.l,a:turned(g.ang,ang)};
}
/* parte del cuerpo que hay debajo de un punto */
function nearest(p,t,only){
  const F=frame(t);if(!F)return null;let best='T',bd=1;
  for(const [k,r,s0] of [['FL',.115,.05],['FR',.115,.05],['AL',.14,.12],['AR',.14,.12],['GL',.2,.12],['GR',.2,.12]]){
    if(only&&!only.includes(k))continue;const g=seg(F,k);if(!only&&g.s<.25)continue;const dx=g.b.x-g.a.x,dy=g.b.y-g.a.y,u=cl(((p.x-g.a.x)*dx+(p.y-g.a.y)*dy)/(dx*dx+dy*dy||1),s0,1.12),d=Math.hypot(p.x-g.a.x-dx*u,p.y-g.a.y-dy*u)/(r*F.U);
    if(d<bd||(only&&best==='T')){bd=d;best=k;}
  }
  return best;
}
/* brazos que pasan por delante del torso: ahí no se pinta el torso */
function arms(t){
  const F=frame(t);if(!F)return [];const o=[];
  if(F.sc>.05)for(const [e,w] of [[LE,LW],[RE,RW]]){const a=F.P(e),b=F.P(w);if(Math.min(a.s,b.s)>.25)o.push([a.x,a.y,b.x+(b.x-a.x)*.32,b.y+(b.y-a.y)*.32,F.U*.095]);}
  for(const k of ['AL','AR']){const g=seg(F,k);if(g.s>.25)o.push([g.a.x+(g.b.x-g.a.x)*.4,g.a.y+(g.b.y-g.a.y)*.4,g.b.x,g.b.y,F.U*.115]);}
  return o;
}

/* zona que ocupa el cuerpo, con holgura: fuera de aquí nada se considera cuerpo */
function bones(t){
  const F=frame(t);if(!F||F.conf<.2)return [];const U=F.U,o=[[F.S.x,F.S.y,F.H.x,F.H.y,U*.46]],P=F.P;
  const add=(i,j,r,x)=>{const a=P(i),c=P(j);if(Math.min(a.s,c.s)>.15)o.push([a.x,a.y,c.x+(c.x-a.x)*x,c.y+(c.y-a.y)*x,U*r]);};
  add(LS,RS,.22,0);add(LS,LE,.24,.12);add(RS,RE,.24,.12);add(LE,LW,.18,.5);add(RE,RW,.18,.5);add(LH,LK,.27,0);add(RH,RK,.27,0);
  const n=P(0);if(n.s>.2)o.push([n.x,n.y,F.S.x,F.S.y,U*.26]);return o;
}

/* ---------- Posición de una edición en el instante t ---------- */
const E=new Map();               // corrección fina por movimiento de la piel
const sig=j=>j.s||(j.s=j.id+'|'+j.part+'|'+(j.m||0)+'|'+j.kf.map(k=>[k.t,k.cx,k.cy,k.rx,k.ry,k.ang].map(v=>v.toFixed(3)).join()).join(';'));
function rel(j,k){if(k._v===ver&&k._p===j.part)return k._r;const F=frame(k.t);if(!F)return null;const r=inv(F,j.part,k,j.m);for(const [n,v] of [['_r',r],['_v',ver],['_p',j.part]])Object.defineProperty(k,n,{value:v,writable:true,configurable:true,enumerable:false});return r;}
const mix=(a,b,u)=>{const o={};for(const k in a)o[k]=k==='a'?a.a+turned(b.a,a.a)*u:a[k]+(b[k]-a[k])*u;return o;};
function between(kf,t){let i=0;while(i<kf.length-1&&kf[i+1].t<=t)i++;const a=kf[i],b=kf[i+1];if(!b||t<=a.t)return [a,a,0];return [a,b,ss(0,1,(t-a.t)/(b.t-a.t))];}
const plain=(k)=>({cx:k.cx,cy:k.cy,rx:k.rx,ry:k.ry,ang:k.ang});
function base(j,t,one){
  const [a,b,u]=one?[one,one,0]:between(j.kf,t);
  if(j.part==='free'){const p=plain(a),q=plain(b),o={turn:0,o:1};for(const k in p)o[k]=p[k]+(q[k]-p[k])*u;return o;}
  const F=frame(t);if(!F)return null;const ra=rel(j,a),rb=rel(j,b);if(!ra||!rb)return null;return fwd(F,j.part,u?mix(ra,rb,u):ra,j.m);
}
function where(j,t){
  let g=base(j,t);if(!g){const k=between(j.kf,t)[0];return {...plain(k),turn:0,o:covers(t)?0:1,lost:covers(t)};}
  const e=E.get(sig(j));if(e&&T){const a=T.t,n=e.length;let l=0,h=n-1;if(t<=a[0])h=0;else if(t>=a[n-1])l=h;else while(h-l>1){const m=(l+h)>>1;if(a[m]<=t)l=m;else h=m;}
    const p=e[l],q=e[h],u=h===l?0:(t-a[l])/(a[h]-a[l]);if(p&&q){const f=i=>p[i]+(q[i]-p[i])*u,k=Math.exp(f(3));g={...g,cx:g.cx+f(0),cy:g.cy+f(1),ang:g.ang+f(2),rx:g.rx*k,ry:g.ry*k};}}
  return g;
}

/* ---------- Ajuste fino: sigue la textura de la piel, con el esqueleto como guía ---------- */
let queue=[],busy=false,tick=0;const pyr=new Map();
function P(i){let p=pyr.get(i);if(!p){p=Engine.pyramid(T.g[i],T.gw,T.gh);pyr.set(i,p);if(pyr.size>6)pyr.delete(pyr.keys().next().value);}return p;}
const simOf=(a,b)=>{const s=b.ry/a.ry,d=b.ang-a.ang,A=Math.cos(d)*s,B=Math.sin(d)*s;return {a:A,b:B,tx:b.cx-A*a.cx+B*a.cy,ty:b.cy-B*a.cx-A*a.cy};};
const mul=(M,N)=>({a:M.a*N.a-M.b*N.b,b:M.b*N.a+M.a*N.b,tx:M.a*N.tx-M.b*N.ty+M.tx,ty:M.b*N.tx+M.a*N.ty+M.ty});
const pause=()=>new Promise(r=>setTimeout(r,0));
async function follow(j,key,dir,stop,mine){
  const q=T.q,out=new Map(),sm=g=>({cx:g.cx*q,cy:g.cy*q,rx:g.rx*q,ry:g.ry*q,ang:g.ang}),reg=j.region||(g=>g);
  let i=idx(key.t),b0=base(j,T.t[i],key);if(!b0)return out;let cur={...sm(b0)};out.set(i,[0,0,0,0]);
  let ref=i,G0={...cur},M={a:1,b:0,tx:0,ty:0},Pt=null,F0=frame(T.t[i]),bad=0,e=[0,0,0,0];const free=j.part==='free';
  const seeds=()=>{const t=T.t[i],A=free||j.part!=='T'?[]:arms(t);let p=Engine.pick(P(i),reg(cur));if(A.length)p=p.filter(o=>!A.some(c=>{const dx=c[2]-c[0],dy=c[3]-c[1],u=cl(((o.x/q-c[0])*dx+(o.y/q-c[1])*dy)/(dx*dx+dy*dy||1),0,1);return Math.hypot(o.x/q-c[0]-dx*u,o.y/q-c[1]-dy*u)<c[4]*1.1;}));return p.slice(0,48);};
  Pt=seeds();
  while(i!==stop&&i+dir>=0&&i+dir<T.t.length){
    if(!mine())return null;if(performance.now()-tick>11){await pause();tick=performance.now();if(!mine())return null;}
    const pi=i,p0=base(j,T.t[pi],key);i+=dir;const t=T.t[i],b=base(j,t,key),dt=Math.abs(t-T.t[pi]);
    if(!b||!p0){e=[0,0,0,0];out.set(i,e);Pt=null;continue;}
    const s1=sm(b),D=free?{a:1,b:0,tx:0,ty:0}:simOf(sm(p0),s1),F=frame(t),U=(free?T.H*.4:F.U)*q;
    const ok=free||(b.o>.4&&(j.part!=='T'||Math.abs(F.sc-F0.sc)<.22));let hit=false;
    if(!Pt&&ok){const g={...s1,cx:s1.cx+e[0]*q,cy:s1.cy+e[1]*q};cur=g;ref=i;G0={...g};M={a:1,b:0,tx:0,ty:0};F0=F;Pt=seeds();out.set(i,e=e.map(v=>v*Math.exp(-dt/.35)));continue;}
    if(ok&&Pt&&Pt.length>=8){
      const A=P(pi),B=P(i),Mp=mul(D,M),Q=Pt.map(p=>{const f=Engine.app(M,p),g=Engine.app(Mp,p),r=Engine.lk(A,B,f.x,f.y,g.x,g.y,3);return r&&r.err<13?r:null;}),r=Engine.robust(Pt,Q,Mp);
      if(r&&r.n>=Math.max(7,Pt.length*.3)){const c=Engine.app(r.M,{x:G0.cx,y:G0.cy}),d=Engine.app(Mp,{x:G0.cx,y:G0.cy});
        if(free||Math.hypot(c.x-d.x,c.y-d.y)<U*(.05+.25*dt)){M=r.M;hit=true;
          const R=P(ref),Q2=Pt.map(p=>{const g=Engine.app(M,p),z=Engine.lk(R,B,p.x,p.y,g.x,g.y,1);return z&&z.err<11&&Math.hypot(z.x-g.x,z.y-g.y)<2.5?z:null;}),z=Engine.robust(Pt,Q2,M);if(z&&z.n>=Math.max(8,Pt.length*.4)){M=z.M;bad=0;}else bad++;}}
    }
    if(!hit){M=mul(D,M);bad+=2;}
    const c=Engine.app(M,{x:G0.cx,y:G0.cy}),k=Math.hypot(M.a,M.b);let ex=c.x-s1.cx,ey=c.y-s1.cy,ea=turned(G0.ang+Math.atan2(M.b,M.a),s1.ang),ek=Math.log(k*G0.ry/s1.ry);
    if(!free){
      // la piel manda, pero sin alejarse del esqueleto más de un margen
      const lim=(v,m,r)=>{const a=Math.abs(v);return a>m?v*(1-r*(1-m/a)):v;},r=1-Math.exp(-dt/.35),n=Math.hypot(ex,ey),L=U*.05;
      if(n>L){const f=1-r*(1-L/n);ex*=f;ey*=f;}ea=lim(ea,.09,r);ek=lim(ek,.07,r);
      if(!hit||!ok){const f=Math.exp(-dt/(ok?.9:.3));ex*=f;ey*=f;ea*=f;ek*=f;}
    }
    e=[ex/q,ey/q,ea,ek];out.set(i,e);cur={cx:s1.cx+ex,cy:s1.cy+ey,ang:s1.ang+ea,rx:s1.rx*Math.exp(ek),ry:s1.ry*Math.exp(ek)};
    M=simOf(G0,{...cur,ry:G0.ry*Math.exp(ek)*s1.ry/G0.ry});
    if(!ok)Pt=null;else if(bad>5){ref=i;G0={...cur};M={a:1,b:0,tx:0,ty:0};F0=F;Pt=seeds();bad=0;}
  }
  return out;
}
async function refine(j,mine){
  const n=T.t.length,kf=j.kf,R=new Array(n).fill(null);
  for(let a=0;a<kf.length;a++){
    const lo=a?idx(kf[a-1].t):0,hi=a<kf.length-1?idx(kf[a+1].t):n-1;
    for(const [d,s] of [[1,hi],[-1,lo]]){const m=await follow(j,kf[a],d,s,mine);if(!m)return null;
      m.forEach((e,i)=>{const t=T.t[i];let w=1;if(d>0&&a<kf.length-1)w=1-ss(0,1,(t-kf[a].t)/(kf[a+1].t-kf[a].t));if(d<0&&a)w=ss(0,1,(t-kf[a-1].t)/(kf[a].t-kf[a-1].t));if(i===idx(kf[a].t)&&d<0)return;const r=R[i]||(R[i]=[0,0,0,0]);for(let c=0;c<4;c++)r[c]+=e[c]*w;});}
  }
  const o=R.map((_,i)=>{const s=[0,0,0,0];let w=0;for(let d=-3;d<=3;d++){const r=R[i+d];if(!r)continue;const u=(T.t[i+d]-T.t[i])/.07,g=Math.exp(-u*u/2);w+=g;for(let c=0;c<4;c++)s[c]+=r[c]*g;}return w?s.map(v=>v/w):[0,0,0,0];});
  return o;
}
let jobs=[];
/* siluetas anterior y posterior al instante t */
function mask(t){
  if(!covers(t))return live&&live.M&&Math.abs(live.t-t)<.3?{a:live.M,b:live.M,u:0}:null;
  const a=T.t,n=a.length;let l=0,h=n-1;if(t<=a[0])h=0;else if(t>=a[n-1])l=h;else while(h-l>1){const m=(l+h)>>1;if(a[m]<=t)l=m;else h=m;}
  const p=T.m[l]||T.m[h],q=T.m[h]||T.m[l];return p?{a:p,b:q,u:h===l?0:(t-a[l])/(a[h]-a[l])}:null;
}
/* pide el ajuste fino de una lista de ediciones; se cancela y repite solo lo que cambie */
function polish(list){jobs=list;if(!busy)pump();}
async function pump(){
  busy=true;try{for(;;){
    if(!T||!T.done)break;const me=run,j=jobs.find(x=>!E.has(sig(x)));if(!j)break;const s=sig(j);
    let r=null;try{r=await refine(j,()=>me===run&&jobs.some(x=>sig(x)===s));}catch(e){console.error(e);r=T.t.map(()=>[0,0,0,0]);}
    if(r){E.set(s,r);if(E.size>60)E.delete(E.keys().next().value);}else await pause();
  }}finally{busy=false;}
}
const pending=()=>!!T&&T.done&&jobs.some(j=>!E.has(sig(j)));
const lc=document.createElement('canvas');
async function look(src,W,H,t){await load();const z=Math.min(1,960/Math.max(W,H));lc.width=Math.round(W*z);lc.height=Math.round(H*z);lc.getContext('2d').drawImage(src,0,0,lc.width,lc.height);const k=await detect(lc,W,H,live&&live.k);const M=good(k)?await shape(lc,W,H,k,false):null;if(good(k)){live={t,k,M,p:live&&live.t<t?{t:live.t,k:live.k}:null};ver++;}else if(live){live=null;ver++;}return !!live;}
/* foto fija */
async function still(src,W,H,prog){await load(prog||(()=>{}));const k=await choose(src,W,H),ok=!!good(k);return {k,ok,M:ok?await shape(src,W,H,k,false):null};}
const outline_=(src,W,H,k)=>shape(src,W,H,k,false);
/* cabeza en una foto: una pasada general y otra de cerca. Vale también para selfies en los que no se ve el torso */
async function head(src,W,H,prog){
  await load(prog||(()=>{}));let k=await choose(src,W,H);const c=[0,1,2,3,4].filter(i=>k[i*3+2]>.2);if(!c.length)return null;
  const m=c.reduce((p,i)=>({x:p.x+k[i*3]/c.length,y:p.y+k[i*3+1]/c.length}),{x:0,y:0}),r=Math.max(...c.map(i=>Math.hypot(k[i*3]-m.x,k[i*3+1]-m.y)),Math.max(W,H)*.012),s=Math.min(Math.max(W,H),r*9),z=await infer(src,W,H,{x:m.x-s/2,y:m.y-s/2,s}),sc=q=>[0,1,2,3,4].reduce((t,i)=>t+q[i*3+2],0);
  return sc(z)>sc(k)*.9?z:k;
}
const square=(src,W,H)=>{const s=Math.max(W,H);return shape(src,W,H,null,false,{x:(W-s)/2,y:(H-s)/2,s});};
return {head,square,still,outline:outline_,load,analyse,job:j=>j,get ready(){return !!model;},look,frame,where,nearest,arms,bones,mask,fwd,inv,polish,pending,covers,seg,kps,
  get done(){return !!T&&T.done;},get frac(){return T?T.frac:0;},get version(){return ver;},get found(){return !!T&&T.k.some(good);},get T(){return T;},stop(){run++;T=null;live=null;ver++;jobs=[];E.clear();pyr.clear();}};
})();

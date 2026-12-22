/* Foto con IA: un servicio externo (OpenAI) dibuja el músculo y la app lo encaja sobre la foto original.
   La cara, el pelo y el fondo del resultado son siempre los píxeles de la foto de partida.
   No hay texto libre: solo zonas e intensidad. La ropa se queda como está. */
'use strict';
const Foto=(()=>{
const $=i=>document.getElementById(i),URL_AI='https://api.openai.com/v1/images/edits',MODEL='gpt-image-2.6-sunburst',PRICE={t:5,i:8,o:30}; // dólares por millón de unidades
const MAXE=2048,PX=2.0e6;
const ZONES=[['all','Todo','the whole body: shoulders, chest, arms, abdomen, back and legs, in balanced proportion'],['abs','Abdomen','the abdomen (rectus abdominis and obliques)'],['chest','Pecho','the chest (pectorals)'],['delts','Hombros','the shoulders (deltoids and upper trapezius)'],['arms','Brazos','the arms (biceps, triceps and forearms)'],['back','Espalda','the back (lats, trapezius and the width they give to the torso)'],['legs','Piernas','the legs (quadriceps, hamstrings and calves)']];
const LEVELS=[['nat','Natural','a naturally trained physique after one or two years of consistent training: fuller muscles with soft, believable definition'],['ath','Atlético','a clearly athletic, muscular physique after several years of natural training: full muscles, low body fat and visible definition'],['pro','Culturista','a bodybuilder physique: very full, dense muscles, low body fat, clear separation and slight vascularity, still anatomically possible for this person\'s height and frame']];
const HAIR=[['temples','Entradas','fill in the receding temples on both sides so the front hairline becomes continuous'],['front','Frente más corta','bring the front hairline down by roughly one finger width so the forehead looks shorter and balanced with the rest of the face'],['dense','Más densidad','increase the density of the hair over the whole scalp so that no scalp shows through thin areas'],['crown','Coronilla','fill in the thinning crown at the top and back of the head'],['grey','Cubrir canas','return the grey hairs to the natural hair colour this person already has, keeping natural variation between strands']];
const HLEVELS=[['sub','Sutil','a restrained improvement that most people would not notice unless they compared both photos'],['nat','Natural','the healthy result of a very good hair transplant one year later, right for the apparent age of this person'],['full','Completo','a full, dense head of hair, still believable for this person']];
const HTIPS=['Solo se envía la zona de la cabeza, no la foto entera.','De las cejas para abajo, tu cara sigue siendo la de la foto.','El cuerpo y el pelo se pueden combinar: uno no borra al otro.','Funciona mejor de frente, sin gorra y con luz natural.','Si dudas entre dos niveles, el más suave suele ser más creíble.'];
const TIPS=['Tu cara y el fondo se quedan con los píxeles de tu foto.','Suele tardar menos de dos minutos. No salgas de la app.','Mantén pulsado «Original» para comparar.','El cuerpo y el pelo se pueden combinar: uno no borra al otro.','Con buena luz lateral, el músculo queda más creíble.'];
const cl=(v,a,b)=>Math.max(a,Math.min(b,v)),mk=(w,h)=>{const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c;};
const X=(c,r)=>c.getContext('2d',r?{willReadFrequently:true}:undefined);
const store={get(k){try{return localStorage.getItem(k)||'';}catch(e){return store[k]||'';}},set(k,v){store[k]=v;try{v?localStorage.setItem(k,v):localStorage.removeItem(k);}catch(e){}}};

/* ---------- Máscaras ---------- */
/* silueta de Body (recorte cuadrado) llevada a una rejilla gw x gh de la foto */
function toGrid(M,W,H,gw,gh){
  const o=new Float32Array(gw*gh);if(!M)return o;const n=M.n;
  for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){
    const u=((x+.5)/gw*W-M.x)/M.s*n-.5,v=((y+.5)/gh*H-M.y)/M.s*n-.5;if(u<0||v<0||u>=n-1||v>=n-1)continue;
    const X0=u|0,Y0=v|0,a=u-X0,b=v-Y0,i=Y0*n+X0;o[y*gw+x]=((M.m[i]*(1-a)+M.m[i+1]*a)*(1-b)+(M.m[i+n]*(1-a)+M.m[i+n+1]*a)*b)/255;}
  return o;
}
function box(a,w,h,r){ // media móvil separable
  const t=new Float32Array(a.length),o=new Float32Array(a.length),k=1/(2*r+1);
  for(let y=0;y<h;y++){let s=0;const q=y*w;for(let i=-r;i<=r;i++)s+=a[q+cl(i,0,w-1)];for(let x=0;x<w;x++){t[q+x]=s*k;s+=a[q+Math.min(w-1,x+r+1)]-a[q+Math.max(0,x-r)];}}
  for(let x=0;x<w;x++){let s=0;for(let i=-r;i<=r;i++)s+=t[cl(i,0,h-1)*w+x];for(let y=0;y<h;y++){o[y*w+x]=s*k;s+=t[Math.min(h-1,y+r+1)*w+x]-t[Math.max(0,y-r)*w+x];}}
  return o;
}
function grow(a,w,h,r){ // dilata r celdas (cuadrado, en dos pasadas)
  const t=new Float32Array(a.length),o=new Float32Array(a.length);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let m=0;for(let i=Math.max(0,x-r);i<=Math.min(w-1,x+r);i++)m=Math.max(m,a[y*w+i]);t[y*w+x]=m;}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let m=0;for(let i=Math.max(0,y-r);i<=Math.min(h-1,y+r);i++)m=Math.max(m,t[i*w+x]);o[y*w+x]=m;}
  return o;
}
const sst=(a,b,x)=>{x=cl((x-a)/(b-a),0,1);return x*x*(3-2*x);};
const segD=(x,y,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,t=cl(((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1),0,1);return Math.hypot(x-a.x-dx*t,y-a.y-dy*t);};
/* medidas del cuerpo a partir de las articulaciones */
function anatomy(k){
  const P=i=>({x:k[i*3],y:k[i*3+1],c:k[i*3+2]}),mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  const ls=P(5),rs=P(6),lh=P(11),rh=P(12),sm=mid(ls,rs),hips=Math.max(lh.c,rh.c)>.3,hm=hips?mid(lh,rh):null,sw=Math.hypot(ls.x-rs.x,ls.y-rs.y),L=hm?Math.hypot(hm.x-sm.x,hm.y-sm.y):sw*1.45,U=Math.max(sw,L*.62);
  // cabeza: del cuello hacia arriba, siguiendo la dirección real de la cara
  const f=[0,1,2,3,4].map(P).filter(p=>p.c>.3);let head=null;
  if(f.length){const nose=P(0).c>.3?P(0):{x:f.reduce((s,p)=>s+p.x,0)/f.length,y:f.reduce((s,p)=>s+p.y,0)/f.length};let ax=nose.x-sm.x,ay=nose.y-sm.y,d=Math.hypot(ax,ay);if(d<U*.2){ax=0;ay=-1;d=U*.55;}else{ax/=d;ay/=d;}
    const hs=cl(d,U*.38,U*.75);head={nose,ax,ay,hs,chin:{x:nose.x-ax*hs*.36,y:nose.y-ay*hs*.36},top:{x:nose.x+ax*hs*.62,y:nose.y+ay*hs*.62},r:hs*.62};}
  return {P,ls,rs,lh,rh,sm,hm,L,U,head};
}
/* 1 donde manda la foto original: cara, pelo y mitad alta del cuello */
function headMask(a,W,H,gw,gh){
  const o=new Float32Array(gw*gh),h=a.head;if(!h)return o;
  for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){
    const px=(x+.5)/gw*W,py=(y+.5)/gh*H,t=((h.nose.x-px)*h.ax+(h.nose.y-py)*h.ay)/h.hs; // 0 en la nariz, .36 en la barbilla, 1 en los hombros
    const d=segD(px,py,h.chin,h.top)/h.r;o[y*gw+x]=(1-sst(1,1.35,d))*(1-sst(.40,.66,t));}
  return o;
}
/* zonas elegidas, con margen para que el músculo pueda crecer; todo 1 si se edita el cuerpo entero */
function zoneMask(a,zones,W,H,gw,gh){
  const o=new Float32Array(gw*gh);if(zones.has('all')||!zones.size)return o.fill(1);
  const {P,ls,rs,lh,rh,sm,hm,U,L}=a,C=[],ok=(...p)=>p.every(q=>q.c>.25),seg=(p,q,r)=>C.push([p,q,r]),at=t=>hm?{x:sm.x+(hm.x-sm.x)*t,y:sm.y+(hm.y-sm.y)*t}:{x:sm.x,y:sm.y+L*t},lerp=(p,q,t)=>({x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t});
  if(zones.has('abs'))seg(at(.52),at(1.02),U*.54);
  if(zones.has('chest'))seg(at(.20),at(.34),U*.62);
  if(zones.has('back'))seg(at(.05),at(.85),U*.78);
  if(zones.has('delts')){seg(ls,lerp(ls,P(7),.35),U*.36);seg(rs,lerp(rs,P(8),.35),U*.36);seg(ls,rs,U*.26);}
  if(zones.has('arms')){if(ok(ls,P(7)))seg(lerp(ls,P(7),.1),P(7),U*.36);if(ok(P(7),P(9)))seg(P(7),P(9),U*.30);if(ok(rs,P(8)))seg(lerp(rs,P(8),.1),P(8),U*.36);if(ok(P(8),P(10)))seg(P(8),P(10),U*.30);}
  if(zones.has('legs')){if(ok(lh,P(13)))seg(lh,P(13),U*.42);if(ok(P(13),P(15)))seg(P(13),P(15),U*.32);if(ok(rh,P(14)))seg(rh,P(14),U*.42);if(ok(P(14),P(16)))seg(P(14),P(16),U*.32);}
  if(!C.length)return o.fill(1);
  for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){const px=(x+.5)/gw*W,py=(y+.5)/gh*H;let m=0;for(const[p,q,r]of C)m=Math.max(m,1-sst(.72,1,segD(px,py,p,q)/r));o[y*gw+x]=m;}
  return o;
}

/* ---------- Cabeza ----------
   Coordenadas propias: origen entre los ojos, v hacia la coronilla, unidad s = distancia entre los ojos.
   En esa medida las cejas quedan hacia .45, el nacimiento del pelo entre 1.1 y 1.6 y la coronilla hacia 2. */
function headFrame(k){
  const P=i=>({x:k[i*3],y:k[i*3+1],c:k[i*3+2]}),n=P(0),a=P(1),b=P(2),e1=P(3),e2=P(4),D=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y),ears=e1.c>.3&&e2.c>.3;let E,ux,uy,s,back=false;
  if(a.c>.35&&b.c>.35&&D(a,b)>4){E={x:(a.x+b.x)/2,y:(a.y+b.y)/2};const d=D(a,b);ux=(a.x-b.x)/d;uy=(a.y-b.y)/d;s=Math.max(d,ears?D(e1,e2)/2.4:0,n.c>.35?D(n,E)/.95:0);}
  else if(ears&&P(5).c>.25&&P(6).c>.25){back=true;E={x:(e1.x+e2.x)/2,y:(e1.y+e2.y)/2};const d=D(e1,e2);ux=(e1.x-e2.x)/d;uy=(e1.y-e2.y)/d;s=d/2.4;}else return null;
  let vx=uy,vy=-ux;const low=back?{x:(P(5).x+P(6).x)/2,y:(P(5).y+P(6).y)/2}:n;if((low.x-E.x)*vx+(low.y-E.y)*vy>0){vx=-vx;vy=-vy;}
  // hasta dónde llega la cara a cada lado: con la cabeza girada, un lado se ve más ancho
  const side=[1.2,1.2];for(const q of[e1,e2])if(q.c>.3){const u=((q.x-E.x)*ux+(q.y-E.y)*uy)/s;side[u>0?1:0]=cl(Math.abs(u),.7,1.45);}
  return {E,ux,uy,vx,vy,s,back,side};
}
/* recorte que se envía: cabeza, cuello y algo de fondo */
function headBox(f,W,H){const cx=f.E.x+f.vx*f.s*.5,cy=f.E.y+f.vy*f.s*.5,x0=Math.max(0,Math.round(cx-f.s*3.5)),y0=Math.max(0,Math.round(cy-f.s*3.7)),x1=Math.min(W,Math.round(cx+f.s*3.5)),y1=Math.min(H,Math.round(cy+f.s*3.3));return {x:x0,y:y0,w:x1-x0,h:y1-y0};}
/* 1 donde puede cambiar el pelo; 0 de las cejas para abajo. f ya en coordenadas del recorte */
function hairZone(f,W,H,gw,gh){
  const o=new Float32Array(gw*gh);
  for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){
    const dx=(x+.5)/gw*W-f.E.x,dy=(y+.5)/gh*H-f.E.y,u=(dx*f.ux+dy*f.uy)/f.s,v=(dx*f.vx+dy*f.vy)/f.s,a=Math.abs(u)/f.side[u>0?1:0]*1.2;
    const lo=f.back?-.55:a<.95?.60:.60-.52*sst(.95,1.3,a);o[y*gw+x]=sst(lo,lo+.24,v)*(1-sst(.86,1,Math.hypot(u/2.7,(v-1)/2.9)));}
  return o;
}
/* cara: el mejor sitio para medir si la IA ha movido la cabeza */
function faceZone(f,z,W,H,gw,gh){const o=new Float32Array(gw*gh);for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){const dx=(x+.5)/gw*W-f.E.x,dy=(y+.5)/gh*H-f.E.y,u=(dx*f.ux+dy*f.uy)/f.s,v=(dx*f.vx+dy*f.vy)/f.s;o[y*gw+x]=Math.hypot(u/1.55,(v+.75)/1.75)<1&&z[y*gw+x]<.02?1:0;}return o;}

/* ---------- Encaje ---------- */
function gray(c,w,h){const t=mk(w,h);X(t,1).drawImage(c,0,0,w,h);const d=X(t,1).getImageData(0,0,w,h).data,g=new Float32Array(w*h);for(let i=0;i<g.length;i++)g[i]=d[i*4]*.299+d[i*4+1]*.587+d[i*4+2]*.114;return g;}
/* la IA a veces desplaza o escala un poco la imagen: mide ese cambio con el fondo y la cara, que no deberían moverse, y lo deshace */
function align(A,B,W,H,still,gw,gh){
  const q=Math.min(1,720/Math.max(W,H)),w=Math.round(W*q),h=Math.round(H*q),g=c=>box(box(gray(c,w,h),w,h,1),w,h,1),pa=Engine.pyramid(g(A),w,h),pb=Engine.pyramid(g(B),w,h);
  const fixed=(x,y)=>still[Math.min(gh-1,y/h*gh|0)*gw+Math.min(gw-1,x/w*gw|0)]>.97;
  const P=[];for(let j=0;j<3;j++)for(let i=0;i<3;i++)P.push(...Engine.pick(pa,{cx:w*(i+.5)/3,cy:h*(j+.5)/3,rx:w/4.6,ry:h/4.6,ang:0}).filter(p=>fixed(p.x,p.y)));
  if(P.length<12)return {c:B,moved:0,n:0};
  // ida y vuelta: solo valen los puntos que, al volver, caen donde salieron
  const near=M=>P.map(p=>{const e=Engine.app(M,p),r=Engine.lk(pa,pb,p.x,p.y,e.x,e.y,4);if(!r||r.err>20||Math.hypot(r.x-e.x,r.y-e.y)>w*.05)return null;const b=Engine.lk(pb,pa,r.x,r.y,p.x,p.y,3);return b&&Math.hypot(b.x-p.x,b.y-p.y)<.8?r:null;});
  let M={a:1,b:0,tx:0,ty:0},r=null;
  for(let t=0;t<3;t++){const z=Engine.robust(P,near(M),{a:1,b:0,tx:0,ty:0});if(!z||z.n<8)break;r=z;M=z.M;}
  if(!r||r.n<12||(r.n<r.ok*.4&&r.n<28)||Math.abs(Math.hypot(M.a,M.b)-1)>.08)return {c:B,moved:0,n:r?r.n:0,weak:true};
  const sx=W/w,moved=Math.max(...[[0,0],[w,0],[0,h],[w,h]].map(([x,y])=>{const p=Engine.app(M,{x,y});return Math.hypot(p.x-x,p.y-y);}))/w;if(moved<.0004)return {c:B,moved,n:r.n};
  // B(M·p) -> dibuja con la inversa de M
  const D=M.a*M.a+M.b*M.b,ia=M.a/D,ib=-M.b/D,tx=M.tx*sx,ty=M.ty*sx,o=mk(W,H),x=X(o);x.drawImage(B,0,0);x.imageSmoothingQuality='high';x.setTransform(ia,ib,-ib,ia,-(ia*tx-ib*ty),-(ib*tx+ia*ty));
  {const z=Math.ceil(Math.max(W,H)*.1);x.drawImage(B,0,0,1,H,-z,0,z+1,H);x.drawImage(B,W-1,0,1,H,W-1,0,z+1,H);x.drawImage(B,0,0,W,1,0,-z,W,z+1);x.drawImage(B,0,H-1,W,1,0,H-1,W,z+1);} // alarga el borde donde a la IA le falta imagen
  x.drawImage(B,0,0);x.setTransform(1,0,0,1,0,0);
  return {c:o,moved,n:r.n,of:r.ok,M};
}
/* rellena los huecos (peso 0) con lo que hay alrededor, de grueso a fino */
function pullPush(v,wt,w,h){
  if(w<=2||h<=2){let s=[0,0,0],n=0;for(let i=0;i<w*h;i++){n+=wt[i];for(let c=0;c<3;c++)s[c]+=v[i*3+c]*wt[i];}for(let i=0;i<w*h;i++)for(let c=0;c<3;c++)v[i*3+c]=wt[i]>.5?v[i*3+c]:n>1e-4?s[c]/n:0;return v;}
  const W2=(w+1)>>1,H2=(h+1)>>1,a=new Float32Array(W2*H2*3),b=new Float32Array(W2*H2);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,j=(y>>1)*W2+(x>>1),k=wt[i];if(!k)continue;b[j]+=k;for(let c=0;c<3;c++)a[j*3+c]+=v[i*3+c]*k;}
  for(let j=0;j<b.length;j++)if(b[j]>1e-6){for(let c=0;c<3;c++)a[j*3+c]/=b[j];b[j]=Math.min(1,b[j]);}
  pullPush(a,b,W2,H2);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,k=Math.min(1,wt[i]);if(k>=1)continue;const u=cl((x-.5)/2,0,W2-1),z=cl((y-.5)/2,0,H2-1),X0=u|0,Y0=z|0,X1=Math.min(W2-1,X0+1),Y1=Math.min(H2-1,Y0+1),fx=u-X0,fy=z-Y0;
    for(let c=0;c<3;c++){const f=(a[(Y0*W2+X0)*3+c]*(1-fx)+a[(Y0*W2+X1)*3+c]*fx)*(1-fy)+(a[(Y1*W2+X0)*3+c]*(1-fx)+a[(Y1*W2+X1)*3+c]*fx)*fy;v[i*3+c]=v[i*3+c]*k+f*(1-k);}}
  return v;
}
/* grano de la foto: contraste fino que queda al quitar lo suave, medido en las zonas más lisas del cuerpo */
function grain(d,W,H,al,gw,gh){
  const s=[],n=8;for(let y=2;y<H-n-2;y+=n)for(let x=2;x<W-n-2;x+=n){if(al[Math.min(gh-1,(y+4)/H*gh|0)*gw+Math.min(gw-1,(x+4)/W*gw|0)]<.95)continue;
    let v=0,m=0;for(let j=0;j<n;j++)for(let i=0;i<n;i++){const o=((y+j)*W+x+i)*4+1,e=d[o]-(d[o-4]+d[o+4]+d[o-W*4]+d[o+W*4])/4;v+=e*e;m+=d[o];}m/=n*n;if(m>18&&m<245)s.push(Math.sqrt(v/(n*n)));}
  if(s.length<40)return 0;s.sort((a,b)=>a-b);return s[s.length*.3|0];}
/* A: foto; B: resultado de la IA ya alineado; MA y MB: siluetas. O: {k,zones} para el cuerpo o {hair:{f,zone}} para el pelo.
   Devuelve el lienzo final o, con el pelo, solo la capa nueva con su transparencia */
function blend(A,B,W,H,MA,MB,O){
  const z=Math.min(1,448/Math.max(W,H)),gw=Math.round(W*z),gh=Math.round(H*z),hair=O.hair,zones=O.zones||new Set(),sa=toGrid(MA,W,H,gw,gh),sb=toGrid(MB,W,H,gw,gh),a=hair?null:anatomy(O.k),hd=hair?hair.zone.map(v=>1-v):headMask(a,W,H,gw,gh),zn=hair?new Float32Array(gw*gh).fill(1):zoneMask(a,zones,W,H,gw,gh);
  if(O.cov)for(let i=0;i<zn.length;i++)zn[i]*=O.cov[i];
  const r=Math.max(2,Math.round(Math.max(gw,gh)*.014)),soft=q=>{const o=box(box(grow(q,gw,gh,r+2),gw,gh,r),gw,gh,Math.max(1,r>>1));for(let i=0;i<o.length;i++)o[i]*=(1-hd[i])*zn[i];return o;};
  // abdomen y pecho no cambian el contorno: se quedan dentro de la silueta original
  if(!hair&&[...zones].every(q=>q==='abs'||q==='chest')){const e=Math.max(1,Math.round(r*.7)),q=box(box(grow(sa.map((v,i)=>1-sst(.35,.65,Math.min(v,sb[i]))),gw,gh,e),gw,gh,e),gw,gh,1);for(let i=0;i<zn.length;i++)zn[i]*=1-q[i];}
  const hard=new Float32Array(gw*gh);for(let i=0;i<hard.length;i++)hard[i]=Math.max(sa[i],sb[i])>.28?1:0;let al=soft(hard);
  const calm=box(grow(hard,gw,gh,r+2),gw,gh,r); // 0 en lo que no es cuerpo: solo eso (y la cara) sirve para medir el tono
  const da=X(A,1).getImageData(0,0,W,H),db=X(B,1).getImageData(0,0,W,H).data,p=da.data,N=W*H;
  // corrige el tono: lo que la IA cambió fuera del cuerpo (luz, blancos) se resta también dentro
  const lw=Math.max(8,Math.round(W/Math.max(W,H)*96)),lh=Math.max(8,Math.round(H/Math.max(W,H)*96)),dv=new Float32Array(lw*lh*3),dw=new Float32Array(lw*lh),cnt=new Float32Array(lw*lh);
  for(let y=0;y<H;y+=2){const gy=Math.min(gh-1,y/H*gh|0)*gw,ly=Math.min(lh-1,y/H*lh|0)*lw;for(let x=0;x<W;x+=2){const gi=gy+Math.min(gw-1,x/W*gw|0),m=hd[gi]>.97?0:calm[gi],j=ly+Math.min(lw-1,x/W*lw|0);cnt[j]++;if(m>.02)continue;const i=(y*W+x)*4,e0=p[i]-db[i],e1=p[i+1]-db[i+1],e2=p[i+2]-db[i+2];if(Math.abs(e0)+Math.abs(e1)+Math.abs(e2)>150)continue;dw[j]++;dv[j*3]+=e0;dv[j*3+1]+=e1;dv[j*3+2]+=e2;}}
  for(let j=0;j<dw.length;j++){if(dw[j]>cnt[j]*.35){for(let c=0;c<3;c++)dv[j*3+c]=cl(dv[j*3+c]/dw[j],-34,34);dw[j]=1;}else{dw[j]=0;dv[j*3]=dv[j*3+1]=dv[j*3+2]=0;}}
  pullPush(dv,dw,lw,lh);const ch=[0,1,2].map(c=>{const t=new Float32Array(lw*lh);for(let j=0;j<t.length;j++)t[j]=dv[j*3+c];return box(box(t,lw,lh,3),lw,lh,2);});
  // si la silueta se queda corta (una mano, un codo), sigue lo que de verdad ha cambiado pegado al cuerpo, para no dejar medias tintas
  {const df=new Float32Array(gw*gh),qx=W/gw,qy=H/gh;for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){const lj=Math.min(lh-1,y/gh*lh|0)*lw+Math.min(lw-1,x/gw*lw|0);let a0=0,a1=0,a2=0,n=0;for(let j=0;j<3;j++)for(let i=0;i<3;i++){const o=((((y+(j+.5)/3)*qy)|0)*W+((x+(i+.5)/3)*qx|0))*4;a0+=p[o]-db[o];a1+=p[o+1]-db[o+1];a2+=p[o+2]-db[o+2];n++;}df[y*gw+x]=Math.abs(a0/n-ch[0][lj])+Math.abs(a1/n-ch[1][lj])+Math.abs(a2/n-ch[2][lj]);}
   const d2=box(df,gw,gh,1);let f=[];for(let i=0;i<hard.length;i++)if(hard[i])f.push(i);
   for(let t=0,T=Math.round(Math.max(gw,gh)*.22);t<T&&f.length;t++){const nx=[];for(const i of f){const x=i%gw;for(const j of[x?i-1:-1,x<gw-1?i+1:-1,i-gw,i+gw])if(j>=0&&j<hard.length&&!hard[j]&&d2[j]>42&&hd[j]<.5){hard[j]=1;nx.push(j);}}f=nx;}
   al=soft(hard);
   // pelo: solo entra lo que de verdad ha cambiado; la frente que queda a la vista sigue siendo la de la foto
   if(hair){const g=Math.max(1,Math.round(hair.f.s/W*gw*.07)),c=box(box(grow(d2.map(v=>sst(18,44,v)),gw,gh,g),gw,gh,g),gw,gh,1);for(let i=0;i<al.length;i++)al[i]*=c[i];}}
  const gm=hair?hd.map((v,i)=>v>.95&&sa[i]>.6?1:0):al,na=grain(p,W,H,gm,gw,gh),nb=grain(db,W,H,gm,gw,gh),ns=Math.min(7,Math.sqrt(Math.max(0,na*na-nb*nb))*1.05);
  // ruido con la textura del de un sensor (algo suavizado), en un mosaico de 256 y con la misma medida que usa grain()
  let sd=1234567;const rnd=()=>{sd=(sd*1664525+1013904223)|0;return (sd>>>0)/4294967296;};const NT=256,nz=new Float32Array(NT*NT);
  if(ns>.25){const t=new Float32Array(NT*NT);for(let i=0;i<t.length;i++)t[i]=rnd()+rnd()+rnd()-1.5;let q=0;for(let y=0;y<NT;y++)for(let x=0;x<NT;x++){const g=(a,b)=>t[((y+b)&255)*NT+((x+a)&255)];nz[y*NT+x]=g(0,0)*.5+(g(1,0)+g(-1,0)+g(0,1)+g(0,-1))*.16;}
    for(let y=0;y<NT;y++)for(let x=0;x<NT;x++){const g=(a,b)=>nz[((y+b)&255)*NT+((x+a)&255)],e=g(0,0)-(g(1,0)+g(-1,0)+g(0,1)+g(0,-1))/4;q+=e*e;}q=ns/Math.sqrt(q/(NT*NT));for(let i=0;i<nz.length;i++)nz[i]*=q;}
  const bi=(f,w,h,u,v)=>{const X0=u|0,Y0=v|0,X1=X0+1<w?X0+1:X0,Y1=Y0+1<h?Y0+1:Y0,a=u-X0,b=v-Y0;return (f[Y0*w+X0]*(1-a)+f[Y0*w+X1]*a)*(1-b)+(f[Y1*w+X0]*(1-a)+f[Y1*w+X1]*a)*b;};
  for(let y=0;y<H;y++){const v=cl((y+.5)/H*gh-.5,0,gh-1),lv=cl((y+.5)/H*lh-.5,0,lh-1);for(let x=0;x<W;x++){
    const m=bi(al,gw,gh,cl((x+.5)/W*gw-.5,0,gw-1),v),i=(y*W+x)*4;if(m<.004){if(hair)p[i+3]=0;continue;}const lu=cl((x+.5)/W*lw-.5,0,lw-1),g=ns>.25?nz[((y+(x>>8)*97)&255)*NT+((x+(y>>8)*61)&255)]:0;
    for(let c=0;c<3;c++){const b=db[i+c]+bi(ch[c],lw,lh,lu,lv)+g;p[i+c]=hair?b:p[i+c]*(1-m)+cl(b,0,255)*m;}if(hair)p[i+3]=Math.round(m*255);}}
  const o=mk(W,H);X(o).putImageData(da,0,0);return {c:o,al,gw,gh,grain:[na,nb]};
}

/* ---------- Petición ---------- */
function prompt(zones,level){
  const z=ZONES.filter(q=>zones.has(q[0])).map(q=>q[2]).join('; '),l=LEVELS.find(q=>q[0]===level)[2];
  return `Edit this real photograph of an adult. Change only the muscular development of ${z}. Target look: ${l}.

The result must be indistinguishable from an untouched photo taken with the same camera at the same moment: photorealistic, real skin texture with visible pores, fine hair and small imperfections, natural left-right asymmetry, no airbrushing, no glamour retouching, no added oil, sweat or shine.

Muscle: anatomically correct for this exact pose, showing flexed or relaxed muscle as the pose implies. Model it only with the light that is already in the photo: same direction, softness and colour of highlights and shadows. Definition comes from volume and soft shadow, never from drawn lines.

Clothing: keep every garment exactly as it is, with the same coverage, cut, colour, pattern and position. Never remove, open, shorten, tighten or make any garment transparent, and never reveal more skin. Where a zone is covered, show the fuller volume only through the way the fabric sits and folds.

Do not change in any way: face, facial features, expression, beard, hair, head size, neck length, hands, skin tone, tattoos, moles, scars, pose, height, bone structure, background, objects, phone, mirror, text, framing, crop, camera angle, lens, exposure, white balance, sharpness or grain. If the person also appears in a reflection, apply the same change there. Do not add anything. No text, no watermark.`;
}
function hairPrompt(zones,level){
  const z=HAIR.filter(q=>zones.has(q[0])).map(q=>q[2]).join('; '),l=HLEVELS.find(q=>q[0]===level)[2];
  return `Edit this real close-up photograph of an adult. Change only the hair on the head: ${z}. Target look: ${l}.

The result must be indistinguishable from an untouched photo taken with the same camera at the same moment.

Hair: match the existing hair exactly in colour, thickness, curl, length, cut, parting and direction of growth. If the hair is shaved or very short, keep that same length. Individual strands of varying thickness, small gaps and stray hairs. The hairline is soft and slightly irregular, with fine short hairs at the front and lower density in the first few millimetres, following the shape that suits this face at this age. Never a straight or drawn edge, never a helmet, wig or painted look, never solid colour. The new hair receives the light already in the photo and casts its own soft, natural shadow on the skin.

Do not change in any way: face, facial features, expression, eyebrows, eyes, beard, moustache, ears, skin, wrinkles, freckles, forehead skin below the new hairline, head size and shape, neck, clothing, background, framing, crop, camera angle, lens, focus, exposure, white balance, sharpness or grain. If the person wears a hat, cap or glasses, leave them exactly as they are. Do not add anything. No text, no watermark.`;
}
/* ---------- Vía gratuita: la imagen vuelve de otra app y puede venir recortada o con otra proporción ---------- */
/* parecido entre dos imágenes, de -1 a 1, sin contar brillo ni contraste */
function alike(A,B){const n=40,f=c=>{const t=mk(n,n);X(t,1).imageSmoothingQuality='high';X(t,1).drawImage(c,0,0,n,n);const d=X(t,1).getImageData(0,0,n,n).data,g=[];let m=0;for(let i=0;i<n*n;i++){g[i]=d[i*4]*.3+d[i*4+1]*.59+d[i*4+2]*.11;m+=g[i]/(n*n);}let v=0;for(let i=0;i<g.length;i++){g[i]-=m;v+=g[i]*g[i];}v=Math.sqrt(v)||1;return g.map(x=>x/v);},a=f(A),b=f(B);let s=0;for(let i=0;i<a.length;i++)s+=a[i]*b[i];return s;}
/* coloca la imagen recibida sobre la original probando las formas en que ChatGPT suele devolverla; {c} o {bad} */
function place(src,im,w,h,still,gw,gh){
  const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height,r=(iw/ih)/(w/h),T=[];
  const put=(dw,dh)=>{const c=mk(w,h),x=X(c,1);x.imageSmoothingQuality='high';x.drawImage(src,0,0);x.drawImage(im,(w-dw)/2,(h-dh)/2,dw,dh);
    // donde falta imagen manda la original, y el paso de una a otra es gradual
    const mx=(w-dw)/2/w,my=(h-dh)/2/h,cov=new Float32Array(gw*gh),e=(t,m)=>m<=.002?1:sst(m+.012,m+.085,t);for(let j=0;j<gh;j++)for(let i=0;i<gw;i++){const u=(i+.5)/gw,v=(j+.5)/gh;cov[j*gw+i]=e(Math.min(u,1-u),mx)*e(Math.min(v,1-v),my);}
    return {c,cov};};
  if(Math.abs(r-1)<.035)T.push(put(w,h));else{const a=Math.max(w/iw,h/ih),b=Math.min(w/iw,h/ih);T.push(put(iw*a,ih*a),put(iw*b,ih*b),put(w,h));}
  let best=null;for(const {c,cov} of T){const k=alike(src,c);if(k<.6)continue;const al=align(src,c,w,h,still,gw,gh),s=(al.weak?0:al.n||1)+k;if(!best||s>best.s)best={s,al,k,c,cov};}
  return best||{bad:true};
}
/* cuánto cambia la zona editable, de 0 a 255 */
function change(A,B,W,H,edit,gw,gh){const f=c=>{const t=mk(gw,gh);X(t,1).drawImage(c,0,0,gw,gh);return X(t,1).getImageData(0,0,gw,gh).data;},a=f(A),b=f(B);let s=0,n=0;for(let i=0;i<gw*gh;i++)if(edit[i]>.5){s+=Math.abs(a[i*4]-b[i*4])+Math.abs(a[i*4+1]-b[i*4+1])+Math.abs(a[i*4+2]-b[i*4+2]);n+=3;}return n?s/n:0;}
const toBlob=(c,t,q)=>new Promise((r,j)=>c.toBlob(b=>b?r(b):j(new Error('toBlob')),t,q));
/* tamaño que acepta el servicio: múltiplos de 16 y proporción entre 1:3 y 3:1 */
function fitSize(W,H){const s=Math.sqrt(PX/(W*H)),f=v=>cl(Math.round(v*s/16)*16,256,3840);return [f(W),f(H)];}
class AIError extends Error{constructor(m,fix){super(m);this.fix=fix;}}
function explain(status,j){
  const e=(j&&j.error)||{},c=String(e.code||e.type||''),m=String(e.message||'');
  if(c==='moderation_blocked'||/safety/i.test(m))return new AIError('OpenAI no acepta esta foto. Suele pasar con poca ropa o poses sugerentes. Prueba con otra. No se cambia nada en tu foto.','mod');
  if(status===401)return new AIError('OpenAI no reconoce la clave. Revísala o crea una nueva.','key');
  if(/verif/i.test(m)||(status===403&&/organization/i.test(m)))return new AIError('OpenAI te pide verificar tu cuenta antes de usar este modelo. Se hace en su web, en Settings, General.','key');
  if(c==='insufficient_quota'||/billing|quota|hard limit/i.test(c+m))return new AIError('Tu cuenta de OpenAI no tiene saldo o ha llegado a su límite de gasto.','key');
  if(status===429)return new AIError('Demasiadas peticiones seguidas. Espera un minuto y vuelve a probar.');
  if(status===404||/model/i.test(c))return new AIError('Tu cuenta no tiene acceso al modelo de imagen '+MODEL+'.','key');
  if(status>=500)return new AIError('OpenAI está fallando ahora mismo. Vuelve a probar en unos minutos.');
  return new AIError('OpenAI ha rechazado la petición ('+status+'). '+m.slice(0,140));
}
/* envía la foto y la zona editable; onPart recibe las vistas previas mientras se dibuja */
async function ask(key,A,W,H,edit,gw,gh,text,signal,onPart,onSent){
  const [w,h]=fitSize(W,H),c=mk(w,h),x=X(c);x.imageSmoothingQuality='high';x.drawImage(A,0,0,w,h);
  // transparente = se puede cambiar
  const g=mk(gw,gh),im=X(g).createImageData(gw,gh);for(let i=0;i<gw*gh;i++)im.data[i*4+3]=255-Math.round(cl(edit[i],0,1)*255);X(g).putImageData(im,0,0);const m=mk(w,h);X(m).drawImage(g,0,0,w,h);
  const mi=X(m).getImageData(0,0,w,h);for(let i=3;i<mi.data.length;i+=4)mi.data[i]=mi.data[i]<128?0:255;X(m).putImageData(mi,0,0);
  let uid=store.get('foto-id');if(!uid){uid=[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('');store.set('foto-id',uid);}
  const f=new FormData();f.append('model',MODEL);f.append('prompt',text);f.append('image[]',await toBlob(c,'image/png'),'foto.png');f.append('mask',await toBlob(m,'image/png'),'zona.png');
  for(const[k,v]of Object.entries({size:w+'x'+h,quality:'high',output_format:'jpeg',output_compression:'96',moderation:'auto',n:'1',stream:'true',partial_images:'2',safety_identifier:uid}))f.append(k,v);
  let r;try{r=await fetch(URL_AI,{method:'POST',headers:{Authorization:'Bearer '+key},body:f,signal});}catch(e){if(e.name==='AbortError')throw e;throw new AIError(navigator.onLine===false?'No hay conexión a internet.':'No he podido conectar con OpenAI. Revisa la conexión y vuelve a probar. Código: RED');}
  onSent();
  if(!r.ok){let j=null;try{j=await r.json();}catch(e){}throw explain(r.status,j);}
  if(!/event-stream/.test(r.headers.get('content-type')||'')){const j=await r.json();if(!j.data||!j.data[0])throw explain(r.status,j);return {b64:j.data[0].b64_json,usage:j.usage};}
  const R=r.body.getReader(),D=new TextDecoder();let buf='',out=null;
  for(;;){
    const{done,value}=await R.read();buf+=done?D.decode():D.decode(value,{stream:true});let i;
    while((i=buf.search(/\r?\n\r?\n/))>=0){
      const ev=buf.slice(0,i);buf=buf.slice(i).replace(/^\r?\n\r?\n/,'');const d=ev.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trim()).join('');if(!d||d==='[DONE]')continue;
      let j;try{j=JSON.parse(d);}catch(e){continue;}
      if(j.type==='error'||j.error)throw explain(200,j.error?j:{error:j});
      if(/partial_image$/.test(j.type)&&j.b64_json)onPart(j.b64_json,j.partial_image_index||0);else if(/completed$/.test(j.type))out={b64:j.b64_json,usage:j.usage};
    }
    if(done)break;
  }
  if(!out||!out.b64)throw new AIError('La conexión se ha cortado antes de terminar. Vuelve a probar sin salir de la app.');return out;
}
const pic=src=>new Promise((r,j)=>{const i=new Image();i.onload=()=>r(i);i.onerror=()=>j(new Error('imagen'));i.src=src;});
const money=u=>{if(!u)return '';const d=u.input_tokens_details||{},v=((d.text_tokens||0)*PRICE.t+(d.image_tokens||0)*PRICE.i+(u.output_tokens||0)*PRICE.o)/1e6;return v?(v<.01?'menos de 0,01':v.toFixed(2).replace('.',','))+' $':'';};
/* deja escrito en el archivo que la imagen se ha editado con IA (dato estándar IPTC) */
async function tag(blob){
  const b=new Uint8Array(await blob.arrayBuffer());if(b[0]!==255||b[1]!==216)return blob;
  const t='http://ns.adobe.com/xap/1.0/\0<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia"/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>',e=new TextEncoder().encode(t),n=e.length+2;
  return new Blob([b.slice(0,2),new Uint8Array([255,225,n>>8,n&255]),e,b.slice(2)],{type:'image/jpeg'});
}
return {place,change,HAIR,HLEVELS,HTIPS,headFrame,headBox,hairZone,faceZone,hairPrompt,$,ZONES,LEVELS,TIPS,MAXE,store,mk,X,cl,anatomy,headMask,zoneMask,toGrid,grow,box,align,blend,prompt,fitSize,ask,pic,money,tag,toBlob,AIError};
})();

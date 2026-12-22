/* Motor: plantillas de músculo, sombreadores WebGL y seguimiento de movimiento */
'use strict';
const Engine=(()=>{
const NW=12,NM=6,NP=9,NC=4,NB=10,TS=256,PT=512;

/* ---------- Plantillas: relieves (mapas de altura) ---------- */
const sst=(a,b,x)=>{x=Math.max(0,Math.min(1,(x-a)/(b-a)));return x*x*(3-2*x);};
function bump(x,y,cx,cy,rx,ry,ang,h,n,e){
  const c=Math.cos(ang),s=Math.sin(ang),dx=x-cx,dy=y-cy;
  const d=Math.pow(Math.abs((c*dx+s*dy)/rx),n)+Math.pow(Math.abs((-s*dx+c*dy)/ry),n);
  return d<1?h*Math.pow(1-d,e||0.55):0;
}
const mx=Math.max,mn=Math.min;
const gs=(x,s)=>Math.exp(-x*x/(2*s*s));
/* surco: línea curva de profundidad variable */
const TPL=[
 {id:'abs',name:'Abdomen',rx:.17,ry:.24,f(x,y){
   // dos columnas largas con intersecciones tendinosas irregulares, no una rejilla de placas
   const mid=.02*Math.sin(y*4+.8),X=x-mid,a=Math.abs(X),L=X<0;
   const wd=.66-.10*sst(.1,1,y)-.05*sst(-.5,-1,y);
   let h=(.52+.48*sst(0,.15,a)+.16*Math.sin(y*6+1)*(1-sst(0,.15,a))+.34*sst(.35,.9,y)*(1-sst(0,.15,a)))*(1-sst(wd-.30,wd+.10,a))*(1-.45*sst(.35,.95,y));
   h*=.86+.14*Math.cos((a/wd-.5)*2.4);
   const G=L?[[-.60,.27,.15],[-.21,.36,-.02],[.17,.31,-.07]]:[[-.565,.24,.16],[-.235,.35,.01],[.145,.33,-.05]];
   for(const [gy,d,t] of G){const c=gy-t*(a-.3)+.035*Math.sin(a*7+gy*9);h-=d*gs(y-c,.045)*sst(.02,.14,a)*(1-.75*sst(.28,.62,a))*sst(0,.3,h);}
   h+=.09*gs(y+.40,.12)*gs(a-.27,.13)+.10*gs(y+.02,.12)*gs(a-.28,.13);
   return Math.max(0,h);}},
 {id:'vline',name:'Oblicuos',rx:.27,ry:.24,f(x,y){
   const a=Math.abs(x)+(x<0?.012:0);let h=0;
   // digitaciones que bajan en diagonal
   [[.70,-.62,.7],[.73,-.30,.8],[.74,.0,.7]].forEach(([cx,cy,q])=>{h=mx(h,q*Math.pow(gs((a-cx)*.82+(y-cy)*.57,.17)*gs(-(a-cx)*.57+(y-cy)*.82,.085),.8));});
   // la V: borde del oblicuo sobre la cadera, bajando hacia el centro
   const c=1.02-.62*a-.12*Math.sin(a*3);
   h=mx(h,.62*sst(-.06,.30,c-y)*sst(-.1,.6,y)*sst(.12,.7,a)*(1-sst(.80,1,a)));
   return h;}},
 {id:'chest',name:'Pecho',rx:.27,ry:.14,f(x,y){
   const a=Math.abs(x),k=x<0?.03:0;
   // borde inferior: plano en el centro y sube hacia la axila
   const low=.50+.16*Math.sin(Math.min(1,a/.62)*2.2)-.95*Math.pow(mx(0,a-.52)/.48,1.7)+k;
   const plate=sst(-.02,.42,low-y)*(.52+.48*sst(.0,.20,a))*(1-sst(.80,1.02,a));
   return plate*(.12+.88*sst(-1,.35,y))*(.8+.2*gs(a-.42,.3));}},
 {id:'delt',name:'Hombro',rx:.10,ry:.14,f(x,y){
   const w=.84*(1-.62*sst(-.2,1,y)),u=x/w;
   let h=Math.pow(mx(0,1-u*u),.75)*sst(-1,.25,y)*(1-sst(.35,.98,y));
   h-=.17*gs(u+.34+.1*y,.10)*sst(-.7,0,y)*(1-sst(.3,.8,y))+.14*gs(u-.40-.08*y,.10)*sst(-.7,0,y)*(1-sst(.3,.8,y));
   return mx(0,h);}},
 {id:'biceps',name:'Bíceps',rx:.10,ry:.18,f(x,y){
   const c=-.05+.05*y,w=.62*(1-.42*Math.pow(Math.abs(y+.02),2)),u=(x-c)/w;
   let h=Math.pow(mx(0,1-u*u),.7)*Math.pow(mx(0,1-Math.pow((y+.02)/.9,2)),1.1);
   h-=.13*gs(u-.06-.12*y,.10)*(1-sst(.1,.55,Math.abs(y)));
   return mx(mx(0,h),.40*Math.pow(mx(0,1-Math.pow((x-.66)/.24,2)),.8)*sst(-.5,.2,y)*(1-sst(.2,.95,y)));}},
 {id:'triceps',name:'Tríceps',rx:.10,ry:.18,f(x,y){
   // herradura: dos cabezas y un tendón plano en medio
   const U=.07+.27*sst(-.15,.65,y),a=Math.abs(x),e=x<0?.06:0;
   const top=Math.pow(mx(0,1-Math.pow(a/.82,2)),.7)*sst(-1,.05,y),low=1-sst(.12+e,.66+e,y+.42*(1-Math.min(1,a/.6)));
   return mx(0,top*low*(1-.5*gs(x,U*.55)*sst(-.6,.1,y)))+.10*(1-sst(.08,.34,a))*sst(-.1,.5,y)*(1-sst(.5,1,y));}},
 {id:'back',name:'Espalda',rx:.28,ry:.26,f(x,y){
   const a=Math.abs(x);
   let h=.8*gs(a-.24-.10*(y+.6),.13)*gs(y+.55,.26);                                   // trapecio y romboides
   h=mx(h,.7*gs((a-.62)*.9+(y+.58)*.35,.17)*gs((y+.58)*.9-(a-.62)*.35,.13));            // infraespinoso
   const out=.90-.55*sst(-.2,.95,y);h=mx(h,.85*sst(.14,.36,a)*(1-sst(out-.2,out,a))*sst(-.42,.02,y-.12*a)*(1-sst(.35,.85,y))); // dorsal
   h=mx(h,.55*gs(a-.13,.055)*sst(.0,.4,y)*(1-sst(.75,1,y)));                             // lumbares
   return h*sst(.0,.10,a);}},
 {id:'quads',name:'Muslo',rx:.12,ry:.25,f(x,y){
   let h=.8*Math.pow(mx(0,1-Math.pow((x+.02)/.34,2)),.6)*sst(-1,.1,y)*(1-sst(.1,.8,y));
   h=mx(h,.9*Math.pow(mx(0,1-Math.pow((x-.50+.10*y)/.33,2)),.6)*sst(-1,.1,y)*(1-sst(.2,.86,y)));
   const t=Math.pow((x+.44)/.27,2)+Math.pow((y-.42)/.36,2);
   return mx(h,t<1?.72*Math.pow(1-t,.95):0);}}
];
function gblur(src,n,sig){
  const r=Math.ceil(sig*2.6),k=[];let sum=0;
  for(let i=-r;i<=r;i++){const v=Math.exp(-i*i/(2*sig*sig));k.push(v);sum+=v;}
  const a=new Float32Array(n*n),b=new Float32Array(n*n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){let v=0;for(let i=-r;i<=r;i++){const X=Math.min(n-1,Math.max(0,x+i));v+=src[y*n+X]*k[i+r];}a[y*n+x]=v/sum;}
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){let v=0;for(let i=-r;i<=r;i++){const Y=Math.min(n-1,Math.max(0,y+i));v+=a[Y*n+x]*k[i+r];}b[y*n+x]=v/sum;}
  return b;
}
let atlas=null;
function buildAtlas(){
  // 4x4 casillas: filas 0-1 nítidas, filas 2-3 suaves. RGBA = gradiente x, y, surco, máscara
  const out=new Uint8Array(TS*4*TS*4*4),n=TS;
  TPL.forEach((t,ti)=>{
    const h=new Float32Array(n*n);
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)h[y*n+x]=t.f((x+.5)/n*2-1,(y+.5)/n*2-1);
    const wide=gblur(h,n,13);
    [3.2,8.5].forEach((sig,si)=>{
      const g=gblur(h,n,sig),GX=new Float32Array(n*n),GY=new Float32Array(n*n),CV=new Float32Array(n*n);
      const mags=[],cavs=[];
      for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){
        const i=y*n+x;GX[i]=g[i+1]-g[i-1];GY[i]=g[i+n]-g[i-n];CV[i]=Math.max(0,wide[i]-g[i]);
        if((i&7)===0){mags.push(Math.hypot(GX[i],GY[i]));cavs.push(CV[i]);}
      }
      const q=a=>{a.sort((p,r)=>p-r);return a[Math.floor(a.length*.97)]||1e-3;};
      const gm=q(mags),cm=q(cavs),ox=(ti%4)*n,oy=((ti>>2)+si*2)*n;
      for(let y=0;y<n;y++)for(let x=0;x<n;x++){
        const i=y*n+x,o=((oy+y)*n*4+ox+x)*4,X=(x+.5)/n*2-1,Y=(y+.5)/n*2-1;
        const m=1-sst(.62,1,Math.pow(Math.pow(Math.abs(X),3.2)+Math.pow(Math.abs(Y),3.2),1/3.2));
        const enc=v=>Math.round(128+Math.max(-1,Math.min(1,v))*127);
        out[o]=enc(GX[i]/gm);out[o+1]=enc(GY[i]/gm);out[o+2]=Math.round(Math.min(1,CV[i]/cm)*255);out[o+3]=Math.round(m*255);
      }
    });
  });
  atlas=out;return out;
}
function thumb(cv,ti){
  const s=cv.width=156,q=cv.height=176,c=cv.getContext('2d'),im=c.createImageData(s,q),n=TS;
  for(let y=0;y<q;y++)for(let x=0;x<s;x++){
    const X=Math.floor(x/s*n),Y=Math.floor(y/q*n),o=(((ti>>2)*n+Y)*n*4+(ti%4)*n+X)*4;
    const gy=(atlas[o+1]-128)/127,gx=(atlas[o]-128)/127,m=atlas[o+3]/255;
    const k=((gy*.8+gx*.3)*.55-atlas[o+2]/255*.5)*m,f=Math.exp(k*1.25)*(1.06-.34*Math.pow(Math.hypot(x/s-.42,(y/q-.32)*.9),1.6)*2),i=(y*s+x)*4;
    im.data[i]=Math.min(255,196*Math.pow(f,.9));im.data[i+1]=Math.min(255,146*Math.pow(f,1.1));im.data[i+2]=Math.min(255,118*Math.pow(f,1.2));im.data[i+3]=255;
  }
  c.putImageData(im,0,0);
}

/* Portada: torso esculpido con los mismos relieves del editor, iluminado desde el ángulo a */
function hero(cv,a){
  const w=cv.width,h=cv.height,c=cv.getContext('2d'),im=c.createImageData(w,h),D=im.data,n=TS;
  const samp=(ti,u,v)=>{if(u<=-1||u>=1||v<=-1||v>=1)return null;const o=((((ti>>2)+2)*n+((v*.5+.5)*n|0))*n*4+(ti%4)*n+((u*.5+.5)*n|0))*4;return o;};
  const prof=[[0,.30],[.06,.33],[.115,.60],[.17,.90],[.24,.965],[.33,.93],[.45,.80],[.58,.70],[.68,.69],[.78,.745],[.9,.80],[1,.80]];
  const hw=y=>{let i=1;while(i<prof.length-1&&prof[i][0]<y)i++;const p=prof[i-1],q=prof[i],t=Math.max(0,Math.min(1,(y-p[0])/(q[0]-p[0]))),s=t*t*(3-2*t);return p[1]+(q[1]-p[1])*s;};
  const L=[Math.sin(a)*.86,-Math.cos(a)*.62,.50],LAY=[[2,.335,.86,.145,1],[0,.60,.50,.21,1],[1,.63,.73,.20,.75]];
  for(let y=0;y<h;y++){
    const v=y/h,W0=hw(v)*.80;
    for(let x=0;x<w;x++){
      const X=x/w*2-1,u=X/W0,i=(y*w+x)*4;let lum=0;const au=Math.abs(u);
      if(au<1){
        const z=Math.sqrt(1-au*au*.96);let nx=u*.78,ny=-.05-.5*(1-sst(.10,.22,v)),cav=0;
        for(const [ti,cy,rx,ry,k] of LAY){const o=samp(ti,X/(rx*.80),(v-cy)/ry);if(o==null)continue;const m=atlas[o+3]/255*k;nx-=(atlas[o]-128)/127*m*.62;ny-=(atlas[o+1]-128)/127*m*.62;cav+=atlas[o+2]/255*m;}
        const q=Math.hypot(nx,ny,z),d=Math.max(0,(nx*L[0]+ny*L[1]+z*L[2])/q),hz=Math.pow(d,7)*.22;
        lum=(.035+d*.80+hz)*(1-Math.min(.6,cav*.5))*Math.min(1,(1-au)*W0*w*.35)*sst(.0,.12,v)*(1-sst(.80,1,v));
      }
      D[i]=Math.min(1,lum*1.02)*243;D[i+1]=Math.min(1,lum*.93)*237;D[i+2]=Math.min(1,lum*.84)*230;D[i+3]=255;
    }
  }
  c.putImageData(im,0,0);
}

/* ---------- Sombreadores ---------- */
const VS='attribute vec2 p;varying vec2 vUv;void main(){vUv=vec2(p.x*0.5+0.5,0.5-p.y*0.5);gl_Position=vec4(p,0.0,1.0);}';
const VF='attribute vec2 p;varying vec2 vUv;void main(){vUv=p*0.5+0.5;gl_Position=vec4(p,0.0,1.0);}';
const FB=`precision highp float;varying vec2 vUv;uniform sampler2D uS;uniform vec2 uD;
void main(){vec3 c=texture2D(uS,vUv).rgb*0.2042;
c+=(texture2D(uS,vUv+uD).rgb+texture2D(uS,vUv-uD).rgb)*0.1802;
c+=(texture2D(uS,vUv+uD*2.0).rgb+texture2D(uS,vUv-uD*2.0).rgb)*0.1238;
c+=(texture2D(uS,vUv+uD*3.0).rgb+texture2D(uS,vUv-uD*3.0).rgb)*0.0663;
c+=(texture2D(uS,vUv+uD*4.0).rgb+texture2D(uS,vUv-uD*4.0).rgb)*0.0276;
gl_FragColor=vec4(c,1.0);}`;
// silueta: mezcla la anterior y la siguiente y la ajusta a los bordes reales del fotograma que se ve
const FK=`precision highp float;varying vec2 vUv;uniform sampler2D uTex,uS0,uS1;uniform vec2 uRes;uniform vec4 uP0,uP1;
float m1(vec2 p){
  vec2 a=(p-uP0.xy)/uP0.z,b=(p-uP1.xy)/uP1.z;
  float x=a.x<0.0||a.y<0.0||a.x>1.0||a.y>1.0?0.0:texture2D(uS0,a).r,y=b.x<0.0||b.y<0.0||b.x>1.0||b.y>1.0?0.0:texture2D(uS1,b).r;
  return mix(x,y,uP0.w);
}
void main(){
  vec2 p=vUv*uRes;vec3 c=texture2D(uTex,vUv).rgb;float m=m1(p),s=m,w=1.0,R=uP0.z*0.013;
  for(int i=0;i<16;i++){
    float a=float(i)*2.39996,r=R*sqrt((float(i)+0.7)/16.0)*1.35;vec2 q=p+vec2(cos(a),sin(a))*r;
    vec3 d=texture2D(uTex,q/uRes).rgb-c;float k=exp(-dot(d,d)*55.0);s+=m1(q)*k;w+=k;
  }
  gl_FragColor=vec4(vec3(smoothstep(0.32,0.68,s/w)),1.0);
}`;
// máscara del cuerpo, calculada una sola vez por fotograma. Programa pequeño a propósito: el de antes lo hacía todo y algunos iPhone no lo dibujaban
const FM=`precision highp float;varying vec2 vUv;uniform sampler2D uTex,uK;uniform float uHasK,uRecog,uBias,uTol;uniform vec2 uRes,uCnt;uniform vec3 uBody[6],uBgc[6];uniform vec4 uRef,uBone[${NB}];uniform float uBoneR[${NB}];
float cdist(vec3 a,vec3 b){vec3 d=a-b;float dy=dot(d,vec3(0.299,0.587,0.114));return length(d-vec3(dy))+0.5*abs(dy);}
float scoreC(vec3 c){
  float db=9.0,dg=9.0;
  for(int i=0;i<6;i++){
    if(float(i)<uCnt.x)db=min(db,cdist(c,uBody[i]));
    if(float(i)<uCnt.y)dg=min(dg,cdist(c,uBgc[i]));
  }
  if(uCnt.y>0.5)return dg*uBias-db;
  return uTol-db;
}
float refGate(vec3 c,float a,float b){
  vec3 x=c/(dot(c,vec3(0.333))+0.04),y=uRef.rgb/(dot(uRef.rgb,vec3(0.333))+0.04);
  return 1.0-smoothstep(a,b,length(x-y));
}
// ¿este color es cuerpo?
float isBody(vec3 c){
  if(uRecog<0.5)return 1.0;
  if(uRecog<1.5&&uCnt.x>0.5)return smoothstep(-0.02,0.02,scoreC(c));
  // más tolerante que al pintar: incluye piel pálida o en sombra; lo lejano ya lo descarta el esqueleto
  float cb=dot(c,vec3(-0.169,-0.331,0.5)),cr=dot(c,vec3(0.5,-0.419,-0.081));
  float k=smoothstep(0.006,0.024,cr)*smoothstep(-0.004,0.012,-cb);if(uRef.w>0.5)k*=refGate(c,0.45,0.72);return k;
}
// cerca del esqueleto: una puerta de madera se parece a la piel, pero no está en el cuerpo
float nearBody(vec2 p){
  if(uRecog<0.5||uBoneR[0]<0.5)return 1.0;
  float m=0.0;
  for(int k=0;k<${NB};k++){
    if(uBoneR[k]>0.5){vec2 a=uBone[k].xy,b=uBone[k].zw-a;float h=clamp(dot(p-a,b)/max(dot(b,b),1.0),0.0,1.0);m=max(m,1.0-smoothstep(0.92,1.12,length(p-a-b*h)/max(uBoneR[k],1.0)));}
  }
  return m;
}
float body1(vec2 p){
  if(uHasK>0.5&&uRecog>2.5){
    float k=texture2D(uK,p/uRes).r;
    return uRecog>3.5?k:isBody(texture2D(uTex,p/uRes).rgb)*smoothstep(0.05,0.35,k);
  }
  return isBody(texture2D(uTex,p/uRes).rgb);
}
void main(){
  float m=1.0;
  if(uRecog>0.5){
    vec2 p=vUv*uRes;float e=max(1.0,uRes.x/900.0),s=0.0;
    for(int i=0;i<5;i++){float f=float(i);vec2 o=f<0.5?vec2(0.0):f<1.5?vec2(e,0.0):f<2.5?vec2(-e,0.0):f<3.5?vec2(0.0,e):vec2(0.0,-e);s+=body1(p+o)*(f<0.5?2.0:1.0);}
    m=smoothstep(0.30,0.70,s/6.0)*nearBody(p);
  }
  gl_FragColor=vec4(m,m,m,1.0);
}`;
// programa final, en cuatro versiones según lo que haga falta: nada, forma, músculo o las dos cosas
const FS=k=>'precision highp float;varying vec2 vUv;uniform sampler2D uTex;uniform vec2 uRes;\n'+(k?`uniform vec4 uCap[${NC}];uniform float uCapR[${NC}],uRecog;
`:'')+(k&1?`uniform sampler2D uM;uniform vec4 uA[${NW}],uB[${NW}];uniform float uInner,uDebug;
float mk(vec2 p){return texture2D(uM,p/uRes).r;}
vec2 zoneDisp(vec4 ZA,vec4 ZB,vec2 p,float mw){
  vec2 c=ZA.xy;vec2 r=max(ZA.zw,vec2(1.0));float ca=cos(ZB.x),sa=sin(ZB.x);
  vec2 d=p-c;vec2 q=vec2(ca*d.x+sa*d.y,-sa*d.x+ca*d.y);
  float w=(1.0-smoothstep(uInner,1.0,length(q/r)))*mw;
  vec2 qs=q/max(mix(vec2(1.0),ZB.yz,w),vec2(0.05));
  return c+vec2(ca*qs.x-sa*qs.y,sa*qs.x+ca*qs.y)-p;
}
`:'')+(k&2?`uniform sampler2D uAtlas,uPaint,uB1,uB2,uK;uniform float uHasK,uBias,uTol,uSkinOnly,uGloss;uniform vec2 uCnt,uLight;uniform vec3 uBody[6],uBgc[6];uniform vec4 uRef;
uniform vec4 uMA[${NM}],uMB[${NM}],uMC[${NM}],uPA[${NP}],uPB[${NP}];
float cdist(vec3 a,vec3 b){vec3 d=a-b;float dy=dot(d,vec3(0.299,0.587,0.114));return length(d-vec3(dy))+0.5*abs(dy);}
float scoreC(vec3 c){
  float db=9.0,dg=9.0;
  for(int i=0;i<6;i++){
    if(float(i)<uCnt.x)db=min(db,cdist(c,uBody[i]));
    if(float(i)<uCnt.y)dg=min(dg,cdist(c,uBgc[i]));
  }
  if(uCnt.y>0.5)return dg*uBias-db;
  return uTol-db;
}
float skin(vec3 c){
  float cb=dot(c,vec3(-0.169,-0.331,0.5)),cr=dot(c,vec3(0.5,-0.419,-0.081));
  return smoothstep(0.012,0.038,cr)*smoothstep(0.004,0.028,-cb);
}
float refGate(vec3 c,float a,float b){
  vec3 x=c/(dot(c,vec3(0.333))+0.04),y=uRef.rgb/(dot(uRef.rgb,vec3(0.333))+0.04);
  return 1.0-smoothstep(a,b,length(x-y));
}
float shadeGate(vec3 c,vec2 p){
  if(uSkinOnly<0.5)return 1.0;
  if(uRecog>0.5&&uRecog<1.5&&uCnt.x>0.5)return smoothstep(-0.03,0.03,scoreC(c));
  if(uRef.w>0.5)return refGate(c,0.17,0.34);
  return skin(c);
}
`:'')+`void main(){
  vec2 p=vUv*uRes,src=p;vec3 col=texture2D(uTex,p/uRes).rgb;
`+(k?`  float oc=1.0;
  for(int k=0;k<${NC};k++){
    if(uCapR[k]>0.5){
      vec2 a=uCap[k].xy,b=uCap[k].zw-a;float h=clamp(dot(p-a,b)/max(dot(b,b),1.0),0.0,1.0);
      oc*=smoothstep(0.8,1.25,length(p-a-b*h)/max(uCapR[k],1.0));
    }
  }
`:'')+(k&1?`  vec2 D=vec2(0.0);
  for(int k=0;k<${NW};k++){if(uB[k].w>0.5)D+=zoneDisp(uA[k],uB[k],p,uB[k].w>1.5?oc:1.0);}
  float seen=-1.0;
  
  float L=length(D);
  if(L>0.25){
    vec3 moved=texture2D(uTex,(p+D)/uRes).rgb;
    float A=mk(p+D);seen=A;
    if(A<0.995){
      // el fondo se queda como estaba; donde había cuerpo y ya no, se completa con la pared de al lado, en espejo
      vec2 d=D/max(L,0.001);float f=max(2.0,uRes.x/420.0);
      float B=max(mk(p),clamp((mk(p-d*f*0.5)+mk(p-d*f))*0.7,0.0,1.0)*smoothstep(f,f*2.5,L));
      if(B>0.005){
        float a=0.0,b=L;
        for(int i=0;i<7;i++){float m=(a+b)*0.5;if(max(mk(p+d*m),mk(p+d*(m-f)))>0.5)a=m;else b=m;}
        vec2 q=p+d*(2.0*b+f);
        // si el espejo cae en otra parte del cuerpo (la otra pierna), usa el fondo que hay justo en medio
        vec3 fill=mix(texture2D(uTex,q/uRes).rgb,moved,mk(q));
        col=mix(col,fill,B);
      }
    }
    col=mix(col,moved,A);src=mix(p,p+D,step(0.5,A));
  }
`:'')+(k&2?`  {
    float s=0.0,det=0.0;
    for(int k=0;k<${NM};k++){
      if(uMC[k].w>0.01){
        float ca=cos(uMB[k].x),sa=sin(uMB[k].x);
        vec2 d=p-uMA[k].xy;
        vec2 u=vec2(ca*d.x+sa*d.y,-sa*d.x+ca*d.y)/max(uMA[k].zw,vec2(1.0));
        if(abs(u.x)<1.0&&abs(u.y)<1.0){
          u.x-=uMB[k].w*(1.0-u.x*u.x);
          u.x*=uMC[k].x;
          float tid=mod(uMB[k].y,16.0),op=uMC[k].w*(uMB[k].y>15.5?oc:1.0);
          vec2 tile=vec2(mod(tid,4.0),floor(tid/4.0+0.01));
          vec2 tu=clamp(u*0.5+0.5,0.006,0.994);
          vec4 t=mix(texture2D(uAtlas,(tile+tu)*0.25),texture2D(uAtlas,(tile+vec2(0.0,2.0)+tu)*0.25),uMC[k].y);
          vec2 g=(t.xy*255.0-128.0)/127.0;g.x*=uMC[k].x;
          vec2 gs=vec2(ca*g.x-sa*g.y,sa*g.x+ca*g.y);
          float lit=-dot(gs,uLight);
          s+=(lit*0.42-t.z*0.52)*uMB[k].z*t.w*op;
          det+=uMC[k].z*t.w*op;
        }
      }
    }
    for(int k=0;k<${NP};k++){
      if(uPB[k].y>0.01){
        float ca=cos(uPB[k].x),sa=sin(uPB[k].x);
        vec2 d=p-uPA[k].xy;vec2 u=vec2(ca*d.x+sa*d.y,-sa*d.x+ca*d.y)/max(uPA[k].zw,vec2(1.0));
        if(abs(u.x)<1.0&&abs(u.y)<1.0){
          u.x-=uPB[k].z*(1.0-u.x*u.x);
          vec2 tl=vec2(mod(float(k),3.0),floor(float(k)/3.0+0.01));
          vec4 t=texture2D(uPaint,(tl+clamp(u*0.5+0.5,0.004,0.996))/3.0);
          s+=(t.g*0.8-t.r*0.95)*uPB[k].y*(uPB[k].w>0.5?oc:1.0);
        }
      }
    }
    if(abs(s)+det>0.002){
      const vec3 LW=vec3(0.299,0.587,0.114);
      vec3 b1=texture2D(uB1,src/uRes).rgb,b2=texture2D(uB2,src/uRes).rgb;
      float g=shadeGate(b1,src)*mix(0.1,1.0,shadeGate(col,src));
      if(uHasK>0.5)g*=smoothstep(0.1,0.6,texture2D(uK,src/uRes).r);
      // realza las sombras que ya existen en el cuerpo
      float r=clamp(log((dot(b1,LW)+0.03)/(dot(b2,LW)+0.03)),-0.35,0.35);
      col*=exp(r*det*g*shadeGate(b2,src));
      s*=g;
      // sombra: multiplica y se vuelve algo más cálida; luz: se comprime para no quemar
      if(s<0.0)col*=exp(max(s,-1.3)*vec3(0.84,1.08,1.18));
      else{float a=min(s,1.0)*uGloss;col=1.0-(1.0-col)*exp(-a*col*1.25);}
    }
  }
`:'')+(k&1?`  if(uDebug>0.5){
    float b=seen<0.0?mk(p):seen;
    col=mix(col,mix(vec3(0.95,0.2,0.2),vec3(0.2,0.95,0.3),b),0.5);
  }
`:'')+`  gl_FragColor=vec4(col,1.0);
}`;
// zonas libres: mueve todo lo que cae dentro, como en la primera versión. No mira el cuerpo, ni la silueta, ni el color
const FW=`precision highp float;varying vec2 vUv;uniform sampler2D uTex;uniform vec2 uRes;uniform vec4 uA[${NW}],uB[${NW}];uniform float uInner;
void main(){
  vec2 p=vUv*uRes,s=p;
  for(int k=0;k<${NW};k++){
    if(uB[k].w>0.5){
      float ca=cos(uB[k].x),sa=sin(uB[k].x);vec2 d=p-uA[k].xy,q=vec2(ca*d.x+sa*d.y,-sa*d.x+ca*d.y);
      q=q/mix(vec2(1.0),uB[k].yz,1.0-smoothstep(uInner,1.0,length(q/uA[k].zw)));
      s+=uA[k].xy+vec2(ca*q.x-sa*q.y,sa*q.x+ca*q.y)-p;
    }
  }
  gl_FragColor=vec4(texture2D(uTex,s/uRes).rgb,1.0);
}`;
// red de seguridad: el programa de la primera versión con seguimiento, que se sabe que funciona en iPhone
const FL=`precision highp float;
varying vec2 vUv;
uniform sampler2D uTex,uMask,uAtlas,uPaint,uB1,uB2;
uniform vec2 uRes,uCnt,uLight;
uniform vec4 uA[${NW}],uB[${NW}];
uniform vec4 uMA[${NM}],uMB[${NM}],uMC[${NM}];
uniform vec4 uPA[${NP}],uPB[${NP}],uCap[${NC}];
uniform float uCapR[${NC}];
uniform vec4 uRef;
uniform vec3 uBody[6],uBgc[6];
uniform float uProt,uHasMask,uInner,uRecog,uBias,uTol,uDebug,uShade,uSkinOnly,uGloss;
float maskAt(vec2 p){
  vec2 uv=p/uRes;float m=0.0;
  for(int i=-1;i<=1;i++){for(int j=-1;j<=1;j++){m=max(m,texture2D(uMask,uv+vec2(float(i),float(j))*9.0/uRes).r);}}
  return m;
}
float cdist(vec3 a,vec3 b){vec3 d=a-b;float dy=dot(d,vec3(0.299,0.587,0.114));return length(d-vec3(dy))+0.5*abs(dy);}
float scoreC(vec3 c){
  float db=9.0,dg=9.0;
  for(int i=0;i<6;i++){
    if(float(i)<uCnt.x)db=min(db,cdist(c,uBody[i]));
    if(float(i)<uCnt.y)dg=min(dg,cdist(c,uBgc[i]));
  }
  if(uCnt.y>0.5)return dg*uBias-db;
  return uTol-db;
}
float skin(vec3 c){
  float cb=dot(c,vec3(-0.169,-0.331,0.5)),cr=dot(c,vec3(0.5,-0.419,-0.081));
  return smoothstep(0.012,0.038,cr)*smoothstep(0.004,0.028,-cb);
}
float score1(vec2 p){return scoreC(texture2D(uTex,p/uRes).rgb);}
float bodyAt(vec2 p){
  if(uRecog<0.5)return 1.0;
  if(uRecog>2.5)return skin(texture2D(uTex,p/uRes).rgb);
  if(uRecog>1.5)return uHasMask>0.5?maskAt(p):1.0;
  if(uCnt.x<0.5)return 1.0;
  float s=score1(p)+score1(p+vec2(2.0,0.0))+score1(p-vec2(2.0,0.0))+score1(p+vec2(0.0,2.0))+score1(p-vec2(0.0,2.0));
  return smoothstep(-0.02,0.02,s*0.2);
}
float shadeGate(vec3 c,vec2 p){
  if(uSkinOnly<0.5)return 1.0;
  if(uRecog>1.5&&uRecog<2.5&&uHasMask>0.5)return texture2D(uMask,p/uRes).r;
  if(uRecog>0.5&&uRecog<1.5&&uCnt.x>0.5)return smoothstep(-0.03,0.03,scoreC(c));
  if(uRef.w>0.5){ // tono de piel medido en el propio cuerpo
    vec3 a=c/(dot(c,vec3(0.333))+0.04),b=uRef.rgb/(dot(uRef.rgb,vec3(0.333))+0.04);
    return 1.0-smoothstep(0.17,0.34,length(a-b));
  }
  return skin(c);
}
vec2 zoneDisp(vec4 ZA,vec4 ZB,vec2 p,float mw){
  vec2 c=ZA.xy;vec2 r=ZA.zw;float ca=cos(ZB.x),sa=sin(ZB.x);
  vec2 d=p-c;vec2 q=vec2(ca*d.x+sa*d.y,-sa*d.x+ca*d.y);
  float w=(1.0-smoothstep(uInner,1.0,length(q/r)))*mw;
  vec2 qs=q/mix(vec2(1.0),ZB.yz,w);
  return c+vec2(ca*qs.x-sa*qs.y,sa*qs.x+ca*qs.y)-p;
}
void main(){
  vec2 p=vUv*uRes;
  float mw=1.0;
  if(uHasMask>0.5)mw=mix(1.0,maskAt(p),uProt);
  vec2 src=p;
  for(int k=0;k<${NW};k++){if(uB[k].w>0.5&&uB[k].w<1.5)src+=zoneDisp(uA[k],uB[k],p,mw);}
  vec3 col=texture2D(uTex,src/uRes).rgb;
  for(int k=0;k<${NW};k++){
    if(uB[k].w>1.5){
      vec2 dk=zoneDisp(uA[k],uB[k],p,1.0);
      if(abs(dk.x)+abs(dk.y)>0.001){
        float g=(uB[k].y*uB[k].z>=1.0)?bodyAt(p+dk):bodyAt(p);
        col=mix(col,texture2D(uTex,(p+dk)/uRes).rgb,g);
        src=mix(src,p+dk,g);
      }
    }
  }
  if(uShade>0.5){
    float s=0.0,det=0.0,oc=1.0;
    for(int k=0;k<${NC};k++){
      if(uCapR[k]>0.5){
        vec2 a=uCap[k].xy,b=uCap[k].zw-a;float h=clamp(dot(p-a,b)/max(dot(b,b),1.0),0.0,1.0);
        oc*=smoothstep(0.8,1.25,length(p-a-b*h)/uCapR[k]);
      }
    }
    for(int k=0;k<${NM};k++){
      if(uMC[k].w>0.01){
        float ca=cos(uMB[k].x),sa=sin(uMB[k].x);
        vec2 d=p-uMA[k].xy;
        vec2 u=vec2(ca*d.x+sa*d.y,-sa*d.x+ca*d.y)/uMA[k].zw;
        if(abs(u.x)<1.0&&abs(u.y)<1.0){
          u.x-=uMB[k].w*(1.0-u.x*u.x);
          u.x*=uMC[k].x;
          float tid=mod(uMB[k].y,16.0),op=uMC[k].w*(uMB[k].y>15.5?oc:1.0);
          vec2 tile=vec2(mod(tid,4.0),floor(tid/4.0+0.01));
          vec2 tu=clamp(u*0.5+0.5,0.006,0.994);
          vec4 t=mix(texture2D(uAtlas,(tile+tu)*0.25),texture2D(uAtlas,(tile+vec2(0.0,2.0)+tu)*0.25),uMC[k].y);
          vec2 g=(t.xy*255.0-128.0)/127.0;g.x*=uMC[k].x;
          vec2 gs=vec2(ca*g.x-sa*g.y,sa*g.x+ca*g.y);
          float lit=-dot(gs,uLight);
          s+=(lit*0.42-t.z*0.52)*uMB[k].z*t.w*op;
          det+=uMC[k].z*t.w*op;
        }
      }
    }
    for(int k=0;k<${NP};k++){
      if(uPB[k].y>0.01){
        float ca=cos(uPB[k].x),sa=sin(uPB[k].x);
        vec2 d=p-uPA[k].xy;vec2 u=vec2(ca*d.x+sa*d.y,-sa*d.x+ca*d.y)/uPA[k].zw;
        if(abs(u.x)<1.0&&abs(u.y)<1.0){
          u.x-=uPB[k].z*(1.0-u.x*u.x);
          vec2 tl=vec2(mod(float(k),3.0),floor(float(k)/3.0+0.01));
          vec4 t=texture2D(uPaint,(tl+clamp(u*0.5+0.5,0.004,0.996))/3.0);
          s+=(t.g*0.8-t.r*0.95)*uPB[k].y*(uPB[k].w>0.5?oc:1.0);
        }
      }
    }
    if(abs(s)+det>0.002){
      const vec3 LW=vec3(0.299,0.587,0.114);
      vec3 b1=texture2D(uB1,src/uRes).rgb,b2=texture2D(uB2,src/uRes).rgb;
      float g=shadeGate(b1,src)*mix(0.1,1.0,shadeGate(col,src));
      // realza las sombras que ya existen en el cuerpo
      float r=clamp(log((dot(b1,LW)+0.03)/(dot(b2,LW)+0.03)),-0.35,0.35);
      col*=exp(r*det*g*shadeGate(b2,src));
      s*=g;
      // sombra: multiplica y se vuelve algo más cálida; luz: se comprime para no quemar
      if(s<0.0)col*=exp(max(s,-1.3)*vec3(0.84,1.08,1.18));
      else{float a=min(s,1.0)*uGloss;col=1.0-(1.0-col)*exp(-a*col*1.25);}
    }
  }
  if(uDebug>0.5){
    float b=uRecog>0.5&&uRecog<1.5&&uCnt.x<0.5?skin(texture2D(uTex,p/uRes).rgb):bodyAt(p);
    col=mix(col,mix(vec3(0.95,0.2,0.2),vec3(0.2,0.95,0.3),b),0.5);
  }
  gl_FragColor=vec4(col,1.0);
}`;
let gl,P={},lvl=[0,0,0,0],good={k:1,m:1,cpu:0,w:1,two:1},big=[0,0],report='',errs=[],mw_=0,mh_=0,bprog,kprog,UB={},UK={},sid=[0,0],T={},fb,qw=0,qh=0,kw=0,kh=0,W=0,H=0;
function compile(vs,fs){
  const mk=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);
    if(!gl.getShaderParameter(o,gl.COMPILE_STATUS)&&!gl.isContextLost())throw new Error(gl.getShaderInfoLog(o));return o;};
  const p=gl.createProgram();gl.attachShader(p,mk(gl.VERTEX_SHADER,vs));gl.attachShader(p,mk(gl.FRAGMENT_SHADER,fs));
  gl.bindAttribLocation(p,0,'p');gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)&&!gl.isContextLost())throw new Error(gl.getProgramInfoLog(p));
  return p;
}
function tex(){const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
  for(const f of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,f,gl.LINEAR);
  for(const f of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,f,gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255]));return t;}
function init(canvas,again){
  if(again){const x=gl&&!gl.isContextLost()&&gl.getExtension('WEBGL_lose_context');gl=null;if(x)x.loseContext();}
  gl=gl||canvas.getContext('webgl',{alpha:false,antialias:false});
  if(!gl)throw new Error('tu navegador no tiene WebGL');
  P={};bprog=compile(VF,FB);kprog=compile(VF,FK);for(const u of ['uTex','uS0','uS1','uRes','uP0','uP1'])UK[u]=gl.getUniformLocation(kprog,u);sid=[0,0];
  UB={uS:gl.getUniformLocation(bprog,'uS'),uD:gl.getUniformLocation(bprog,'uD')};
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  T={c:tex(),m:tex(),z:tex(),t:tex(),k:tex(),s0:tex(),s1:tex(),v:tex(),a:tex(),p:tex(),q0:tex(),b1:tex(),b2:tex(),w:tex(),mw:tex(),kw:tex()};big=[0,0];fb=gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D,T.a);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,TS*4,TS*4,0,gl.RGBA,gl.UNSIGNED_BYTE,atlas||buildAtlas());
  gl.bindTexture(gl.TEXTURE_2D,T.p);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,PT*3,PT*3,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.useProgram(kprog);['uTex','uS0','uS1'].forEach((u,i)=>gl.uniform1i(UK[u],i));
  if(W)size(W,H);
}
function size(w,h){
  W=w;H=h;qw=Math.max(2,Math.round(w/4));qh=Math.max(2,Math.round(h/4));
  const z=Math.min(1,1000/Math.max(w,h));kw=Math.round(w*z);kh=Math.round(h*z);gl.bindTexture(gl.TEXTURE_2D,T.k);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,kw,kh,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  const y=Math.min(1,1440/Math.max(w,h));mw_=Math.round(w*y);mh_=Math.round(h*y);gl.bindTexture(gl.TEXTURE_2D,T.m);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,mw_,mh_,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  for(const t of [T.q0,T.b1,T.b2]){gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,qw,qh,0,gl.RGBA,gl.UNSIGNED_BYTE,null);}
}
function upload(which,src){gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,T[which]);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src);}
/* ¿ha quedado algo pintado? el valor más alto en cinco filas completas; hay que llamarlo justo después de draw */
function peek(){
  const o=new Uint8Array(W*4);let m=0;gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  for(let j=1;j<6&&m<40;j++){gl.readPixels(0,Math.floor(H*j/6),W,1,gl.RGBA,gl.UNSIGNED_BYTE,o);for(let i=0;i<o.length;i+=4)m=Math.max(m,o[i],o[i+1],o[i+2]);}
  return m;
}
const lost=()=>!gl||gl.isContextLost(),fault=()=>gl?gl.getError():-1;
function tile(i,c){gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,T.p);gl.texSubImage2D(gl.TEXTURE_2D,0,(i%3)*PT,Math.floor(i/3)*PT,gl.RGBA,gl.UNSIGNED_BYTE,c);}
function blurPass(from,to,dx,dy){
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,to,0);
  gl.bindTexture(gl.TEXTURE_2D,from);gl.uniform2f(UB.uD,dx/W,dy/H);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
}
function silhouette(m,src){
  [[m.a,'s0'],[m.b,'s1']].forEach(([o,k],i)=>{if(sid[i]===o.id)return;sid[i]=o.id;gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,T[k]);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,o.n,o.n,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,o.m);gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);});
  gl.useProgram(kprog);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,T.k,0);gl.viewport(0,0,kw,kh);
  gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,null);[src||T.v,T.s0,T.s1].forEach((t,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);});
  gl.uniform2f(UK.uRes,W,H);gl.uniform4f(UK.uP0,m.a.x,m.a.y,m.a.s,m.u);gl.uniform4f(UK.uP1,m.b.x,m.b.y,m.b.s,0);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
}
const UNIT={uTex:0,uAtlas:1,uPaint:2,uB1:3,uB2:4,uK:5,uM:6};
/* cada programa se prepara la primera vez que hace falta */
function program(k){
  if(P[k])return P[k];
  const o=compile(k==='m'||k==='W'?VF:VS,k==='m'?FM:k==='w'||k==='W'?FW:k==='old'?FL:FS(k)),U={},n=gl.getProgramParameter(o,gl.ACTIVE_UNIFORMS)||0;
  for(let i=0;i<n;i++){const a=gl.getActiveUniform(o,i).name.replace('[0]','');U[a]=gl.getUniformLocation(o,a);}
  gl.useProgram(o);for(const u in UNIT)if(U[u])gl.uniform1i(U[u],UNIT[u]);
  return P[k]={o,U};
}
function bind(l){l.forEach((t,i)=>{if(t){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);}});}
function uniforms(U,s,all2){
  const f1=(n,v)=>{if(U[n])gl.uniform1f(U[n],v);},f4=(n,v)=>{if(U[n])gl.uniform4fv(U[n],v);},A=new Float32Array(NW*4).fill(1),B=new Float32Array(NW*4),MA=new Float32Array(NM*4).fill(1),MB=new Float32Array(NM*4),MC=new Float32Array(NM*4);
  for(let i=0;i<NW;i++)B[i*4+1]=B[i*4+2]=1;
  s.warps.slice(0,NW).forEach((z,i)=>{A.set([z.cx,z.cy,mx(z.rx,1),mx(z.ry,1)],i*4);B.set([z.ang,z.sx,z.sy,all2?(z.free?1:2):z.tor?2:1],i*4);});
  s.muscles.slice(0,NM).forEach((z,i)=>{MA.set([z.cx,z.cy,mx(z.rx,1),mx(z.ry,1)],i*4);MB.set([z.ang,z.tile+(z.tor?16:0),z.k,z.turn],i*4);MC.set([z.flip,z.soft,z.detail,z.o],i*4);});
  const bo=new Float32Array(18),bg=new Float32Array(18);s.body.forEach((c,i)=>bo.set(c,i*3));s.bg.forEach((c,i)=>bg.set(c,i*3));
  const PA=new Float32Array(NP*4).fill(1),PB=new Float32Array(NP*4),CA=new Float32Array(NC*4),CR=new Float32Array(NC),BA=new Float32Array(NB*4),BR=new Float32Array(NB);
  s.paint.forEach(z=>{PA.set([z.cx,z.cy,mx(z.rx,1),mx(z.ry,1)],z.tile*4);PB.set([z.ang,z.o,z.turn,z.tor?1:0],z.tile*4);});
  s.caps.slice(0,NC).forEach((c,i)=>{CA.set(c.slice(0,4),i*4);CR[i]=c[4];});s.bones.slice(0,NB).forEach((c,i)=>{BA.set(c.slice(0,4),i*4);BR[i]=c[4];});
  gl.uniform2f(U.uRes,W,H);f4('uA',A);f4('uB',B);f4('uMA',MA);f4('uMB',MB);f4('uMC',MC);f4('uPA',PA);f4('uPB',PB);f4('uCap',CA);f4('uBone',BA);
  if(U.uCapR)gl.uniform1fv(U.uCapR,CR);if(U.uBoneR)gl.uniform1fv(U.uBoneR,BR);if(U.uBody)gl.uniform3fv(U.uBody,bo);if(U.uBgc)gl.uniform3fv(U.uBgc,bg);
  if(U.uCnt)gl.uniform2f(U.uCnt,s.body.length,s.bg.length);if(U.uLight)gl.uniform2f(U.uLight,Math.sin(s.light),-Math.cos(s.light));if(U.uRef)gl.uniform4f(U.uRef,...(s.ref||[0,0,0]),s.ref?1:0);
  f1('uInner',s.inner);f1('uHasK',s.mask&&good.k?1:0);f1('uRecog',s.recog);f1('uBias',.6+s.tol*1.2);f1('uTol',.03+s.tol*.25);f1('uDebug',s.debug?1:0);f1('uShade',s.shade?1:0);f1('uSkinOnly',s.skinOnly?1:0);f1('uGloss',s.gloss);
}
const quad=()=>gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
/* La misma máscara calculada en el procesador, a menor tamaño. Es la referencia para comprobar a la tarjeta gráfica y la reserva si falla */
const cmC=document.createElement('canvas'),cmX=cmC.getContext('2d',{willReadFrequently:true});let cmO=null,cmP=null;
function cpuMask(s,src,big){
  const z=Math.min(1,(big?448:224)/mx(W,H)),w=Math.max(8,Math.round(W*z)),h=Math.max(8,Math.round(H*z)),n=w*h,o=cmO&&cmO.length===n?cmO:cmO=new Float32Array(n),rc=s.recog;
  if(rc<.5){o.fill(1);return {o,w,h};}
  const own=rc<1.5&&s.body.length>0,K=s.mask,col=own||rc<3.5||!K;let d=null;
  if(col){if(cmC.width!==w||cmC.height!==h){cmC.width=w;cmC.height=h;}cmX.drawImage(src,0,0,w,h);d=cmX.getImageData(0,0,w,h).data;}
  const cd=(r,g,b,c)=>{const x=r-c[0],y=g-c[1],q=b-c[2],e=x*.299+y*.587+q*.114;return Math.hypot(x-e,y-e,q-e)+.5*Math.abs(e);},st=(a,b,x)=>{x=(x-a)/(b-a);x=x<0?0:x>1?1:x;return x*x*(3-2*x);};
  const R=s.ref,rn=R?(R[0]+R[1]+R[2])*.333+.04:1,sil=(m,x,y)=>{const u=(x-m.x)/m.s*m.n|0,v=(y-m.y)/m.s*m.n|0;return x<m.x||y<m.y||u>=m.n||v>=m.n?0:m.m[v*m.n+u]/255;};
  const B=s.bones.filter(b=>b[4]>.5).map(b=>[b[0],b[1],b[2]-b[0],b[3]-b[1],b[4],Math.max(1,(b[2]-b[0])**2+(b[3]-b[1])**2)]),near=s.bones.length&&s.bones[0][4]>=.5;
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++){
    const X=(x+.5)/w*W,Y=(y+.5)/h*H;let k=1;
    if(K&&rc>2.5){k=sil(K.a,X,Y)*(1-K.u)+(K.u?sil(K.b,X,Y)*K.u:0);k=st(.32,.68,k);if(rc<3.5)k=st(.05,.35,k);}
    if(k>0&&col&&!(K&&rc>3.5)){
      const r=d[i*4]/255,g=d[i*4+1]/255,b=d[i*4+2]/255;
      if(own){let a=9,c=9;for(const q of s.body)a=Math.min(a,cd(r,g,b,q));for(const q of s.bg)c=Math.min(c,cd(r,g,b,q));k*=st(-.02,.02,s.bg.length?c*(.6+s.tol*1.2)-a:.03+s.tol*.25-a);}
      else if(!(rc>3.5&&near)){ // con «Silueta» y sin silueta, basta con estar en el esqueleto
        const cb=-.169*r-.331*g+.5*b,cr=.5*r-.419*g-.081*b;k*=st(.006,.024,cr)*st(-.004,.012,-cb);
        if(R){const m=(r+g+b)*.333+.04;k*=1-st(.45,.72,Math.hypot(r/m-R[0]/rn,g/m-R[1]/rn,b/m-R[2]/rn));}
      }
    }
    if(k>0&&near){let m=0;for(const c of B){const px=X-c[0],py=Y-c[1],t=Math.max(0,Math.min(1,(px*c[2]+py*c[3])/c[5])),e=1-st(.92,1.12,Math.hypot(px-c[2]*t,py-c[3]*t)/c[4]);if(e>m){m=e;if(m>=1)break;}}k*=m;}
    o[i]=k;
  }
  return {o,w,h};
}
/* qué parte de una zona cae sobre el cuerpo, de 0 a 1 */
function cover(s,src,g){const {o,w,h}=cpuMask(s,src),c=Math.cos(g.ang),q=Math.sin(g.ang);let a=0,n=0;for(let v=-.9;v<=.9;v+=.15)for(let u=-.9;u<=.9;u+=.15){if(u*u+v*v>.8)continue;const X=g.cx+c*u*g.rx-q*v*g.ry,Y=g.cy+q*u*g.rx+c*v*g.ry,x=Math.floor(X/W*w),y=Math.floor(Y/H*h);if(x<0||y<0||x>=w||y>=h)continue;n++;if(o[y*w+x]>.5)a++;}return n?a/n:0;}
/* máscara del cuerpo en T.m; sin ella, todo cuenta como cuerpo */
function maskPass(s,src){
  if(good.cpu&&s.recog>=.5&&s.src){
    const {o,w,h}=cpuMask(s,s.src,true),n=w*h;if(!cmP||cmP.length!==n)cmP=new Uint8Array(n);for(let i=0;i<n;i++)cmP[i]=o[i]*255;
    gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,T.c);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,w,h,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,cmP);gl.pixelStorei(gl.UNPACK_ALIGNMENT,4);return;
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,null);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,T.m,0);gl.viewport(0,0,mw_,mh_);
  if(!good.m||s.recog<.5){gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT);}
  else{const p=program('m');gl.useProgram(p.o);bind([src||T.v,0,0,0,0,T.k]);uniforms(p.U,s);quad();}
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
}
const maskTex=s=>good.cpu&&s.recog>=.5&&s.src?T.c:T.m;
/* lee filas de la máscara o del resultado: [valor en 0..1 por columna] */
function rows(t,w,h,ys,ch){const q=new Uint8Array(w*4),out=[];gl.bindFramebuffer(gl.FRAMEBUFFER,t?fb:null);if(t)gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);for(const y of ys){gl.readPixels(0,Math.max(0,Math.min(h-1,Math.round(t?y*h:(1-y)*h))),w,1,gl.RGBA,gl.UNSIGNED_BYTE,q);out.push(q.slice());}gl.bindFramebuffer(gl.FRAMEBUFFER,null);return out;}
/* zona libre: con ella y sin ella el vídeo tiene que ser distinto. Si no lo es, prueba los otros caminos; si ninguno mueve nada y ahí hay dibujo, lo dice */
function verifyFree(s,f){
  const ys=[-.45,-.15,.15,.45].map(v=>(f.cy+v*f.ry)/H).filter(v=>v>.01&&v<.99);if(!ys.length)return null;const x0=mx(0,Math.floor(f.cx-f.rx)),x1=mn(W-1,Math.ceil(f.cx+f.rx)),R={...s,warps:s.warps.filter(z=>z!==f)};let tex=0;
  const moved=()=>{draw(R);const a=rows(null,W,H,ys);draw(s);const b=rows(null,W,H,ys);let c=0;tex=0;a.forEach((q,j)=>{for(let x=x0;x<=x1;x++){const i=x*4;if(Math.abs(q[i]-b[j][i])+Math.abs(q[i+1]-b[j][i+1])+Math.abs(q[i+2]-b[j][i+2])>9)c++;if(x>x0+3&&Math.abs(q[i]-q[i-12])+Math.abs(q[i+1]-q[i-11])+Math.abs(q[i+2]-q[i-10])>24)tex++;}});return c;};
  let c=moved(),bad='';if(c>=4)return '';if(tex<6)return null;                       // pared lisa: ahí no hay nada que se vea moverse
  if(good.two){good.two=0;c=moved();if(c>=4)bad='u';}if(!bad){good.w=0;c=moved();bad=c>=4?'v':'x'+c+'.'+tex+'.'+[f.cx/W,f.cy/H,f.rx/W,f.ry/H,f.sx,f.sy].map(v=>v.toFixed(2)).join('.');if(bad[0]==='x')good.w=good.two=1;}
  report=(report?report+'-':'')+bad;return bad;
}
/* comprueba con el vídeo real que la zona de cuerpo sale bien y que la forma mueve algo. '' si todo va bien; si no, cambia al camino de reserva y dice cuál */
function verify(s){
  const f=s.warps.filter(z=>z.free&&Math.abs(z.sx-1)+Math.abs(z.sy-1)>.08).pop();if(f){const r=verifyFree(s,f);if(r!==null||!s.warps.some(z=>!z.free))return r;}
  const Z=s.warps.filter(z=>!z.free&&Math.abs(z.sx-1)+Math.abs(z.sy-1)>.08);if(!Z.length||!s.src)return null;const z=Z[Z.length-1],ys=[-.4,0,.4].map(v=>(z.cy+v*z.ry)/H).filter(v=>v>.01&&v<.99);if(!ys.length)return null;
  const x0=(z.cx-z.rx*.9)/W,x1=(z.cx+z.rx*.9)/W,R=cpuMask(s,s.src);let n=0,bad='';const inside=[];
  if(!good.cpu&&s.recog>=.5&&lvl[1]===0){
    const G=rows(T.m,mw_,mh_,ys);let hit=0;
    ys.forEach((y,j)=>{for(let i=0;i<24;i++){const x=x0+(x1-x0)*(i+.5)/24;if(x<0||x>=1)continue;const c=R.o[Math.floor(y*R.h)*R.w+Math.floor(x*R.w)];if(c>.8){n++;if(G[j][Math.floor(x*mw_)*4]>110)hit++;}}});
    if(n>=8&&hit<n*.35){good.cpu=1;bad='m'+hit+'.'+n;}
  }else ys.forEach(y=>{for(let i=0;i<24;i++){const x=x0+(x1-x0)*(i+.5)/24;if(x>=0&&x<1&&R.o[Math.floor(y*R.h)*R.w+Math.floor(x*R.w)]>.8)n++;}});
  if(n<8)return null;
  const key=1|(s.shade?2:0),moved=()=>{draw(freeOnly(s));const a=rows(null,W,H,ys);draw(s);const b=rows(null,W,H,ys);let c=0;a.forEach((q,j)=>{for(let i=0;i<q.length;i+=4)if(Math.abs(q[i]-b[j][i])+Math.abs(q[i+1]-b[j][i+1])+Math.abs(q[i+2]-b[j][i+2])>9)c++;});return c;};
  let c=moved();if(c<4&&lvl[key]===0){lvl[key]=lvl[1]=1;bad+='w'+c;c=moved();if(c<4&&bad==='w0'){lvl[key]=lvl[1]=0;bad='';return null;}}   // si ni el programa antiguo cambia nada, es una zona lisa
  if(bad)report=(report?report+'-':'')+bad;return bad;
}
/* nivel 0: versión a medida; 1: programa antiguo, probado en iPhone; 2: solo el vídeo */
function paintTo(key,level,s,src,m,k){
  const p=program(level===0?key:level===1?'old':0);gl.useProgram(p.o);bind([src||T.v,T.a,T.p,T.b1,T.b2,k||T.k,m||maskTex(s)]);uniforms(p.U,level===1&&s.recog>3.5?{...s,recog:0}:s,level===1);quad();
}
const freeOnly=s=>({...s,warps:s.warps.filter(z=>z.free)}),heldOnly=s=>({...s,warps:s.warps.filter(z=>!z.free)});
/* deforma una textura con las zonas libres y deja el resultado en otra */
function bend(from,to,w,h,s){
  gl.activeTexture(gl.TEXTURE0);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,to,0);gl.viewport(0,0,w,h);gl.bindTexture(gl.TEXTURE_2D,from);quad();
}
function draw(s){
  const F=freeOnly(s),H2=heldOnly(s),key=(H2.warps.length||s.debug?1:0)|(s.shade?2:0),nf=F.warps.length;
  // lo más común: solo zonas libres. Un paso, con el programa pequeño
  if(nf&&!key){gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,W,H);
    if(good.w){const p=program('w');gl.useProgram(p.o);bind([T.v]);uniforms(p.U,F);quad();}else paintTo(0,1,s);return;}
  if(s.mask&&good.k)silhouette(s.mask);
  if(key&1&&lvl[key]===0)maskPass(s);
  let v=T.v,m=null,k=null,o=s;
  if(nf&&good.w&&good.two&&lvl[key]===0){
    // con músculos o con «Fondo quieto»: primero se deforman el vídeo y sus máscaras, y lo demás trabaja encima
    if(big[0]!==W||big[1]!==H){big=[W,H];gl.activeTexture(gl.TEXTURE0);for(const [t,a,b] of [[T.w,W,H],[T.mw,mw_,mh_],[T.kw,kw,kh]]){gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,a,b,0,gl.RGBA,gl.UNSIGNED_BYTE,null);}}
    const p=program('W');for(const u of [5,6]){gl.activeTexture(gl.TEXTURE0+u);gl.bindTexture(gl.TEXTURE_2D,null);}gl.useProgram(p.o);uniforms(p.U,F);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    bend(T.v,v=T.w,W,H);if(key&1)bend(maskTex(s),m=T.mw,mw_,mh_);if(s.mask&&good.k&&s.shade)bend(T.k,k=T.kw,kw,kh);gl.bindFramebuffer(gl.FRAMEBUFFER,null);o=H2;
  }
  if(s.shade){
    gl.useProgram(bprog);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(0,0,qw,qh);gl.activeTexture(gl.TEXTURE0);
    const n=Math.min(W,H),a=n*.003,b=n*.0105;
    blurPass(v,T.q0,a,0);blurPass(T.q0,T.b1,0,a);
    blurPass(T.b1,T.q0,b,0);blurPass(T.q0,T.b2,0,b);blurPass(T.b2,T.q0,b,0);blurPass(T.q0,T.b2,0,b);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  gl.viewport(0,0,W,H);paintTo(key,nf&&o===s?mx(1,lvl[key]):lvl[key],o,v,m,k);
}
/* prueba cada programa con una imagen conocida, a pequeño tamaño, y elige para cada caso el mejor que de verdad dibuja.
   Devuelve '' si todo va bien, o un código con lo que ha fallado */
async function check(){
  const TW=48,TH=48,q=new Uint8Array(TW*TH*4),out=[],rest=()=>new Promise(r=>setTimeout(r,0));lvl=[0,0,0,0];good={k:1,m:1,cpu:0,w:1,two:1};while(gl.getError());
  const z=new Uint8Array(16*16*4);for(let i=0;i<256;i++)z.set([150+(i*37%50),110+(i*53%40),90+(i*29%40),255],i*4);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,T.z);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,16,16,0,gl.RGBA,gl.UNSIGNED_BYTE,z);
  gl.bindTexture(gl.TEXTURE_2D,T.t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,TW,TH,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  const S0={warps:[],muscles:[],paint:[],caps:[],bones:[],body:[],bg:[],mask:null,light:0,gloss:.5,ref:null,inner:.5,recog:0,tol:.5,skinOnly:false,debug:false,shade:false},
    zone={cx:W/2,cy:H/2,rx:W*.4,ry:H*.4,ang:0,sx:1.3,sy:1.1,tor:false},mus={cx:W/2,cy:H/2,rx:W*.4,ry:H*.4,ang:0,tile:0,k:.8,turn:0,flip:1,soft:.3,detail:.5,o:1,tor:false};
  const shot=f=>{ // dibuja en el lienzo de prueba y devuelve [media, error]
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.activeTexture(gl.TEXTURE0);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,T.t,0);gl.viewport(0,0,TW,TH);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT);
    let e=0;try{f();}catch(x){e='c';errs.push(String(x.message||x).slice(0,200));}q.fill(0);gl.readPixels(0,0,TW,TH,gl.RGBA,gl.UNSIGNED_BYTE,q);e=e||gl.getError();while(gl.getError());let m=0;for(let i=0;i<q.length;i+=4)m+=q[i]+q[i+1]+q[i+2];gl.bindFramebuffer(gl.FRAMEBUFFER,null);return [m/(TW*TH*3),e];
  };
  const near=(a,b,d)=>Math.abs(a-b)<=d;
  let a=shot(()=>paintTo(0,0,S0,T.z));const base=125;if(!near(a[0],base,35)){const b=shot(()=>paintTo(0,1,S0,T.z));out.push('N'+a[1]+(near(b[0],base,35)?'':'x'+b[1]));if(near(b[0],base,35))lvl[0]=1;}await rest();
  a=shot(()=>{const p=program('m');gl.useProgram(p.o);bind([T.z,0,0,0,0,T.k]);uniforms(p.U,S0);quad();});if(!near(a[0],255,6)){good.m=0;out.push('M'+a[1]);}await rest();
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,T.s0);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));sid=[0,0];
  a=shot(()=>{gl.useProgram(kprog);bind([T.z,T.s0,T.s0]);gl.uniform2f(UK.uRes,W,H);gl.uniform4f(UK.uP0,-W,-H,3*mx(W,H),0);gl.uniform4f(UK.uP1,-W,-H,3*mx(W,H),0);quad();});if(!near(a[0],255,6)){good.k=0;out.push('K'+a[1]);}await rest();
  // la cadena real: silueta y esqueleto conocidos -> máscara. Dentro tiene que salir blanco y fuera negro
  {const n=32,m=new Uint8Array(n*n);for(let y=8;y<24;y++)m.fill(255,y*n+8,y*n+24);const M={m,n,x:0,y:0,s:mx(W,H),id:-7},cx=mx(W,H)/2/W,cy=mx(W,H)/2/H,S2={...S0,recog:4,mask:{a:M,b:M,u:0},bones:[[W*.02,mn(cy,.6)*H,W*.98,mn(cy,.6)*H,mx(W,H)*.09]]},at=(q,x)=>q[0][Math.min(mw_-1,Math.floor(x*mw_))*4];
   const g=mn(cx,.6),yk=mn(cy,.6);let e='';try{for(const rc of[4,3]){S2.recog=rc;sid=[0,0];silhouette(S2.mask,T.z);maskPass(S2,T.z);const a=rows(T.m,mw_,mh_,[yk]),b=rows(T.m,mw_,mh_,[.03]);if(at(a,g)<200||at(b,g)>60)e+=rc+':'+at(a,g)+'.'+at(b,g)+' ';}}catch(x){e='c';}
   const q=gl.getError();if(e||q){good.cpu=1;out.push('Z'+e.trim().replace(/ /g,'_')+(q?'e'+q:''));}sid=[0,0];await rest();}
  // zona libre: una rampa ensanchada al doble tiene que quedar con la mitad de pendiente
  {const n=64,r=new Uint8Array(n*4);for(let i=0;i<n;i++)r.set([i*4,i*4,i*4,255],i*4);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,T.z);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,n,1,0,gl.RGBA,gl.UNSIGNED_BYTE,r);
   const Z=[{cx:W/2,cy:H/2,rx:W*3,ry:H*3,ang:0,sx:2,sy:1,free:true}],px=x=>q[(24*TW+x)*4],e=[];
   for(const [k,f] of [['w','W'],['two','T']]){shot(()=>{const p=program(k==='w'?'w':'W');gl.useProgram(p.o);bind([T.z]);uniforms(p.U,{...S0,warps:Z});quad();});const a=px(12),b=px(36);if(!near(a,96,14)||!near(b,160,14)){good[k]=0;e.push(f+a+'.'+b);}}
   if(e.length)out.push(e.join('_'));gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,T.z);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,16,16,0,gl.RGBA,gl.UNSIGNED_BYTE,z);await rest();}
  maskPass(S0);gl.useProgram(bprog);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.viewport(0,0,qw,qh);gl.activeTexture(gl.TEXTURE0);blurPass(T.z,T.b1,0,0);blurPass(T.z,T.b2,0,0);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  for(const k of[1,2,3]){
    const S1={...S0,warps:k&1?[zone]:[],muscles:k&2?[mus]:[],shade:!!(k&2)};let r=[];
    for(let l=0;l<3;l++){lvl[k]=l;a=shot(()=>paintTo(k,l,S1,T.z));if(near(a[0],base,60)&&a[0]>30)break;r.push(a[1]);}
    if(lvl[k])out.push('FSD'[k-1]+r.join('.'));await rest();
  }
  return report=out.join('-');
}
/* baja todos los casos al programa antiguo */
function safer(){lvl=lvl.map(l=>Math.max(l,1));}

/* ---------- Seguimiento: flujo óptico piramidal + ajuste de semejanza ---------- */
const R=5;
function pyramid(g,w,h){
  const L=[{g,w,h}];
  for(let l=1;l<4;l++){
    const a=L[l-1],W2=a.w>>1,H2=a.h>>1;if(W2<24||H2<24)break;
    const o=new Float32Array(W2*H2);
    for(let y=0;y<H2;y++)for(let x=0;x<W2;x++){const i=y*2*a.w+x*2;o[y*W2+x]=(a.g[i]+a.g[i+1]+a.g[i+a.w]+a.g[i+a.w+1])/4;}
    L.push({g:o,w:W2,h:H2});
  }
  return L;
}
const S=2*R+3,pa=new Float32Array(S*S);
function bil(I,x,y){
  x=x<0?0:x>I.w-1.001?I.w-1.001:x;y=y<0?0:y>I.h-1.001?I.h-1.001:y;
  const X=x|0,Y=y|0,fx=x-X,fy=y-Y,i=Y*I.w+X,g=I.g;
  return (g[i]*(1-fx)+g[i+1]*fx)*(1-fy)+(g[i+I.w]*(1-fx)+g[i+I.w+1]*fx)*fy;
}
function lk(A,B,x,y,x2,y2,levels){
  const top=Math.min(A.length,levels)-1;let dx=(x2-x)/(1<<top),dy=(y2-y)/(1<<top),err=1e9;
  for(let l=top;l>=0;l--){
    const s=1/(1<<l),I=A[l],J=B[l],px=(x+.5)*s-.5,py=(y+.5)*s-.5;
    if(l===0&&(px<R||py<R||px>I.w-R||py>I.h-R))return null;
    for(let j=0;j<S;j++)for(let i=0;i<S;i++)pa[j*S+i]=bil(I,px+i-R-1,py+j-R-1);
    let xx=0,xy=0,yy=0;
    for(let j=1;j<S-1;j++)for(let i=1;i<S-1;i++){const k=j*S+i,ix=(pa[k+1]-pa[k-1])/2,iy=(pa[k+S]-pa[k-S])/2;xx+=ix*ix;xy+=ix*iy;yy+=iy*iy;}
    xx+=1;yy+=1;
    const det=xx*yy-xy*xy;
    for(let it=0;it<7;it++){
      let bx=0,by=0;err=0;
      for(let j=1;j<S-1;j++)for(let i=1;i<S-1;i++){
        const k=j*S+i,e=pa[k]-bil(J,px+dx+i-R-1,py+dy+j-R-1);
        bx+=e*(pa[k+1]-pa[k-1])/2;by+=e*(pa[k+S]-pa[k-S])/2;err+=Math.abs(e);
      }
      const ux=(yy*bx-xy*by)/det,uy=(xx*by-xy*bx)/det;dx+=ux;dy+=uy;
      if(ux*ux+uy*uy<1e-4)break;
    }
    if(l>0){dx*=2;dy*=2;}
  }
  const n=(S-2)*(S-2),nx=x+dx,ny=y+dy;
  if(!(nx>1&&ny>1&&nx<B[0].w-2&&ny<B[0].h-2))return null;
  return {x:nx,y:ny,err:err/n};
}
function fit(P,Q,idx){
  let n=idx.length,mxp=0,myp=0,mxq=0,myq=0;
  for(const i of idx){mxp+=P[i].x;myp+=P[i].y;mxq+=Q[i].x;myq+=Q[i].y;}
  mxp/=n;myp/=n;mxq/=n;myq/=n;let a=0,b=0,d=0;
  for(const i of idx){const x=P[i].x-mxp,y=P[i].y-myp,u=Q[i].x-mxq,v=Q[i].y-myq;a+=x*u+y*v;b+=x*v-y*u;d+=x*x+y*y;}
  if(d<1e-6)return null;a/=d;b/=d;
  return {a,b,tx:mxq-a*mxp+b*myp,ty:myq-b*mxp-a*myp};
}
const app=(M,p)=>({x:M.a*p.x-M.b*p.y+M.tx,y:M.b*p.x+M.a*p.y+M.ty});
function robust(P,Q,near){
  const ok=[];for(let i=0;i<P.length;i++)if(Q[i])ok.push(i);
  if(ok.length<6)return null;let best=[];
  for(let t=0;t<60;t++){
    const i=ok[Math.random()*ok.length|0],j=ok[Math.random()*ok.length|0];if(i===j)continue;
    const M=fit(P,Q,[i,j]);if(!M)continue;
    const sc=Math.hypot(M.a,M.b);
    if(near){const s0=Math.hypot(near.a,near.b),da=Math.atan2(M.b,M.a)-Math.atan2(near.b,near.a);if(sc/s0<.85||sc/s0>1.18||Math.abs(Math.atan2(Math.sin(da),Math.cos(da)))>.3)continue;}
    const inl=ok.filter(k=>{const r=app(M,P[k]);return Math.hypot(r.x-Q[k].x,r.y-Q[k].y)<1.1;});
    if(inl.length>best.length)best=inl;
  }
  if(best.length<6)return null;
  return {M:fit(P,Q,best),n:best.length,ok:ok.length};
}
/* Puntos con textura dentro de la elipse; prefiere los que son cuerpo */
function pick(pyr,g,isBody){
  const I=pyr[0],c=Math.cos(g.ang),s=Math.sin(g.ang),all=[],N=13;
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    let bs=0,bp=null;
    for(let k=0;k<4;k++){
      const u=((i+(k&1)*.5+.25)/N*2-1)*1.05,v=((j+(k>>1)*.5+.25)/N*2-1)*1.05;if(u*u+v*v>1.1)continue;
      const x=g.cx+c*u*g.rx-s*v*g.ry,y=g.cy+s*u*g.rx+c*v*g.ry;
      if(x<R+2||y<R+2||x>I.w-R-3||y>I.h-R-3)continue;
      let xx=0,xy=0,yy=0;const X=x|0,Y=y|0;
      for(let b=-3;b<=3;b++)for(let a=-3;a<=3;a++){const o=(Y+b)*I.w+X+a,ix=I.g[o+1]-I.g[o-1],iy=I.g[o+I.w]-I.g[o-I.w];xx+=ix*ix;xy+=ix*iy;yy+=iy*iy;}
      const e=(xx+yy)/2-Math.sqrt((xx-yy)*(xx-yy)/4+xy*xy);if(e>bs){bs=e;bp={x:X,y:Y,e};}
    }
    if(bp&&bs>12)all.push(bp);
  }
  const body=isBody?all.filter(p=>isBody(p.x,p.y)):all;
  const L=body.length>=14?body:all;L.sort((a,b)=>b.e-a.e);return L.slice(0,90);
}
return {verify,cover,check,safer,get report(){return report;},get errs(){return errs;},get levels(){return lvl.join('')+(good.k?'':'k')+(good.m?'':'m')+(good.cpu?'c':'')+(good.w?'':'w')+(good.two?'':'t');},peek,lost,fault,TPL,NW,NM,NP,PT,tile,init,size,upload,draw,buildAtlas,thumb,hero,pyramid,lk,robust,pick,app};
})();

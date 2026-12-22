/* Portada: un cuerpo esculpido con relieve y sombras precalculadas, iluminado en tiempo real por el dedo.
   hero/relieve.webp es un mosaico en gris: normales (x, y), horizonte en 8 direcciones, oclusión, silueta y normales suaves. */
'use strict';
const Hero=(()=>{
const VS='attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FS=`
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uA,uC;uniform vec2 uR;uniform vec3 uL;uniform vec2 uT;uniform float uP;
const vec2 SZ=vec2(1800.,3000.);
float big(vec2 q,float i){q=clamp(q,vec2(.001),vec2(.999));return texture2D(uA,vec2((i+q.x)*.5,q.y*.4)).r;}
float sm(vec2 q,float i){q=clamp(q,vec2(.0025),vec2(.9975));float c=mod(i,4.),r=floor(i/4.+.001);return texture2D(uA,vec2((c+q.x)*.25,.4+(r+q.y)*.2)).r;}
float sq(float x){return x*x;}
float dg(float a,float nh){float b=a*a*a*a;return b/(3.1416*sq(nh*nh*(b-1.)+1.));}
float rnd(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){
  vec2 f=vec2(gl_FragCoord.x-.5*uR.x,uR.y-gl_FragCoord.y)/uR.y;           // alto = 1
  vec2 q=vec2(f.x/.75+.5,f.y);
  // respiración: el pecho se abre un poco y vuelve
  vec2 ce=vec2(.5,.36);vec2 d=q-ce;float w=exp(-(d.x*d.x*9.+d.y*d.y*22.));q-=d*w*uT.x*.012;q.y+=uT.x*.0016*smoothstep(.75,.1,q.y);
  vec2 P=vec2((q.x-.5)*1.5,1.-2.*q.y);
  float sd=sm(q,9.)-.5,m=smoothstep(-.020,.030,sd);
  m*=smoothstep(.0,.07,q.x)*smoothstep(1.,.93,q.x)*smoothstep(.055,.165,q.y);
  vec3 l=vec3(uL.xy-P,uL.z);float D=length(l);l/=D;float att=1./(.30+D*D*.88);
  // estudio: un velo de luz detrás del cuerpo
  float hb=exp(-dot(P-uL.xy*vec2(.55,.35)-vec2(0.,.1),P-uL.xy*vec2(.55,.35)-vec2(0.,.1))*1.5);
  vec3 bg=vec3(.021,.0150,.0128)*hb*uP*smoothstep(-.02,.30,f.y);
  vec3 c=vec3(0.);
  if(m>.002&&q.y<1.){
    vec3 n=vec3(big(q,0.)*2.-1.,big(q,1.)*2.-1.,0.);n.z=sqrt(max(1.-dot(n.xy,n.xy),.0016));n=normalize(n);
    vec3 b=vec3(sm(q,10.)*2.-1.,sm(q,11.)*2.-1.,0.);b.z=sqrt(max(1.-dot(b.xy,b.xy),.0025));b=normalize(b);
    float ao=sm(q,8.);
    float an=atan(l.y,l.x)/6.28318;an=fract(an+1.)*8.;float i0=floor(an),fr=an-i0;i0=mod(i0,8.);
    float hz=mix(sm(q,i0),sm(q,mod(i0+1.,8.)),fr);
    float s=clamp((l.z-hz+.17)/.50,0.,1.);s=s*s*(3.-2.*s);
    float nl=dot(n,l),nb=dot(b,l);
    vec3 di=clamp(vec3((nb*.75+nl*.25+.20)/1.20,(nl*.8+nb*.2+.06)/1.06,(nl+.02)/1.02),0.,1.)*vec3(pow(s,.72),s,pow(s,1.15));
    di.r=min(di.r,di.g*1.9+.012);
    vec3 h=normalize(l+vec3(0.,0.,1.));float nh=clamp(dot(n,h),0.,1.),nv=clamp(n.z,.02,1.),nc=clamp(nl,0.,1.);
    float F=.028+.972*pow(1.-clamp(h.z,0.,1.),5.);
    float sp=(dg(.34,nh)*.55+dg(.55,nh)*.8)*F*nc/(nc*.7+nv*.7+.12)*s;
    vec3 al=pow(texture2D(uC,clamp(q,vec2(.002),vec2(.998))).rgb,vec3(2.2));
    float ed=1.-smoothstep(.0,.48,sd),ri=pow(1.-nv,3.2)*ed*sqrt(ao);
    c=al*(di*att*1.42*vec3(1.,.90,.79)+pow(ao,1.6)*(vec3(.0125,.0112,.0112)+max(n.y,0.)*vec3(.009,.0085,.0095)))+sp*att*1.5*vec3(1.,.95,.88);
    c+=ri*(clamp(n.x*-sign(uL.x+.0001)*.9+.12,0.,1.)*.13*vec3(1.,.62,.48)+.035*vec3(.6,.75,1.));     // contraluz cálido por el lado oscuro
    c*=uP*smoothstep(.06,.19,q.y);
    if(uR.x>uR.y*.74){float e=min(q.x,1.-q.x);c*=smoothstep(.03,.30,e);}   // en pantallas anchas los brazos se pierden en la sombra
  }
  c=mix(bg,c,m);
  float gb=smoothstep(.93,.60,f.y);c*=gb*gb;
  c*=1.12;c=clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),0.,1.);c=pow(c,vec3(1./2.2));
  c+=(rnd(gl_FragCoord.xy+uT.y)-.5)*(.012+.022*dot(c,vec3(.33)))*step(.002,dot(c,vec3(1.)));
  gl_FragColor=vec4(c,1.);
}`;
let gl=null,U,cv=null,on=false,raf=0,t0=0,last=0,L=[-.75,.75],goal=[-.75,.75],held=false,free=0,shown=0,box=null;
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
const img=u=>new Promise((r,j)=>{const i=new Image();i.onload=()=>r(i);i.onerror=()=>j(new Error('No carga '+u));i.src=u;});
function program(){
  const mk=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o;};
  const p=gl.createProgram();gl.attachShader(p,mk(gl.VERTEX_SHADER,VS));gl.attachShader(p,mk(gl.FRAGMENT_SHADER,FS));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);const a=gl.getAttribLocation(p,'p');gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
  U={};for(const n of['uA','uC','uR','uL','uT','uP'])U[n]=gl.getUniformLocation(p,n);gl.uniform1i(U.uA,0);gl.uniform1i(U.uC,1);
}
function tex(u,i,f){gl.activeTexture(gl.TEXTURE0+u);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,f,f,gl.UNSIGNED_BYTE,i);
  for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);}
function size(){if(!cv)return;box=cv.getBoundingClientRect();const k=Math.min(2,devicePixelRatio||1,1500/Math.max(box.width,box.height));const w=Math.max(2,Math.round(box.width*k)),h=Math.max(2,Math.round(box.height*k));if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h;}}
function draw(t,light,p){gl.viewport(0,0,cv.width,cv.height);gl.uniform2f(U.uR,cv.width,cv.height);gl.uniform3f(U.uL,light[0],light[1],.98);gl.uniform2f(U.uT,calm?0:Math.sin(t*1.25)*.5+.5,calm?0:Math.floor(t*12)%64*7.);gl.uniform1f(U.uP,p);gl.drawArrays(gl.TRIANGLES,0,3);}
function tick(n){
  raf=0;if(!on)return;const t=(n-t0)/1000,busy=held||n-free<900||shown<1;
  if(document.hidden){raf=requestAnimationFrame(tick);return;}
  if(!busy&&n-last<31){raf=requestAnimationFrame(tick);return;}
  const dt=Math.min(.1,(n-last)/1000||.016);last=n;
  if(!held&&n-free>1800&&!calm){const s=t*.42;goal=[Math.sin(s+3.7)*1.02,.62+Math.cos(s*1.7)*.34];} // sola, la luz pasea despacio
  const k=1-Math.exp(-dt*(held?16:n-free>1800?1.1:6));L[0]+=(goal[0]-L[0])*k;L[1]+=(goal[1]-L[1])*k;
  shown=calm?1:Math.min(1,shown+dt/1.1);draw(t,L,shown*shown*(3-2*shown));
  if(!calm||busy)raf=requestAnimationFrame(tick);
}
const wake=()=>{if(on&&!raf)raf=requestAnimationFrame(tick);};
function aim(e){if(!box)size();const h=box.height;goal=[Math.max(-1.5,Math.min(1.5,(e.clientX-box.left-box.width/2)/h*2)),Math.max(-.9,Math.min(1.25,1-(e.clientY-box.top)/h*2))];free=performance.now();wake();}
let back=null,tries=0;addEventListener('resize',()=>{if(on){size();wake();}});
/* al entrar en el editor devuelve toda su memoria gráfica; al volver a la portada se monta de nuevo */
function free_(){on=false;if(raf)cancelAnimationFrame(raf);raf=0;if(!gl||!cv)return;const x=gl.getExtension('WEBGL_lose_context');gl=null;if(x)x.loseContext();const n=cv.cloneNode(false);n.width=n.height=1;cv.width=cv.height=1;cv.replaceWith(n);cv=n;}
async function start(c,fallback){
  cv=c;back=fallback;shown=0;box=null;
  try{
    gl=c.getContext('webgl',{alpha:false,antialias:false,depth:false,powerPreference:'low-power'});if(!gl)throw new Error('sin WebGL');
    program();const[a,b]=await Promise.all([img('hero/relieve.webp?v=10'),img('hero/piel.webp?v=10')]);
    if(!gl||cv!==c)return; // se eligió vídeo mientras cargaba
    tex(0,a,gl.LUMINANCE);tex(1,b,gl.RGB);
    c.addEventListener('pointerdown',e=>{held=true;try{c.setPointerCapture(e.pointerId);}catch(_){}aim(e);});
    c.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'||held)aim(e);});
    for(const k of['pointerup','pointercancel'])c.addEventListener(k,()=>{held=false;free=performance.now();});
    c.addEventListener('webglcontextlost',e=>{e.preventDefault();if(cv!==c)return;on=false;if(tries++<3)setTimeout(()=>{if(cv!==c)return;gl=null;const n=c.cloneNode(false);c.replaceWith(n);if(document.body.classList.contains('start'))start(n,back);else cv=n;},700);});
    
    on=document.body.classList.contains('start');size();t0=last=performance.now();free=-1e9;wake();
  }catch(e){console.warn(e);const n=c.cloneNode(false);c.replaceWith(n);cv=null;fallback(n);}
}
return {start,stop:free_,go(){if(!gl&&cv&&back)start(cv,back);},draw:(x,y)=>{size();draw(1,[x,y],1);return cv.toDataURL('image/png');}};
})();

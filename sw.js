/* Primero la red (para recibir mejoras) y, sin conexión, la copia guardada */
const C='cuerpo-v16',M='detector-1',F=['./','index.html','engine.js?v=16','hero.js?v=16','wait.js?v=16','foto.js?v=16','foto-ui.js?v=16','body.js?v=16','app.js?v=16','hero/relieve.webp?v=16','hero/piel.webp?v=16','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C&&x!==M).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  // el detector pesa 14 MB y no cambia: se descarga una sola vez
  if(e.request.url.includes('/pose/'))return e.respondWith(caches.open(M).then(c=>c.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).then(n=>{if(n.ok)c.put(e.request,n.clone());return n;}))));
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const k=r.clone();caches.open(C).then(c=>c.put(e.request,k));}return r;}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match('index.html'))));
});

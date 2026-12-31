const SHELL=__SHELL__, ENGINE='stt-engine-__ENGINE_ID__', APP='stt-app-__APP_ID__';
self.addEventListener('install',e=>e.waitUntil(caches.open(APP).then(c=>c.addAll(SHELL.map(p=>new Request(p,{cache:'reload'}))))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('stt-')&&k!==APP&&k!==ENGINE)await caches.delete(k);await clients.claim();})()));
self.addEventListener('message',e=>{if(e.data==='skip')self.skipWaiting();});
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url),scope=new URL(self.registration.scope);
 if(r.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 const path=u.pathname.slice(scope.pathname.length)||'index.html';
 if(path.startsWith('engines/')||path.startsWith('ocr-models/')){
  e.respondWith((async()=>{const c=await caches.open(ENGINE),hit=await c.match(r);if(hit)return hit;const res=await fetch(r);if(res.status===200)await c.put(r,res.clone());return res;})());return;
 }
 e.respondWith((async()=>{const c=await caches.open(APP),hit=await c.match(path,{ignoreSearch:true});return hit||fetch(r);})());
});

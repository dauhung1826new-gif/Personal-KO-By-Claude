'use strict';
const RELEASE=/*__RELEASE__*/null;
const assets=new Map(RELEASE.entries.map(e=>[e.path,e]));
const absolute=p=>new URL(p,self.location.origin).href;
async function verify(response,entry){
 if(!response.ok||response.status!==200||response.redirected||response.type==='opaque')throw Error('Asset response invalid: '+entry.path);
 const bytes=await response.clone().arrayBuffer();
 if(bytes.byteLength!==entry.bytes)throw Error('Asset size mismatch: '+entry.path);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!==entry.sha256)throw Error('Asset digest mismatch: '+entry.path);
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 // Reuse only a complete, verified release. An existing cache may still be used by another page.
 const existed=(await caches.keys()).includes(RELEASE.cache);
 const cache=await caches.open(RELEASE.cache);
 try{for(const entry of RELEASE.entries){const key=absolute(entry.path);const old=await cache.match(key);if(old){await verify(old,entry);continue;}
  const response=await fetch(key,{cache:'no-store',credentials:'same-origin',redirect:'error'});
  await verify(response,entry);await cache.put(key,response);
 }}catch(error){if(!existed)await caches.delete(RELEASE.cache);throw error;}
 // Deliberately no skipWaiting() / clients.claim(): close old clients before activation.
})()));
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url);
 if(r.method!=='GET'||u.origin!==self.location.origin||u.search||u.hash)return;
 const p=u.pathname==='/'?'/index.html':u.pathname;
 if(!assets.has(p)){
  if(p.startsWith('/engines/')||p.startsWith('/ocr-models/'))event.respondWith(new Response('Tài nguyên OCR không có trong bản offline. Tắt offline và chuẩn bị lại.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}}));
  return; // health checks, APIs, external content: never cached
 }
 event.respondWith((async()=>{
  const cache=await caches.open(RELEASE.cache),hit=await cache.match(absolute(p));
  if(hit)return hit;
  // No fallback to another build; prevents mixing files after an update.
  return new Response('PKO offline cache thiếu tài nguyên. Mở server đúng bản và tắt offline trước khi chuẩn bị lại.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
 })());
});
self.addEventListener('message',event=>{
 if(event.data?.type!=='PKO_STATUS'||!event.ports?.[0])return;
 event.waitUntil((async()=>{
  const cache=await caches.open(RELEASE.cache);let present=0;
  for(const p of assets.keys())if(await cache.match(absolute(p)))present++;
  event.ports[0].postMessage({...RELEASE,entries:undefined,present});
 })());
});

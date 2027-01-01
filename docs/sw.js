const SHELL=["LORA-LICENSE.txt","app.js","archive-catalog.html","archive-catalog.js","archive-records.js","attachments.js","auto-sync.js","backup-bundle.js","backup-check.js","bundle-restore.js","capture.js","cloud.js","course-import.js","course-link-protocol.js","courses-ui.js","courses.js","daily.js","document-reader.js","home.js","icon-192.png","icon-512.png","icon-maskable.png","index.html","item-actions.js","knowledge-search-ui.js","knowledge-search.js","lora-latin-600-normal.woff2","lora-latin-ext-600-normal.woff2","lora-vietnamese-600-normal.woff2","manifest.webmanifest","merge-core.js","merge-ui.js","merge.js","note-archive.js","ocr-engine.js","ocr-quality.js","private-sync-ui.js","private-sync.js","purge.js","pwa.js","reader-tools.js","rebase.js","repository.js","research-ui.js","research.js","study-link.css","study-link.js","study-lock.js","study-protocol.js","study-ui.js","study.js","style.css","sync-revisions-ui.js","sync-revisions.js","theme.css","ui.css","ui.js","vendor/data/initialKnowledge.js","vendor/storage/StorageRepository.js","vendor/storage/canonicalChecksum.js","vendor/storage/index.js","vendor/storage/indexedDbClient.js","vendor/storage/migrationEngine.js","vendor/storage/types.js","vendor/storage/validation.js","vendor/types/index.js","workspace-ui.js","workspace.js","ocr-files.json"], ENGINE='stt-engine-0ff980df9dd14c78', APP='stt-app-cab07dace56e7c740ff9d9f8';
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

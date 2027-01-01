import http from 'node:http';
import {makeRelease} from './offline-release.mjs';
import {verifyEngines} from './engine-assets.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {hub,serveStudy} from './study-hub.mjs';
import {networkInterfaces} from 'node:os';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline/promises';
const host='127.0.0.1', port=18821;
const base=fileURLToPath(new URL('./preview/',import.meta.url));
const allowed=new Set(['lora-latin-600-normal.woff2','lora-latin-ext-600-normal.woff2','lora-vietnamese-600-normal.woff2','icon-maskable.png','theme.css','rebase.js','cloud.js','merge-core.js','auto-sync.js','purge.js','item-actions.js','home.js','ui.js','ui.css','merge.js','merge-ui.js','archive-records.js','note-archive.js','archive-catalog.html','archive-catalog.js','course-import.js','study-link.js','course-link-protocol.js','study-protocol.js','study-lock.js','study-link.css','index.html','style.css','app.js','capture.js','repository.js','document-reader.js','ocr-engine.js','attachments.js','ocr-quality.js','workspace.js','workspace-ui.js','study.js','study-ui.js','backup-check.js','courses.js','courses-ui.js','research.js','research-ui.js','daily.js','backup-bundle.js','bundle-restore.js','knowledge-search.js','knowledge-search-ui.js','reader-tools.js','pwa.js','private-sync.js','private-sync-ui.js','sync-revisions.js','sync-revisions-ui.js','manifest.webmanifest','icon-192.png','icon-512.png',...['data/initialKnowledge','types/index','storage/StorageRepository','storage/canonicalChecksum','storage/index','storage/indexedDbClient','storage/migrationEngine','storage/types','storage/validation'].map(s=>'vendor/'+s+'.js')]);
const modelManifest=JSON.parse(fs.readFileSync(new URL('./model-sha256.json',import.meta.url),'utf8'));
const digest=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
for(const [name,hash] of Object.entries(modelManifest)){if(!/^(vie|eng|kor)\.traineddata$/.test(name)||digest(path.join(base,'ocr-models',name))!==hash)throw Error('Language model integrity mismatch');allowed.add('ocr-models/'+name);}
const engineRoot=path.join(base,'engines');let engineReady=false;
if(fs.existsSync(engineRoot)){try{for(const name of verifyEngines(engineRoot))allowed.add('engines/'+name);allowed.add('engines/manifest.json');engineReady=true;}catch(e){console.error('OCR engines blocked:',e.message);}}
const release=makeRelease(base,allowed,engineReady,fs.readFileSync(new URL('./offline-worker.template.js',import.meta.url),'utf8'));
const mime=name=>name.endsWith('.woff2')?'font/woff2':name.endsWith('.webmanifest')?'application/manifest+json':name.endsWith('.png')?'image/png':name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.css')?'text/css; charset=utf-8':/\.m?js$/.test(name)?'text/javascript; charset=utf-8':name.endsWith('.json')?'application/json':name.endsWith('.wasm')?'application/wasm':'application/octet-stream';
const headers={'Content-Security-Policy':"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' blob:; manifest-src 'self'; connect-src 'self'; font-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; worker-src 'self'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Cache-Control':'no-store','Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
// OCR 2.1 is loopback-only; no sample authority or LAN writes.
if(process.argv.includes('--wifi'))throw Error('OCR 2.1 chỉ chạy cục bộ.');
const lan=false;
let wifi;
if(lan){
 let interfaces={};try{interfaces=networkInterfaces();}catch{console.warn('Khong doc duoc danh sach Wi-Fi.');}
 const list=Object.entries(interfaces).flatMap(([name,iface])=>iface.filter(a=>!a.internal&&a.family==='IPv4'&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)).map(a=>({name,ip:a.address})));
 const matches=list.filter(a=>/wi-fi|wifi|wlan|wireless/i.test(a.name));
 if(matches.length===1)wifi=matches[0].ip;
 else if(list.length){
  list.forEach((a,i)=>console.log(i+1,a.name,a.ip));
  const prompt=createInterface({input:process.stdin,output:process.stdout});
  wifi=list[Number(await prompt.question('Chon so Wi-Fi rieng, Enter neu chi dung laptop: '))-1]?.ip;prompt.close();
 }
}
const testOnly=true;
const file=fileURLToPath(new URL('./PHIEN-OCR21-KHONG-DUNG.json',import.meta.url));
let authority;
function listen(address){
const server=http.createServer({requestTimeout:10000,headersTimeout:7000},(req,res)=>{
 const respond=(code,msg)=>{res.writeHead(code,{...headers,'Content-Type':'text/plain; charset=utf-8'});res.end(msg)};
 if(req.headers.host!==`${address}:${port}`) return respond(403,'Sai địa chỉ thử nghiệm.');
 if(req.method==='POST'&&['/study/join','/study/write','/study/state'].includes(req.url)){
  if(!authority)return respond(503,'Phiên chưa sẵn sàng.');
  return serveStudy(req,res,headers,authority,'http://'+address+':'+port);
 }
 if(!['GET','HEAD'].includes(req.method))return respond(405,'Prototype không có API ghi hoặc AI.');
 if(req.url==='/pko-offline-info.json'||req.url===release.info.worker){const body=req.url==='/pko-offline-info.json'?JSON.stringify(release.info):release.script;res.writeHead(200,{...headers,'Content-Type':req.url===release.info.worker?'text/javascript; charset=utf-8':'application/json; charset=utf-8'});return res.end(req.method==='HEAD'?undefined:body);}
 const name=req.url==='/'?'index.html':req.url.slice(1);
 if(!allowed.has(name))return respond(404,'Không có endpoint này.');
 try{const data=fs.readFileSync(path.join(base,name));res.writeHead(200,{...headers,'Content-Type':mime(name)});res.end(req.method==='HEAD'?undefined:data)}catch{return respond(500,'Không đọc được tài nguyên thử nghiệm.');}
});
server.on('error',e=>{console.error('Khong mo duoc '+address+':18821',e.code);process.exitCode=1;});
server.listen(port,address,()=>{
 if(address===host){
  try{if(!testOnly)authority=hub(file);}catch{console.error('Khong doc duoc PHIEN-OCR21-KHONG-DUNG.json. Giu nguyen tep va kiem tra.');server.close();process.exitCode=1;return;}
  console.log('PKO RC5 (OCR 2.1) - Mở http://127.0.0.1:18821/ tren laptop');
  if(testOnly)return;
  console.log('Ma ghep 8 so: '+authority.code+' | Da luu '+authority.rev+' thao tac. Chi dung mau. Ctrl+C de dung.');
  if(wifi)listen(wifi);else console.log('Chi mo tren laptop.');
  if(process.platform==='win32'&&lan)spawn('explorer.exe',['http://127.0.0.1:18821/'],{stdio:'ignore'}).on('error',()=>{});
 }else console.log('iPhone tren cung Wi-Fi rieng (khong dung 127.0.0.1): http://'+address+':18821/');
});
}
listen(host);

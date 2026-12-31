import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Worker} from 'node:worker_threads';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {hub,serveStudy} from '../study-hub.mjs';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('two independent client workers: offline reload, lost acknowledgement, conflicts, restart, both attempts and prior tasks',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pko-client-'));
 const file=path.join(dir,'journal.json');let h=hub(file);
 const server=createServer((req,res)=>serveStudy(req,res,{},h,origin));
 server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 const workers=new Set();t.after(async()=>{for(const w of workers)await w.terminate();server.close();server.closeAllConnections();fs.rmSync(dir,{recursive:true,force:true});});
 function make(saved={}){
  const w=new Worker(new URL('./course-client/worker.mjs',import.meta.url),{workerData:{origin,local:saved.local,session:saved.session}});
  workers.add(w);let i=0;
  const call=(action,...args)=>new Promise((resolve,reject)=>{const id=++i;const on=m=>{if(m.id!==id)return;w.off('message',on);m.error?reject(Error(m.error)):resolve(m.data);};w.on('message',on);w.postMessage({id,action,args});});
  return {call,close:async()=>{await w.terminate();workers.delete(w);}};
 }
 const until=async(client,fn,desc)=>{
  let last;
  for(let i=0;i<80;i++){
   last=await client.call('sync');if(fn(last))return last;await sleep(100);
  }
  throw Error(desc+' '+JSON.stringify({label:last.label,error:last.error,courses:last.courses}));
 };
 const synced=(x)=>x.label==='Đã đồng bộ';
 let a=make(),b=make();
 await a.call('join','laptop',h.code);await b.call('join','phone',h.code);
 // Several dependent creations while disconnected must be sent in order.
 await a.call('pause');
 await a.call('edit','createCourse',['c','Hóa lý mẫu','goal','']);
 await a.call('edit','createChapter',['h','c','Động học','']);
 await a.call('edit','addExercise',['e','h','Ký hiệu?','k',null]);
 const pre=(await a.call('status')).courses.courses[0];
 await a.call('edit','editCourse',['c','Hóa lý mẫu','goal before reconnect',''],pre);
 const saved=await a.call('status');assert.match(saved.label,/Chờ gửi · 3/);assert.equal(saved.courses.exercises.length,1);
 await a.close();a=make(saved);
 assert.match((await a.call('status')).label,/Chờ gửi · 3/);
 await a.call('drop');await a.call('pause');
 const ready=await until(a,x=>synced(x)&&x.dropped===1,'lose ACK and retry');
 assert.equal(h.view().rev,3);assert.equal(ready.courses.exercises.length,1);assert.equal(ready.courses.courses[0].goal,'goal before reconnect');
 await until(b,x=>x.courses.exercises.length===1&&synced(x),'remote receives full hierarchy');
 // Distinct edits retained.
 const base=ready.courses.courses[0];
 await a.call('edit','editCourse',['c','Hóa lý mẫu','laptop',''],base);
 const chapter=(await b.call('status')).courses.chapters[0];
 await b.call('edit','updateChapter',['h','Động học','phone',2],chapter);
 await until(a,x=>x.courses.chapters[0]?.goal==='phone'&&synced(x),'merge A');
 await until(b,x=>x.courses.courses[0]?.goal==='laptop'&&synced(x),'merge B');
 // Same record: second writer was offline and still holds earlier base.
 const baseNow=(await b.call('status')).courses.courses[0];
 await b.call('pause');
 await b.call('edit','editCourse',['c','Hóa lý mẫu','điện thoại giữ',''],baseNow);
 await a.call('edit','editCourse',['c','Hóa lý mẫu','laptop giữ',''],baseNow);
 await until(a,synced,'first edit saved');await b.call('pause');
 await until(b,x=>x.label.includes('Xung đột')&&!x.label.includes('Chờ gửi'),'course conflict');
 await until(a,x=>x.label.includes('Xung đột'),'both see conflict');
 await b.call('choose',1);
 await until(b,x=>synced(x)&&x.courses.courses[0].goal==='điện thoại giữ','choose second');
 await until(a,x=>synced(x)&&x.courses.courses[0].goal==='điện thoại giữ','choice remote');
 // Two offline attempts for same exercise: both survive, selection determines
 // latest for error list. No clock-based inference.
 await b.call('pause');await b.call('edit','recordAttempt',['ab','e','k','correct','',10],null);
 await a.call('edit','recordAttempt',['aa','e','x','wrong','k',20],null);
 await until(a,synced,'attempt A');await b.call('pause');
 await until(a,x=>x.label.includes('Xung đột')&&x.courses.attempts.length===2,'attempt conflict on A');
 await until(b,x=>x.label.includes('Xung đột')&&!x.label.includes('Chờ gửi'),'attempt conflict on B');
 assert.equal((await b.call('status')).courses.attempts.at(-1).id,'aa');
 await b.call('choose',1);
 await until(a,x=>synced(x)&&x.courses.attempts.at(-1).id==='ab','selected progress remote');
 await until(b,x=>synced(x)&&x.courses.attempts.at(-1).id==='ab','selected progress local');
 // Actual HTTP transport failure, then new authority with same journal.
 await a.call('offline',true);await a.call('task','task-1','Việc mẫu','2026-12-26');
 await a.call('sync');assert.match((await a.call('status')).label,/Chờ gửi/);
 h=hub(file);await a.call('offline',false);
 await until(a,x=>x.label.includes('Chưa ghép máy'),'restart requires join');
 await a.call('join','laptop',h.code);
 await until(a,x=>synced(x)&&x.study.tasks.length===1,'queued old feature after restart');
 await until(b,x=>x.label.includes('Chưa ghép máy'),'phone rejoin');
 await b.call('join','phone',h.code);
 const final=await until(b,x=>synced(x)&&x.study.tasks.length===1,'tasks and all courses restored');
 assert.equal(final.courses.courses.length,1);assert.equal(final.courses.attempts.length,2);
 assert.equal(final.courses.attempts.at(-1).id,'ab');assert.equal(h.view().versions.length,2);
});

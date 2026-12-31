import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {hub} from '../study-hub.mjs';
import {emptyStudy,restoreStudyEmpty,addCard,rateCard,startSession,finishSession,saveNote} from '../preview/study.js';
import {buildBundle,readBundle} from '../preview/backup-bundle.js';
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pko-hoc-'));
 t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
 const file=path.join(dir,'state.json');
 let h=hub(file);
 const join=role=>'Bearer '+h.api('/study/join',{role,code:h.code})[1].token;
 let a=join('laptop'),b=join('phone');
 const sid=h.view().sid;
 return {file,view:()=>h.view(),a:op=>h.api('/study/write',op,a),b:op=>h.api('/study/write',op,b),
  edit:(table,after,before=null)=>({sid,id:randomUUID(),kind:'edit',table,before,after}),
  choose:(choice,revision)=>({sid,id:randomUUID(),kind:'resolve',revision,choice}),
  restart:()=>{h=hub(file);assert.equal(h.api('/study/state',{},a)[0],401);a=join('laptop');b=join('phone');assert.equal(sid,h.view().sid);}};
}
const task={id:'task-A',day:'2026-12-19',done:false,text:'Ôn chương 1'};
const note={id:'book',dateAdded:'2026-12-16',text:'Nguồn',updated:42};
test('both devices edit different records, preserves IDs and unrelated fields',t=>{
 const x=setup(t);
 x.a(x.edit('tasks',task));x.b(x.edit('notes',note));
 x.b(x.edit('tasks',{...task,done:true},task));
 assert.deepEqual(x.view().tasks,[{...task,done:true}]);assert.deepEqual(x.view().notes,[note]);
});
for(const [table,row] of [['tasks',task],['notes',note]])for(const choice of ['first','second']){
 test(table+' conflict, keep '+choice+' then reject competing decision, history survives',t=>{
  const x=setup(t),a={...row,text:'A'},b={...row,text:'B'};
  x.a(x.edit(table,row));x.a(x.edit(table,a,row));
  const collision=x.edit(table,b,row);
  assert.equal(x.b(collision)[1].receipt.outcome,'conflict');
  assert.deepEqual(x.view()[table],[a]);assert.deepEqual(x.view().versions[0].second,b);
  assert.equal(x.b(x.choose(choice,2))[0],409);
  const op=x.choose(choice,3);
  assert.equal(x.b(op)[0],200);
  assert.equal(x.a(x.choose(choice==='first'?'second':'first',3))[0],409);
  x.restart();assert.equal(x.b(op)[1].receipt.repeated,true);
  assert.equal(x.b(collision)[1].receipt.repeated,true);
  assert.equal(x.view().rev,4);assert.deepEqual(x.view()[table],[choice==='first'?a:b]);
  assert.deepEqual(x.view().versions[0].first,a);assert.deepEqual(x.view().versions[0].second,b);
 });
}
test('committed without reply, restart, repeated delivery and operation ID reuse',t=>{
 const x=setup(t),op=x.edit('tasks',task);
 x.a(op);x.restart();
 for(let i=0;i<8;i++)assert.equal(x.a(op)[1].receipt.repeated,true);
 assert.equal(x.b(op)[0],409);assert.equal(x.a({...op,after:{...task,done:true}})[0],409);
 assert.equal(x.view().rev,1);assert.deepEqual(x.view().tasks,[task]);
});
test('never accepts other study groups or mismatched note reference or session',t=>{
 const x=setup(t);x.a(x.edit('notes',note));
 for(const op of [x.edit('notes',{...note,dateAdded:'2025-12-16'}),x.edit('cards',task),x.edit('tasks',{...task,private:'x'}),{...x.edit('tasks',task),sid:'other'}])assert.equal(x.b(op)[0],409);
 assert.equal(x.view().rev,1);
});
test('failed durable write gets no receipt and retry can succeed',t=>{
 const x=setup(t),op=x.edit('tasks',task);
 fs.renameSync(x.file,x.file+'.old');fs.mkdirSync(x.file);
 assert.equal(x.a(op)[0],503);assert.equal(x.view().rev,0);
 fs.rmdirSync(x.file);fs.renameSync(x.file+'.old',x.file);
 assert.equal(x.a(op)[0],200);x.restart();assert.deepEqual(x.view().tasks,[task]);
});
test('corruption stops restart without overwriting log',t=>{
 const x=setup(t);fs.writeFileSync(x.file,'{}');assert.throws(()=>hub(x.file));
 assert.equal(fs.readFileSync(x.file,'utf8'),'{}');
});
test('integrated records preserve review and session history through legacy backups',async t=>{
 const x=setup(t);
 const data=JSON.parse(fs.readFileSync(new URL('../fixtures/revision-demo/base.json',import.meta.url),'utf8'));
 const parts=Object.fromEntries(data.entries.map(e=>[e.type,JSON.parse(e.raw)]));
 const src=parts.knowledge.items[0];
 let s=addCard(emptyStudy(),'c1',src,'Q','A',10);s=rateCard(s,'c1','good',10,10,0);
 s=finishSession(startSession(s,'s1','Học',10,10),'s1',120010);
 const n=saveNote(s,src,'Bản ghi chú',99).notes[0];
 x.a(x.edit('notes',n));x.b(x.edit('tasks',task));x.restart();
 const expected={...s,tasks:[task],notes:[n]};
 const report=await readBundle(await buildBundle({...parts,study:{...s,notes:x.view().notes,tasks:x.view().tasks}}));
 assert.equal(report.entries.length,6);assert.deepEqual(report.missing,[]);
 const raw=report.entries.find(x=>x.type==='study').raw;
 assert.deepEqual(restoreStudyEmpty(emptyStudy(),raw,parts.knowledge.items),expected);
 assert.throws(()=>restoreStudyEmpty(expected,raw,parts.knowledge.items));
});
test('HTTP pairing, origin, role renewal and a dropped acknowledgement',async t=>{
 const {createServer}=await import('node:http');
 const {once}=await import('node:events');
 const {serveStudy}=await import('../study-hub.mjs');
 const x=setup(t),h=hub(x.file);
 let origin,drop=true;
 const server=createServer((req,res)=>{
  if(req.url==='/study/write'&&drop){
   const end=res.end.bind(res);
   res.end=(data)=>{if(res.statusCode===200){drop=false;res.destroy();return;}end(data);};
  }
  return serveStudy(req,res,{},h,origin);
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.close();server.closeAllConnections();});
 origin='http://127.0.0.1:'+server.address().port;
 const send=async(route,body,token='',source=origin)=>fetch(origin+'/study/'+route,{
  method:'POST',headers:{'Content-Type':'application/json',Origin:source,Authorization:'Bearer '+token},
  body:JSON.stringify(body),signal:AbortSignal.timeout(3000)
 });
 assert.equal((await send('state',{})).status,401);
 const cred={code:h.code,role:'laptop'};
 assert.equal((await send('join',cred,'','http://localhost')).status,403);
 const a=await (await send('join',cred)).json();
 const b=await (await send('join',cred)).json();
 assert.equal((await send('state',{},a.token)).status,401);
 const op=x.edit('tasks',task);
 await assert.rejects(send('write',op,b.token),TypeError);
 assert.equal(h.view().tasks.length,1);
 const {receipt,state}=await (await send('write',op,b.token)).json();
 assert.equal(receipt.repeated,true);assert.equal(state.rev,1);assert.deepEqual(state.tasks,[task]);
 assert.ok(!fs.readFileSync(x.file,'utf8').includes(b.token));
});

const card=addCard(emptyStudy(),'quiz-1',note,'Bậc phản ứng?','Một',100).cards[0];
const create=(x,c=card)=>({...x.edit('cards',c),review:{created:c.due,steps:[]}});
function grade(x,c,rating,now=c.due){
 const after=rateCard({...emptyStudy(),cards:[c]},c.id,rating,now,c.due,c.level).cards[0];
 return {...x.edit('cards',after,c),review:{created:null,steps:[{rating,now}]}};
}
test('card write and review acknowledged once after restart even if both replies are lost',t=>{
 const x=setup(t),op=create(x);
 x.a(op);x.restart();assert.equal(x.a(op)[1].receipt.repeated,true);
 const g=grade(x,card,'good',1000);x.b(g);x.restart();
 for(let i=0;i<5;i++)assert.equal(x.b(g)[1].receipt.repeated,true);
 assert.equal(x.view().rev,2);
 assert.deepEqual(x.view().cards,[{...card,level:1,due:86401000}]);
 assert.equal(x.b({...g,review:{...g.review,steps:[]}})[0],409);
});
test('offline creation and multiple ratings retain ID, reference and exact due times',t=>{
 const x=setup(t),g1=grade(x,card,'again'),g2=grade(x,g1.after,'good');
 const op=create(x);op.after=g2.after;op.review.steps=[...g1.review.steps,...g2.review.steps];
 assert.equal(x.a(op)[0],200);x.restart();
 assert.deepEqual(x.view().cards,[{...card,due:87000100,level:1}]);
 assert.equal(x.b(grade(x,g2.after,'hard'))[0],200);
 assert.equal(x.view().cards[0].due,173400100);
});
test('two devices grading different cards preserve both schedules and local-only data stays out',t=>{
 const x=setup(t),other={...card,id:'c2',question:'Khác?'};
 x.a(create(x));x.b(create(x,other));
 const a=grade(x,card,'hard'),b=grade(x,other,'good');
 x.a(a);x.b(b);x.restart();
 assert.deepEqual(x.view().cards,[a.after,b.after]);assert.deepEqual(x.view().versions,[]);
 assert.ok(!('sessions' in x.view())&&!('active' in x.view()));
 assert.equal(x.a(x.edit('sessions',{}))[0],409);
});
for(const choice of ['first','second'])test('conflicting ratings retain both schedules, resolve '+choice+' after restart',t=>{
 const x=setup(t);x.a(create(x));
 const a=grade(x,card,'again'),b=grade(x,card,'good');
 x.a(a);assert.equal(x.b(b)[1].receipt.outcome,'conflict');
 assert.deepEqual(x.view().cards,[a.after]);x.restart();
 assert.equal(x.a(grade(x,a.after,'hard'))[0],409);
 const decision=x.b(x.choose(choice,3));assert.equal(decision[0],200);
 assert.equal(x.a(x.choose('second',3))[0],409);
 x.restart();assert.deepEqual(x.view().cards,[choice==='first'?a.after:b.after]);
 const [history]=x.view().versions;
 assert.deepEqual([history.first,history.second,history.choice],[a.after,b.after,choice]);
 assert.equal(x.b(b)[1].receipt.repeated,true);
});
test('reject source swap, altered question, unknown fields, early or fabricated scheduling',t=>{
 const x=setup(t);x.a(create(x));const g=grade(x,card,'good');
 for(const change of [{source:{...card.source,dateAdded:'other'}},{source:{...card.source,extra:1}},{question:'changed'},{answer:'new'},{level:4},{due:1},{level:6},{private:'extra'}]){
  assert.equal(x.b({...g,after:{...g.after,...change}})[0],409);
 }
 for(const step of [{rating:'hard',now:99},{rating:'maybe',now:100},{rating:'good',now:110}]){
  assert.equal(x.b({...g,review:{created:null,steps:[step]}})[0],409);
 }
 assert.equal(x.a(create(x,{...card,source:{id:'another',dateAdded:'new'}}))[0],409);
 assert.deepEqual(x.view().cards,[card]);assert.equal(x.view().rev,1);
});
test('identical results from two devices do not advance twice',t=>{
 const x=setup(t);x.a(create(x));x.a(grade(x,card,'good'));
 assert.equal(x.b(grade(x,card,'good'))[1].receipt.outcome,'same');
 assert.equal(x.view().cards[0].level,1);assert.equal(x.view().versions.length,0);
});
test('legacy v1 round trip of synchronized card requires exact source, no trace in study backup',t=>{
 const x=setup(t);x.a(create(x));x.b(grade(x,card,'good'));x.restart();
 const expected={...emptyStudy(),cards:x.view().cards};
 const raw=JSON.stringify(expected);assert.ok(!raw.includes('steps'));
 assert.deepEqual(restoreStudyEmpty(emptyStudy(),raw,[note]),expected);
 assert.throws(()=>restoreStudyEmpty(emptyStudy(),raw,[{...note,dateAdded:'other'}]));
});

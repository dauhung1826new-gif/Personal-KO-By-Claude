import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {hub} from '../study-hub.mjs';
import {coursePart} from '../preview/course-link-protocol.js';
import {emptyCourses,chapterStats,practiceQueue,restoreCoursesEmpty,latestAttempts} from '../preview/courses.js';
import {buildBundle,readBundle} from '../preview/backup-bundle.js';
const c={id:'course-demo',name:'Hóa lý mẫu',goal:'Nắm tốc độ',exam:''};
const source={id:'src',dateAdded:'2026-12-16'};
const h={id:'chapter-demo',courseId:c.id,name:'Động học mẫu',goal:'',confidence:0,sources:[source]};
const e={id:'exercise-demo',chapterId:h.id,question:'Ký hiệu tốc độ?',answer:'k',source};
const e2={...e,id:'exercise-other',question:'Đơn vị?'};
const a={id:'attempt-a',exerciseId:e.id,response:'x',rating:'wrong',correction:'k',at:20};
const b={id:'attempt-b',exerciseId:e.id,response:'k',rating:'correct',correction:'',at:10};
const setup=(t)=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pko-course-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'journal.json');let authority=hub(file),tokens={};
 const join=()=>{tokens=Object.fromEntries(['laptop','phone'].map(role=>[role,'Bearer '+authority.api('/study/join',{role,code:authority.code})[1].token]));};
 join();const sid=authority.view().sid;
 const edit=(table,after,before=null,baseAttempt=null)=>({sid,id:randomUUID(),kind:'edit',table,before,after,...(table==='attempts'?{baseAttempt}:{})});
 const send=(role,op)=>authority.api('/study/write',op,tokens[role]);
 const x={edit,send,a:op=>send('laptop',op),b:op=>send('phone',op),state:()=>coursePart(authority.view()),view:()=>authority.view(),
 restart(){authority=hub(file);join();},choose:(revision,choice)=>({sid,id:randomUUID(),kind:'resolve',revision,choice})};
 x.seed=()=>{for(const [table,row] of [['courses',c],['chapters',h],['exercises',e],['exercises',e2]])assert.equal(x.a(edit(table,row))[0],200);};
 return x;
};
test('Course, chapter, exercise and original references sync by ID; separate edits survive',t=>{
 const x=setup(t);x.seed();
 const c1={...c,goal:'Laptop'},h1={...h,confidence:2};
 assert.equal(x.a(x.edit('courses',c1,c))[0],200);
 assert.equal(x.b(x.edit('chapters',h1,h))[0],200);
 x.restart();assert.deepEqual(x.state(),{...emptyCourses(),courses:[c1],chapters:[h1],exercises:[e,e2]});
 assert.equal(x.view().versions.length,0);
});
for(const choice of ['first','second'])test('same chapter retains both versions, choice '+choice+' durable',t=>{
 const x=setup(t);x.seed();const one={...h,goal:'Laptop'},two={...h,name:'Điện thoại',confidence:3};x.a(x.edit('chapters',one,h));
 const op=x.edit('chapters',two,h),r=x.b(op);assert.equal(r[1].receipt.outcome,'conflict');
 assert.deepEqual(x.state().chapters,[one]);assert.equal(x.a(x.edit('chapters',{...one,goal:'Again'},one))[0],409);
 const decision=x.choose(r[1].receipt.revision,choice);assert.equal(x.b(decision)[0],200);
 x.restart();assert.equal(x.b(decision)[1].receipt.repeated,true);assert.equal(x.b(op)[1].receipt.repeated,true);
 assert.deepEqual(x.state().chapters,[choice==='first'?one:two]);assert.deepEqual(x.view().versions[0].first,one);assert.deepEqual(x.view().versions[0].second,two);
});
test('different course records, different exercises and exact replay after restart',t=>{
 const x=setup(t);x.seed();const op=x.edit('attempts',a);
 assert.equal(x.a(op)[0],200);x.restart();assert.equal(x.a(op)[1].receipt.repeated,true);
 const other={...b,exerciseId:e2.id};assert.equal(x.b(x.edit('attempts',other))[0],200);
 const s=x.state();assert.deepEqual(s.attempts,[a,other]);assert.deepEqual(practiceQueue(s,'','errors'),[e]);assert.deepEqual(chapterStats(s,h),{total:2,attempted:2,correct:1,errors:1,confidence:0});
});
for(const choice of ['first','second'])test('concurrent same-exercise attempts preserve both, chosen progress '+choice,t=>{
 const x=setup(t);x.seed();const op1=x.edit('attempts',a),op2=x.edit('attempts',b);x.a(op1);
 const r=x.b(op2);assert.equal(r[1].receipt.outcome,'conflict');
 const s=x.state();assert.equal(s.attempts.length,2);assert.equal(latestAttempts(s).get(e.id).id,a.id);assert.equal(practiceQueue(s,'','errors').length,1);
 assert.equal(x.a(x.edit('attempts',{...b,id:'third'},null,a.id))[0],409);
 x.restart();const decision=x.choose(r[1].receipt.revision,choice);assert.equal(x.a(decision)[0],200);
 assert.equal(x.b(x.choose(r[1].receipt.revision,'second'))[0],409);
 x.restart();assert.equal(x.a(decision)[1].receipt.repeated,true);assert.equal(x.b(op2)[1].receipt.repeated,true);
 const final=x.state();assert.equal(final.attempts.length,2);assert.equal(latestAttempts(final).get(e.id).id,choice==='first'?a.id:b.id);
 assert.equal(practiceQueue(final,'','errors').length,choice==='first'?1:0);
 assert.deepEqual(restoreCoursesEmpty(emptyCourses(),JSON.stringify(final),[source]),final);
});
test('sequential attempts use known base not wall clock, correction stays in history',t=>{
 const x=setup(t);x.seed();x.a(x.edit('attempts',a));x.b(x.edit('attempts',b,null,a.id));
 assert.equal(x.view().versions.length,0);assert.deepEqual(x.state().attempts,[a,b]);assert.equal(chapterStats(x.state(),h).correct,1);
});
test('invalid parents, duplicate name, changed exercise, same attempt ID and unauthorized references rejected',t=>{
 const x=setup(t);assert.equal(x.a(x.edit('chapters',h))[0],409);x.seed();x.a(x.edit('attempts',a));const rev=x.view().rev;
 for(const op of [x.edit('courses',{...c,id:'dupe',name:'Hoa ly mau'}),x.edit('chapters',{...h,courseId:'missing'},h),x.edit('exercises',{...e,answer:'changed'},e),x.edit('attempts',{...a,rating:'correct'}),x.edit('attempts',{...b,exerciseId:e2.id},null,a.id),x.edit('chapters',{...h,sources:[{...source,unknown:'bad'}]},h),x.edit('research',{})])assert.equal(x.b(op)[0],409);
 assert.equal(x.view().rev,rev);assert.deepEqual(x.state().exercises,[e,e2]);assert.deepEqual(x.state().attempts,[a]);
});
test('full six-group sample bundle round trip retains ordered attempts and source IDs',async t=>{
 const x=setup(t);x.seed();x.a(x.edit('attempts',a));x.b(x.edit('attempts',b,null,a.id));
 const raw=JSON.parse(fs.readFileSync(new URL('../fixtures/revision-demo/base.json',import.meta.url),'utf8'));
 const parts=Object.fromEntries(raw.entries.map(e=>[e.type,JSON.parse(e.raw)]));
 const src=parts.knowledge.items[0];
 const cs=x.state();cs.chapters[0].sources=[{id:src.id,dateAdded:src.dateAdded}];cs.exercises=cs.exercises.map(e=>({...e,source:{id:src.id,dateAdded:src.dateAdded}}));
 const report=await readBundle(await buildBundle({...parts,courses:cs}));assert.equal(report.entries.length,6);assert.deepEqual(report.missing,[]);
 assert.deepEqual(restoreCoursesEmpty(emptyCourses(),report.entries.find(e=>e.type==='courses').raw,parts.knowledge.items),cs);
});

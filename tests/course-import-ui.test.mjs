// DOM/event fixture, not a real browser. Exercise actual courses-ui handlers.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {setupCourses} from '../preview/courses-ui.js';
import {emptyCourses,createCourse,createChapter,addExercise,recordAttempt,COURSE_KEY} from '../preview/courses.js';
const raw=fs.readFileSync(new URL('../samples-ocr-2.1/PKO-COURSES-v1.json',import.meta.url),'utf8');
class Element {
 constructor(){this.value='';this.checked=false;this.disabled=false;this.hidden=false;this.textContent='';this.children=[];this.classList={toggle(){}};this.events=new Map();this.files=[];}
 get options(){return this.children;}
 append(...a){this.children.push(...a);}
 replaceChildren(...a){this.children=a;}
 addEventListener(n,f){this.events.set(n,f);}
 async fire(n){await this.events.get(n)?.();}
}
function fixture(){
 const markup=fs.readFileSync(new URL('../preview/index.html',import.meta.url),'utf8'),els=new Map([...markup.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new Element()]));
 const at=id=>{const e=els.get(id);assert.ok(e,id);return e;};
 let s=createCourse(emptyCourses(),'old','Hóa lý');s=createChapter(s,'old-h','old','Động học');s=addExercise(s,'old-e','old-h','k?','k');s=recordAttempt(s,'old-a','old-e','x','wrong','k',1);
 const store=new Map([[COURSE_KEY,JSON.stringify(s)]]);let writes=0,linked=false,fail=false;let daily=0;
 globalThis.document={getElementById:at,createElement:()=>new Element()};
 globalThis.window={addEventListener(){},dispatchEvent(e){if(e.type==='pko-daily-change')daily++;}};
 const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
 Object.defineProperty(globalThis,'localStorage',{value:storage,configurable:true});
 const controller=setupCourses({link:{linked:()=>linked,writeCourses:(prev,next)=>{if(fail)throw Error('Thiếu chỗ lưu');writes++;storage.setItem(COURSE_KEY,JSON.stringify(next));}},getSnapshot:()=>({items:[]}),openReader(){},lock:fn=>fn(),notify(){},download(){},isReady:()=>true,setView(){}});
 async function select(text=raw){at('ocrImportFile').files=[{size:Buffer.byteLength(text),text:async()=>text}];await at('ocrImportFile').fire('change');}
 async function confirm(){at('ocrImportConfirm').checked=true;await at('ocrImportConfirm').fire('change');await at('ocrImportApply').fire('click');}
 return {at,select,confirm,controller,state:()=>JSON.parse(storage.getItem(COURSE_KEY)),change:s=>storage.setItem(COURSE_KEY,JSON.stringify(s)),writes:()=>writes,daily:()=>daily,link:v=>linked=v,fail:v=>fail=v};
}
test('actual UI handlers preview, require confirmation, commit and duplicate no-op',async()=>{const f=fixture(),old=f.state();await f.select();assert.match(f.at('ocrImportStatus').textContent,/Chưa ghi/);assert.ok(f.at('ocrImportApply').disabled);await f.at('ocrImportApply').fire('click');assert.equal(f.writes(),0);assert.deepEqual(f.state(),old);await f.confirm();assert.equal(f.writes(),1);assert.equal(f.daily(),1);assert.equal(f.state().exercises.length,6);assert.deepEqual(f.state().attempts,old.attempts);assert.match(f.at('ocrImportStatus').textContent,/Đã nhập 5/);await f.select();assert.match(f.at('ocrImportStatus').textContent,/Đã nhập trước/);assert.ok(f.at('ocrImportApply').disabled);await f.confirm();assert.equal(f.writes(),1);});
test('actual UI stale preview and linked guard block writes',async()=>{const f=fixture();await f.select();const s=f.state();s.courses[0].goal='Edited';f.change(s);await f.confirm();assert.match(f.at('ocrImportStatus').textContent,/đã đổi/);assert.deepEqual(f.state(),s);await f.select();f.link(true);await f.confirm();assert.match(f.at('ocrImportStatus').textContent,/ghép máy/);assert.equal(f.writes(),0);});
test('actual UI failed write keeps store intact; select again can recover',async()=>{const f=fixture(),old=f.state();await f.select();f.fail(true);await f.confirm();assert.match(f.at('ocrImportStatus').textContent,/Thiếu chỗ lưu/);assert.deepEqual(f.state(),old);assert.equal(f.writes(),0);f.fail(false);await f.select();await f.confirm();assert.equal(f.writes(),1);});
test('actual UI invalid data clears pending confirmation',async()=>{const f=fixture();await f.select();await f.select('{}');assert.match(f.at('ocrImportStatus').textContent,/Chỉ nhận/);assert.ok(f.at('ocrImportApply').disabled);await f.confirm();assert.equal(f.writes(),0);});

test('RC2 open exact search exercise preserves existing draft if user cancels',()=>{const f=fixture();assert.ok(f.controller.openSearchTarget({kind:'exercise',id:'old-e'}));assert.equal(f.at('practiceQuestion').textContent,'k?');assert.equal(f.at('practiceReference').textContent,'');f.at('practiceResponse').value='bản nháp';const s=addExercise(f.state(),'other-e','old-h','Mới?','Đáp');f.change(s);globalThis.confirm=()=>false;assert.equal(f.controller.openSearchTarget({kind:'exercise',id:'other-e'}),false);assert.equal(f.at('practiceResponse').value,'bản nháp');assert.equal(f.at('practiceQuestion').textContent,'k?');globalThis.confirm=()=>true;assert.equal(f.controller.openSearchTarget({kind:'exercise',id:'other-e'}),true);assert.equal(f.at('practiceQuestion').textContent,'Mới?');assert.equal(f.at('practiceResponse').value,'');assert.equal(f.writes(),0);});

import test from 'node:test';import assert from 'node:assert/strict';
import {mergeParts} from '../preview/merge.js';
import {emptyStudy} from '../preview/study.js';import {emptyCourses} from '../preview/courses.js';
import {emptyResearch} from '../preview/research.js';import {emptyWorkspace} from '../preview/workspace.js';
const d='2026-12-31';
const item=(id,raw='x')=>({id,dateAdded:d,title:id,rawContent:raw});
const parts=(o={})=>({knowledge:{items:[],links:[]},study:emptyStudy(),courses:emptyCourses(),research:emptyResearch(),workspace:emptyWorkspace(),...o});
const course=(id,ex)=>({...emptyCourses(),courses:[{id:'c'+id,name:'Hóa lý',goal:'',exam:''}],chapters:[{id:'h'+id,courseId:'c'+id,name:'Động học',goal:'',confidence:0,sources:[]}],exercises:[{id:ex,chapterId:'h'+id,question:'q',answer:'a',source:null}]});

test('MERGE01 union keeps both sides, never deletes, second run adds nothing',()=>{
 const a=parts({knowledge:{items:[item('a'),item('s','')],links:[]},courses:course('1','e1')});
 const b=parts({knowledge:{items:[item('b'),item('s','body')],links:[{id:'l',sourceId:'b',targetId:'s',relationshipType:'related'}]},courses:course('2','e2')});
 const m=mergeParts(a,b).parts;
 assert.deepEqual(m.knowledge.items.map(i=>i.id),['a','s','b']);assert.equal(m.knowledge.items[1].rawContent,'body');assert.equal(m.knowledge.linkCount,1);
 assert.equal(m.courses.courses.length,1);assert.equal(m.courses.chapters.length,1);assert.deepEqual(m.courses.exercises.map(e=>e.chapterId),['h1','h1']);
 assert.equal(mergeParts(m,b).count.added,0);
});
test('MERGE02 different notes are both kept; done task stays done',()=>{
 const s=(text,updated,done)=>({...emptyStudy(),notes:[{id:'a',dateAdded:d,text,updated}],tasks:[{id:'t',text:'t',day:d,done}]});
 const m=mergeParts(parts({study:s('laptop',1,true)}),parts({study:s('phone',2,false)})).parts.study;
 assert.match(m.notes[0].text,/^phone[\s\S]*laptop$/);assert.equal(m.tasks[0].done,true);
});
test('MERGE03 same id with different creation date is refused',()=>{
 assert.throws(()=>mergeParts(parts({knowledge:{items:[item('a')],links:[]}}),parts({knowledge:{items:[{...item('a'),dateAdded:'2020-01-01'}],links:[]}})),/Chưa gộp gì/);
});
test('MERGE04 deletion wins over the other copy and clears its references',()=>{
 const study={...emptyStudy(),notes:[{id:'a',dateAdded:d,text:'n',updated:1}]};
 const mine=parts({workspace:{...emptyWorkspace(),deleted:[{id:'a',at:5}]}});
 const theirs=parts({knowledge:{items:[item('a'),item('b')],links:[]},study});
 const m=mergeParts(mine,theirs).parts;
 assert.deepEqual(m.knowledge.items.map(i=>i.id),['b']);assert.equal(m.study.notes.length,0);
 const back=mergeParts(theirs,mine);assert.equal(back.count.removed,1);assert.deepEqual(back.parts.knowledge.items.map(i=>i.id),['b']);
});
test('MERGE05 the later edit wins',()=>{
 const side=(title,at)=>parts({knowledge:{items:[{...item('a'),title}],links:[]},workspace:{...emptyWorkspace(),...(at&&{edits:[{id:'a',at}]})}});
 assert.equal(mergeParts(side('cũ'),side('mới',5)).parts.knowledge.items[0].title,'mới');
 assert.equal(mergeParts(side('mới',9),side('cũ',5)).parts.knowledge.items[0].title,'mới');
});

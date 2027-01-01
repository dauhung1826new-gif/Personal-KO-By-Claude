import test from 'node:test';
import assert from 'node:assert/strict';
import {rate,dueForReading,addAction,tryAction,removeAction,openActions,weekSummary} from '../preview/learning.js';
import {emptyWorkspace,markReviewed} from '../preview/workspace.js';
import {rebase} from '../preview/rebase.js';
import {purgeParts} from '../preview/purge.js';

const day=86400000,start=Date.parse('2027-01-10T05:00:00Z');
const item={id:'a',dateAdded:'2027-01-01',title:'Mẹo',tags:['học']};

test('LEARN01 nhớ thì giãn dần, chưa nhớ thì mai gặp lại',()=>{
 let w=emptyWorkspace(),at=start;
 const days=[];for(let i=0;i<7;i++){const r=rate(w,item,true,at);w=r.workspace;days.push(r.days);assert.equal(dueForReading([item],w,at+(r.days-1)*day).length,0);at+=r.days*day;assert.equal(dueForReading([item],w,at).length,1);}
 assert.deepEqual(days,[3,7,14,30,60,60,60]);
 assert.equal(rate(w,item,false,at).days,1);
});
test('LEARN02 đánh dấu đã đọc không làm mất bậc ôn',()=>{
 const w=rate(emptyWorkspace(),item,true,start).workspace;
 assert.equal(markReviewed(w,item,start+day).reviews[0].level,1);
});
test('LEARN03 việc áp dụng: một ngày tính một lần, bỏ thì ẩn, xóa mục thì mất theo',()=>{
 let w=addAction(emptyWorkspace(),'v1',item,' Thử ngay ',start);
 w=tryAction(tryAction(w,'v1',start),'v1',start+1000);
 assert.equal(w.actions[0].tries.length,1);
 assert.equal(weekSummary([item],w,start).tries,1);
 assert.equal(openActions(removeAction(w,'v1')).length,0);
 const parts={study:{notes:[],cards:[]},courses:{chapters:[],exercises:[]},research:{papers:[]},workspace:w};
 assert.equal(purgeParts(parts,new Set(['a'])).workspace.actions.length,0);
});
test('LEARN04 máy bản cũ không có danh sách việc cũng không làm mất việc',()=>{
 const w=addAction(emptyWorkspace(),'v1',item,'Thử',start);
 const empty={knowledge:{items:[],links:[]},study:{},courses:{},research:{},workspace:emptyWorkspace()};
 const [local]=rebase({...empty,workspace:w},{...empty,workspace:w},empty);
 assert.equal(local.workspace.actions.length,1);
});

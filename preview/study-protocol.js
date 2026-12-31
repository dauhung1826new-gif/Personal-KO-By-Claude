import {courseTables,courseRecord,putCourse} from './course-link-protocol.js';
import {validateStudy,emptyStudy,rateCard} from './study.js';
export const studyTables=['tasks','notes','cards'];
export const tables=[...studyTables,...courseTables];
export const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const key=(table,id)=>JSON.stringify([table,id]);
export function check(ok,msg='Dữ liệu đồng bộ không hợp lệ.'){
 if(!ok)throw Error(msg);
}
export function record(table,row){
 if(courseTables.includes(table))return courseRecord(table,row);
 check(tables.includes(table)&&row&&typeof row==='object'&&!Array.isArray(row));
 const fields=table==='cards'?['id','source','question','answer','due','level']:table==='tasks'?['id','text','day','done']:['id','dateAdded','text','updated'];
 check(Object.keys(row).length===fields.length&&fields.every(f=>Object.hasOwn(row,f)));
 validateStudy({...emptyStudy(),[table]:[row]});
 if(table==='cards'){
  check(row.source && Object.keys(row.source).length===2 && Object.hasOwn(row.source,'id') && Object.hasOwn(row.source,'dateAdded'));
  row={...row,source:{id:row.source.id,dateAdded:row.source.dateAdded}};
 }
 return Object.fromEntries(fields.map(f=>[f,row[f]]));
}
export function equivalent(table,a,b){
 if(!a||!b)return a===b;
 const x=record(table,a),y=record(table,b);
 return table==='notes'?x.id===y.id&&x.dateAdded===y.dateAdded&&x.text===y.text:same(x,y);
}
export function put(s,table,row){
 if(courseTables.includes(table))return putCourse(s,table,row);
 const old=s[table].find(x=>x.id===row.id);
 if(table==='cards'&&old)check(sameCard(old,row),'Thẻ đã đổi nội dung hoặc nguồn. Đã dừng ghi.');
 check(table!=='notes'||!old||row.dateAdded===old.dateAdded,'Ghi chú trùng ID nhưng khác tài liệu. Đã ngừng ghi.');
 return validateStudy({...s,[table]:old?s[table].map(x=>x.id===row.id?row:x):[...s[table],row]});
}

// Content is immutable in this release. The review trace belongs only to
// the pending operation & journal, never to PKO-STUDY v1.
export const sameCard=(a,b)=>a.id===b.id&&a.source.id===b.source.id&&
 a.source.dateAdded===b.source.dateAdded&&a.question===b.question&&a.answer===b.answer;
export function verifyReview(before,after,review){
 check(review&&Object.keys(review).length===2&&Array.isArray(review.steps)&&review.steps.length<=1000);
 check(before?review.created===null&&sameCard(before,after)&&review.steps.length>0:
  Number.isSafeInteger(review.created)&&review.created>=0);
 const initial=before??{...after,due:review.created,level:0};
 let s=validateStudy({...emptyStudy(),cards:[initial]});
 for(const step of review.steps){
  check(step&&Object.keys(step).length===2&&Number.isSafeInteger(step.now));
  const c=s.cards[0];
  s=rateCard(s,c.id,step.rating,step.now,c.due,c.level);
 }
 check(equivalent('cards',s.cards[0],after),'Lịch ôn không khớp với lượt chấm.');
}
const clock=new Intl.DateTimeFormat('vi-VN',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export const cardTime=c=>'Mức '+c.level+'/5 · Ôn lúc '+clock.format(c.due);

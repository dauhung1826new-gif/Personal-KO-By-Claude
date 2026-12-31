// Sync envelope only. PKO-COURSES v1 remains the persisted learning store.
import {emptyCourses,validateCourses,latestAttempts} from './courses.js';
export const courseTables=['courses','chapters','exercises','attempts'];
const fields={
 courses:['id','name','goal','exam'],
 chapters:['id','courseId','name','goal','confidence','sources'],
 exercises:['id','chapterId','question','answer','source'],
 attempts:['id','exerciseId','response','rating','correction','at']
};
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const ref=x=>{if(!exact(x,['id','dateAdded']))throw Error('Tham chiếu nguồn không hợp lệ.');return {id:x.id,dateAdded:x.dateAdded};};
export const coursePart=s=>({...emptyCourses(),...Object.fromEntries(courseTables.map(t=>[t,s[t]]))});
export function courseRecord(table,row){
 if(!courseTables.includes(table)||!exact(row,fields[table]))throw Error('Trường đồng bộ môn học không hợp lệ.');
 const r=Object.fromEntries(fields[table].map(k=>[k,row[k]]));
 if(table==='chapters'){if(!Array.isArray(r.sources))throw Error('Nguồn chương không hợp lệ.');r.sources=r.sources.map(ref);}
 if(table==='exercises'&&r.source!==null)r.source=ref(r.source);
 // Validate a row in a minimal temporary tree; actual parent checks happen
 // again on the complete candidate. These are never inserted as real data.
 const s=emptyCourses();
 if(table==='chapters'||table==='exercises'||table==='attempts')s.courses=[{id:table==='chapters'?r.courseId:'validation-course',name:'Validation',goal:'',exam:''}];
 if(table==='exercises'||table==='attempts')s.chapters=[{id:table==='exercises'?r.chapterId:'validation-chapter',courseId:s.courses[0].id,name:'Validation',goal:'',confidence:0,sources:[]}];
 if(table==='attempts')s.exercises=[{id:r.exerciseId,chapterId:s.chapters[0].id,question:'Q',answer:'A',source:null}];
 s[table]=[r];validateCourses(s);return r;
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function putCourse(s,table,row){
 const r=courseRecord(table,row),old=s[table].find(x=>x.id===r.id);
 if(old&&((table==='chapters'&&old.courseId!==r.courseId)||
  (['exercises','attempts'].includes(table)&&!same(courseRecord(table,old),r))))throw Error('Không đổi cha, bài luyện hoặc lượt làm đã lưu.');
 const next={...s,[table]:old?s[table].map(x=>x.id===r.id?r:x):[...s[table],r]};
 validateCourses(coursePart(next));return next;
}
export const latestFor=(s,id)=>latestAttempts(s).get(id)??null;
// Both attempts remain. Until a choice, keep the previously committed
// result as latest. The selected attempt must be the last for that exercise.
export function selectAttempt(s,first,second,choice){
 const a=s.attempts.findIndex(x=>x.id===first.id),b=s.attempts.findIndex(x=>x.id===second.id);
 if(a<0||b<0||first.exerciseId!==second.exerciseId||!['first','second'].includes(choice))throw Error('Hai lượt làm không hợp lệ.');
 const attempts=s.attempts.slice();
 const selected=choice==='first'?a:b,other=choice==='first'?b:a;
 if(selected<other)[attempts[selected],attempts[other]]=[attempts[other],attempts[selected]];
 const next={...s,attempts};validateCourses(coursePart(next));return next;
}

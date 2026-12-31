import {fold,sameRef} from './workspace.js';
export const COURSE_KEY='pkos_courses_v1';
export const emptyCourses=()=>({format:'PKO-COURSES',version:1,courses:[],chapters:[],exercises:[],attempts:[]});
const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const optional=(v,max)=>typeof v==='string'&&v.length<=max;
const id=v=>str(v,240), time=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000;
const date=v=>v===''||(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v);
const ref=r=>r&&id(r.id)&&str(r.dateAdded,80);
const unique=(a,k)=>new Set(a.map(k)).size===a.length;
const get=(a,k)=>{const x=a.find(x=>x.id===k);if(!x)throw Error('Mục không tồn tại.');return x;};
export function validateCourses(s){
 if(!s||s.format!=='PKO-COURSES'||s.version!==1)throw Error('Backup môn học không hợp lệ.');
 for(const [k,max] of Object.entries({courses:100,chapters:1000,exercises:2000,attempts:5000}))if(!Array.isArray(s[k])||s[k].length>max||!s[k].every(x=>x&&id(x.id))||!unique(s[k],x=>x.id))throw Error('Dữ liệu môn học sai hoặc vượt giới hạn.');
 const cs=new Set(s.courses.map(x=>x.id)),hs=new Set(s.chapters.map(x=>x.id)),es=new Set(s.exercises.map(x=>x.id));
 if(!s.courses.every(x=>str(x.name,120)&&optional(x.goal,1000)&&date(x.exam))||!unique(s.courses,x=>fold(x.name.trim()))||!s.chapters.every(x=>cs.has(x.courseId)&&str(x.name,120)&&optional(x.goal,1000)&&Number.isInteger(x.confidence)&&x.confidence>=0&&x.confidence<=3&&Array.isArray(x.sources)&&x.sources.length<=500&&x.sources.every(ref)&&unique(x.sources,r=>r.id))||!unique(s.chapters,x=>JSON.stringify([x.courseId,fold(x.name.trim())]))||!s.exercises.every(x=>hs.has(x.chapterId)&&str(x.question,5000)&&str(x.answer,10000)&&(x.source===null||ref(x.source)))||!s.attempts.every(x=>es.has(x.exerciseId)&&time(x.at)&&str(x.response,10000)&&['correct','partial','wrong'].includes(x.rating)&&optional(x.correction,10000)&&(x.rating==='correct'||str(x.correction,10000))))throw Error('Dữ liệu môn học hoặc tham chiếu nội bộ không hợp lệ; không tự reset.');
 return s;
}
export function readCourses(storage){const raw=storage.getItem(COURSE_KEY);return raw===null?emptyCourses():validateCourses(JSON.parse(raw));}
export function createCourse(s,id,name,goal='',exam=''){return validateCourses({...s,courses:[...s.courses,{id,name:name.trim(),goal:goal.trim(),exam}]});}
export function editCourse(s,id,name,goal,exam){get(s.courses,id);return validateCourses({...s,courses:s.courses.map(x=>x.id===id?{...x,name:name.trim(),goal:goal.trim(),exam}:x)});}
export function createChapter(s,id,courseId,name,goal=''){get(s.courses,courseId);return validateCourses({...s,chapters:[...s.chapters,{id,courseId,name:name.trim(),goal:goal.trim(),confidence:0,sources:[]}]});}
export function updateChapter(s,id,name,goal,confidence){get(s.chapters,id);return validateCourses({...s,chapters:s.chapters.map(x=>x.id===id?{...x,name:name.trim(),goal:goal.trim(),confidence}:x)});}
export function setSource(s,chapterId,item,include=true){const ch=get(s.chapters,chapterId),old=ch.sources.find(r=>r.id===item.id);if(old&&!sameRef(old,item))throw Error('ID nguồn xung đột; không ghi đè.');return validateCourses({...s,chapters:s.chapters.map(x=>x.id===chapterId?{...x,sources:[...x.sources.filter(r=>r.id!==item.id),...(include?[{id:item.id,dateAdded:item.dateAdded}]:[])]}:x)});}
export function addExercise(s,id,chapterId,question,answer,source=null){get(s.chapters,chapterId);return validateCourses({...s,exercises:[...s.exercises,{id,chapterId,question:question.trim(),answer:answer.trim(),source:source?{id:source.id,dateAdded:source.dateAdded}:null}]});}
export function recordAttempt(s,id,exerciseId,response,rating,correction,at){get(s.exercises,exerciseId);return validateCourses({...s,attempts:[...s.attempts,{id,exerciseId,response:response.trim(),rating,correction:correction.trim(),at}]});}
export function latestAttempts(s){const m=new Map();for(const a of s.attempts)m.set(a.exerciseId,a);return m;}
export function practiceQueue(s,chapterId='',mode='all'){const latest=latestAttempts(s);return s.exercises.filter(e=>(!chapterId||e.chapterId===chapterId)&&(mode==='all'||(mode==='errors'&&latest.has(e.id)&&latest.get(e.id).rating!=='correct')||(mode==='new'&&!latest.has(e.id))));}
export function chapterStats(s,ch){const ex=s.exercises.filter(e=>e.chapterId===ch.id),latest=latestAttempts(s),attempted=ex.filter(e=>latest.has(e.id));return {total:ex.length,attempted:attempted.length,correct:attempted.filter(e=>latest.get(e.id).rating==='correct').length,errors:attempted.filter(e=>latest.get(e.id).rating!=='correct').length,confidence:ch.confidence};}
export function missingSources(s,items){return [...s.chapters.flatMap(c=>c.sources),...s.exercises.map(e=>e.source).filter(Boolean)].filter(r=>!items.some(i=>sameRef(r,i)));}
export function restoreCoursesEmpty(current,raw,items){if(['courses','chapters','exercises','attempts'].some(k=>current[k].length))throw Error('Chỉ phục hồi vào kho môn học trống.');if(raw.length>32*1048576)throw Error('Backup môn học quá lớn.');const next=validateCourses(JSON.parse(raw));if(missingSources(next,items).length)throw Error('Thiếu tài liệu nguồn; nhập JSON v1.0 trước.');return next;}

// Add-only OCR handoff. Never use this to restore/merge a personal backup.
import {validateCourses} from './courses.js';
import {fold} from './workspace.js';
const tables=['courses','chapters','exercises'];
const exact=(obj,fields)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).sort().join('|')===fields.slice().sort().join('|');
const same=(a,b,fields)=>fields.every(k=>JSON.stringify(a[k])===JSON.stringify(b[k]));
const fields={courses:['id','name','goal','exam'],chapters:['id','courseId','name','goal','confidence','sources'],exercises:['id','chapterId','question','answer','source']};
export const MAX_OCR_IMPORT_BYTES=8*1024*1024;
export function parseOCRCourse(raw){
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>MAX_OCR_IMPORT_BYTES)throw Error('Tệp học liệu vượt 8 MiB.');
 let data;
 try{data=JSON.parse(raw);}catch{throw Error('Tệp không phải JSON hợp lệ.');}
 if(!exact(data,['format','version',...tables,'attempts']))throw Error('Chỉ nhận tệp PKO-COURSES v1 từ OCR 2.0.');
 validateCourses(data);
 if(data.courses.length!==1||data.chapters.length!==1||!data.exercises.length||data.attempts.length)throw Error('Chỉ nhập một môn OCR, một chương, có bài luyện và không có lượt làm.');
 for(const table of tables)if(!data[table].every(r=>exact(r,fields[table])))throw Error('Học liệu có trường không được hỗ trợ.');
 const c=data.courses[0],h=data.chapters[0];
 const revision=c.goal.match(/^Đề đã duyệt từ Mr\. Đậu OCR; tự đánh giá đáp án\. Revision: ([a-f0-9]{64})$/)?.[1];
 if(!/^ocr:exam-[a-f0-9]{64}$/.test(c.id)||!revision||c.exam!==''||h.id!==c.id+':chapter'||h.courseId!==c.id||h.confidence!==0||h.sources.length||data.exercises.some(e=>e.chapterId!==h.id||e.source!==null||!e.id.startsWith(c.id+':')||!/^[a-f0-9]{24}$/.test(e.id.slice(c.id.length+1))))throw Error('Không đúng cấu trúc học liệu OCR 2.0. Không dùng backup kho chính tại đây.');
 return {data,revision};
}
// Return a new snapshot only. On any conflict, throw without mutating inputs.
export function planOCRImport(current,raw){
 validateCourses(current);
 const {data,revision}=parseOCRCourse(raw),c=data.courses[0],h=data.chapters[0];
 const existing=current.courses.find(x=>x.id===c.id);
 const summary={course:c.name,revision,exerciseCount:data.exercises.length,courseId:c.id,chapterId:h.id,examples:data.exercises.slice(0,3).map(e=>e.question)};
 if(existing){
  // A retry is a no-op only when all imported records still match. Local attempts,
  // additional chapters/exercises, confidence and source attachments stay untouched.
  const courseSame=same(existing,c,fields.courses);
  const ch=current.chapters.find(x=>x.id===h.id);
  const chapterSame=ch&&same(ch,h,['id','courseId','name','goal']);
  const exercisesSame=data.exercises.every(e=>{const x=current.exercises.find(x=>x.id===e.id);return x&&same(x,e,fields.exercises);});
  if(courseSame&&chapterSame&&exercisesSame)return {status:'ALREADY_IMPORTED',summary,next:current};
  throw Error('ID học liệu đã có, nhưng nội dung hoặc revision khác. Không cập nhật/ghi đè; giữ cả kho và tệp nguồn.');
 }
 if(current.courses.some(x=>fold(x.name.trim())===fold(c.name.trim())))throw Error('Tên môn đã tồn tại. Đổi tên gói tại OCR rồi xuất lại; không tự hợp nhất theo tên.');
 for(const table of tables){const ids=new Set(current[table].map(r=>r.id));if(data[table].some(r=>ids.has(r.id)))throw Error('ID học liệu xung đột. Không ghi dữ liệu.');}
 const next=validateCourses({...current,...Object.fromEntries(tables.map(t=>[t,[...current[t],...data[t]]]))});
 return {status:'READY',summary,next};
}
export function commitOCRImport(current,raw,previewSnapshot,linked){
 if(linked)throw Error('Kho đã ghép máy. Chặn nhập hàng loạt để bảo toàn đồng bộ.');
 if(JSON.stringify(current)!==previewSnapshot)throw Error('Kho đã đổi sau khi xem trước. Chọn lại tệp để kiểm tra.');
 return planOCRImport(current,raw);
}

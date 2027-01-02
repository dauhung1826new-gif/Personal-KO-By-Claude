// Gộp dữ liệu từ máy khác: chỉ thêm và cập nhật tiến độ, không xóa.
import {fold,validateWorkspace} from './workspace.js';
import {validateStudy} from './study.js';
import {validateCourses} from './courses.js';
import {validateResearch} from './research.js';
import {purgeParts} from './purge.js';

const byId=a=>new Map(a.map(x=>[x.id,x]));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function union(local,remote,resolve=l=>l,count){const m=byId(local);for(const r of remote){const l=m.get(r.id);if(!l){m.set(r.id,r);count.added++;}else if(!same(l,r)){const next=resolve(l,r);if(!same(next,l))count.updated++;else count.kept++;m.set(r.id,next);}}return [...m.values()];}

function mergeKnowledge(l,r,count){
 const items=union(l.items,r.items,(a,b)=>{
  if(a.dateAdded!==b.dateAdded)throw Error('Hai máy có hai mục khác nhau trùng mã ('+a.title+'). Chưa gộp gì.');
  return !String(a.rawContent??'').trim()&&String(b.rawContent??'').trim()?{...a,rawContent:b.rawContent,estimatedReadingTimeMinutes:b.estimatedReadingTimeMinutes}:a;},count);
 const ids=new Set(items.map(i=>i.id)),key=x=>JSON.stringify([...[x.sourceId,x.targetId].sort(),x.relationshipType]);
 const links=[...l.links],haveId=new Set(links.map(x=>x.id)),havePair=new Set(links.map(key));
 for(const x of r.links)if(!haveId.has(x.id)&&!havePair.has(key(x))&&ids.has(x.sourceId)&&ids.has(x.targetId)){links.push(x);haveId.add(x.id);havePair.add(key(x));count.added++;}
 return {...l,items,links,itemCount:items.length,linkCount:links.length};
}

function mergeStudy(l,r,count){
 const tasks=union(l.tasks,r.tasks,(a,b)=>({...a,done:a.done||b.done}),count);
 const notes=union(l.notes,r.notes,(a,b)=>{
  const [older,newer]=a.updated<=b.updated?[a,b]:[b,a];
  if(newer.text.includes(older.text))return newer;
  const text=newer.text+'\n\n--- Bản từ máy khác ---\n'+older.text;
  if(text.length>20000)throw Error('Ghi chú hai máy quá dài để ghép. Rút gọn một bên rồi gộp lại.');
  return {...newer,text};},count);
 // Thẻ: giữ tiến độ có hạn ôn xa hơn (lượt ôn gần nhất).
 const cards=union(l.cards,r.cards,(a,b)=>b.due>a.due?b:a,count);
 const sessions=union(l.sessions,r.sessions,a=>a,count).filter(s=>s.id!==l.active?.id);
 return validateStudy({...l,tasks,notes,cards,sessions});
}

// Hai máy tự tạo cùng một tên (môn, chương, bộ sưu tập) thì nhập làm một.
function alias(local,remote,nameKey){const ids=new Set(local.map(x=>x.id)),names=new Map(local.map(x=>[nameKey(x),x.id]));const map=new Map();for(const x of remote)if(!ids.has(x.id)&&names.has(nameKey(x)))map.set(x.id,names.get(nameKey(x)));return v=>map.get(v)??v;}
const refs=(a,b)=>[...a,...b.filter(r=>!a.some(x=>x.id===r.id))];

function mergeCourses(l,r,count){
 const course=alias(l.courses,r.courses,x=>fold(x.name.trim()));
 const courses=union(l.courses,r.courses.map(x=>({...x,id:course(x.id)})),a=>a,count);
 const chapterKey=x=>JSON.stringify([x.courseId,fold(x.name.trim())]);
 const remoteChapters=r.chapters.map(x=>({...x,courseId:course(x.courseId)}));
 const chapter=alias(l.chapters,remoteChapters,chapterKey);
 const chapters=union(l.chapters,remoteChapters.map(x=>({...x,id:chapter(x.id)})),(a,b)=>({...a,confidence:Math.max(a.confidence,b.confidence),sources:refs(a.sources,b.sources)}),count);
 const exercises=union(l.exercises,r.exercises.map(x=>({...x,chapterId:chapter(x.chapterId)})),a=>a,count);
 const attempts=union(l.attempts,r.attempts,a=>a,count).sort((a,b)=>a.at-b.at);
 return validateCourses({...l,courses,chapters,exercises,attempts});
}

function mergeResearch(l,r,count){
 const project=alias(l.projects,r.projects,x=>fold(x.name.trim()));
 const projects=union(l.projects,r.projects.map(x=>({...x,id:project(x.id)})),a=>a,count);
 const incoming=r.papers.map(x=>({...x,projectId:project(x.projectId)}));
 const have=new Set(l.papers.map(x=>x.id)),paperMap=new Map();
 for(const p of incoming){if(have.has(p.id))continue;const twin=l.papers.find(x=>x.projectId===p.projectId&&((p.doi&&x.doi===p.doi)||(p.source&&x.source?.id===p.source.id)));if(twin)paperMap.set(p.id,twin.id);}
 const paper=v=>paperMap.get(v)??v;
 const papers=union(l.papers,incoming.map(x=>({...x,id:paper(x.id)})),a=>a,count);
 const evidence=union(l.evidence,r.evidence.map(x=>({...x,projectId:project(x.projectId),paperId:paper(x.paperId)})),(a,b)=>b.status==='superseded'?{...a,status:'superseded'}:a.status==='unverified'&&b.status==='checked'?{...a,status:'checked'}:a,count);
 const journal=union(l.journal,r.journal.map(x=>({...x,projectId:project(x.projectId),paperId:x.paperId===null?null:paper(x.paperId)})),(a,b)=>b.status==='closed'?{...a,status:'closed'}:a,count);
 return validateResearch({...l,projects,papers,evidence,journal});
}

function mergeWorkspace(l,r,count){
 const col=alias(l.collections,r.collections,x=>fold(x.name.trim()));
 const collections=union(l.collections,r.collections.map(x=>({...x,id:col(x.id)})),(a,b)=>({...a,members:refs(a.members,b.members)}),count);
 const reviews=new Map(l.reviews.map(x=>[x.id,x]));for(const x of r.reviews)if(!reviews.has(x.id)||x.at>reviews.get(x.id).at)reviews.set(x.id,x);
 const actions=union(l.actions||[],r.actions||[],(a,b)=>({...a,tries:[...new Set([...a.tries,...b.tries])].sort((x,y)=>x-y).slice(-400),done:a.done||b.done,removed:a.removed||b.removed}),count);
 const quotes=union(l.quotes||[],r.quotes||[],(a,b)=>({...a,removed:a.removed||b.removed}),count);
 return validateWorkspace({...l,...((l.quotes||r.quotes)&&{quotes}),collections,reviews:[...reviews.values()],...((l.actions||r.actions)&&{actions})});
}

const latest=(a=[],b=[])=>{const m=new Map(a.map(x=>[x.id,x.at]));for(const x of b)if(!(m.get(x.id)>=x.at))m.set(x.id,x.at);return [...m].map(([id,at])=>({id,at}));};
// Bản sửa sau cùng thắng.
function applyEdits(local,remote){
 const mine=new Map((local.workspace.edits||[]).map(x=>[x.id,x.at])),theirs=new Map(remote.knowledge.items.map(i=>[i.id,i]));
 const newer=new Set((remote.workspace.edits||[]).filter(x=>!(mine.get(x.id)>=x.at)).map(x=>x.id));
 let edited=0;
 const items=local.knowledge.items.map(i=>{const r=theirs.get(i.id);if(!r||!newer.has(i.id)||r.dateAdded!==i.dateAdded||same(i,r))return i;edited++;return r;});
 return {edited,local:{...local,knowledge:{...local.knowledge,items}}};
}
export function mergeParts(local,remote){
 const count={added:0,updated:0,kept:0,removed:0};
 const deleted=latest(local.workspace.deleted,remote.workspace.deleted),edits=latest(local.workspace.edits,remote.workspace.edits),swapped=latest(local.workspace.swapped,remote.workspace.swapped),gone=new Set(deleted.map(x=>x.id));
 count.removed=local.knowledge.items.filter(i=>gone.has(i.id)).length;
 const applied=applyEdits(local,remote);count.updated+=applied.edited;
 local=purgeParts(applied.local,gone);remote=purgeParts(remote,gone);
 const marks={...(deleted.length&&{deleted}),...(edits.length&&{edits}),...(swapped.length&&{swapped})};
 return {count,gone,parts:{knowledge:mergeKnowledge(local.knowledge,remote.knowledge,count),study:mergeStudy(local.study,remote.study,count),courses:mergeCourses(local.courses,remote.courses,count),research:mergeResearch(local.research,remote.research,count),workspace:{...mergeWorkspace(local.workspace,remote.workspace,count),...marks}}};
}

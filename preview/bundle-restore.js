import {readBundle,hashText,TYPES} from './backup-bundle.js';
import {inspectBackup} from './backup-check.js';
import {parseAttachments,exportAttachments} from './attachments.js';
import {validateKnowledgeBackupStrict} from './vendor/storage/validation.js';
import {readWorkspace,emptyWorkspace,restoreWorkspaceEmpty,WORKSPACE_KEY} from './workspace.js';
import {readStudy,emptyStudy,restoreStudyEmpty,STUDY_KEY} from './study.js';
import {readCourses,emptyCourses,restoreCoursesEmpty,COURSE_KEY} from './courses.js';
import {readResearch,emptyResearch,restoreResearchEmpty,RESEARCH_KEY} from './research.js';

export const RESTORE_KEY='pko_full_restore_v1';
const handlers={
 workspace:[readWorkspace,emptyWorkspace,restoreWorkspaceEmpty,WORKSPACE_KEY],
 study:[readStudy,emptyStudy,restoreStudyEmpty,STUDY_KEY],
 courses:[readCourses,emptyCourses,restoreCoursesEmpty,COURSE_KEY],
 research:[readResearch,emptyResearch,restoreResearchEmpty,RESEARCH_KEY]
};
const canonical=v=>Array.isArray(v)?v.map(canonical):v!==null&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const by=(a,k)=>[...a].sort((x,y)=>x[k]<y[k]?-1:x[k]>y[k]?1:0);
function normalize(type,data){
 if(type==='knowledge'){const {exportedAt,...rest}=data;return {...rest,items:by(data.items,'id'),links:by(data.links,'id')};}
 if(type==='attachments')return {...data,blobs:by(data.blobs,'hash'),links:by(data.links,'id')};
 return data;
}
const equal=(t,a,b)=>JSON.stringify(canonical(normalize(t,a)))===JSON.stringify(canonical(normalize(t,b)));
export function hasPendingRestore(storage){return storage.getItem(RESTORE_KEY)!==null;}
export function pendingRestore(storage){
 const raw=storage.getItem(RESTORE_KEY);if(raw===null)return null;
 let m;try{m=JSON.parse(raw)}catch{}
 if(!m||m.version!==1||!/^[a-f0-9]{64}$/.test(m.digest)||!Array.isArray(m.completed)||m.completed.length>TYPES.length||m.completed.some((t,i)=>t!==TYPES[i]))throw Error('Nhật ký phục hồi không hợp lệ. Không ghi dữ liệu; giữ bản sao lưu gốc.');
 return m;
}
export function assertNoPendingRestore(storage){if(hasPendingRestore(storage))throw Error('Phục hồi toàn bộ chưa xong. Mở Dữ liệu & sao lưu và chọn lại đúng tệp trước khi ghi mới.');}
export async function prepareBundleRestore(raw){
 const report=await readBundle(raw);
 if(report.missing.length)throw Error('Có tham chiếu không khớp; không phục hồi tự động.');
 if(report.active)throw Error('Bản sao có phiên học đang chạy; không phục hồi tự động.');
 const entries=Object.fromEntries(report.entries.map(e=>[e.type,e.raw]));
 const expected=Object.fromEntries(TYPES.map(t=>[t,JSON.parse(entries[t])]));
 const k=expected.knowledge;
 if(!equal('knowledge',k,{app:'Personal Knowledge OS',version:'1.0',itemCount:k.items.length,linkCount:k.links.length,items:k.items,links:k.links}))throw Error('Metadata tri thức không đúng định dạng xuất hiện hành.');
 const verified=validateKnowledgeBackupStrict(entries.knowledge,{allowOrphanLinks:false});
 if(!verified.valid||!equal('knowledge',k,{...k,...verified.data}))throw Error('Tri thức không thể phục hồi nguyên vẹn.');
 const parsed=await parseAttachments(entries.attachments);
 if(!equal('attachments',expected.attachments,await exportAttachments(parsed)))throw Error('Tệp đính kèm không thể phục hồi nguyên vẹn.');
 for(const [t,[,empty,validate]] of Object.entries(handlers)){
  const next=validate(empty(),entries[t],k.items);
  if(!equal(t,expected[t],next))throw Error('Dữ liệu không thể phục hồi nguyên vẹn: '+t);
 }
 const counts=await Promise.all(TYPES.map(async t=>{const r=await inspectBackup(entries[t]);return {type:t,label:r.label,count:r.count}}));
 return {digest:await hashText(raw),entries,expected,parsed,counts};
}
const emptyKnown={app:'Personal Knowledge OS',version:'1.0',itemCount:0,linkCount:0,items:[],links:[]};
const emptyAttach={format:'PKO-ATTACHMENTS',version:1,blobs:[],links:[]};
const emptyFor=t=>t==='knowledge'?emptyKnown:t==='attachments'?emptyAttach:handlers[t][1]();
async function readGroup(t,repo,attachments,storage){return t==='knowledge'?repo.backupWithinLock():t==='attachments'?exportAttachments(await attachments.snapshot()):handlers[t][0](storage);}
function saveJournal(storage,m){storage.setItem(RESTORE_KEY,JSON.stringify(m));const saved=pendingRestore(storage);if(!saved||saved.digest!==m.digest||saved.completed.length!==m.completed.length)throw Error('Không thể xác nhận nhật ký phục hồi.');}
export async function restoreBundle({raw,repo,attachments,storage,linked=()=>false,expectedDigest,onProgress=()=>{}}){
 if(linked())throw Error('Không phục hồi kho đã ghép thiết bị.');
 const p=await prepareBundleRestore(raw);
 if(expectedDigest!==p.digest)throw Error('Tệp không khớp bản vừa xác nhận.');
 return repo.restoreExclusive(async()=>{
  if(linked())throw Error('Không phục hồi kho đã ghép thiết bị.');
  let m=pendingRestore(storage);
  if(m&&m.digest!==p.digest)throw Error('Đang phục hồi tệp khác. Chọn đúng tệp đã bắt đầu.');
  for(const t of TYPES){
   const current=await readGroup(t,repo,attachments,storage);
   const blank=equal(t,current,emptyFor(t)),same=equal(t,current,p.expected[t]);
   if(!m&&!blank)throw Error('Chỉ phục hồi toàn bộ vào kho trống; không ghi đè ('+t+').');
   if(m&&(m.completed.includes(t)?!same:!blank&&!same))throw Error('Dữ liệu không còn khớp nhật ký; không ghi đè ('+t+').');
  }
  if(!m){m={version:1,digest:p.digest,completed:[]};saveJournal(storage,m);}
  onProgress(m.completed.length);
  for(const t of TYPES){
   const current=await readGroup(t,repo,attachments,storage);
   if(!equal(t,current,p.expected[t])){
    if(!equal(t,current,emptyFor(t)))throw Error('Kho đã thay đổi; không ghi đè ('+t+').');
    if(t==='knowledge')await repo.restoreEmptyWithinLock(p.entries[t]);
    else if(t==='attachments')await attachments.merge(p.parsed);
    else storage.setItem(handlers[t][3],JSON.stringify(p.expected[t]));
   }
   if(!equal(t,await readGroup(t,repo,attachments,storage),p.expected[t]))throw Error('Đối chiếu sau ghi không khớp ('+t+'). Giữ bản sao gốc.');
   if(!m.completed.includes(t)){m={...m,completed:[...m.completed,t]};saveJournal(storage,m);}
   onProgress(m.completed.length);
  }
  for(const t of TYPES)if(!equal(t,await readGroup(t,repo,attachments,storage),p.expected[t]))throw Error('Đối chiếu cuối không khớp: '+t);
  storage.removeItem(RESTORE_KEY);
  if(hasPendingRestore(storage))throw Error('Không thể kết thúc nhật ký phục hồi.');
  return {groups:TYPES.length};
 });
}

// Đọc, tính và ghi kết quả gộp; dùng chung cho gộp bằng tệp và đồng bộ tự động.
import {readBundle} from './backup-bundle.js';
import {exportAttachments,parseAttachments,planMerge,ownerKey,matchingOwner} from './attachments.js';
import {validateKnowledgeBackupStrict} from './vendor/storage/validation.js';
import {readStudy,STUDY_KEY} from './study.js';
import {readCourses,COURSE_KEY} from './courses.js';
import {readResearch,RESEARCH_KEY} from './research.js';
import {readWorkspace,WORKSPACE_KEY} from './workspace.js';
import {mergeParts} from './merge.js';
import {rebase} from './rebase.js';
const KEYS={study:STUDY_KEY,courses:COURSE_KEY,research:RESEARCH_KEY,workspace:WORKSPACE_KEY};
export function mergeCore({repo,getAttachments}){
 async function current(){return {knowledge:await repo.backupWithinLock(),attachments:await exportAttachments(await getAttachments().snapshot()),workspace:readWorkspace(localStorage),study:readStudy(localStorage),courses:readCourses(localStorage),research:readResearch(localStorage)};}
 async function parse(raw){
  const report=await readBundle(raw);
  if(report.missing.length)throw Error('Tệp có tham chiếu thiếu, không gộp.');
  return Object.fromEntries(report.entries.map(e=>[e.type,JSON.parse(e.raw)]));
 }
 // Chưa ghi gì. base là dữ liệu của lần đồng bộ trước (nếu có).
 async function plan(raw,base=null){
  const theirs=await parse(raw);
  const attachments=await parseAttachments(JSON.stringify(theirs.attachments));
  const mine=await current();
  const [left,right]=rebase(base,mine,theirs);
  const merged=mergeParts(left,right);
  const check=validateKnowledgeBackupStrict(JSON.stringify(merged.parts.knowledge),{allowOrphanLinks:false});
  if(!check.valid)throw Error(check.error);
  // Ảnh đã đổi sang bản nhỏ ở một trong hai máy: không nhận lại bản cũ.
  const swapped=new Set((merged.parts.workspace.swapped||[]).map(x=>x.id));
  const full=await getAttachments().snapshot(),kept=full.links.filter(l=>!swapped.has(l.id)),keptHashes=new Set(kept.map(l=>l.hash)),oldHashes=new Set(full.links.filter(l=>swapped.has(l.id)).map(l=>l.hash));
  const state={blobs:full.blobs.filter(b=>keptHashes.has(b.hash)||!oldHashes.has(b.hash)),links:kept},have=new Set(kept.map(l=>l.id));
  // Gắn lại tệp với nội dung mục sau khi gộp.
  const items=new Map(merged.parts.knowledge.items.map(i=>[i.id,i])),rekey=[];
  for(const l of state.links)if(items.has(l.ownerId)&&await matchingOwner(l,mine.knowledge.items)){const key=await ownerKey(items.get(l.ownerId));if(key!==l.ownerKey)rekey.push([l.id,key]);}
  const incoming=[];
  for(const l of attachments.links){if(have.has(l.id)||swapped.has(l.id)||merged.gone.has(l.ownerId))continue;incoming.push(items.has(l.ownerId)&&await matchingOwner(l,theirs.knowledge.items)?{...l,ownerKey:await ownerKey(items.get(l.ownerId))}:l);}
  const used=new Set(incoming.map(l=>l.hash)),linked=new Set(attachments.links.map(l=>l.hash));
  attachments.blobs=attachments.blobs.filter(b=>used.has(b.hash)||!linked.has(b.hash));
  attachments.links=incoming;
  const files=planMerge(state,attachments);
  return {...merged,mine,theirs,attachments,files,rekey,swapped};
 }
 async function apply(p){
  const res=await repo.repo.importData(JSON.stringify(p.parts.knowledge),'overwrite');if(!res.success)throw Error(res.error||'Không ghi được kho tri thức.');
  await getAttachments().removeOwners(p.gone);
  await getAttachments().removeLinks(p.swapped);
  await getAttachments().rekey(p.rekey);
  await getAttachments().merge(p.attachments);
  for(const [type,key] of Object.entries(KEYS))localStorage.setItem(key,JSON.stringify(p.parts[type]));
 }
 return {current,parse,plan,apply};
}

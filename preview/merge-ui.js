import {buildBundle,readBundle,BUNDLE_LIMIT} from './backup-bundle.js';
import {exportAttachments,parseAttachments,planMerge,ownerKey,matchingOwner} from './attachments.js';
import {validateKnowledgeBackupStrict} from './vendor/storage/validation.js';
import {readStudy,STUDY_KEY} from './study.js';
import {readCourses,COURSE_KEY} from './courses.js';
import {readResearch,RESEARCH_KEY} from './research.js';
import {readWorkspace,WORKSPACE_KEY} from './workspace.js';
import {mergeParts} from './merge.js';

export const LAST_BACKUP_KEY='pko_last_backup_v1';
const KEYS={study:STUDY_KEY,courses:COURSE_KEY,research:RESEARCH_KEY,workspace:WORKSPACE_KEY};

export function setupMerge({repo,getAttachments,refresh,isReady,download,linked}){
 const $=id=>document.getElementById(id),status=$('mergeStatus'),apply=$('mergeApply'),file=$('mergeFile'),send=$('mergeSend');
 let pending=null,busy=false;
 const say=t=>{status.textContent=t;};
 async function current(){return {knowledge:await repo.backupWithinLock(),attachments:await exportAttachments(await getAttachments().snapshot()),workspace:readWorkspace(localStorage),study:readStudy(localStorage),courses:readCourses(localStorage),research:readResearch(localStorage)};}
 function guard(){if(!isReady()||busy)throw Error('Kho đang bận, thử lại sau.');if(linked())throw Error('Kho đang ghép thiết bị, không gộp bằng tệp.');}
 async function save(prefix){const parts=await repo.exclusive(current);if(parts.study.active)throw Error('Hãy kết thúc phiên học trước.');const raw=await buildBundle(parts);const stamp=new Date().toISOString().slice(0,16).replace(/[:T]/g,'-');download(new Blob([raw],{type:'application/json'}),`${prefix}-${stamp}.json`);localStorage.setItem(LAST_BACKUP_KEY,String(Date.now()));}
 // Đọc tệp, kiểm tra và tính kết quả gộp; chưa ghi gì.
 async function plan(raw){
  const report=await readBundle(raw);
  if(report.missing.length)throw Error('Tệp có tham chiếu thiếu, không gộp.');
  const theirs=Object.fromEntries(report.entries.map(e=>[e.type,JSON.parse(e.raw)]));
  const attachments=await parseAttachments(report.entries.find(e=>e.type==='attachments').raw);
  const mine=await current();
  const merged=mergeParts(mine,theirs);
  const check=validateKnowledgeBackupStrict(JSON.stringify(merged.parts.knowledge),{allowOrphanLinks:false});
  if(!check.valid)throw Error(check.error);
  const state=await getAttachments().snapshot(),have=new Set(state.links.map(l=>l.id));
  // Gắn lại tệp với nội dung mục sau khi gộp.
  const items=new Map(merged.parts.knowledge.items.map(i=>[i.id,i])),rekey=[];
  for(const l of state.links)if(items.has(l.ownerId)&&await matchingOwner(l,mine.knowledge.items)){const key=await ownerKey(items.get(l.ownerId));if(key!==l.ownerKey)rekey.push([l.id,key]);}
  const incoming=[];
  for(const l of attachments.links){if(have.has(l.id)||merged.gone.has(l.ownerId))continue;incoming.push(items.has(l.ownerId)&&await matchingOwner(l,theirs.knowledge.items)?{...l,ownerKey:await ownerKey(items.get(l.ownerId))}:l);}
  const used=new Set(incoming.map(l=>l.hash)),linked=new Set(attachments.links.map(l=>l.hash));
  attachments.blobs=attachments.blobs.filter(b=>used.has(b.hash)||!linked.has(b.hash));
  attachments.links=incoming;
  const files=planMerge(state,attachments);
  return {...merged,mine,attachments,files,rekey};
 }
 send.addEventListener('click',async()=>{try{guard();busy=true;await save('So-Thong-Thai');say('Đã tạo tệp. Chuyển tệp này sang máy kia (Zalo, Drive, email, AirDrop) rồi chọn "Nhận từ máy kia".');}catch(e){say(e.message);}finally{busy=false;}});
 file.addEventListener('change',async()=>{const f=file.files[0];if(!f)return;pending=null;apply.hidden=true;
  try{guard();busy=true;say('Đang kiểm tra tệp…');if(f.size>BUNDLE_LIMIT)throw Error('Tệp quá lớn.');const raw=await f.text();const p=await repo.exclusive(()=>plan(raw));
   const {added,updated,kept,removed}=p.count,n=added+p.files.blobs.length+p.files.links.length;
   if(!n&&!updated&&!removed){say('Máy này đã có đủ dữ liệu trong tệp.'+(kept?` ${kept} mục khác nhau được giữ theo máy này.`:''));return;}
   pending=raw;apply.hidden=false;say(`Sẽ thêm ${added} mục và ${p.files.blobs.length} tệp, cập nhật ${updated} mục. ${kept?kept+' mục khác nhau giữ theo máy này. ':''}${removed?'Sẽ XÓA '+removed+' mục đã bị xóa ở máy kia.':'Không xóa gì.'} Máy này sẽ tải xuống một bản sao lưu trước khi gộp.`);
  }catch(e){say('Không gộp được: '+e.message);}finally{busy=false;file.value='';}});
 apply.addEventListener('click',async()=>{if(!pending)return;try{guard();busy=true;apply.disabled=true;await save('Truoc-khi-gop');
   await repo.exclusive(async()=>{const p=await plan(pending);
    const res=await repo.repo.importData(JSON.stringify(p.parts.knowledge),'overwrite');if(!res.success)throw Error(res.error||'Không ghi được kho tri thức.');
    await getAttachments().removeOwners(p.gone);
    await getAttachments().rekey(p.rekey);
    await getAttachments().merge(p.attachments);
    for(const [type,key] of Object.entries(KEYS))localStorage.setItem(key,JSON.stringify(p.parts[type]));
   });
   pending=null;apply.hidden=true;say('Đã gộp xong. Tải lại trang…');setTimeout(()=>location.reload(),900);
  }catch(e){say('Chưa gộp xong: '+e.message+' Có thể chọn lại tệp để chạy tiếp; bản sao lưu trước khi gộp nằm trong thư mục tải về.');}finally{busy=false;apply.disabled=false;}});
}

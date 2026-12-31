import {ownerKey,matchingOwner} from './attachments.js';
import {purgeParts,stamp} from './purge.js';
import {readStudy,STUDY_KEY} from './study.js';
import {readCourses,COURSE_KEY} from './courses.js';
import {readResearch,RESEARCH_KEY} from './research.js';
import {readWorkspace,WORKSPACE_KEY} from './workspace.js';
import {MAX_TEXT} from './capture.js';

export function setupItemActions({repo,getAttachments,getSelected,getSnapshot,refresh,reopen,isReady,linked,note}){
 const $=id=>document.getElementById(id),form=$('editForm'),reader=$('reader');
 let editing=null,busy=false;
 const say=(t,error=false,where='readerStatus')=>note(t,error,where);
 const current=()=>{const i=getSnapshot().items.find(x=>x.id===getSelected());if(!i)throw Error('Mục không còn tồn tại.');return i;};
 const guard=()=>{if(!isReady()||busy)throw Error('Kho đang bận, thử lại sau.');if(linked())throw Error('Kho đang ghép thiết bị.');};
 const close=()=>{form.hidden=true;editing=null;};
 $('editItem').addEventListener('click',()=>{try{guard();const i=current();editing=i.id;$('editTitle').value=i.title;$('editContent').value=i.rawContent||'';form.hidden=false;$('editTitle').focus();}catch(e){say(e.message,true);}});
 $('editCancel').addEventListener('click',close);
 reader.addEventListener('close',close);
 new MutationObserver(()=>{if(editing&&editing!==getSelected())close();}).observe($('readerTitle'),{childList:true});
 form.addEventListener('submit',async e=>{e.preventDefault();try{guard();busy=true;const id=editing,title=$('editTitle').value.trim(),raw=$('editContent').value;
  if(!title||title.length>240)throw Error('Tiêu đề từ 1–240 ký tự.');if(raw.length>MAX_TEXT)throw Error('Nội dung quá dài.');
  await repo.exclusive(async()=>{
   const old=current(),files=getAttachments(),bound=[];
   for(const l of (await files.snapshot()).links)if(l.ownerId===id&&await matchingOwner(l,[old]))bound.push(l.id);
   localStorage.setItem(WORKSPACE_KEY,JSON.stringify(stamp(readWorkspace(localStorage),'edits',id,Date.now())));
   const res=await repo.repo.updateItem(id,c=>({...c,title,rawContent:raw,estimatedReadingTimeMinutes:raw.trim()?Math.max(1,Math.ceil(raw.trim().split(/\s+/).length/200)):0}));
   if(!res.success)throw Error(res.error);
   const key=await ownerKey(res.data);await files.rekey(bound.map(l=>[l,key]));
  });
  close();await refresh();reopen(id);say('Đã lưu chỉnh sửa.');
 }catch(err){say(err.message,true);}finally{busy=false;}});
 $('deleteItem').addEventListener('click',async()=>{try{guard();const i=current();
  if(!confirm(`Xóa hẳn “${i.title}”?\nGhi chú, thẻ ôn, liên kết và tệp đính kèm của mục này cũng bị xóa. Không hoàn tác được.`))return;busy=true;
  await repo.exclusive(async()=>{
   const gone=new Set([i.id]);
   const next=purgeParts({study:readStudy(localStorage),courses:readCourses(localStorage),research:readResearch(localStorage),workspace:readWorkspace(localStorage)},gone);
   next.workspace=stamp(next.workspace,'deleted',i.id,Date.now());
   for(const [k,v] of [[WORKSPACE_KEY,next.workspace],[STUDY_KEY,next.study],[COURSE_KEY,next.courses],[RESEARCH_KEY,next.research]])localStorage.setItem(k,JSON.stringify(v));
   await getAttachments().removeOwners(gone);
   const res=await repo.repo.deleteItem(i.id);if(!res.success)throw Error(res.error);
  });
  reader.close();await refresh();say('Đã xóa.',false,'status');
 }catch(err){say(err.message,true,reader.open?'readerStatus':'status');}finally{busy=false;}});
}

import {cardTime} from './study-protocol.js';
import {uuid} from './study-lock.js';
import {readStudy,STUDY_KEY,localDay,studyStats,addTask,toggleTask,saveNote,addCard,dueCards,rateCard,startSession,finishSession,cancelSession,elapsed,findNotes,restoreStudyEmpty,validateStudy} from './study.js';
import {sameRef} from './workspace.js';
import {inspectBackup,inspectSet} from './backup-check.js';
const $=id=>document.getElementById(id);const el=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};const btn=(text,fn)=>{const b=el('button',text);b.type='button';b.addEventListener('click',fn);return b;};
export function setupStudy({link,getSnapshot,openReader,lock,notify,download,isReady}){let state=null,selected=null,revealed='',readerNoteBaseline='',readerBase=null,readerIdentity='',timerId=null;
 const status=(text,error=false)=>{$('studyStatus').textContent=text;$('studyStatus').classList.toggle('error',error);};
 const readerStatus=(text,error=false)=>notify(text,error,'readerStatus');
 function read(){try{state=readStudy(localStorage);return state;}catch(e){state=null;status(e.message,true);return null;}}
 async function change(fn,report=status,origin,rating){if(!isReady()){report('Kho chưa sẵn sàng hoặc đang bận.',true);return false;}try{await lock(()=>{const prev=readStudy(localStorage),next=fn(prev);link.write(prev,next,origin,rating);});render();window.dispatchEvent(new Event('pko-daily-change'));return true;}catch(e){report(e.message,true);return false;}}
 function tick(){if(!state)return;const a=state.active,sec=a?Math.max(0,a.minutes*60-elapsed(a,Date.now())):Number($('studyMinutes').value)*60;$('studyClock').textContent=`${String(Math.floor(sec/60)).padStart(2,'0')}:${String(sec%60).padStart(2,'0')}`;$('studySessionStatus').textContent=a?`${a.topic} · ${sec===0?'Hết thời gian — xác nhận hoàn thành.':'Đang tính thời gian theo đồng hồ.'}`:'Chọn chủ đề và bắt đầu.';$('studyStart').disabled=Boolean(a);$('studyFinish').disabled=!a;$('studyCancel').disabled=!a;}
 function reviewFeedback(text,error=false){
  $('reviewFeedback').textContent=text;
  $('reviewFeedback').classList.toggle('error',error);
 }
 $('slReview').onclick=()=>$('studyReview').parentElement.scrollIntoView({block:'center',behavior:'smooth'});
 function renderReview(){
  if(!state)return;
  const items=getSnapshot().items,blocked=link.blockedCards(),now=Date.now();
  const card=dueCards(state,items,now).find(c=>!blocked.has(c.id));
  const target=$('studyReview'),list=$('cardList');
  const refs=new Map(items.map(i=>[i.id,i]));
  target.replaceChildren();list.replaceChildren();
  let missing=0;
  for(const c of [...state.cards].sort((a,b)=>a.due-b.due||a.id.localeCompare(b.id))){
   const source=refs.get(c.source.id),linked=source&&sameRef(c.source,source);
   if(!linked)missing++;
   const row=el('div');
   row.append(el('strong',c.question),el('small',blocked.has(c.id)?'Chờ chọn lịch ôn':cardTime(c)),
    el('small',linked?source.title:'Chưa có tài liệu khớp trên máy này'));
   list.append(row);
  }
  $('cardPlan').hidden=!state.cards.length;
  $('cardPlanTitle').textContent='Lịch ôn · '+state.cards.length+' thẻ';
  if(blocked.size)target.append(el('p','Có thẻ đang xung đột. Chọn lịch ở đầu trang trước khi chấm lại.'));
  if(missing)target.append(el('p',missing+' thẻ chưa có nguồn trên máy này. Với thẻ mẫu, bấm “Mở tài liệu mẫu” ở đầu trang rồi đóng tài liệu.'));
  if(missing&&link.linked())target.append(btn('Mở tài liệu mẫu trên máy này',()=>$('slSample').click()));
  if(!card){
   revealed='';
   if(!blocked.size&&!missing)target.append(el('p',state.cards.length?'Chưa có thẻ đến hạn.':link.linked()?'Bấm “Tạo thẻ từ mẫu” ở đầu trang để thêm câu hỏi.':'Mở một tài liệu để tạo thẻ tự kiểm tra.','hint'));
   return;
  }
  const item=refs.get(card.source.id),key=JSON.stringify([card.id,card.due,card.level]);
  target.append(el('small',item.title+' · Mức '+card.level+'/5'),el('h3',card.question));
  if(revealed!==key){
   target.append(btn('Hiện đáp án',()=>{revealed=key;reviewFeedback('');renderReview();}));return;
  }
  target.append(el('p',card.answer,'study-answer'),btn('Mở tài liệu',()=>openReader(item.id)));
  const actions=el('div','','study-actions');
  for(const [name,rating] of [['Chưa nhớ · 10 phút','again'],['Khó · 1 ngày','hard'],['Nhớ · tăng khoảng cách','good']]){
   actions.append(btn(name,async()=>{
    const now=Date.now();
    for(const b of actions.children)b.disabled=true;
    const ok=await change(s=>rateCard(s,card.id,rating,now,card.due,card.level),reviewFeedback,undefined,{rating,now});
    if(ok){revealed='';renderReview();status('Đã lên lịch ôn tiếp.');reviewFeedback('Đã chấm · '+name+'. Xem hạn tiếp theo trong Lịch ôn.');}
    else render();
   }));
  }
  target.append(actions);
 }
 function renderNotes(){if(!state)return;const items=getSnapshot().items;const matches=findNotes(state,items,$('studyNoteSearch').value).slice(0,20);$('studyNoteList').replaceChildren(...(matches.length?matches.map(n=>{const i=items.find(i=>sameRef(n,i));const row=el('div','','study-note-row');row.append(el('strong',i.title),el('p',n.text.slice(0,240)),btn('Mở ghi chú',()=>openReader(i.id)));return row;}):[el('p','Chưa có ghi chú phù hợp.','hint')]));}
 function render(){if(!read())return;const now=Date.now(),items=getSnapshot().items,stats=studyStats(state,items,now);$('studyDate').textContent=new Date(now).toLocaleDateString('vi-VN',{weekday:'long',day:'numeric',month:'numeric'});$('studyTaskStat').textContent=`${stats.done}/${stats.tasks}`;$('studyDueStat').textContent=String(stats.due);$('studyMinuteStat').textContent=String(Math.floor(stats.seconds/60));const tasks=state.tasks.filter(t=>t.day===localDay(now)||(!t.done&&t.day<localDay(now)));$('studyTasks').replaceChildren(...(tasks.length?tasks.map(t=>{const row=el('label','','study-task');const c=el('input');c.type='checkbox';c.checked=t.done;c.addEventListener('change',()=>change(s=>{const cur=s.tasks.find(x=>x.id===t.id);if(cur?.done!==t.done||cur.text!==t.text)throw Error('Việc đã thay đổi. Hãy xem lại.');return toggleTask(s,t.id);}).then(ok=>{if(!ok)c.checked=t.done;}));row.append(c,el('span',t.text+(t.day!==localDay(now)?' · từ '+t.day:'')));const group=el('div','','sl-task');const edit=btn('Sửa',async()=>{
 const text=prompt('Sửa việc cần làm',t.text)?.trim();
 if(!text||text===t.text)return;
 await change(s=>{
  const cur=s.tasks.find(x=>x.id===t.id);
  if(cur?.text!==t.text||cur.done!==t.done)throw Error('Việc đã thay đổi. Hãy xem lại.');
  return validateStudy({...s,tasks:s.tasks.map(x=>x.id===t.id?{...x,text}:x)});
 });
});group.append(row,edit);return group;}):[el('p','Thêm một việc nhỏ, cụ thể cho hôm nay.','hint')]));const latest=state.sessions.slice(-5).reverse();$('studyHistory').replaceChildren(...latest.map(s=>el('p',`${s.topic} · ${Math.floor(s.elapsed/60)} phút ${s.elapsed%60} giây · ${new Date(s.end).toLocaleDateString('vi-VN')}`,'hint')));const orphan=state.notes.filter(n=>!items.some(i=>sameRef(n,i))).length+state.cards.filter(c=>!items.some(i=>sameRef(c.source,i))).length;$('studyOrphans').textContent=orphan?`${orphan} ghi chú/thẻ không khớp tài liệu; vẫn giữ nguyên trong backup.`:'';tick();renderReview();renderNotes();}
 function reader(item){const old=read()?.notes.find(n=>sameRef(n,item));const identity=JSON.stringify([item.id,item.dateAdded]);if(readerIdentity===identity&&$('studyReaderNote').value!==readerNoteBaseline){readerStatus('Ghi chú đang sửa chưa lưu; giữ nguyên bản nháp.');}else{$('studyReaderNote').value=old?.text??'';readerNoteBaseline=$('studyReaderNote').value;readerBase=old??null;}if(readerIdentity!==identity){$('studyQuestion').value='';$('studyAnswer').value='';}readerIdentity=identity;selected=item;$('studyReaderCount').textContent=`${state?.cards.filter(c=>sameRef(c.source,item)).length??0} thẻ từ tài liệu này`;}
 $('studyAddTask').addEventListener('click',async()=>{const input=$('studyTaskInput');if(await change(s=>addTask(s,uuid(),input.value,localDay()))){input.value='';status('Đã thêm việc.');}});
 $('studyStart').addEventListener('click',()=>change(s=>startSession(s,uuid(),$('studyTopic').value,Number($('studyMinutes').value),Date.now())));$('studyFinish').addEventListener('click',()=>{const id=state?.active?.id;if(id)void change(s=>finishSession(s,id,Date.now()));});$('studyCancel').addEventListener('click',()=>{const id=state?.active?.id;if(id&&confirm('Bỏ phiên này? Thời gian chưa được ghi vào lịch sử.'))void change(s=>cancelSession(s,id));});$('studyMinutes').addEventListener('change',tick);
 $('studySaveNote').addEventListener('click',async()=>{const item=selected,text=$('studyReaderNote').value,baseline=readerNoteBaseline,origin=readerBase;if(!item)return;if(await change(s=>{const old=s.notes.find(n=>sameRef(n,item));if(!link.linked()&&(old?.text??'')!==baseline)throw Error('Ghi chú đã đổi ở tab khác; mở lại tài liệu trước khi lưu.');return saveNote(s,item,text,Date.now());},readerStatus,origin)){if(selected===item){readerBase=state.notes.find(n=>sameRef(n,item))??null;readerNoteBaseline=text.trim();$('studyReaderNote').value=readerNoteBaseline;}readerStatus(link.linked()?'Đã lưu ghi chú trên máy. Xem trạng thái gửi ở Học hôm nay.':'Đã lưu ghi chú riêng.');}});
 $('studyAddCard').addEventListener('click',async()=>{const item=selected,q=$('studyQuestion').value,a=$('studyAnswer').value;
 if(!item||$('studyAddCard').disabled)return;
 if(!q.trim()||!a.trim()){readerStatus('Nhập đủ câu hỏi và câu trả lời.',true);return;}
 $('studyAddCard').disabled=true;
 try{if(await change(s=>addCard(s,uuid(),item,q,a,Date.now()),readerStatus)){if(selected===item){$('studyQuestion').value='';$('studyAnswer').value='';reader(item);}readerStatus('Đã tạo thẻ tự kiểm tra. Đóng tài liệu để ôn.');}}finally{$('studyAddCard').disabled=false;}});$('studyNoteSearch').addEventListener('input',renderNotes);
 $('studyExport').addEventListener('click',()=>{try{const s=readStudy(localStorage);if(s.active)throw Error('Kết thúc phiên học trước khi xuất.');download(new Blob([JSON.stringify(s,null,2)],{type:'application/json'}),'PKO-STUDY-v1.json');notify('Đã xuất dữ liệu học riêng.');}catch(e){notify(e.message,true);}});
 $('studyRestore').addEventListener('change',async()=>{const input=$('studyRestore'),f=input.files[0];try{if(!f)return;if(link.linked())throw Error('Phục hồi ở hồ sơ trình duyệt trống, chưa ghép máy.');if(f.size>32*1048576)throw Error('Backup học quá lớn.');const raw=await f.text();if(await change(s=>restoreStudyEmpty(s,raw,getSnapshot().items),(t,e)=>notify(t,e)))notify('Đã phục hồi dữ liệu học.');}catch(e){notify(e.message,true);}finally{input.value='';}});
 $('backupInspect').addEventListener('change',async()=>{const input=$('backupInspect'),out=$('backupInspectResults'),files=[...input.files];out.replaceChildren();try{if(!files.length)return;if(files.length>6||files.reduce((n,f)=>n+f.size,0)>180*1048576)throw Error('Chọn tối đa 6 tệp, tổng không quá 180 MiB.');const valid=[];for(const f of files){try{const r=await inspectBackup(await f.text());valid.push(r);out.append(el('p',`${f.name} → ${r.label} · ${r.count} mục · hợp lệ cấu trúc`));}catch(e){out.append(el('p',`${f.name}: ${e.message}`,'notice error'));}}if(valid.length){const result=await inspectSet(valid,getSnapshot().items);out.append(el('p',result.missing.length?`${result.missing.length} tham chiếu không khớp với JSON đã chọn hoặc kho đang mở.`:'Các tham chiếu trong những tệp hợp lệ đã chọn đều khớp.'));for(const m of result.missing.slice(0,15))out.append(el('small',m));out.append(el('p','Thứ tự nhập: JSON v1.0 (kho trống) → tệp gốc → Workspace → dữ liệu học → môn học → nghiên cứu. Đây là xem trước, chưa ghi dữ liệu.','hint'));}}catch(e){out.append(el('p',e.message,'notice error'));}finally{input.value='';}});
 window.addEventListener('storage',e=>{if(e.key===STUDY_KEY)render();});timerId=setInterval(()=>{if(state){tick();if($('homeView').hidden===false&&!$('reader').open){const count=dueCards(state,getSnapshot().items,Date.now()).length;if(String(count)!==$('studyDueStat').textContent)render();}}},1000);window.addEventListener('pagehide',()=>clearInterval(timerId),{once:true});function onRemote(){render();if(selected&&$('reader').open)reader(selected);}
 return {render,reader,onRemote,hasReaderDraft:()=>Boolean(readerIdentity&&($("studyReaderNote").value!==readerNoteBaseline||$("studyQuestion").value.trim()||$("studyAnswer").value.trim()))};}

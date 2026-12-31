import {readCourses,COURSE_KEY,validateCourses} from './courses.js';
import {courseTables,coursePart,latestFor} from './course-link-protocol.js';
import {readStudy,STUDY_KEY,validateStudy} from './study.js';
import {buildItem,DOMAINS} from './capture.js';
import {check,same,key,record,tables,studyTables,put,verifyReview,sameCard,cardTime} from './study-protocol.js';
import {uuid} from './study-lock.js';
const meta='pko.sync2.courses.link.1',auth='pko.sync2.courses.tab.1';
const $=id=>document.getElementById(id);
const name=r=>r==='laptop'?'Laptop':'Điện thoại';
const elem=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
const ownKey=op=>key(op.table,op.table==='attempts'?op.after.exerciseId:op.after.id);
const combined=()=>({...readStudy(localStorage),...Object.fromEntries(Object.entries(readCourses(localStorage)).filter(([k])=>courseTables.includes(k)))});
const studyPart=s=>Object.fromEntries(['format','version','tasks','notes','cards','sessions','active'].map(k=>[k,s[k]]));
function storeProjection(s){
 const study=JSON.stringify(validateStudy(studyPart(s))),courses=JSON.stringify(validateCourses(coursePart(s)));
 if(localStorage.getItem(STUDY_KEY)!==study)localStorage.setItem(STUDY_KEY,study);
 if(localStorage.getItem(COURSE_KEY)!==courses)localStorage.setItem(COURSE_KEY,courses);
}
const labels={courses:'Môn học',chapters:'Chương',exercises:'Bài luyện',attempts:'Lượt làm'};
function describe(table,row){
 if(table==='courses')return row.name+' · Mục tiêu: '+(row.goal||'—')+' · Thi: '+(row.exam||'—');
 if(table==='chapters')return row.name+' · Mục tiêu: '+(row.goal||'—')+' · Tự tin: '+row.confidence+'/3 · Nguồn: '+(row.sources.map(r=>r.id+' ('+r.dateAdded+')').join(', ')||'—');
 if(table==='exercises')return row.question+' · Đáp án: '+row.answer;
 if(table==='attempts')return ({correct:'Đúng',partial:'Chưa đủ',wrong:'Sai'}[row.rating])+' · Bài làm: '+row.response+' · Cách sửa: '+(row.correction||'—')+' · '+new Date(row.at).toLocaleString('vi-VN')+' · ID: '+row.id;
 return row.text;
}
function save(m){
 const raw=JSON.stringify(m);
 if(localStorage.getItem(meta)!==raw)localStorage.setItem(meta,raw);
}
function load(){
 const raw=localStorage.getItem(meta);
 if(raw===null)return null;
 const m=JSON.parse(raw);
 m.choices??=[];
 check(Array.isArray(m.choices)&&m.choices.every(c=>c.sid===m.sid&&c.kind==='resolve'&&
  Number.isSafeInteger(c.revision)&&['first','second'].includes(c.choice)),'Không đọc được lựa chọn chờ gửi.');
 check(m&&/^[a-f0-9]{32}$/.test(m.sid)&&['laptop','phone'].includes(m.role)&&
  Number.isSafeInteger(m.rev)&&typeof m.paused==='boolean'&&Array.isArray(m.pending)&&
  m.pending.every(o=>o.sid===m.sid&&o.kind==='edit'&&record(o.table,o.after))&&Array.isArray(m.versions),
  'Hàng chờ không đọc được. Giữ nguyên dữ liệu trên máy.');
 return m;
}
export function setupLink({repo,openReader,refresh,getSnapshot,isReady,redraw}){
 let token='',busy=false,online=false,started=false,timer,peers=[],versionText='',lastError='';
 const warn=msg=>{$('slError').textContent=msg;$('slError').hidden=!msg;for(const id of ['courseSyncError','practiceSyncError']){$(id).textContent=msg;$(id).hidden=!msg;}};
 const info=msg=>{$('slInfo').textContent=msg;};
 function paint(){
  const m=load(),n=m?m.pending.length+m.choices.length:0;
  const count=m?.versions.filter(v=>!v.choice).length||0;
  $('slJoin').hidden=Boolean(token);$('slTools').hidden=!m;
  $('slRole').disabled=!!m;
  if(m)$('slRole').value=m.role;
  $('slPause').textContent=m?.paused?'Kết nối lại':'Tạm ngắt';
  $('slPause').disabled=!token||busy;
  $('slNow').disabled=!token||m?.paused||busy;
  $('slState').textContent=[count?'Xung đột · '+count:'',n?'Chờ gửi · '+n:'',!token?'Chưa ghép máy':m?.paused?'Đã tạm ngắt':!online?'Đang kết nối lại':n||count?'':'Đã đồng bộ'].filter(Boolean).join('  ·  ');
  for(const id of ['courseSyncState','practiceSyncState']){
   $(id).textContent=$('slState').textContent+(count?' · Mở Học hôm nay để chọn bản; tiến độ xung đột chỉ tạm thời.':'');
  }
  $('slState').toggleAttribute('data-warn',!!(count||n||m?.paused||!online));
  if(!m)return;
  $('studyRestore').disabled=true;$('courseRestore').disabled=true;
  info(name(m.role)+' · '+(!token?'Ghép lại bằng mã trong cửa sổ lệnh.':m.paused?'Thay đổi sẽ được lưu trên máy cho đến khi kết nối lại.':!online?'Giữ trang mở. Sẽ tự gửi lại khi kết nối được.':peers.length===2?'Đã ghép hai máy. Đồng bộ việc, ghi chú, thẻ, môn học và lượt làm. Tài liệu gốc ở riêng trên mỗi máy.':'Chờ máy còn lại ghép mã. Sẵn sàng lưu thay đổi.'));
  const stamp=JSON.stringify([m.versions,m.choices,!!token,online,m.paused]);
  if(stamp===versionText)return;versionText=stamp;
  const panel=$('slConflicts');panel.replaceChildren();
  for(const c of [...m.versions].reverse().sort((a,b)=>Number(!!a.choice)-Number(!!b.choice))){
   const title=courseTables.includes(c.table)?labels[c.table]+' · '+(c.table==='attempts'?(readCourses(localStorage).exercises.find(e=>e.id===c.first.exerciseId)?.question||c.first.exerciseId):c.first.name||c.first.question):c.table==='cards'?'Lịch ôn · '+c.first.question:c.table==='tasks'?'Việc cần làm':getSnapshot().items.find(i=>i.id===c.first.id)?.title||'Ghi chú';
   const section=elem(c.choice?'details':'section','');
   section.append(elem(c.choice?'summary':'strong',c.choice?title+' · Đã giữ bản '+name(c.choice==='first'?c.from:c.by)+' · Xem lại cả hai bản':'Xung đột · '+title));
   const options=elem('div','','sl-options');
   for(const field of ['first','second']){
    const row=c[field],author=name(field==='first'?c.from:c.by),cell=elem('div','','sl-version');
    const grade={again:'Chưa nhớ',hard:'Khó',good:'Nhớ'}[c.ratings?.[field]]??'Chưa chấm';
    cell.append(elem('b',author+(c.choice===field?' · Đã chọn':'')),
     elem('p',c.table==='cards'?grade+' · '+cardTime(row):describe(c.table,row)));
    if(c.table==='tasks')cell.append(elem('p',row.day+' · '+(row.done?'Hoàn thành':'Chưa xong')));
    if(!c.choice){
     const btn=elem('button','Giữ bản '+author);
     const queued=m.choices.find(op=>op.revision===c.revision);
     btn.disabled=!token||m.paused||!online||!!queued;
     if(queued?.choice===field)btn.textContent='Đã chọn · Chờ gửi';
     btn.onclick=()=>{if(confirm('Dùng bản '+author+' để xác định kết quả trên cả hai máy? Hai bản gốc vẫn được giữ để xem lại.'))void choose({sid:m.sid,id:uuid(),kind:'resolve',revision:c.revision,choice:field});};
     cell.append(btn);
    }
    options.append(cell);
   }
   section.append(options);panel.append(section);
  }
 }
 // The durable operation is the write-ahead copy. If interrupted between the
 // two local writes, recover the new row before any network request.
 function recover(m){
  let s=combined(),old=s;
  for(const op of m.pending){
   const row=s[op.table].find(x=>x.id===op.after.id)??null;
   if(same(row,op.after))continue;
   check(same(row,op.localBefore),'Dữ liệu chờ và bản trên máy khác nhau. Đã dừng gửi.');
   s=put(s,op.table,op.after);
  }
  if(s!==old)storeProjection(s);
  return s;
 }
 function write(prev,next,origin,rating,group=studyTables){
  const isCourse=group===courseTables,storeKey=isCourse?COURSE_KEY:STUDY_KEY;
  const m=load();
  if(!m){localStorage.setItem(storeKey,JSON.stringify(next));return;}
  const changes=[];
  for(const table of group){
   const prior=new Map(prev[table].map(x=>[x.id,x]));
   for(const after of next[table]){
    const before=prior.get(after.id)??null;
    prior.delete(after.id);
    if(!same(before,after))changes.push({table,before,after});
   }
   check(!prior.size,'Chưa hỗ trợ đồng bộ thao tác xóa.');
  }
  check(changes.length<=1,'Phục hồi bộ dữ liệu trong hồ sơ trống chưa ghép máy.');
  if(changes.length){
   const change=changes[0],k=ownKey(change);
   check(!m.versions.some(c=>!c.choice&&c.key===k),'Hai máy đã sửa cùng mục. Hãy chọn bản ở Học hôm nay trước.');
   const prior=m.pending.find(o=>ownKey(o)===k);
   check(!prior||change.table!=='attempts','Đợi xác nhận lượt làm trước khi luyện lại cùng bài.');
   check(!prior||!prior.sent,change.table==='cards'?'Đợi máy chủ xác nhận thẻ rồi chấm lại.':'Mục đang chờ xác nhận. Giữ bản nháp và lưu sau khi kết nối lại.');
   const priorIndex=prior?m.pending.indexOf(prior):-1;
   const op={...change,localBefore:change.before,before:prior?prior.before:origin!==undefined?origin:change.before,kind:'edit',id:uuid(),sid:m.sid};
   record(op.table,op.after);
   if(op.table==='attempts'){
    op.before=null;
    op.baseAttempt=rating!==undefined?rating:latestFor(prev,op.after.exerciseId)?.id??null;
   }
   if(op.table==='cards'){
    // Preserve each offline scheduling step while coalescing a pending write.
    op.review=prior?.review??{created:change.before?null:change.after.due,steps:[]};
    if(rating)op.review.steps.push(rating);
    verifyReview(op.before,op.after,op.review);
   }
   if(priorIndex>=0)m.pending.splice(priorIndex,1,op);else m.pending.push(op);save(m);
  }
  try{localStorage.setItem(storeKey,JSON.stringify(next));}
  catch(e){if(changes.length)warn('Thiếu chỗ lưu. Hàng chờ được giữ trên máy.');throw e;}
  paint();schedule(50);
 }
 function accept(m,state,op,receipt){
  check(state.sid===m.sid&&Number.isSafeInteger(state.rev)&&state.rev>=m.rev,'Máy chủ thuộc phiên khác hoặc đã lùi phiên. Đã dừng ghi.');
  let s=recover(m);
  if(op){
   check(receipt?.id===op.id&&Number.isSafeInteger(receipt.revision)&&receipt.revision<=state.rev&&receipt.revision>0&&
    (op.kind==='resolve'?receipt.outcome==='resolved':['saved','same','conflict'].includes(receipt.outcome)),'Xác nhận chưa khớp.');
   if(op.kind==='edit')m.pending=m.pending.filter(x=>x.id!==op.id);
  }
  const keep=new Set(m.pending.map(ownKey));
  const next={...s};
  for(const table of studyTables){
   const rows=new Map(s[table].map(x=>[x.id,x]));
   for(const row of state[table]){
    if(keep.has(key(table,row.id)))continue;
    const val=record(table,row),old=rows.get(val.id);
    check(table!=='notes'||!old||old.dateAdded===val.dateAdded,'ID ghi chú trỏ tới tài liệu khác. Đã dừng ghi.');
    if(table==='cards'&&old)check(sameCard(old,val),'Nguồn hoặc nội dung thẻ khác nhau. Đã dừng ghi.');
    rows.set(val.id,val);
   }
   next[table]=[...rows.values()];
  }
  // Courses are a server-ordered projection, not a map union. In particular
  // ordering of attempts defines the error list independently of clock skew.
  let cs=validateCourses(coursePart(Object.fromEntries(courseTables.map(t=>[t,state[t].map(r=>record(t,r))]))));
  for(const pending of m.pending.filter(o=>courseTables.includes(o.table)))cs=put(cs,pending.table,pending.after);
  for(const t of courseTables){
   check(s[t].every(row=>cs[t].some(x=>x.id===row.id)),'Kho môn học có mục ngoài phiên. Giữ dữ liệu và dừng đồng bộ.');
   next[t]=cs[t];
  }
  validateStudy(studyPart(next));
  const changed=!same(s,next),conflictsChanged=!same(m.versions,state.versions);
  
  // If the other device already resolved it, accept the server's first choice.
  m.choices=m.choices.filter(op=>state.versions.some(c=>c.revision===op.revision&&!c.choice));
  m.rev=state.rev;m.versions=state.versions;peers=state.joined;
  // Acknowledgements are durable on the server. On interruption, the next
  // pull repairs the local projection without re-submitting an old version.
  save(m);if(changed)storeProjection(next);
  if(changed||conflictsChanged)redraw();
 }
 async function post(route,data){
  const ctl=new AbortController(),id=setTimeout(()=>ctl.abort(),5000);
  try{
   const headers={'Content-Type':'application/json'};
   if(token)headers.Authorization='Bearer '+token;
   const r=await fetch('/study/'+route,{method:'POST',body:JSON.stringify(data),credentials:'omit',redirect:'error',cache:'no-store',headers,signal:ctl.signal});
   const response=await r.json();
   if(!r.ok)throw Object.assign(Error(response.error),{status:r.status,state:response.state});
   return response;
  }finally{clearTimeout(id);}
 }
 function schedule(ms=1900){clearTimeout(timer);if(token)timer=setTimeout(()=>sync(),ms);}
 // A click can arrive during a poll. Persist it under the same lock as the
 // incoming state so that neither a delayed response nor a reload loses it.
 async function choose(op){
  try{
   await repo.exclusive(()=>{
    const m=load();
    check(m&&m.sid===op.sid&&m.versions.some(c=>c.revision===op.revision&&!c.choice),'Đã có lựa chọn. Kiểm tra lại lịch sử.');
    if(!m.choices.some(c=>c.revision===op.revision)){m.choices.push(op);save(m);}
   });
   paint();schedule(0);
  }catch(e){warn(e.message);}
 }
 async function sync(){
  if(!started||!token||busy||!isReady()){
   if(!busy)schedule();return;
  }
  busy=true;clearTimeout(timer);
  try{
   const job=await repo.exclusive(()=>{
    const m=load();if(!m||m.paused)return null;
    recover(m);
    const decision=m.choices[0];
    const edit=m.pending.find(op=>op.sent||!m.versions.some(c=>!c.choice&&c.key===ownKey(op)));
    if(!decision&&edit){edit.sent=true;save(m);}
    if(!edit||decision)return {op:decision};
    const {sent,localBefore,...op}=edit;return {op};
   });
   if(!job)return;
   const {op}=job;
   const r=op?await post('write',op):await post('state',{});
   await repo.exclusive(()=>accept(load(),r.state,op,r.receipt));
   online=true;lastError='';warn('');
  }catch(e){
   online=false;
   if(e.status===401){token='';sessionStorage.removeItem(auth);}
   if(e.status===409&&e.state){
    online=true;
    try{await repo.exclusive(()=>accept(load(),e.state));}catch(problem){e=problem;}
   }
   lastError=e.name==='TypeError'||e.name==='AbortError'?'Chưa nhận xác nhận từ laptop. Sẽ tự kiểm tra lại.':e.message;
   warn(lastError);
  }finally{
   busy=false;paint();
   const m=load();
   if(m&&!m.paused)schedule(online&&(m.choices.length||m.pending.some(op=>!m.versions.some(c=>!c.choice&&c.key===ownKey(op))))&&!lastError?80:2000);
  }
 }
 $('slJoin').onsubmit=async e=>{
  e.preventDefault();if(!started||busy)return;
  busy=true;
  try{
   const role=$('slRole').value;
   const initial=combined();
   check(load()||!(tables.some(t=>initial[t].length)),'Hãy ghép trong hồ sơ trình duyệt trống. Không tự gửi dữ liệu đã có.');
   const r=await post('join',{role,code:$('slPin').value});
   await repo.exclusive(()=>{
    let m=load();
    if(!m){
     const s=combined();
     check(!tables.some(t=>s[t].length),'Kho đã thay đổi, dừng ghép.');
     m={sid:r.state.sid,role,pending:[],choices:[],versions:[],rev:0,paused:false};
    }
    check(m.role===role&&m.sid===r.state.sid,'Sai phiên hoặc vai. Hãy mở đúng thư mục máy chủ cũ.');
    accept(m,r.state);
    sessionStorage.setItem(auth,JSON.stringify({token:r.token,sid:m.sid,role}));token=r.token;
   });
   online=true;$('slPin').value='';warn('');paint();schedule(100);
  }catch(e){warn(e.message);}finally{busy=false;}
 };
 $('slPause').onclick=async()=>{
  try{await repo.exclusive(()=>{const m=load();m.paused=!m.paused;save(m);});
   paint();schedule(0);
  }catch(e){warn(e.message);}
 };
 $('slNow').onclick=()=>sync();
 $('slSample').onclick=()=>openSample(false);
 $('slMakeCard').onclick=()=>openSample(true);
 async function openSample(scrollToCard){
  try{
   const item=buildItem({kind:'note',title:'Động học · Tài liệu mẫu',content:'Khi ôn tập, hãy ghi lại ý nghĩa của hằng số tốc độ và đơn vị của nó.',domain:DOMAINS[1],tags:''},
    {id:'3f0e960e-489d-4ca2-819d-425b43653a55',now:new Date('2026-12-16T05:00:00Z')});
   await repo.exclusive(async()=>{
    const data=await repo.snapshot(),old=data.items.find(i=>i.id===item.id);
    if(old){check(old.dateAdded===item.dateAdded&&old.rawContent===item.rawContent,'ID tài liệu mẫu đã tồn tại.');return;}
    const r=await repo.repo.saveNewItemWithLinks(item,[]);check(r.success,r.error||'Không thể tạo nguồn mẫu.');
   });
   await refresh();versionText='';paint();await openReader(item.id);
   if(scrollToCard)$('studyQuestion').scrollIntoView({block:'center'});
  }catch(e){warn(e.message);}
 };
 function start(){
  try{
   const m=load(),cached=JSON.parse(sessionStorage.getItem(auth)||'null');
   if(!m&&location.hostname!=='127.0.0.1')$('slRole').value='phone';
   if(m&&m.sid===cached?.sid&&m.role===cached.role)token=cached.token;
   started=true;paint();
   if(m)repo.exclusive(()=>recover(load())).then(()=>{redraw();schedule(0);}).catch(e=>warn(e.message));
  }catch(e){warn(e.message);}
 }
 window.addEventListener('online',()=>schedule(0));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule(50);});
 window.addEventListener('storage',e=>{if(e.key===meta)paint();});
 return {write,writeCourses:(prev,next,origin,baseAttempt)=>write(prev,next,origin,baseAttempt,courseTables),start,linked:()=>!!load(),
  blockedCards:()=>new Set((load()?.versions||[]).filter(c=>c.table==='cards'&&!c.choice).map(c=>c.first.id))};
}

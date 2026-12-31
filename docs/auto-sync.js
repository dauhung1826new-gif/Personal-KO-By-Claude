import {buildBundle} from './backup-bundle.js';
import {mergeCore} from './merge-core.js';
import {fingerprint} from './rebase.js';
import {github,deriveKey,seal,open,saltOf,Conflict} from './cloud.js';
import {readStudy,STUDY_KEY} from './study.js';
import {readCourses,COURSE_KEY} from './courses.js';
import {readResearch,RESEARCH_KEY} from './research.js';
import {readWorkspace,WORKSPACE_KEY} from './workspace.js';

const MARK='stt_sync_mark';
function store(mode,fn){return new Promise((ok,no)=>{const r=indexedDB.open('stt-sync-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onerror=()=>no(r.error);r.onsuccess=()=>{const db=r.result,t=db.transaction('kv',mode),req=fn(t.objectStore('kv'));t.oncomplete=()=>{db.close();ok(req?.result);};t.onabort=()=>{db.close();no(t.error);};};});}
const load=()=>store('readonly',s=>s.get('state'));
const save=state=>store('readwrite',s=>s.put(state,'state'));
const clear=()=>store('readwrite',s=>s.delete('state'));
// Phiên đang chạy là của riêng từng máy.
const shared=parts=>({...parts,study:{...parts.study,active:null}});

export function setupAutoSync({repo,getAttachments,refresh,isReady,canApply,download,linked}){
 const $=id=>document.getElementById(id),panel=$('autoPanel'),status=$('autoStatus'),badge=$('syncBadge');
 if(!panel)return;
 if(location.port==='18821'){panel.hidden=true;return;}
 const core=mergeCore({repo,getAttachments});
 let running=null,lastRemoteCheck=0,quick='',failedAt=0;
 const say=(text,warn=false)=>{status.textContent=text;badge.textContent=warn?'Đồng bộ lỗi':'';badge.hidden=!warn;};
 const show=on=>{$('autoSetup').hidden=on;$('autoOn').hidden=!on;};
 // Kiểm tra nhẹ xem máy này có gì thay đổi, không đọc nội dung tệp.
 async function localMark(){const files=await getAttachments().snapshot();const snap=await repo.exclusive(()=>repo.snapshot());return JSON.stringify([snap,files.links,[STUDY_KEY,COURSE_KEY,RESEARCH_KEY,WORKSPACE_KEY].map(k=>localStorage.getItem(k))]);}
 async function cycle(state){
  const hub=github(state);
  for(let attempt=0;attempt<4;attempt++){
   const sha=await hub.sha();let remoteRaw=null;
   if(sha){const bytes=await hub.read(sha);if(saltOf(bytes).join()!==state.salt.join())throw Error('Mật khẩu đồng bộ đã đổi ở máy khác. Tắt rồi bật lại.');remoteRaw=await open(bytes,state.key);}
   // Nếu dữ liệu trình duyệt bị xóa một phần thì không coi phần thiếu là "đã xóa".
   const base=state.base&&localStorage.getItem(MARK)===state.mark?state.base:null;
   const result=await repo.exclusive(async()=>{
    if(!remoteRaw)return {parts:await core.current(),theirs:null,changed:false};
    const p=await core.plan(remoteRaw,base),before=fingerprint(p.mine);
    if(!canApply())throw Error('wait');
    const probe={...p.parts,attachments:p.mine.attachments};
    const changed=fingerprint(probe)!==before||p.files.blobs.length>0||p.files.links.length>0||p.rekey.length>0;
    if(changed)await core.apply(p);
    return {parts:await core.current(),theirs:p.theirs,changed};
   });
   const out=shared(result.parts);
   let newSha=sha;
   if(!result.theirs||fingerprint(out)!==fingerprint(result.theirs)){
    try{newSha=await hub.write(await seal(await buildBundle(out),state.key,state.salt),sha);}
    catch(e){if(e instanceof Conflict)continue;throw e;}
   }
   const {attachments,...slim}=out;
   state.base=slim;state.sha=newSha;state.mark=crypto.randomUUID();localStorage.setItem(MARK,state.mark);await save(state);
   return result.changed;
  }
  throw Error('Hai máy đang ghi cùng lúc, sẽ thử lại sau.');
 }
 async function sync(force=false){
  if(running)return running;
  running=(async()=>{
   let state;
   try{
    state=await load();show(!!state);
    if(!state||!isReady()||!canApply()||linked())return;
    if(!force&&Date.now()-failedAt<60000)return;
    if(!navigator.onLine){say('Đang offline. Sẽ đồng bộ khi có mạng.');return;}
    const now=Date.now(),mark=await localMark();
    if(!force&&mark===quick&&now-lastRemoteCheck<45000)return;
    if(!force&&mark===quick){lastRemoteCheck=now;if(await github(state).sha()===state.sha)return;}
    say('Đang đồng bộ…');
    const work=()=>cycle(state);
    const changed=await(navigator.locks?navigator.locks.request('stt-sync',work):work());
    lastRemoteCheck=Date.now();
    if(changed)await refresh();
    quick=await localMark();
    say('Đã đồng bộ lúc '+new Date().toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})+'.');
   }catch(e){if(e.message!=='wait')failedAt=Date.now();if(e.message!=='wait')say(e instanceof TypeError?'Chưa kết nối được GitHub, sẽ thử lại.':e.message,!(e instanceof TypeError));}
  })().finally(()=>{running=null;});
  return running;
 }
 $('autoForm').addEventListener('submit',async e=>{e.preventDefault();const button=$('autoEnable');button.disabled=true;
  try{
   if(!isReady())throw Error('Kho chưa sẵn sàng.');if(linked())throw Error('Kho đang ghép thiết bị.');
   const config={repo:$('autoRepo').value.trim().replace(/^https:\/\/github\.com\//,'').replace(/(\.git)?\/*$/,''),token:$('autoToken').value.trim()},pass=$('autoPass').value;
   if(!config.token)throw Error('Dán mã truy cập GitHub.');if(pass.length<10)throw Error('Mật khẩu đồng bộ cần ít nhất 10 ký tự.');
   say('Đang kiểm tra…');const hub=github(config);await hub.check();
   const sha=await hub.sha();let salt,key;
   if(sha){const bytes=await hub.read(sha);salt=saltOf(bytes);key=await deriveKey(pass,salt);await open(bytes,key);}
   else{if(pass!==$('autoPass2').value)throw Error('Đây là máy đầu tiên: nhập lại mật khẩu cho khớp.');salt=crypto.getRandomValues(new Uint8Array(16));key=await deriveKey(pass,salt);}
   const mine=await repo.exclusive(()=>core.current());
   if(mine.knowledge.items.length){const stamp=new Date().toISOString().slice(0,16).replace(/[:T]/g,'-');download(new Blob([await buildBundle(shared(mine))],{type:'application/json'}),`Truoc-khi-dong-bo-${stamp}.json`);}
   await save({...config,salt,key,base:null,sha:null,mark:''});
   $('autoToken').value=$('autoPass').value=$('autoPass2').value='';quick='';show(true);
   await running;await sync(true);
  }catch(err){say(err instanceof TypeError?'Chưa kết nối được GitHub. Kiểm tra mạng.':err.message,true);}finally{button.disabled=false;}
 });
 $('autoNow').addEventListener('click',()=>void sync(true));
 $('autoOff').addEventListener('click',async()=>{if(!confirm('Tắt đồng bộ trên máy này? Dữ liệu trên máy và trên GitHub được giữ nguyên.'))return;await running;await clear();localStorage.removeItem(MARK);show(false);say('Đã tắt đồng bộ trên máy này.');});
 addEventListener('online',()=>void sync(true));
 addEventListener('focus',()=>{lastRemoteCheck=0;void sync();});
 document.addEventListener('visibilitychange',()=>{lastRemoteCheck=0;void sync();});
 setInterval(()=>{if(document.visibilityState==='visible')void sync();},15000);
 const start=()=>{if(isReady())void sync(true);else setTimeout(start,500);};
 void load().then(state=>{show(!!state);start();});
}

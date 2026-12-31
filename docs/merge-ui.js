import {buildBundle,BUNDLE_LIMIT} from './backup-bundle.js';
import {mergeCore} from './merge-core.js';

export const LAST_BACKUP_KEY='pko_last_backup_v1';
export function setupMerge({repo,getAttachments,refresh,isReady,download,linked}){
 const $=id=>document.getElementById(id),status=$('mergeStatus'),apply=$('mergeApply'),file=$('mergeFile'),send=$('mergeSend');
 let pending=null,busy=false;
 const say=t=>{status.textContent=t;};
 const core=mergeCore({repo,getAttachments}),{current,plan}=core;
 function guard(){if(!isReady()||busy)throw Error('Kho đang bận, thử lại sau.');if(linked())throw Error('Kho đang ghép thiết bị, không gộp bằng tệp.');}
 async function save(prefix){const parts=await repo.exclusive(current);if(parts.study.active)throw Error('Hãy kết thúc phiên học trước.');const raw=await buildBundle(parts);const stamp=new Date().toISOString().slice(0,16).replace(/[:T]/g,'-');download(new Blob([raw],{type:'application/json'}),`${prefix}-${stamp}.json`);localStorage.setItem(LAST_BACKUP_KEY,String(Date.now()));}
 send.addEventListener('click',async()=>{try{guard();busy=true;await save('So-Thong-Thai');say('Đã tạo tệp. Chuyển tệp này sang máy kia (Zalo, Drive, email, AirDrop) rồi chọn "Nhận từ máy kia".');}catch(e){say(e.message);}finally{busy=false;}});
 file.addEventListener('change',async()=>{const f=file.files[0];if(!f)return;pending=null;apply.hidden=true;
  try{guard();busy=true;say('Đang kiểm tra tệp…');if(f.size>BUNDLE_LIMIT)throw Error('Tệp quá lớn.');const raw=await f.text();const p=await repo.exclusive(()=>plan(raw));
   const {added,updated,kept,removed}=p.count,n=added+p.files.blobs.length+p.files.links.length;
   if(!n&&!updated&&!removed){say('Máy này đã có đủ dữ liệu trong tệp.'+(kept?` ${kept} mục khác nhau được giữ theo máy này.`:''));return;}
   pending=raw;apply.hidden=false;say(`Sẽ thêm ${added} mục và ${p.files.blobs.length} tệp, cập nhật ${updated} mục. ${kept?kept+' mục khác nhau giữ theo máy này. ':''}${removed?'Sẽ XÓA '+removed+' mục đã bị xóa ở máy kia.':'Không xóa gì.'} Máy này sẽ tải xuống một bản sao lưu trước khi gộp.`);
  }catch(e){say('Không gộp được: '+e.message);}finally{busy=false;file.value='';}});
 apply.addEventListener('click',async()=>{if(!pending)return;try{guard();busy=true;apply.disabled=true;await save('Truoc-khi-gop');
   await repo.exclusive(async()=>core.apply(await plan(pending)));
   pending=null;apply.hidden=true;say('Đã gộp xong. Tải lại trang…');setTimeout(()=>location.reload(),900);
  }catch(e){say('Chưa gộp xong: '+e.message+' Có thể chọn lại tệp để chạy tiếp; bản sao lưu trước khi gộp nằm trong thư mục tải về.');}finally{busy=false;apply.disabled=false;}});
}

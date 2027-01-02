// Dung lượng ảnh, tệp đính kèm và việc thu nhỏ các ảnh đã lưu từ trước.
import {MAX_BYTES} from './attachments.js';
import {inspectAttachment} from './capture.js';
import {storedCopy,SHRINK} from './photo.js';

export const usage=(state,max=MAX_BYTES)=>{const bytes=state.blobs.reduce((n,b)=>n+b.size,0);return {bytes,max,share:bytes/max,full:bytes/max>=.8};};
export const heavy=state=>state.blobs.filter(b=>String(b.type).startsWith('image/')&&b.size>SHRINK.over);
export const megabytes=n=>(n/1048576).toLocaleString('vi-VN',{maximumFractionDigits:1})+' MB';
// Chỉ đổi khi nhẹ đi đáng kể, để không nén đi nén lại làm ảnh mờ dần.
export const worthIt=(before,after)=>after<before*.7;

// Chuẩn bị bản nhỏ cho từng ảnh nặng. Chưa ghi gì.
export async function planShrink(state,shrink=storedCopy){
  const plan=[];
  for(const b of heavy(state)){
    const links=state.links.filter(l=>l.hash===b.hash);
    if(!links.length)continue;
    const file=new File([b.blob],links[0].name,{type:b.type}),copy=await shrink({file,info:{name:links[0].name,type:b.type,size:b.size}});
    if(!worthIt(b.size,copy.file.size))continue;
    const info=copy.info.hash?copy.info:await inspectAttachment(copy.file);
    const next=links.map(l=>({old:l.id,link:{...l,id:JSON.stringify([l.ownerId,info.hash]),hash:info.hash,name:l.name.replace(/\.[^.]{1,8}$/,'')+'.jpg'}}));
    if(next.some(n=>n.link.id.length>240||n.old.length>240))continue;
    plan.push({hash:b.hash,saved:b.size-copy.file.size,blob:{hash:info.hash,type:info.type,size:info.size,blob:new Blob([copy.file],{type:info.type})},links:next});
  }
  return plan;
}

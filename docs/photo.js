// Ảnh lưu vào sổ được thu nhỏ cho nhẹ; việc đọc chữ vẫn dùng ảnh gốc. Khoanh vùng cần đọc.
import {inspectAttachment} from './capture.js';
export const SHRINK=Object.freeze({over:600*1024,side:2200,quality:.8});

export function shrunkSize(width,height,side=SHRINK.side){const k=Math.min(1,side/Math.max(width,height));return [Math.max(1,Math.round(width*k)),Math.max(1,Math.round(height*k))];}
export const jpegName=name=>name.replace(/\.[^.\\/]{1,8}$/,'').slice(0,236)+'.jpg';

// Trả về bản để lưu: {file, info}. Ảnh đã nhẹ, PDF, hoặc thu không được thì giữ nguyên.
export async function storedCopy(entry){
  const {file,info}=entry;
  if(!info.type.startsWith('image/')||file.size<=SHRINK.over)return entry;
  try{
    const bitmap=await createImageBitmap(file),canvas=document.createElement('canvas');
    try{
      [canvas.width,canvas.height]=shrunkSize(bitmap.width,bitmap.height);
      const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    }finally{bitmap.close();}
    const blob=await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',SHRINK.quality));
    canvas.width=canvas.height=1;
    if(!blob||blob.size>=file.size)return entry;
    const small=new File([blob],jpegName(info.name),{type:'image/jpeg'});
    return {file:small,info:await inspectAttachment(small)};
  }catch{return entry;}
}

// Vùng chọn tính theo tỷ lệ 0..1 của ảnh; kéo theo hướng nào cũng được. Quá nhỏ thì coi như chưa chọn.
export function regionFrom(a,b){
  const clamp=v=>Math.max(0,Math.min(1,v));
  const x=clamp(Math.min(a.x,b.x)),y=clamp(Math.min(a.y,b.y)),w=clamp(Math.max(a.x,b.x))-x,h=clamp(Math.max(a.y,b.y))-y;
  return w<.04||h<.015?null:{x,y,w,h};
}

export function setupCrop(){
  const $=id=>document.getElementById(id),dialog=$('cropDialog'),canvas=$('cropCanvas'),ctx=canvas.getContext('2d');
  let image=null,region=null,start=null,done=null;
  const draw=()=>{
    if(!image)return;
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    $('cropApply').disabled=!region;
    if(!region)return;
    const x=region.x*canvas.width,y=region.y*canvas.height,w=region.w*canvas.width,h=region.h*canvas.height;
    ctx.fillStyle='rgba(0,0,0,.5)';
    ctx.beginPath();ctx.rect(0,0,canvas.width,canvas.height);ctx.rect(x,y,w,h);ctx.fill('evenodd');
    ctx.strokeStyle='#d4af37';ctx.lineWidth=Math.max(3,canvas.width/250);ctx.strokeRect(x,y,w,h);
  };
  const point=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};};
  canvas.addEventListener('pointerdown',e=>{e.preventDefault();canvas.setPointerCapture(e.pointerId);start=point(e);region=null;draw();});
  canvas.addEventListener('pointermove',e=>{if(start){region=regionFrom(start,point(e));draw();}});
  for(const type of ['pointerup','pointercancel'])canvas.addEventListener(type,()=>{start=null;});
  $('cropApply').addEventListener('click',()=>{const picked=region;dialog.close();if(picked)done?.(picked);});
  $('cropAll').addEventListener('click',()=>{dialog.close();done?.(null);});
  $('cropClose').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{image?.close();image=null;start=null;canvas.width=canvas.height=1;});
  return async function open(file,current,onPick){
    const bitmap=await createImageBitmap(file);
    image?.close();image=bitmap;region=current||null;done=onPick;
    [canvas.width,canvas.height]=shrunkSize(bitmap.width,bitmap.height,1400);
    dialog.showModal();draw();
  };
}

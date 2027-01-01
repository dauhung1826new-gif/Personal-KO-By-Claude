// Bản web: tự lưu giao diện để mở khi mất mạng.
export function setupPwa(){
 const $=id=>document.getElementById(id),status=$('pwaStatus'),update=$('pwaUpdate'),ocr=$('pwaOcr'),install=$('pwaInstall');
 const say=t=>{status.textContent=t;};
 navigator.storage?.persist?.().catch(()=>{});
 let prompt=null;
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e;install.hidden=false;});
 install.addEventListener('click',async()=>{if(!prompt)return;await prompt.prompt();prompt=null;install.hidden=true;});
 if(!('serviceWorker'in navigator)){say('Trình duyệt này chưa hỗ trợ dùng offline.');ocr.disabled=true;return;}
 const net=()=>say(navigator.onLine?'Đã sẵn sàng dùng cả khi mất mạng.':'Đang offline. Vẫn học và ghi bình thường.');
 let reloading=false;
 navigator.serviceWorker.register('sw.js').then(reg=>{
  const offer=()=>{if(reg.waiting&&navigator.serviceWorker.controller){update.hidden=false;say('Có bản mới.');
   if(!$('updateBanner')){const b=document.createElement('button');b.id='updateBanner';b.type='button';b.className='primary';b.textContent='Có bản mới · bấm để cập nhật';b.addEventListener('click',()=>update.click());document.querySelector('main').prepend(b);}}};
  offer();
  reg.addEventListener('updatefound',()=>reg.installing?.addEventListener('statechange',offer));
  update.addEventListener('click',()=>{reloading=true;reg.waiting?.postMessage('skip');});
  navigator.serviceWorker.ready.then(()=>{if(!reg.waiting)net();});
 }).catch(e=>say('Chưa bật được offline: '+e.message));
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(reloading)location.reload();});
 addEventListener('online',net);addEventListener('offline',net);
 ocr.addEventListener('click',async()=>{ocr.disabled=true;try{
  await navigator.serviceWorker.ready;
  const list=await(await fetch('ocr-files.json')).json();let n=0;
  for(const f of list){const r=await fetch(f);if(!r.ok)throw Error(f);await r.arrayBuffer();ocr.textContent=`Đang tải ${++n}/${list.length}…`;}
  ocr.textContent='Đã tải bộ đọc ảnh/PDF';
 }catch(e){ocr.disabled=false;ocr.textContent='Tải lại bộ đọc ảnh/PDF';say('Chưa tải đủ, kiểm tra mạng rồi thử lại.');}});
}

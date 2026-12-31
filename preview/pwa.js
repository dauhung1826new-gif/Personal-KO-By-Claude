const ORIGIN='http://127.0.0.1:18821';
const RELEASE_RE=/^[a-f0-9]{64}$/;
export function validInfo(x){return !!(x&&x.format==='PKO-OFFLINE-1'&&RELEASE_RE.test(x.release)&&x.worker===`/pko-offline-sw.${x.release}.js`&&x.cache===`pko-offline-v1-${x.release}`&&typeof x.engineReady==='boolean'&&Number.isInteger(x.count)&&x.count>0&&x.count<=2100&&Number.isInteger(x.bytes)&&x.bytes>0&&x.bytes<=370*1048576);}
export function ownedWorker(worker,origin=ORIGIN){try{const u=new URL(worker.scriptURL);return u.origin===origin&&/^\/pko-offline-sw\.[a-f0-9]{64}\.js$/.test(u.pathname)&&!u.search&&!u.hash;}catch{return false;}}
export function ownedCache(name){return /^pko-offline-v1-[a-f0-9]{64}$/.test(name);}
export function cacheComplete(info){return validInfo(info)&&info.present===info.count;}
export function setupPwa(){
 const $=id=>document.getElementById(id),status=$('pwaStatus'),storage=$('pwaStorage'),enable=$('pwaEnable'),disable=$('pwaDisable'),install=$('pwaInstall'),persist=$('pwaPersist');
 const supported=location.origin===ORIGIN&&isSecureContext&&'serviceWorker'in navigator&&'caches'in globalThis;
 let info=null,registration=null,busy=false,installPrompt=null,epoch=0;
 const message=text=>{status.textContent=text;};
 const err=e=>e?.message||String(e);
 function controls(){enable.disabled=busy||!supported||!info||!!registration||!!navigator.serviceWorker?.controller;disable.disabled=busy||!supported||!registration||!!registration.installing||!info||![registration.active,registration.waiting,registration.installing].filter(Boolean).every(w=>ownedWorker(w));install.disabled=!installPrompt;persist.disabled=busy||!navigator.storage?.persist;}
 async function live(){try{const response=await fetch('/pko-offline-info.json',{cache:'no-store',signal:AbortSignal.timeout(3000),redirect:'error'});if(!response.ok)return null;const data=await response.json();return validInfo(data)?data:null;}catch{return null;}}
 async function workerStatus(worker){if(!ownedWorker(worker))return null;return new Promise(resolve=>{const channel=new MessageChannel();const timer=setTimeout(()=>{channel.port1.close();resolve(null)},5000);channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();resolve(validInfo(e.data)?e.data:null)};try{worker.postMessage({type:'PKO_STATUS'},[channel.port2]);}catch{clearTimeout(timer);channel.port1.close();resolve(null);}});}
 async function quota(){try{const e=await navigator.storage.estimate(),p=await navigator.storage.persisted?.();storage.textContent=`Dung lượng origin: ${((e.usage||0)/1048576).toFixed(1)} MiB / ${((e.quota||0)/1048576).toFixed(1)} MiB (ước lượng). Lưu trữ bền vững: ${p?'được trình duyệt cấp':'chưa xác nhận'}. Vẫn cần backup.`;}catch{storage.textContent='Không đọc được dung lượng lưu trữ. Vẫn cần backup.';}}
 async function refresh(){if(busy)return;const seq=++epoch;if(!supported){message('Trình duyệt/origin chưa hỗ trợ offline. Vẫn dùng PKO với server local.');controls();return;}
  const liveInfo=await live();let reg;try{reg=await navigator.serviceWorker.getRegistration('/');}catch(e){if(seq===epoch)message(err(e));return;}
  if(seq!==epoch||busy)return;info=liveInfo;registration=reg||null;
  if(!reg){if(navigator.serviceWorker.controller){message('Offline đã được hủy đăng ký nhưng tab này vẫn do worker cũ điều khiển. Đóng mọi tab PKO rồi mở lại.');controls();return;}message(info?`Server local sẵn sàng. Chưa bật offline. Gói giao diện${info.engineReady?' + OCR/PDF':''}: ${(info.bytes/1048576).toFixed(1)} MiB.`:'Không liên lạc được server local. Chưa bật offline.');controls();void quota();return;}
  const controller=navigator.serviceWorker.controller;
  if([reg.active,reg.waiting,reg.installing,controller].filter(Boolean).some(w=>!ownedWorker(w))){message('Phát hiện service worker khác. Không tự sửa hoặc xóa.');controls();enable.disabled=disable.disabled=true;return;}
  if(reg.installing){message('Đang kiểm tra và lưu tài nguyên. Giữ server hoạt động; không đóng tab hoặc nâng cấp.');controls();return;}
  const result=await workerStatus(controller||reg.active);if(seq!==epoch||busy)return;
  if(reg.waiting||!controller){message('Đã đăng ký offline. Đóng mọi tab/cửa sổ PKO 18821 rồi mở lại khi server còn chạy để kích hoạt. Chưa xác nhận sẵn sàng offline.');}
  else if(!cacheComplete(result)){message('Cache offline chưa đầy đủ hoặc không kiểm tra được. Giữ server chạy, sao lưu rồi tắt/bật lại offline.');}
  else if(info&&info.release!==result.release){message('Đang chạy bản offline đã lưu khác với server. Sao lưu, tắt offline và đóng mọi tab trước khi nâng cấp.');}
  else message(`Offline đã kiểm tra đủ ${result.count} tài nguyên · ${result.engineReady?'có tài nguyên OCR/PDF':'chỉ giao diện, không OCR/PDF mới'} · ${info?'server local đang chạy':'server local không phản hồi'}. Không đồng bộ thiết bị.`);
  controls();void quota();
 }
 enable.addEventListener('click',async()=>{if(busy||!supported)return;busy=true;++epoch;controls();try{const current=await live();if(!current)throw Error('Mở server trước khi bật offline.');if(navigator.serviceWorker.controller||await navigator.serviceWorker.getRegistration('/'))throw Error('Đã có service worker; kiểm tra trạng thái trước.');if(!confirm(`Lưu ${ (current.bytes/1048576).toFixed(1)} MiB tài nguyên ${current.engineReady?'gồm OCR/PDF':'giao diện'} vào trình duyệt? Không tải tài liệu cá nhân lên mạng. Hãy giữ server chạy.`))return;
  const reg=await navigator.serviceWorker.register(current.worker,{scope:'/',updateViaCache:'none'});registration=reg;const worker=reg.installing||reg.waiting||reg.active;if(worker)worker.addEventListener('statechange',()=>{if(!busy)void refresh()});message('Đã yêu cầu bật offline. Chờ kiểm tra tài nguyên và đóng/mở lại mọi tab PKO.');
 }catch(e){message('Không bật được offline: '+err(e));}finally{busy=false;controls();void refresh();}});
 disable.addEventListener('click',async()=>{if(busy||!supported)return;busy=true;++epoch;controls();try{if(!await live())throw Error('Phải mở server phiên bản đang dùng trước khi tắt offline.');const reg=await navigator.serviceWorker.getRegistration('/');const workers=[reg?.active,reg?.waiting,reg?.installing,navigator.serviceWorker.controller].filter(Boolean);if(!reg||!workers.length||!workers.every(w=>ownedWorker(w)))throw Error('Không xác minh được service worker của PKO.');if(reg.installing)throw Error('Đang chuẩn bị offline. Chờ hoàn tất trước khi tắt.');if(!confirm('Đã sao lưu, kết thúc thao tác học và đóng các tab PKO khác? Tắt service worker; không xóa IndexedDB hoặc localStorage. Sau đó đóng cả tab này và mở lại.'))return;
  if(!await reg.unregister())throw Error('Không hủy đăng ký được. Kiểm tra lại trạng thái.');registration=null;message('Đã yêu cầu tắt offline. Đóng mọi tab/cửa sổ PKO rồi mở lại. Chưa xóa cache cũ.');
 }catch(e){message('Không tắt được offline: '+err(e));}finally{busy=false;controls();}});
 $('pwaClean').addEventListener('click',async()=>{if(busy||!supported)return;busy=true;++epoch;controls();try{if(!await live())throw Error('Mở server trước.');if(navigator.serviceWorker.controller||await navigator.serviceWorker.getRegistration('/'))throw Error('Tắt offline, đóng mọi cửa sổ PKO rồi mở lại trước khi dọn cache.');if(!confirm('Xóa riêng cache giao diện PKO offline cũ? Không xóa tài liệu hay dữ liệu học.'))return;let n=0;for(const key of await caches.keys())if(ownedCache(key)&&await caches.delete(key))n++;message(`Đã dọn ${n} cache giao diện cũ. Không xóa kho tri thức.`);void quota();}catch(e){message(err(e));}finally{busy=false;controls();}});
 $('pwaRefresh').addEventListener('click',()=>void refresh());
 persist.addEventListener('click',async()=>{if(busy)return;try{const ok=await navigator.storage.persist();message(ok?'Trình duyệt đã cấp lưu trữ bền vững. Không thay thế backup.':'Trình duyệt chưa cấp lưu trữ bền vững. Hãy backup định kỳ.');void quota();}catch(e){message(err(e));}});
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;controls();});
 install.addEventListener('click',async()=>{if(!installPrompt)return;const p=installPrompt;installPrompt=null;controls();try{await p.prompt();const result=await p.userChoice;message(result.outcome==='accepted'?'Bạn đã chấp nhận yêu cầu cài đặt. Kiểm tra biểu tượng ứng dụng.':'Chưa cài ứng dụng.');}catch(e){message(err(e));}});
 if(supported)navigator.serviceWorker.addEventListener('controllerchange',()=>void refresh());
 window.addEventListener('pageshow',()=>void refresh());controls();void refresh();
}

import {DOMAINS} from './capture.js';
import {rediscover,readWorkspace,markReviewed,WORKSPACE_KEY} from './workspace.js';

const DAY=86400000;
// Đến lượt đọc lại: lưu từ hôm trước và chưa xem lại trong 3 ngày.
export function dueForReading(items,workspace,now=Date.now()){
 const seen=new Map(workspace.reviews.map(r=>[r.id,r.at])),today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(now);
 return rediscover(items,workspace).filter(i=>i.dateAdded<today&&now-(seen.get(i.id)??0)>3*DAY);
}
export const hashtags=text=>[...new Set([...text.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]{1,60})/gu)].map(m=>m[1]))].slice(0,20);

const URL_RE=/https?:\/\/[^\s\\]+/i;
export function quickInput(text){
 const content=text.trim(),url=content.match(URL_RE)?.[0]||'';
 const title=url?content.split(/\r?\n/).map(l=>l.replace(url,'').trim()).find(Boolean)?.slice(0,100)||'':'';
 return {kind:url&&content===url?'url':'note',url,title,content:content===url?'':content,domain:DOMAINS.at(-1),author:'',tags:hashtags(content).join(',')};
}
export function setupHome({repo,refresh,openReader,isReady,getSnapshot,setView}){
 const $=id=>document.getElementById(id),box=$('quickText'),status=$('quickStatus');
 let pending=null,busy=false;
 const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
 const link=(text,fn)=>{const b=el('button',text);b.type='button';b.addEventListener('click',fn);return b;};
 const row=i=>{const b=link('',()=>openReader(i.id));b.className='item-row';b.append(el('strong',i.title),el('small',`${i.dateAdded} · ${i.rawContent?.trim().slice(0,90)||'Chỉ lưu đường dẫn'}`));return b;};
 function render(){
  const {items}=getSnapshot();
  const recent=[...items].reverse().sort((a,b)=>String(b.dateAdded).localeCompare(String(a.dateAdded))).slice(0,5);
  $('recentItems').replaceChildren(...(recent.length?recent.map(row):[el('p','Chưa có gì. Lưu điều hay đầu tiên ở ô phía trên.')]));
  const due=dueForReading(items,readWorkspace(localStorage)).slice(0,3);
  $('againSection').hidden=!items.length;
  $('againItems').replaceChildren(...(due.length?due.map(i=>{const box=el('div','');box.className='again';box.append(row(i),link('Đã nhớ',()=>remembered(i)));return box;}):[el('p','Hôm nay không còn gì cần đọc lại. Điều mới lưu sẽ quay lại từ ngày mai.')]));
 }
 async function remembered(item){try{await repo.exclusive(async()=>localStorage.setItem(WORKSPACE_KEY,JSON.stringify(markReviewed(readWorkspace(localStorage),item,Date.now()))));render();}catch(e){status.textContent=e.message;}}
 async function save(force){
  if(!box.value.trim()){status.textContent='Dán link hoặc viết vài dòng trước đã.';return;}
  if(!isReady()||busy){status.textContent='Kho đang bận, thử lại.';return;}
  busy=true;$('quickSave').disabled=true;
  try{
   const text=box.value,keys=force&&pending?.text===text?pending.keys:[];
   const result=await repo.capture(quickInput(text),keys);
   if(result.kind==='duplicates'){pending={text,keys:result.keys};status.replaceChildren(el('span','Có vẻ đã lưu rồi: '+result.matches[0].title+' '),link('Xem mục cũ',()=>openReader(result.matches[0].id)),link('Vẫn lưu',()=>save(true)));return;}
   box.value='';pending=null;await refresh();status.replaceChildren(el('span','Đã lưu. '),link('Mở để sửa',()=>openReader(result.item.id)));
  }catch(e){status.textContent=e.message;}finally{busy=false;$('quickSave').disabled=false;}
 }
 $('quickForm').addEventListener('submit',e=>{e.preventDefault();void save(false);});
 $('quickFile').addEventListener('click',()=>{setView('capture');document.querySelector('[data-kind="attachment"]').click();$('attachmentFile').click();});
 // Nhận nội dung chia sẻ từ ứng dụng khác (Android).
 const q=new URLSearchParams(location.search);
 const shared=[...new Set(['title','text','url'].map(k=>q.get(k)?.trim()).filter(Boolean))].join('\n');
 if(shared){box.value=shared;status.textContent='Nội dung được chia sẻ. Bấm Lưu để giữ lại.';history.replaceState(null,'',location.pathname);}
 return {render};
}

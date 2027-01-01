import {DOMAINS,FAV,visibleTags} from './capture.js';
import {fold} from './workspace.js';
import {readWorkspace,WORKSPACE_KEY} from './workspace.js';
import {dueForReading,rate,openActions,addAction,tryAction,finishAction,removeAction,weekSummary,weekText,localDay,liveQuotes,addQuote,removeQuote} from './learning.js';
import {uuid} from './study-lock.js';

const DAY=86400000;
export {dueForReading};
export const hashtags=text=>[...new Set([...text.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]{1,60})/gu)].map(m=>m[1]))].slice(0,20);

// Cách hiện một mục trên trang đầu: tiêu đề gọn, đoạn trích không lặp lại tiêu đề, ngày dễ đọc.
export function describe(item,now=Date.now()){
 const strip=s=>s.replace(/(^|\s)#[\p{L}\p{N}_-]+/gu,'$1').replace(/\s+/g,' ').trim();
 const title=strip(item.title)||item.title;
 let text=strip((item.rawContent||'').replace(/https?:\/\/\S+/g,''));
 if(text.startsWith(title))text=text.slice(title.length).trim();
 const day=t=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(t);
 const when=item.dateAdded===day(now)?'Hôm nay':item.dateAdded===day(now-DAY)?'Hôm qua':item.dateAdded.split('-').reverse().join('/');
 return {title,text:text.slice(0,140),when,kind:item.sourceUrl?'link':'note'};
}
export const greeting=hour=>hour<11?'Chào buổi sáng':hour<14?'Chào buổi trưa':hour<18?'Chào buổi chiều':'Chào buổi tối';
const URL_RE=/https?:\/\/[^\s\\]+/i;
export function quickInput(text){
 const content=text.trim(),url=content.match(URL_RE)?.[0]||'';
 const title=url?content.split(/\r?\n/).map(l=>l.replace(url,'').trim()).find(Boolean)?.slice(0,100)||'':'';
 return {kind:url&&content===url?'url':'note',url,title,content:content===url?'':content,domain:DOMAINS.at(-1),author:'',tags:hashtags(content).join(',')};
}
export function setupHome({repo,refresh,openReader,isReady,getSnapshot,setView,openTopic}){
 const $=id=>document.getElementById(id),box=$('quickText'),status=$('quickStatus');
 let pending=null,busy=false;
 const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
 const link=(text,fn)=>{const b=el('button',text);b.type='button';b.addEventListener('click',fn);return b;};
 const row=i=>{
  const d=describe(i),b=link('',()=>openReader(i.id));b.className='item-row '+d.kind;
  const meta=el('span','');meta.className='meta';meta.append(el('span',d.when),...visibleTags(i).slice(0,3).map(t=>{const c=el('span','#'+t);c.className='tag';return c;}));
  b.append(el('strong',(i.tags?.includes(FAV)?'★ ':'')+d.title),...(d.text?[el('small',d.text)]:[]),meta);return b;};
 function render(){
  const {items}=getSnapshot();
  const count=new Map();for(const i of items)for(const t of visibleTags(i))count.set(t,(count.get(t)||0)+1);
  $('greeting').textContent=greeting(new Date().getHours());
  $('heroStats').textContent=items.length?`Sổ đang giữ ${items.length} điều hay${count.size?`, thuộc ${count.size} chủ đề`:''}.`:'Gieo điều hay đầu tiên vào sổ nhé.';
  $('homeTopics').replaceChildren(...[...count].sort((a,b)=>b[1]-a[1]).slice(0,12).map(([t,n])=>link(`#${t}  ${n}`,()=>openTopic(t))));
  const recent=[...items].reverse().sort((a,b)=>String(b.dateAdded).localeCompare(String(a.dateAdded))).slice(0,5);
  $('recentItems').replaceChildren(...(recent.length?recent.map(row):[el('p','Chưa có gì. Lưu điều hay đầu tiên ở ô phía trên.')]));
  const workspace=readWorkspace(localStorage),due=dueForReading(items,workspace).slice(0,3);
  renderLearning(items,workspace);renderQuotes();
  $('againSection').hidden=!items.length;
  const older=items.some(i=>describe(i).when!=='Hôm nay');
  $('againItems').replaceChildren(...(due.length?due.map(reviewCard):[el('p',older?'Bạn đã đọc lại hết phần của hôm nay.':'Điều mới lưu sẽ quay lại đây từ ngày mai.')]));
 }
 let toastTimer;
 function toast(text){const t=$('toast');t.textContent=text;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true;},2800);}
 function reviewCard(i){
  const d=describe(i),card=el('article','');card.className='review';
  const open=link('',()=>openReader(i.id));open.className='review-open';open.append(el('strong',d.title),...(d.text?[el('small',d.text)]:[]));
  const foot=el('div','');foot.className='review-foot';
  const answer=(label,ok)=>link(label,()=>{for(const b of buttons)b.disabled=true;card.classList.add('leaving');setTimeout(()=>void rated(i,ok),matchMedia('(prefers-reduced-motion: reduce)').matches?0:550);});
  const buttons=[answer('Chưa nhớ',false),answer('Nhớ',true)];buttons[1].className='gold';
  const answers=el('div','');answers.className='answers';answers.append(...buttons);
  foot.append(el('span',[d.when,...visibleTags(i).slice(0,3).map(t=>'#'+t)].join(' • ')),answers);card.append(open,foot);return card;
 }
 // Ghi vào workspace dưới khóa chung rồi vẽ lại.
 async function save_ws(fn){try{await repo.exclusive(async()=>localStorage.setItem(WORKSPACE_KEY,JSON.stringify(fn(readWorkspace(localStorage)))));render();return true;}catch(e){render();toast(e.message);return false;}}
 async function rated(item,ok){let days=0;if(await save_ws(w=>{const r=rate(w,item,ok,Date.now());days=r.days;return r.workspace;}))toast(days===1?'Không sao, mai mình nhắc lại.':`Tốt lắm. Hẹn gặp lại sau ${days} ngày.`);}
 function actionCard(a){
  const card=el('article','');card.className='action';
  const source=link(a.itemTitle,()=>openReader(a.itemId));source.className='source-link';
  const tried=a.tries.some(t=>localDay(t)===localDay(Date.now()));
  const done=link(tried?'✓ Hôm nay đã thử':'Đã thử hôm nay',async()=>{if(await save_ws(w=>tryAction(w,a.id,Date.now())))toast('Ghi nhận một lần thử.');});done.disabled=tried;done.className='gold';
  const row=el('div','');row.className='action-buttons';
  row.append(done,link('Xong hẳn',async()=>{if(await save_ws(w=>finishAction(w,a.id)))toast('Đã hoàn thành việc này.');}),link('Bỏ',()=>{if(confirm('Bỏ việc này khỏi danh sách?'))void save_ws(w=>removeAction(w,a.id));}));
  card.append(el('strong',a.text),source,el('small',a.tries.length?`Đã thử ${a.tries.length} lần`:'Chưa thử lần nào'),row);return card;
 }
 function renderLearning(items,workspace){
  const todo=openActions(workspace);
  $('actionSection').hidden=!todo.length;$('actionItems').replaceChildren(...todo.map(actionCard));
  const s=weekSummary(items,workspace);
  $('weekSection').hidden=!items.length;
  $('weekNumbers').replaceChildren(...[[s.saved.length,'điều đã lưu'],[s.reviewed,'mục đã xem lại'],[s.tries,'lần thử áp dụng']].map(([n,label])=>{const d=el('div','');d.append(el('strong',String(n)),el('small',label));return d;}));
  $('weekTopics').replaceChildren(...s.topics.map(([t,n])=>link(`#${t}  ${n}`,()=>openTopic(t))));
  $('weekItems').replaceChildren(...s.saved.slice(0,10).map(i=>{const b=link(describe(i).title,()=>openReader(i.id));b.className='week-item';return b;}));
 }
 // Kho trích dẫn. Nhớ đoạn đang bôi đen vì bấm nút có thể làm mất vùng chọn trên điện thoại.
 let picked='',quoteItem=null;
 document.addEventListener('selectionchange',()=>{const s=getSelection(),text=String(s).trim();if(text&&s.anchorNode&&$('readerContent').contains(s.anchorNode))picked=text;});
 $('reader').addEventListener('close',()=>{picked='';});
 function openQuote(id){quoteItem=getSnapshot().items.find(i=>i.id===id);if(!quoteItem)return;$('quoteText').value=picked&&String(quoteItem.rawContent||'').includes(picked.slice(0,40))?picked:'';picked='';$('quoteStatus').textContent='';$('quoteFor').textContent='Từ: '+quoteItem.title;$('quoteDialog').showModal();$('quoteText').focus();}
 $('quoteClose').addEventListener('click',()=>$('quoteDialog').close());
 $('quoteForm').addEventListener('submit',async e=>{e.preventDefault();const text=$('quoteText').value;try{addQuote(readWorkspace(localStorage),uuid(),quoteItem,text,Date.now());}catch(err){$('quoteStatus').textContent=err.message;return;}if(await save_ws(w=>addQuote(w,uuid(),quoteItem,text,Date.now()))){$('quoteDialog').close();toast('Đã cất vào kho trích dẫn.');}});
 function renderQuotes(){
  const all=liveQuotes(readWorkspace(localStorage)),tokens=fold($('quoteSearch').value).split(/\s+/).filter(Boolean),shown=all.filter(q=>tokens.every(t=>fold(q.text+' '+q.itemTitle).includes(t)));
  $('quoteList').replaceChildren(...(shown.length?shown.map(q=>{const card=el('article','');card.className='quote';const row=el('div','');row.className='action-buttons';
   row.append(link('Chép',async()=>{try{await navigator.clipboard.writeText(`"${q.text}"\n(${q.itemTitle})`);toast('Đã chép.');}catch{toast('Máy không cho chép tự động.');}}),link('Mở mục',()=>openReader(q.itemId)),link('Bỏ',()=>{if(confirm('Bỏ trích dẫn này?'))void save_ws(w=>removeQuote(w,q.id));}));
   card.append(el('blockquote',q.text),el('small',q.itemTitle),row);return card;}):[el('p',all.length?'Không có trích dẫn khớp.':'Chưa có trích dẫn nào. Khi đọc một mục, bôi đen câu hay rồi bấm "+ Trích dẫn".')]));
 }
 $('quoteSearch').addEventListener('input',renderQuotes);
 $('weekCopy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(weekText(weekSummary(getSnapshot().items,readWorkspace(localStorage))));toast('Đã chép bản tóm tắt.');}catch{toast('Máy không cho chép tự động.');}});
 // Việc áp dụng, thêm từ màn hình đọc.
 let actionItem=null;
 function openAction(id){actionItem=getSnapshot().items.find(i=>i.id===id);if(!actionItem)return;$('actionText').value='';$('actionStatus').textContent='';$('actionFor').textContent='Từ: '+actionItem.title;$('actionDialog').showModal();$('actionText').focus();}
 $('actionClose').addEventListener('click',()=>$('actionDialog').close());
 $('actionForm').addEventListener('submit',async e=>{e.preventDefault();const text=$('actionText').value;if(!text.trim()){$('actionStatus').textContent='Viết ngắn gọn việc bạn muốn thử.';return;}if(await save_ws(w=>addAction(w,uuid(),actionItem,text,Date.now()))){$('actionDialog').close();toast('Đã thêm vào "Việc muốn thử".');}});
 async function save(field,note,force,done){
  if(!field.value.trim()){note.textContent='Dán link hoặc viết vài dòng trước đã.';return;}
  if(!isReady()||busy){note.textContent='Kho đang bận, thử lại.';return;}
  busy=true;$('quickSave').disabled=$('modalSave').disabled=true;
  try{
   const text=field.value,keys=force&&pending?.text===text?pending.keys:[];
   const result=await repo.capture(quickInput(text),keys);
   if(result.kind==='duplicates'){pending={text,keys:result.keys};note.replaceChildren(el('span','Có vẻ đã lưu rồi: '+result.matches[0].title+' '),link('Xem mục cũ',()=>{$('quickDialog').close();openReader(result.matches[0].id);}),link('Vẫn lưu',()=>save(field,note,true,done)));return;}
   field.value='';pending=null;await refresh();done(result.item);
  }catch(e){note.textContent=e.message;}finally{busy=false;$('quickSave').disabled=$('modalSave').disabled=false;}
 }
 const toFiles=()=>{setView('capture');document.querySelector('[data-kind="attachment"]').click();$('attachmentFile').click();};
 $('quickForm').addEventListener('submit',e=>{e.preventDefault();void save(box,status,false,item=>status.replaceChildren(el('span','Đã lưu. '),link('Mở để sửa',()=>openReader(item.id))));});
 $('quickFile').addEventListener('click',toFiles);
 $('quickPhoto').addEventListener('click',()=>$('cameraInput').click());
 $('modalPhoto').addEventListener('click',()=>{$('quickDialog').close();$('cameraInput').click();});
 // Hộp thu thập nhanh, mở được từ mọi màn hình.
 const dialog=$('quickDialog'),area=$('modalText'),note=$('modalStatus');
 function openQuick(){
  const count=new Map();for(const i of getSnapshot().items)for(const t of visibleTags(i))count.set(t,(count.get(t)||0)+1);
  const tags=count.size?[...count].sort((a,b)=>b[1]-a[1]).slice(0,6).map(x=>x[0]):['học-tập','nghề','cuộc-sống'];
  $('modalTags').replaceChildren(...tags.map(t=>link('#'+t,()=>{if(!hashtags(area.value).includes(t))area.value+=(area.value&&!/\s$/.test(area.value)?' ':'')+'#'+t+' ';area.focus();})));
  note.textContent='';dialog.showModal();area.focus();
 }
 const submit=()=>void save(area,note,false,()=>{dialog.close();toast('Đã lưu vào sổ.');});
 $('quickAdd').addEventListener('click',openQuick);$('tabAdd').addEventListener('click',openQuick);
 $('modalClose').addEventListener('click',()=>dialog.close());
 $('modalSave').addEventListener('click',submit);
 $('modalFile').addEventListener('click',()=>{dialog.close();toFiles();});
 area.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();submit();}});
 // Nhận nội dung chia sẻ từ ứng dụng khác (Android).
 const q=new URLSearchParams(location.search);
 const shared=[...new Set(['title','text','url'].map(k=>q.get(k)?.trim()).filter(Boolean))].join('\n');
 if(shared){box.value=shared;status.textContent='Nội dung được chia sẻ. Bấm Lưu để giữ lại.';history.replaceState(null,'',location.pathname);}
 $('topSearch').addEventListener('submit',e=>{e.preventDefault();$('search').value=$('topSearchInput').value.replace(/#/g,'').trim();setView('all');$('search').dispatchEvent(new Event('input',{bubbles:true}));});
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();const f=$('topSearchInput');(f.offsetParent?f:$('studyQuickSearch')).focus();}});
 return {render,openAction,openQuote};
}

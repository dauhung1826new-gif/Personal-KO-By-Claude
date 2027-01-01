import {setupReading} from './reading.js';
import {findTextRanges,quoteSelection,appendQuote} from './knowledge-search.js';
const $=id=>document.getElementById(id);
export function setupReaderTools(){
 const body=$('readerContent'),input=$('readerFindInput'),status=$('readerFindStatus'),preview=$('readerQuotePreview');
 const reading=setupReading();
 let identity='',source='',ranges=[],cursor=-1,marks=[],quote=null;
 function clearQuote(){quote=null;preview.textContent='';$('readerQuoteActions').hidden=true;}
 function paint(){
  body.replaceChildren();marks=[];let p=0;
  for(const r of ranges){body.append(document.createTextNode(source.slice(p,r.start)));const mark=document.createElement('mark');mark.textContent=source.slice(r.start,r.end);body.append(mark);marks.push(mark);p=r.end;}
  body.append(document.createTextNode(source.slice(p)));
 }
 function move(n){if(!marks.length)return;cursor=(n+marks.length)%marks.length;marks.forEach((m,i)=>m.classList.toggle('current-match',i===cursor));marks[cursor].scrollIntoView({block:'center'});status.textContent=(cursor+1)+'/'+marks.length+($('readerFindStatus').dataset.limited==='true'?'+':'');}
 function find(term){clearQuote();const result=findTextRanges(source,term,200);ranges=result.ranges;cursor=-1;paint();$('readerFindStatus').dataset.limited=String(result.truncated);$('readerFindPrev').disabled=$('readerFindNext').disabled=!marks.length;status.textContent=marks.length?'':term.trim()?'Không tìm thấy trong văn bản đã lưu.':'';if(marks.length)move(0);}
 $('readerFindForm').addEventListener('submit',e=>{e.preventDefault();find(input.value);});
 input.addEventListener('input',()=>{ranges=[];cursor=-1;paint();status.textContent='';$('readerFindPrev').disabled=$('readerFindNext').disabled=true;clearQuote();});
 $('readerFindPrev').addEventListener('click',()=>move(cursor-1));$('readerFindNext').addEventListener('click',()=>move(cursor+1));
 document.addEventListener('selectionchange',()=>{
  if(!$('reader').open)return;
  const s=document.getSelection();if(!s?.rangeCount||s.isCollapsed)return;
  const r=s.getRangeAt(0);if(!body.contains(r.startContainer)||!body.contains(r.endContainer))return;
  try{
   const before=document.createRange();before.selectNodeContents(body);before.setEnd(r.startContainer,r.startOffset);
   const start=before.toString().length,end=start+r.toString().length;
   quote=quoteSelection(source,start,end);preview.textContent=(quote.label?quote.label+'\n':'')+quote.text;$('readerQuoteActions').hidden=false;
  }catch(e){clearQuote();status.textContent=e.message;}
 });
 $('readerQuoteClear').addEventListener('click',clearQuote);
 $('readerQuoteAppend').addEventListener('click',()=>{if(!quote)return;try{const field=$('studyReaderNote');field.value=appendQuote(field.value,quote);clearQuote();field.focus();$('readerStatus').textContent='Đã đưa trích đoạn vào bản nháp. Bấm Lưu ghi chú để lưu.';}catch(e){$('readerStatus').textContent=e.message;}});
 return {show(item,term=''){
  const id=JSON.stringify([item.id,item.dateAdded]),content=item.rawContent||'';
  if(identity!==id||source!==content){identity=id;source=content;input.value='';ranges=[];cursor=-1;clearQuote();paint();status.textContent='';$('readerFindPrev').disabled=$('readerFindNext').disabled=true;}
  if(!source){reading.close();body.textContent='Chỉ lưu nguồn — chưa có nội dung gốc.';$('readerFindForm').hidden=true;return;}
  $('readerFindForm').hidden=false;if(term){input.value=term;find(term);}
  reading.open(id,!term);
 },close(){clearQuote();reading.close();}};
}

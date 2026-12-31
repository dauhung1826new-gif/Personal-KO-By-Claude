import {searchKnowledge,MAX_QUERY} from './knowledge-search.js';
const $=id=>document.getElementById(id);
const el=(tag,text='',cls='')=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
const labels={reader:'Mở tài liệu',home:'Mở Học hôm nay',course:'Mở môn học',exercise:'Mở bài luyện',research:'Mở dự án',collections:'Mở bộ sưu tập'};
export function setupKnowledgeSearch({getData,navigate,isReady,onOpen}){
 let query='',scope='all',page=1,ran=false,epoch=0;
 const status=$('knowledgeSearchStatus'),list=$('knowledgeSearchResults');
 function clear(){epoch++;ran=false;list.replaceChildren();status.textContent='Nhập từ khóa để tìm trong dữ liệu đã lưu.';$('knowledgeSearchPager').hidden=true;}
 async function run(requested=1){
  const token=++epoch;list.replaceChildren();$('knowledgeSearchPager').hidden=true;
  if(!isReady()){status.textContent='Kho chưa sẵn sàng. Vui lòng đợi rồi tìm lại.';return;}
  status.textContent='Đang tìm trong kho…';
  try{
   const data=await getData();if(token!==epoch)return;
   const result=searchKnowledge(data,query,{scope,page:requested});page=result.page;ran=true;
   status.textContent=query.trim()?result.total+' kết quả · chỉ đọc dữ liệu đã lưu':'Nhập từ khóa để tìm.';
   for(const hit of result.results){
    const row=el('article','','search-hit');row.append(el('small',hit.kind,'source'),el('h3',hit.title));
    if(hit.meta)row.append(el('small',hit.meta));if(hit.snippet)row.append(el('p',hit.snippet));
    if(hit.target){const button=el('button',hit.target.section==='note'?'Mở ghi chú':hit.target.section==='card'?'Mở nguồn thẻ':labels[hit.target.kind]);button.type='button';button.addEventListener('click',()=>navigate(hit.target,hit.sourceTerm));row.append(button);}
    list.append(row);
   }
   if(result.total===0&&query.trim())list.append(el('p','Không có kết quả phù hợp. Thử bỏ bớt từ khóa hoặc chọn Tất cả.','hint'));
   $('knowledgeSearchPager').hidden=result.pages<=1;$('knowledgeSearchPage').textContent='Trang '+result.page+'/'+result.pages;$('knowledgeSearchPrev').disabled=result.page<=1;$('knowledgeSearchNext').disabled=result.page>=result.pages;
  }catch(e){if(token!==epoch)return;status.textContent='Không thể tìm: '+e.message;ran=false;}
 }
 $('knowledgeQuery').maxLength=MAX_QUERY;
 $('knowledgeSearchForm').addEventListener('submit',e=>{e.preventDefault();query=$('knowledgeQuery').value;scope=$('knowledgeScope').value;void run();});
 $('knowledgeScope').addEventListener('change',()=>{scope=$('knowledgeScope').value;query=$('knowledgeQuery').value;void run();});
 $('knowledgeQuery').addEventListener('input',()=>{if(ran||status.textContent==='Đang tìm trong kho…')clear();});
 $('knowledgeSearchPrev').addEventListener('click',()=>{if(ran&&page>1)void run(page-1);});
 $('knowledgeSearchNext').addEventListener('click',()=>{if(ran)void run(page+1);});
 return {open(value){onOpen();$('knowledgeQuery').value=String(value??'').slice(0,MAX_QUERY);query=$('knowledgeQuery').value;scope=$('knowledgeScope').value='all';clear();$('knowledgeQuery').focus();if(query.trim())void run();},invalidate(){clear();}};
}

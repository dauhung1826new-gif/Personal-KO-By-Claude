// Chọn nhiều bài trong danh sách rồi đưa vào một bộ sưu tập.
import {WORKSPACE_KEY,readWorkspace,createCollection,setMember,fold} from './workspace.js';

// Thêm các mục vào bộ có sẵn (theo id), hoặc bộ mới theo tên (trùng tên thì dùng bộ cũ).
export function addToCollection(state,{id,name},items,newId){
  let next=state,target=id&&next.collections.find(c=>c.id===id);
  if(!target){
    const clean=String(name||'').trim();
    if(!clean)throw Error('Chọn một bộ hoặc đặt tên bộ mới.');
    target=next.collections.find(c=>fold(c.name.trim())===fold(clean));
    if(!target){next=createCollection(next,clean,newId);target=next.collections.at(-1);}
  }
  for(const item of items)next=setMember(next,target.id,item,true);
  return {state:next,name:target.name,id:target.id};
}

export function setupBulk({repo,getItems,rerender,notify,added=()=>{}}){
  const $=id=>document.getElementById(id),picked=new Set();
  let on=false;
  const paint=()=>{
    $('bulkToggle').textContent=on?'Thôi chọn':'Chọn nhiều';$('bulkToggle').setAttribute('aria-pressed',String(on));
    $('bulkBar').hidden=!on;$('bulkCount').textContent='Đã chọn '+picked.size+' bài';$('bulkAdd').disabled=!picked.size;
    $('bulkNewName').hidden=Boolean($('bulkTarget').value);
  };
  const fillTargets=()=>{
    const select=$('bulkTarget'),before=select.value,list=readWorkspace(localStorage).collections;
    select.replaceChildren(...[['','+ Bộ mới'],...list.map(c=>[c.id,c.name])].map(([value,text])=>{const o=document.createElement('option');o.value=value;o.textContent=text;return o;}));
    select.value=list.some(c=>c.id===before)?before:'';
  };
  const stop=()=>{on=false;picked.clear();paint();};
  $('bulkToggle').addEventListener('click',()=>{on=!on;picked.clear();if(on)fillTargets();paint();rerender();});
  $('bulkTarget').addEventListener('change',paint);
  $('bulkAdd').addEventListener('click',async()=>{
    const items=getItems().filter(i=>picked.has(i.id));if(!items.length)return;
    try{
      let name='',id='';
      await repo.exclusive(async()=>{const result=addToCollection(readWorkspace(localStorage),{id:$('bulkTarget').value,name:$('bulkNewName').value},items,'col-'+crypto.randomUUID());name=result.name;id=result.id;localStorage.setItem(WORKSPACE_KEY,JSON.stringify(result.state));});
      $('bulkNewName').value='';stop();rerender();added(id);notify(`Đã thêm ${items.length} bài vào bộ “${name}”.`);
    }catch(e){notify(e.message,true);}
  });
  paint();
  return {
    stop,
    // Gắn ô chọn vào thẻ bài khi đang chọn.
    decorate(card,item){
      if(!on)return;
      const label=document.createElement('label'),box=document.createElement('input');
      label.className='check pick';box.type='checkbox';box.checked=picked.has(item.id);
      box.addEventListener('change',()=>{if(box.checked)picked.add(item.id);else picked.delete(item.id);paint();});
      label.append(box,' Chọn bài này');card.prepend(label);
    },
  };
}

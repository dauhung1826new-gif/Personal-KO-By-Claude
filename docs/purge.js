// Bỏ mọi tham chiếu tới các mục đã xóa, để sao lưu và gộp vẫn hợp lệ.
export function purgeParts(parts,gone){
 const keep=r=>!gone.has(r.id);
 const {study,courses,research,workspace,knowledge}=parts;
 return {...parts,
  ...(knowledge&&{knowledge:(()=>{const items=knowledge.items.filter(keep),links=knowledge.links.filter(l=>!gone.has(l.sourceId)&&!gone.has(l.targetId));return {...knowledge,items,links,itemCount:items.length,linkCount:links.length};})()}),
  study:{...study,notes:study.notes.filter(keep),cards:study.cards.filter(c=>keep(c.source))},
  courses:{...courses,chapters:courses.chapters.map(c=>({...c,sources:c.sources.filter(keep)})),exercises:courses.exercises.map(e=>e.source&&!keep(e.source)?{...e,source:null}:e)},
  research:{...research,papers:research.papers.map(p=>p.source&&!keep(p.source)?{...p,source:null}:p)},
  workspace:{...workspace,reviews:workspace.reviews.filter(keep),...(workspace.quotes&&{quotes:workspace.quotes.filter(q=>!gone.has(q.itemId))}),...(workspace.actions&&{actions:workspace.actions.filter(a=>!gone.has(a.itemId))}),collections:workspace.collections.map(c=>({...c,members:c.members.filter(keep)}))}};
}
// Ghi mốc thời gian xóa / sửa vào workspace để hai máy hiểu nhau.
export function stamp(workspace,field,id,at){return {...workspace,[field]:[...(workspace[field]||[]).filter(x=>x.id!==id),{id,at}]};}

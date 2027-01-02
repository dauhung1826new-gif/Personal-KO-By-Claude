// Dùng mốc của lần đồng bộ trước: bên nào không đổi thì nhận theo bên đã đổi (kể cả bỏ đi).
const canon=v=>Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
export const stable=v=>JSON.stringify(canon(v));
export const LISTS={knowledge:['items','links'],study:['tasks','notes','cards','sessions'],courses:['courses','chapters','exercises','attempts'],research:['projects','papers','evidence','journal'],workspace:['collections','reviews','actions','quotes']};
function list(base=[],local=[],remote=[],drop=true){
 const was=new Map(base.map(x=>[x.id,stable(x)])),l=new Map(local.map(x=>[x.id,x])),r=new Map(remote.map(x=>[x.id,x]));
 for(const [id,old] of was){
  const a=l.get(id),b=r.get(id);
  if(a&&stable(a)===old){if(b)l.set(id,b);else if(drop)l.delete(id);}
  else if(b&&stable(b)===old){if(a)r.set(id,a);else if(drop)r.delete(id);}
  else if(!drop)continue;
  else if(!a)r.delete(id);      // đã bỏ ở máy này, bên kia cũng sửa: vẫn bỏ
  else if(!b)l.delete(id);
 }
 return [[...l.values()],[...r.values()]];
}
export function rebase(base,local,remote){
 if(!base)return [local,remote];
 const a={...local},b={...remote};
 for(const [group,names] of Object.entries(LISTS)){
  a[group]={...local[group]};b[group]={...remote[group]};
  for(const name of names)[a[group][name],b[group][name]]=list(base[group]?.[name],local[group][name],remote[group][name],name!=='items'&&name!=='actions'&&name!=='quotes');
 }
 return [a,b];
}
// Dấu vân tay không phụ thuộc thứ tự và giờ xuất.
export function fingerprint(parts){
 const out={};
 for(const [group,names] of Object.entries(LISTS)){
  out[group]={};for(const name of names)out[group][name]=(parts[group][name]||[]).map(stable).sort();
 }
 for(const k of ['deleted','edits','swapped'])out[k]=(parts.workspace[k]||[]).map(stable).sort();
 out.files=(parts.attachments?.links||[]).map(l=>stable([l.id,l.hash,l.ownerKey,l.name])).sort();
 return stable(out);
}

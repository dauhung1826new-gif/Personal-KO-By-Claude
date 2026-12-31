import {inspectAttachment,sha256} from './capture.js';
export const ATTACH_DB='pkos_sc03_attachments_v1', MAX_BYTES=60*1024*1024, MAX_LINKS=500, MAX_BACKUP=90*1024*1024;
const HASH=/^[a-f0-9]{64}$/;
const cleanName=s=>typeof s==='string'&&s.length>0&&s.length<=240&&!/[\u0000-\u001f\u007f]/.test(s);
const ownerId=s=>typeof s==='string'&&s.length>0&&s.length<=240&&!/[\u0000-\u001f\u007f]/.test(s);
export async function ownerKey(item){return sha256(JSON.stringify([item.id,item.title,item.dateAdded,item.rawContent??'',item.sourceUrl??'']));}
export async function prepareRecords(entries,item){const key=await ownerKey(item),blobs=[],links=[];for(const {file} of entries){const a=await inspectAttachment(file);if(!cleanName(a.name))throw Error('Tên tệp không hợp lệ hoặc quá dài.');blobs.push({hash:a.hash,type:a.type,size:a.size,blob:new Blob([file],{type:a.type})});links.push({id:JSON.stringify([item.id,a.hash]),ownerId:item.id,ownerKey:key,hash:a.hash,name:a.name});}return {blobs,links};}
export function planMerge(current, incoming){const blobs=new Map(current.blobs.map(b=>[b.hash,b])),links=new Map(current.links.map(l=>[l.id,l]));const addBlobs=[],addLinks=[];for(const b of incoming.blobs){const old=blobs.get(b.hash);if(old){if(old.size!==b.size||old.type!==b.type)throw Error('Xung đột metadata hash.');continue;}blobs.set(b.hash,b);addBlobs.push(b);}for(const l of incoming.links){if(!blobs.has(l.hash))throw Error('Thiếu tệp gốc.');const old=links.get(l.id);if(old){if(old.ownerKey!==l.ownerKey||old.name!==l.name)throw Error('Xung đột liên kết; không ghi đè.');continue;}links.set(l.id,l);addLinks.push(l);}if([...blobs.values()].reduce((a,b)=>a+b.size,0)>MAX_BYTES||links.size>MAX_LINKS)throw Error('Kho tệp vượt giới hạn 60 MiB hoặc 500 liên kết.');return {blobs:addBlobs,links:addLinks};}
function req(r){return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});}
function complete(t){return new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=()=>no(t.error||Error('Giao dịch bị hủy.'));t.onerror=()=>{};});}
export async function openAttachments(){const r=indexedDB.open(ATTACH_DB,1);r.onupgradeneeded=()=>{r.result.createObjectStore('blobs',{keyPath:'hash'});r.result.createObjectStore('links',{keyPath:'id'});};const db=await new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);r.onblocked=()=>{r.onsuccess=()=>r.result.close();no(Error('Kho tệp bị khóa bởi tab khác.'));};});db.onversionchange=()=>db.close();return new AttachmentStore(db);}
export class AttachmentStore{constructor(db){this.db=db;}async snapshot(){const t=this.db.transaction(['blobs','links'],'readonly'),done=complete(t);done.catch(()=>{});const [blobs,links]=await Promise.all([req(t.objectStore('blobs').getAll()),req(t.objectStore('links').getAll())]);await done;return {blobs,links};}async merge(incoming){const existing=await this.snapshot();for(const b of incoming.blobs){await verifiedBlob(b);const old=existing.blobs.find(x=>x.hash===b.hash);if(old)await verifiedBlob(old);}const t=this.db.transaction(['blobs','links'],'readwrite',{durability:'strict'}),done=complete(t);done.catch(()=>{});try{const b=t.objectStore('blobs'),l=t.objectStore('links');const [blobs,links]=await Promise.all([req(b.getAll()),req(l.getAll())]);const plan=planMerge({blobs,links},incoming);for(const x of plan.blobs)b.add(x);for(const x of plan.links)l.add(x);await done;return {files:plan.blobs.length,links:plan.links.length};}catch(e){try{t.abort()}catch{}await done.catch(()=>{});throw e;}}}
export async function verifiedBlob(record){if(!record||!HASH.test(record.hash)||!(record.blob instanceof Blob)||record.blob.size!==record.size||record.blob.type!==record.type||await sha256(await record.blob.arrayBuffer())!==record.hash)throw Error('Tệp thiếu hoặc checksum không khớp.');const checked=await inspectAttachment(new File([record.blob],'verify'));if(checked.type!==record.type)throw Error('Loại tệp không khớp.');return record.blob;}
export async function fileMatches(entries,state){const hashes=new Set(entries.map(e=>e.info.hash));return state.links.filter(l=>hashes.has(l.hash));}
function encode(bytes){let s='';for(let i=0;i<bytes.length;i+=0x4000)s+=String.fromCharCode(...bytes.subarray(i,i+0x4000));return btoa(s);}
export async function exportAttachments(state){const blobs=[];for(const b of state.blobs){const blob=await verifiedBlob(b);blobs.push({hash:b.hash,type:b.type,size:b.size,data:encode(new Uint8Array(await blob.arrayBuffer()))});}return {format:'PKO-ATTACHMENTS',version:1,blobs,links:state.links.map(l=>({...l}))};}
export async function parseAttachments(raw){if(typeof raw!=='string'||raw.length>MAX_BACKUP)throw Error('Backup tệp quá lớn.');const v=JSON.parse(raw);if(v?.format!=='PKO-ATTACHMENTS'||v.version!==1||!Array.isArray(v.blobs)||!Array.isArray(v.links)||v.blobs.length>MAX_LINKS||v.links.length>MAX_LINKS)throw Error('Định dạng backup tệp không hợp lệ.');let total=0;const blobs=[],links=[],seen=new Set(),ids=new Set();for(const b of v.blobs){if(!HASH.test(b?.hash)||seen.has(b.hash)||!Number.isSafeInteger(b.size)||b.size<1||b.size>20*1024*1024||typeof b.data!=='string'||b.data.length!==4*Math.ceil(b.size/3)||/[^A-Za-z0-9+/=]/.test(b.data)||!/^[A-Za-z0-9+/]*={0,2}$/.test(b.data))throw Error('Bản ghi tệp không hợp lệ.');total+=b.size;if(total>MAX_BYTES)throw Error('Backup vượt 60 MiB.');const bytes=Uint8Array.from(atob(b.data),x=>x.charCodeAt(0));const blob=new Blob([bytes],{type:b.type});const record={hash:b.hash,type:b.type,size:b.size,blob};await verifiedBlob(record);seen.add(b.hash);blobs.push(record);}for(const l of v.links){if(!ownerId(l?.ownerId)||!HASH.test(l.ownerKey)||!seen.has(l.hash)||!cleanName(l.name)||l.id!==JSON.stringify([l.ownerId,l.hash])||ids.has(l.id))throw Error('Liên kết backup không hợp lệ.');ids.add(l.id);links.push({id:l.id,ownerId:l.ownerId,ownerKey:l.ownerKey,hash:l.hash,name:l.name});}return {blobs,links};}
export async function matchingOwner(link,items){const i=items.find(x=>x.id===link.ownerId);return i&&await ownerKey(i)===link.ownerKey?i:null;}

// Read-only inventory. Never delete, rebind or rewrite a source file.
export async function inventoryAttachments(state,items,{verify=false,check=verifiedBlob}={}){
 const byId=new Map(items.map(i=>[i.id,i])), byHash=new Map(state.blobs.map(b=>[b.hash,b]));
 const ownerKeys=new Map(), referenced=new Set(), issues=[], rows=[];
 let linkedBytes=0,validLinks=0,missing=0,unbound=0,corrupt=0,checked=0;
 for(const l of state.links){
  const b=byHash.get(l.hash), item=byId.get(l.ownerId);
  if(b){referenced.add(l.hash);linkedBytes+=b.size;}
  if(item&&!ownerKeys.has(item.id))ownerKeys.set(item.id,await ownerKey(item));
  const owner=item&&ownerKeys.get(item.id)===l.ownerKey?item:null;
  if(!b){missing++;issues.push({kind:'missing',name:l.name});}
  if(!owner){unbound++;issues.push({kind:'unbound',name:l.name});}
  if(b&&owner)validLinks++;
  rows.push({link:l,owner,missing:!b});
 }
 const orphanBlobs=state.blobs.filter(b=>!referenced.has(b.hash));
 for(const b of orphanBlobs)issues.push({kind:'orphan',name:b.hash});
 if(verify)for(const b of state.blobs){try{await check(b);}catch{corrupt++;issues.push({kind:'corrupt',name:b.hash});}checked++;}
 const bytes=state.blobs.reduce((n,b)=>n+b.size,0),base64Bytes=state.blobs.reduce((n,b)=>n+4*Math.ceil(b.size/3),0);
 return {bytes,base64Bytes,linkedBytes,savedBytes:Math.max(0,linkedBytes-state.blobs.filter(b=>referenced.has(b.hash)).reduce((n,b)=>n+b.size,0)),validLinks,missing,unbound,corrupt,checked,issues,rows,orphanBlobs,files:state.blobs.length,links:state.links.length};
}

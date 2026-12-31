import {readBundle,buildBundle,TYPES,BUNDLE_LIMIT} from './backup-bundle.js';
// No storage, network, implicit timestamp winner or deletes. All inputs are snapshots.
export const SYNC_LIMIT=64*1048576;
const tables={knowledge:['items','links'],attachments:['blobs','links'],workspace:['collections','reviews'],study:['tasks','notes','cards','sessions'],courses:['courses','chapters','exercises','attempts'],research:['projects','papers','evidence','journal']};
function equal(a,b){if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;const ak=Object.keys(a).sort(),bk=Object.keys(b).sort();return ak.length===bk.length&&ak.every((k,i)=>k===bk[i]&&equal(a[k],b[k]));}
function index(rows,key){const m=new Map();for(const row of rows){const id=row?.[key];if(typeof id!=='string'||!id||m.has(id))throw Error('ID thiếu hoặc trùng trong bảng.');m.set(id,row);}return m;}
const label=row=>String(row?.title??row?.name??row?.text??row?.topic??'').slice(0,100);
export async function compareBundles(leftRaw,rightRaw){
 if([leftRaw,rightRaw].some(x=>typeof x!=='string'||x.length>SYNC_LIMIT||new Blob([x]).size>SYNC_LIMIT))throw Error('Mỗi gói so sánh tối đa 64 MiB.');
 const left=await readBundle(leftRaw),right=await readBundle(rightRaw);
 const lm=new Map(left.entries.map(e=>[e.type,JSON.parse(e.raw)])),rm=new Map(right.entries.map(e=>[e.type,JSON.parse(e.raw)]));
 const groups=[],conflicts=[],parts=Object.create(null),blockers=[];
 if(left.active||right.active)blockers.push('Có phiên học đang chạy trong một bản sao lưu.');
 for(const [side,r] of [['A',left],['B',right]])if(r.missing.length)blockers.push(`${side}: ${r.missing.length} tham chiếu không khớp; cần xử lý trước.`);
 for(const type of TYPES){const a=lm.get(type),b=rm.get(type),fields=tables[type],ignored=type==='knowledge'?['exportedAt','itemCount','linkCount']:[];
  // Non-record metadata is never silently overwritten, even if unknown to this version.
  const meta=x=>Object.fromEntries(Object.entries(x).filter(([k])=>!fields.includes(k)&&!ignored.includes(k)));
  if(!equal(meta(a),meta(b)))conflicts.push({type,table:'metadata',id:'metadata',left:'',right:'',fields:[]});
  const result={...a};
  for(const table of fields){const key=type==='attachments'&&table==='blobs'?'hash':'id';const am=index(a[table],key),bm=index(b[table],key),rows=[...am.values()];const g={type,table,same:0,onlyA:0,onlyB:0,conflict:0};
   for(const [id,row] of am){if(!bm.has(id)){g.onlyA++;continue;}const other=bm.get(id);if(equal(row,other)){g.same++;continue;}g.conflict++;const keys=[...new Set([...Object.keys(row),...Object.keys(other)])].filter(k=>!equal(row[k],other[k]));conflicts.push({type,table,id,left:label(row),right:label(other),fields:keys});}
   for(const [id,row] of bm)if(!am.has(id)){g.onlyB++;rows.push(row);}result[table]=rows;groups.push(g);
  }
  if(type==='knowledge'){result.itemCount=result.items.length;result.linkCount=result.links.length;result.exportedAt=new Date().toISOString();}
  parts[type]=result;
 }
 return {groups,conflicts,blockers,parts};
}
// Export only a candidate, never mutate source stores. Absence may mean deletion.
export async function unionCandidate(leftRaw,rightRaw,acknowledged=false){
 if(acknowledged!==true)throw Error('Cần xác nhận giữ mọi bản ghi chỉ xuất hiện ở một phía.');
 const plan=await compareBundles(leftRaw,rightRaw);if(plan.conflicts.length||plan.blockers.length)throw Error('Còn xung đột hoặc tham chiếu lỗi; không tạo bản hợp nhất.');
 const raw=await buildBundle(plan.parts);if(new Blob([raw]).size>SYNC_LIMIT)throw Error('Bản hợp nhất vượt 64 MiB; không tạo gói ứng viên.');const check=await readBundle(raw);if(check.missing.length||check.active)throw Error('Bản hợp nhất không đạt kiểm tra tham chiếu.');return raw;
}
// Password-encrypted transport envelope; independent of Backup JSON v1.0.
// Fixed v1 parameters, authenticated header, no external crypto library.
const MAGIC=new TextEncoder().encode('PKOSYNC1'),SALT=16,IV=12,TAG=16,HEADER=MAGIC.length+SALT+IV;
export const ENCRYPT_LIMIT=32*1048576;
export const ENVELOPE_LIMIT=ENCRYPT_LIMIT+HEADER+TAG;
const encoder=new TextEncoder();
function checkPassword(p){if(typeof p!=='string'||[...p].length<12||p.length>1024)throw Error('Mật khẩu cần ít nhất 12 ký tự và không quá 1024 đơn vị UTF-16; nên dùng cụm mật khẩu dài, ngẫu nhiên.');}
async function key(p,salt,usage){checkPassword(p);const material=await crypto.subtle.importKey('raw',encoder.encode(p),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},material,{name:'AES-GCM',length:256},false,[usage]);}
export async function encryptBundle(raw,password){checkPassword(password);if(typeof raw!=='string'||raw.length>ENCRYPT_LIMIT)throw Error('Gói mã hóa vượt 32 MiB.');const plain=encoder.encode(raw);if(plain.length>ENCRYPT_LIMIT)throw Error('Gói mã hóa vượt 32 MiB.');await readBundle(raw);const header=new Uint8Array(HEADER);header.set(MAGIC);header.set(crypto.getRandomValues(new Uint8Array(SALT)),MAGIC.length);header.set(crypto.getRandomValues(new Uint8Array(IV)),MAGIC.length+SALT);const k=await key(password,header.slice(MAGIC.length,MAGIC.length+SALT),'encrypt');const cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:header.slice(-IV),additionalData:header,tagLength:128},k,plain));const out=new Uint8Array(header.length+cipher.length);out.set(header);out.set(cipher,header.length);return out;}
export async function decryptBundle(bytes,password){checkPassword(password);if(!(bytes instanceof Uint8Array)||bytes.length<HEADER+TAG||bytes.length>ENVELOPE_LIMIT||!MAGIC.every((v,i)=>bytes[i]===v))throw Error('Không phải gói PKO mã hóa v1 hợp lệ.');const header=bytes.slice(0,HEADER);const k=await key(password,header.slice(MAGIC.length,MAGIC.length+SALT),'decrypt');let raw;try{const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:header.slice(-IV),additionalData:header,tagLength:128},k,bytes.slice(HEADER));raw=new TextDecoder('utf-8',{fatal:true}).decode(plain);}catch{throw Error('Không giải mã được: mật khẩu sai hoặc tệp đã thay đổi.');}await readBundle(raw);return raw;}
export {BUNDLE_LIMIT};

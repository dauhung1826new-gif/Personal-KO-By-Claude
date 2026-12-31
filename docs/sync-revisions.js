import {uuid} from './study-lock.js';
import {buildBundle,readBundle,TYPES,hashText} from './backup-bundle.js';
// Isolated protocol simulation. No storage, fetch, real identity or real server.
export const REVISION_LIMIT=16*1048576;
const TABLES={knowledge:['items','links'],attachments:['blobs','links'],workspace:['collections','reviews'],study:['tasks','notes','cards','sessions'],courses:['courses','chapters','exercises','attempts'],research:['projects','papers','evidence','journal']};
const keyFor=(type,table)=>type==='attachments'&&table==='blobs'?'hash':'id';
const equal=(a,b)=>{if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;const ak=Object.keys(a).sort(),bk=Object.keys(b).sort();return ak.length===bk.length&&ak.every((k,i)=>k===bk[i]&&equal(a[k],b[k]));};
const idOk=x=>typeof x==='string'&&x.length>0&&x.length<=240&&!/[\u0000-\u001f]/.test(x);
function index(rows,key){const out=new Map();for(const row of rows){const id=row?.[key];if(!idOk(id)||out.has(id))throw Error('ID thiếu hoặc trùng.');out.set(id,row);}return out;}
async function parse(raw){if(typeof raw!=='string'||raw.length>REVISION_LIMIT||new Blob([raw]).size>REVISION_LIMIT)throw Error('Mô phỏng giới hạn 16 MiB mỗi gói.');const r=await readBundle(raw);if(r.active||r.missing.length)throw Error('Có phiên học đang chạy hoặc tham chiếu không khớp.');const parts=Object.fromEntries(r.entries.map(e=>[e.type,JSON.parse(e.raw)]));for(const t of TYPES)for(const k of TABLES[t])index(parts[t][k],keyFor(t,k));return parts;}
const metadata=(obj,t)=>Object.fromEntries(Object.entries(obj).filter(([k])=>!TABLES[t].includes(k)&&!(t==='knowledge'&&['exportedAt','itemCount','linkCount'].includes(k))));
// Only whole records, no field-level merge. Any deletion of a base record is blocked
// until a separately designed tombstone/explicit confirmation policy exists.
export async function reconcileThreeWay(baseRaw,localRaw,remoteRaw){
 const [base,local,remote]=await Promise.all([baseRaw,localRaw,remoteRaw].map(parse));
 const parts=Object.create(null),groups=[],issues=[];
 for(const t of TYPES){const result={...base[t]};if(!equal(metadata(base[t],t),metadata(local[t],t))||!equal(metadata(base[t],t),metadata(remote[t],t)))issues.push({type:t,table:'metadata',id:'metadata',reason:'METADATA_CHANGED'});
  for(const table of TABLES[t]){const k=keyFor(t,table),b=index(base[t][table],k),l=index(local[t][table],k),r=index(remote[t][table],k),rows=[],g={type:t,table,unchanged:0,local:0,remote:0,both:0,blocked:0};
   for(const id of new Set([...b.keys(),...l.keys(),...r.keys()])){const x=b.get(id),y=l.get(id),z=r.get(id);let chosen,kind,reason;
    if(x!==undefined&&(y===undefined||z===undefined))reason='DELETION_REQUIRES_POLICY';
    else if(equal(y,z)){chosen=y;kind=equal(x,y)?'unchanged':'both';}
    else if(equal(x,y)){chosen=z;kind='remote';}
    else if(equal(x,z)){chosen=y;kind='local';}
    else reason=x===undefined?'CONCURRENT_ID_COLLISION':'CONCURRENT_EDIT';
    if(reason){g.blocked++;issues.push({type:t,table,id,reason});continue;}g[kind]++;if(chosen!==undefined)rows.push(chosen);
   }result[table]=rows;groups.push(g);
  }if(t==='knowledge'){result.itemCount=result.items.length;result.linkCount=result.links.length;result.exportedAt=new Date().toISOString();}parts[t]=result;
 }
 if(issues.length)return {groups,issues,candidate:null};
 try{const candidate=await buildBundle(parts);await parse(candidate);return {groups,issues,candidate};}catch(e){return {groups,issues:[{type:'bundle',table:'validation',id:'candidate',reason:'OUTPUT_INVALID',detail:String(e.message).slice(0,300)}],candidate:null};}
}
const digest=/^[a-f0-9]{64}$/;
const headHash=({session,revision,parent,digest})=>hashText(JSON.stringify([session,revision,parent,digest]));
async function makeHead(session,revision,parent,raw){const h={session,revision,parent,digest:await hashText(raw)};return {...h,hash:await headHash(h),raw};}
const copy=h=>({...h});
export async function verifyHead(h,previous=null){if(!h||!idOk(h.session)||!Number.isSafeInteger(h.revision)||h.revision<1||!digest.test(h.digest)||!digest.test(h.hash)||(h.revision===1?h.parent!==null:!digest.test(h.parent)))throw Error('REVISION_INVALID');await parse(h.raw);if(await hashText(h.raw)!==h.digest||await headHash(h)!==h.hash)throw Error('REVISION_HASH_MISMATCH');if(previous){if(h.session!==previous.session||h.revision<previous.revision||(h.revision===previous.revision&&h.hash!==previous.hash))throw Error('REVISION_ROLLBACK_OR_FORK');if(h.revision>previous.revision+1)throw Error('REVISION_GAP_UNVERIFIED');if(h.revision===previous.revision+1&&h.parent!==previous.hash)throw Error('REVISION_PARENT_MISMATCH');}return copy(h);}
// In-memory authority: single owner capability for simulation, not production auth.
// A synchronous final CAS after all async validation prevents same-revision races.
export async function createMockAuthority(initialRaw){await parse(initialRaw);const session=uuid(),token=uuid();let current=await makeHead(session,1,null,initialRaw);const receipts=new Map();
 const authorize=t=>{if(t!==token)throw Error('UNAUTHORIZED_MOCK');};
 return {token,read(t){authorize(t);return copy(current);},async commit(t,{expectedRevision,expectedHash,operationId,raw}={}){authorize(t);if(!idOk(operationId)||!Number.isSafeInteger(expectedRevision)||expectedRevision<1||!digest.test(expectedHash))throw Error('INVALID_COMMIT');await parse(raw);const requestDigest=await hashText(JSON.stringify([expectedRevision,expectedHash,await hashText(raw)]));
  const prior=()=>{const seen=receipts.get(operationId);if(!seen)return null;if(seen.requestDigest!==requestDigest)throw Error('OPERATION_ID_REUSED');return {...seen.receipt,replayed:true};};
  const cas=()=>{if(current.revision!==expectedRevision||current.hash!==expectedHash)throw Error('STALE_REVISION');if(receipts.size>=64)throw Error('MOCK_COMMIT_LIMIT');};
  let replay=prior();if(replay)return replay;cas();const snapshot=current;const plan=await reconcileThreeWay(snapshot.raw,snapshot.raw,raw);if(!plan.candidate)throw Error('UNSAFE_COMMIT: '+plan.issues[0]?.reason);const next=await makeHead(session,snapshot.revision+1,snapshot.hash,raw);
  replay=prior();if(replay)return replay;cas();current=next;const receipt={revision:next.revision,hash:next.hash};receipts.set(operationId,{requestDigest,receipt});return {...receipt,replayed:false};
 }};
}
// A complete two-client exercise. Stale local writes cannot replace remote writes.
export async function simulateSync(base,local,remote){const authority=await createMockAuthority(base),{token}=authority;const initial=await verifyHead(authority.read(token));const submit=(h,raw,operationId)=>authority.commit(token,{expectedRevision:h.revision,expectedHash:h.hash,operationId,raw});
 // Detect unsafe deletes/metadata before any simulated write. No real data is ever written.
 const plan=await reconcileThreeWay(base,local,remote);let remoteHead,remoteBlocked=null;
 try{await submit(initial,remote,'remote');remoteHead=await verifyHead(authority.read(token),initial);}catch(e){remoteBlocked=e.message;}
 if(remoteBlocked)return {plan,remoteBlocked,staleRejected:false,finalRevision:initial.revision,candidate:null};
 let staleRejected=false;try{await submit(initial,local,'stale-local');}catch(e){if(e.message!=='STALE_REVISION')throw e;staleRejected=true;}
 if(!staleRejected)throw Error('STALE_WRITE_NOT_REJECTED');if(!plan.candidate)return {plan,remoteBlocked:null,staleRejected,finalRevision:remoteHead.revision,candidate:null};
 await submit(remoteHead,plan.candidate,'rebased-local');const final=await verifyHead(authority.read(token),remoteHead);return {plan,remoteBlocked:null,staleRejected,finalRevision:final.revision,candidate:final.raw};
}

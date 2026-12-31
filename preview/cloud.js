// Mã hóa trên máy và đọc/ghi một tệp trong repo GitHub riêng tư.
const enc=new TextEncoder(),dec=new TextDecoder();
const MAGIC=[83,84,84,49];
export const DATA_PATH='so-thong-thai.enc';
export async function deriveKey(passphrase,salt){
 const raw=await crypto.subtle.importKey('raw',enc.encode(passphrase.normalize('NFC')),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
const pipe=async(bytes,stream)=>new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export async function seal(text,key,salt){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const body=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,await pipe(enc.encode(text),new CompressionStream('gzip'))));
 const out=new Uint8Array(32+body.length);out.set(MAGIC);out.set(salt,4);out.set(iv,20);out.set(body,32);return out;
}
export function saltOf(bytes){if(bytes.length<48||MAGIC.some((v,i)=>bytes[i]!==v))throw Error('Tệp đồng bộ không đúng định dạng.');return bytes.slice(4,20);}
export async function open(bytes,key){
 saltOf(bytes);let plain;
 try{plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(20,32)},key,bytes.slice(32));}catch{throw Error('Sai mật khẩu đồng bộ, hoặc tệp trên GitHub bị hỏng.');}
 return dec.decode(await pipe(plain,new DecompressionStream('gzip')));
}
export function toBase64(bytes){let s='';for(let i=0;i<bytes.length;i+=0x4000)s+=String.fromCharCode(...bytes.subarray(i,i+0x4000));return btoa(s);}
export const fromBase64=s=>Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0));
export class Conflict extends Error{}
export function github({repo,token},fetcher=(...a)=>fetch(...a)){
 if(!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repo))throw Error('Tên repo dạng: tên-tài-khoản/tên-repo');
 async function call(path,options={}){
  const res=await fetcher('https://api.github.com/repos/'+repo+path,{...options,cache:'no-store',credentials:'omit',headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,...options.headers}});
  if(res.status===401)throw Error('Mã truy cập sai hoặc đã hết hạn. Tạo mã mới rồi bật lại đồng bộ.');
  if(res.status===403||res.status===429)throw Error('GitHub từ chối: mã thiếu quyền Contents (Read and write), hoặc gọi quá nhiều, thử lại sau.');
  return res;
 }
 const ok=res=>{if(!res.ok)throw Error('GitHub báo lỗi '+res.status+'.');return res.json();};
 return {
  async check(){const res=await call('');if(res.status===404)throw Error('Không thấy repo. Kiểm tra tên repo và quyền của mã.');const info=await ok(res);if(info.private!==true)throw Error('Repo này đang công khai. Hãy dùng repo riêng tư để giữ dữ liệu.');},
  async sha(){const res=await call('/contents/'+DATA_PATH);return res.status===404?null:(await ok(res)).sha;},
  async read(sha){return fromBase64((await ok(await call('/git/blobs/'+sha))).content);},
  async write(bytes,sha){const res=await call('/contents/'+DATA_PATH,{method:'PUT',body:JSON.stringify({message:'Đồng bộ Sổ Thông Thái',content:toBase64(bytes),...(sha&&{sha})})});
   if(res.status===409||res.status===422)throw new Conflict('Máy khác vừa ghi.');
   if(res.status===404)throw Error('Mã truy cập không ghi được vào repo (cần Contents: Read and write).');
   return (await ok(res)).content.sha;}
 };
}

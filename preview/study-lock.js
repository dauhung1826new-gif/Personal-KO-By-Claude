export const uuid=()=>crypto.randomUUID?.()??'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{
 const n=crypto.getRandomValues(new Uint8Array(1))[0]&15;
 return (c==='x'?n:(n&3)|8).toString(16);
});
// Web Locks may be absent on private HTTP. All app writes then use the same
// exclusive IndexedDB transaction on a dedicated store, never the PKO database.
let opening;
export async function localLock(fn){
 opening??=new Promise((resolve,reject)=>{
  const r=indexedDB.open('pko-study-coordination-v1',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('lock');
  r.onsuccess=()=>resolve(r.result);
  r.onerror=()=>reject(r.error);
 });
 const db=await opening;
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('lock','readwrite'),store=tx.objectStore('lock');
  let end=false,result,error;
  tx.onabort=()=>reject(tx.error||Error('Khóa ghi đã dừng.'));
  tx.oncomplete=()=>error?reject(error):resolve(result);
  function hold(){if(!end)store.get('study').onsuccess=hold;}
  store.get('study').onsuccess=()=>{
   hold();
   Promise.resolve().then(fn).then(v=>{result=v;end=true;},e=>{error=e;end=true;});
  };
 });
}

// Executes the real client module in an independent Node worker. Minimal DOM
// and storage adapters; not a browser, Web Locks or IndexedDB test.
import {parentPort,workerData} from 'node:worker_threads';
import {setupLink} from '../../preview/study-link.js';
import {readCourses,createCourse,editCourse,createChapter,addExercise,recordAttempt,updateChapter} from '../../preview/courses.js';
import {readStudy,addTask} from '../../preview/study.js';
class Store{
 constructor(data={}){this.map=new Map(Object.entries(data));}
 getItem(k){return this.map.get(k)??null;}
 setItem(k,v){this.map.set(k,String(v));}
 removeItem(k){this.map.delete(k);}
 dump(){return Object.fromEntries(this.map);}
}
class Elem{
 constructor(){this.textContent='';this.value='';this.children=[];this.hidden=false;this.disabled=false;}
 append(...x){this.children.push(...x);}
 replaceChildren(...x){this.children=x;}
 toggleAttribute(){}
}
const els=new Map(),get=id=>{if(!els.has(id))els.set(id,new Elem());return els.get(id);};
Object.assign(globalThis,{
 localStorage:new Store(workerData.local),sessionStorage:new Store(workerData.session),
 document:{getElementById:get,createElement:()=>new Elem(),addEventListener(){},hidden:false},
 window:{addEventListener(){}},location:{hostname:'127.0.0.1'},confirm:()=>true
});
let offline=false,drop=false,dropped=0;
const realFetch=globalThis.fetch;
globalThis.fetch=async(url,opt)=>{
 if(offline)throw new TypeError('network unavailable');
 const r=await realFetch(workerData.origin+url,{...opt,headers:{...opt.headers,Origin:workerData.origin}});
 if(drop&&url==='/study/write'&&r.ok){drop=false;dropped++;await r.arrayBuffer();throw new TypeError('lost response after commit');}
 return r;
};
let pending=Promise.resolve();
const lock=fn=>{const next=pending.then(fn);pending=next.catch(()=>{});return next;};
const link=setupLink({repo:{exclusive:lock},getSnapshot:()=>({items:[]}),openReader(){},refresh(){},isReady:()=>true,redraw(){}});
link.start();
const status=()=>({label:get('slState').textContent,error:get('slError').textContent,courses:readCourses(localStorage),study:readStudy(localStorage),local:localStorage.dump(),session:sessionStorage.dump(),dropped,conflicts:get('slConflicts').children.length});
const mutate=async(kind,args,base)=>{
 await lock(()=>{const prev=readCourses(localStorage);
 const next={createCourse,editCourse,createChapter,addExercise,recordAttempt,updateChapter}[kind](prev,...args);
 link.writeCourses(prev,next,kind==='editCourse'||kind==='updateChapter'?base:undefined,kind==='recordAttempt'?base:undefined);
 });
};
function buttons(el){return [...(typeof el.onclick==='function'?[el]:[]),...el.children.flatMap(buttons)];}
parentPort.on('message',async({id,action,args=[]})=>{
 try{
  if(action==='join'){get('slRole').value=args[0];get('slPin').value=args[1];await get('slJoin').onsubmit({preventDefault(){}});}
  if(action==='pause')await get('slPause').onclick();
  if(action==='edit')await mutate(...args);
  if(action==='task')await lock(()=>{const prev=readStudy(localStorage);link.write(prev,addTask(prev,...args));});
  if(action==='offline')offline=args[0];
  if(action==='drop')drop=true;
  if(action==='sync')await get('slNow').onclick();
  if(action==='choose'){buttons(get('slConflicts'))[args[0]].onclick();await pending;}
  parentPort.postMessage({id,data:status()});
 }catch(e){parentPort.postMessage({id,error:e.message});}
});

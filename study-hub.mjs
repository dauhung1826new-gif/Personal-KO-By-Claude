// The log is the durable authority. Replaying it rebuilds rows, receipts and both
// original values of every conflict. Pairing credentials live only in memory.
import fs from 'node:fs';
import {createHash,randomBytes,randomInt} from 'node:crypto';
import {emptyCourses} from './preview/courses.js';
import {courseTables,latestFor,selectAttempt} from './preview/course-link-protocol.js';
import {emptyStudy} from './preview/study.js';
import {check,key,same,record,equivalent,put,sameCard,verifyReview} from './preview/study-protocol.js';
const roles=['laptop','phone'];
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const exact=(x,names)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===names.length&&names.every(n=>Object.hasOwn(x,n));
const max=12*1024*1024;
function persist(path,body){
 const raw=JSON.stringify({format:'PKO-COURSE-SYNC-1',body,sha256:digest(body)});
 check(Buffer.byteLength(raw)<=max,'Phiên mẫu đã đầy. Hàng chờ vẫn được giữ.');
 const part=path+'.'+randomBytes(8).toString('hex')+'.tmp';
 let fd,created=false;
 try{
  fd=fs.openSync(part,'wx',0o600);created=true;
  fs.writeFileSync(fd,raw);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
  fs.renameSync(part,path);created=false;
 }finally{
  if(fd!==undefined)fs.closeSync(fd);
  if(created)fs.unlinkSync(part);
 }
}
export function hub(path){
 let body={sid:randomBytes(16).toString('hex'),events:[]};
 if(fs.existsSync(path)){
  const st=fs.lstatSync(path);
  check(st.isFile()&&st.size<=max);
  const data=JSON.parse(fs.readFileSync(path,'utf8'));
  check(data.format==='PKO-COURSE-SYNC-1'&&data.sha256===digest(data.body)&&
   /^[a-f0-9]{32}$/.test(data.body.sid)&&Array.isArray(data.body.events),'Nhật ký lỗi. Giữ nguyên tệp để kiểm tra.');
  body=data.body;
 }else persist(path,body);
 const sid=body.sid, receipts=new Map(),owners=new Map(),ratings=new Map(),tokens=new Map();
 let rows={...emptyStudy(),...Object.fromEntries(courseTables.map(t=>[t,emptyCourses()[t]]))},versions=[],rev=0;
 function apply(role,op,replay=false){
  check(roles.includes(role)&&op?.sid===sid&&typeof op.id==='string'&&/^[a-f0-9-]{36}$/.test(op.id));
  const fingerprint=digest({role,op}),seen=receipts.get(op.id);
  if(seen){
   check(!replay&&seen.fingerprint===fingerprint,'Mã thao tác đã dùng với nội dung khác.');
   return {...seen.receipt,repeated:true};
  }
  const revision=rev+1;
  let next=rows,history=versions,ownerKey,outcome,chosenRating,chosenOwner;
  if(op.kind==='edit'){
   check(exact(op,['sid','id','kind','table','before','after',...(op.table==='cards'?['review']:op.table==='attempts'?['baseAttempt']:[])]));
   const table=op.table,after=record(table,op.after);
   const before=op.before===null?null:record(table,op.before);
   check(!before||before.id===after.id&&(table!=='notes'||before.dateAdded===after.dateAdded));
   const current=rows[table].find(x=>x.id===after.id)??null;
   const k=key(table,table==='attempts'?after.exerciseId:after.id);
   if(table==='cards'){
    check(!current||sameCard(current,after),'ID thẻ trùng nhưng khác nội dung hoặc nguồn.');
    verifyReview(before,after,op.review);
    chosenRating=op.review.steps.at(-1)?.rating??null;
   }
   check(table!=='notes'||!current||current.dateAdded===after.dateAdded,'Sai tài liệu gốc.');
   check(!versions.some(x=>x.key===k&&!x.choice),'Mục đang xung đột. Chọn bản trước.');
   if(table==='attempts'){
    check(before===null,'Lượt làm chỉ được thêm.');
    check(op.baseAttempt===null||rows.attempts.some(a=>a.id===op.baseAttempt&&a.exerciseId===after.exerciseId),'Lượt làm gốc không khớp.');
    if(current){check(equivalent(table,current,after),'ID lượt làm trùng nhưng nội dung khác.');outcome='same';}
    else{
     const latest=latestFor(rows,after.exerciseId);
     next=put(rows,table,after);
     if((latest?.id??null)===op.baseAttempt){ownerKey=k;outcome='saved';}
     else{
      check(latest,'Thiếu lượt làm gốc.');
      next=selectAttempt(next,latest,after,'first');
      history=[...versions,{revision,key:k,table,first:latest,second:after,from:owners.get(k),by:role,choice:null}];
      outcome='conflict';
     }
    }
   }else if(equivalent(table,current,after))outcome='same';
   else if(equivalent(table,current,before)){
    next=put(rows,table,after);ownerKey=k;outcome='saved';
   }else{
    check(current,'Thiếu bản gốc. Đã dừng để tránh ghi đè.');
    // Reject an invalid alternative before offering a choice.
    if(courseTables.includes(table))put(rows,table,after);
    history=[...versions,{revision,key:k,table,first:current,second:after,from:owners.get(k),by:role,choice:null,
     ...(table==='cards'?{ratings:{first:ratings.get(k)??null,second:chosenRating}}:{})}];
    outcome='conflict';
   }
  }else{
   check(exact(op,['sid','id','kind','revision','choice'])&&op.kind==='resolve'&&['first','second'].includes(op.choice));
   const c=versions.find(x=>x.revision===op.revision);
   check(c&&!c.choice,'Đã có lựa chọn hoặc xung đột không còn hiệu lực.');
   next=c.table==='attempts'?selectAttempt(rows,c.first,c.second,op.choice):put(rows,c.table,c[op.choice]);ownerKey=c.key;
   chosenOwner=op.choice==='first'?c.from:c.by;
   chosenRating=c.ratings?.[op.choice];
   history=versions.map(v=>v===c?{...c,choice:op.choice,resolvedBy:role}:v);outcome='resolved';
  }
  if(!replay){
   const proposed={sid,events:[...body.events,{role,op}]};
   persist(path,proposed);body=proposed;
  }
  rev=revision;rows=next;versions=history;
  if(ownerKey){
   owners.set(ownerKey,chosenOwner??role);
   if(chosenRating!==undefined)ratings.set(ownerKey,chosenRating);
  }
  const receipt={id:op.id,revision,outcome};
  receipts.set(op.id,{fingerprint,receipt});return receipt;
 }
 for(const event of body.events)apply(event.role,event.op,true);
 const view=()=>({sid,rev,tasks:rows.tasks,notes:rows.notes,cards:rows.cards,...Object.fromEntries(courseTables.map(t=>[t,rows[t]])),versions,joined:[...tokens.keys()]});
 const code=String(randomInt(100000000)).padStart(8,'0');
 let until=0,attempts=0;
 function api(route,body,auth){
  if(route==='/study/join'){
   if(Date.now()>until){until=Date.now()+60000;attempts=0;}
   if(++attempts>12)return [429,{error:'Chờ một phút trước khi ghép lại.'}];
   if(!exact(body,['code','role'])||body.code!==code||!roles.includes(body.role))return [401,{error:'Kiểm tra lại mã và vai thiết bị.'}];
   const token=randomBytes(24).toString('hex');tokens.set(body.role,token);
   return [200,{token,state:view()}];
  }
  const role=roles.find(r=>tokens.has(r)&&auth==='Bearer '+tokens.get(r));
  if(!role)return [401,{error:'Nhập mã mới từ laptop để tiếp tục. Hàng chờ vẫn được giữ.'}];
  if(route==='/study/state'&&exact(body,[]))return [200,{state:view()}];
  if(route==='/study/write'){
   try{return [200,{receipt:apply(role,body),state:view()}];}
   catch(e){return e.code?[503,{error:'Chưa ghi được nhật ký. Sẽ thử lại.'}]:[409,{error:e.message,state:view()}];}
  }
  return [400,{error:'Sai yêu cầu.'}];
 }
 return {api,code,rev,view};
}
export async function serveStudy(req,res,headers,authority,origin){
 const answer=(status,obj)=>{if(!res.destroyed){res.writeHead(status,{...headers,'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj));}};
 if(req.headers.origin!==origin||req.headers['content-type']!=='application/json')return answer(403,{error:'Sai địa chỉ hoặc kiểu yêu cầu.'});
 const size=Number(req.headers['content-length']);
 if(!Number.isInteger(size)||size<2||size>262144)return answer(413,{error:'Dung lượng thao tác không hợp lệ.'});
 try{
  let length=0;const chunks=[];
  for await(const part of req){length+=part.length;if(length>size)throw Error();chunks.push(part);}
  if(length!==size)throw Error();
  const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
  answer(...authority.api(req.url,data,req.headers.authorization));
 }catch{answer(400,{error:'Không đọc được yêu cầu.'});}
}

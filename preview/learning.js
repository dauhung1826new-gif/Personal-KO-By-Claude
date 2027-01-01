// Ôn cách quãng, nhìn lại tuần và việc áp dụng. Chỉ tính toán, không đụng giao diện.
import {rediscover,validateWorkspace} from './workspace.js';
import {visibleTags} from './capture.js';

export const STEPS=[1,3,7,14,30,60];
export const DAY=86400000;
export const localDay=t=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(t);
const daysBetween=(from,to)=>Math.round((Date.parse(localDay(to))-Date.parse(localDay(from)))/DAY);
const levelOf=r=>Number.isInteger(r?.level)?r.level:1;

// Đến lượt: mục lưu từ hôm trước chưa ôn lần nào, hoặc đã đủ số ngày theo bậc.
export function dueForReading(items,workspace,now=Date.now()){
 const seen=new Map(workspace.reviews.map(r=>[r.id,r])),today=localDay(now);
 return rediscover(items,workspace).filter(i=>{const r=seen.get(i.id);return r?daysBetween(r.at,now)>=STEPS[levelOf(r)]:i.dateAdded<today;});
}
// Nhớ thì giãn xa dần, chưa nhớ thì mai gặp lại.
export function rate(workspace,item,remembered,at){
 const old=workspace.reviews.find(r=>r.id===item.id);
 const level=!remembered?0:old?Math.min(levelOf(old)+1,STEPS.length-1):1;
 return {days:STEPS[level],workspace:validateWorkspace({...workspace,reviews:[...workspace.reviews.filter(r=>r.id!==item.id),{id:item.id,dateAdded:item.dateAdded,at,level}]})};
}

const actions=w=>w.actions||[];
export const openActions=w=>actions(w).filter(a=>!a.done&&!a.removed);
export function addAction(w,id,item,text,at){
 text=String(text).trim().slice(0,300);if(!text)throw Error('Viết ngắn gọn việc bạn muốn thử.');
 return validateWorkspace({...w,actions:[...actions(w),{id,itemId:item.id,itemTitle:String(item.title).slice(0,200),text,created:at,tries:[],done:false,removed:false}]});
}
const change=(w,id,fn)=>validateWorkspace({...w,actions:actions(w).map(a=>a.id===id?fn(a):a)});
export const tryAction=(w,id,at)=>change(w,id,a=>a.tries.some(t=>localDay(t)===localDay(at))?a:{...a,tries:[...a.tries,at].slice(-400)});
export const finishAction=(w,id)=>change(w,id,a=>({...a,done:true}));
export const removeAction=(w,id)=>change(w,id,a=>({...a,removed:true}));

// 7 ngày gần nhất, tính cả hôm nay.
export function weekSummary(items,workspace,now=Date.now()){
 const from=localDay(now-6*DAY),within=t=>localDay(t)>=from&&localDay(t)<=localDay(now);
 const saved=items.filter(i=>i.dateAdded>=from).sort((a,b)=>String(b.dateAdded).localeCompare(String(a.dateAdded)));
 const count=new Map();for(const i of saved)for(const t of visibleTags(i))count.set(t,(count.get(t)||0)+1);
 const live=actions(workspace).filter(a=>!a.removed);
 return {saved,reviewed:workspace.reviews.filter(r=>within(r.at)).length,tries:live.reduce((n,a)=>n+a.tries.filter(within).length,0),topics:[...count].sort((a,b)=>b[1]-a[1]).slice(0,5)};
}
export function weekText(s){
 return ['Nhìn lại 7 ngày',`Đã lưu ${s.saved.length} điều, xem lại ${s.reviewed} mục, thử áp dụng ${s.tries} lần.`,
  ...(s.topics.length?['Chủ đề: '+s.topics.map(([t,n])=>`#${t} (${n})`).join(', ')]:[]),...s.saved.slice(0,30).map(i=>'- '+i.title)].join('\n');
}

// Kho trích dẫn. Giống việc áp dụng: bỏ là đánh dấu, để máy bản cũ không làm mất.
const quotes=w=>w.quotes||[];
export const liveQuotes=w=>quotes(w).filter(q=>!q.removed).sort((a,b)=>b.created-a.created);
export function addQuote(w,id,item,text,at){
 text=String(text).replace(/\n{3,}/g,'\n\n').trim();
 if(!text)throw Error('Bôi đen hoặc dán câu muốn giữ.');
 if(text.length>2000)throw Error('Trích dẫn dài quá 2.000 ký tự, hãy chọn đoạn ngắn hơn.');
 if(liveQuotes(w).some(q=>q.itemId===item.id&&q.text===text))throw Error('Câu này đã có trong kho.');
 return validateWorkspace({...w,quotes:[...quotes(w),{id,itemId:item.id,itemTitle:String(item.title).slice(0,200),text,created:at,removed:false}]});
}
export const removeQuote=(w,id)=>validateWorkspace({...w,quotes:quotes(w).map(q=>q.id===id?{...q,removed:true}:q)});

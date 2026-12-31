import {visibleTags} from './capture.js';
import {fold as baseFold,sameRef} from './workspace.js';
export const SCOPES=['all','document','study','course','research','workspace'];
export const PAGE_SIZE=25;
export const MAX_QUERY=160;
const scopeLabels={document:'Tài liệu',study:'Học tập',course:'Môn học',research:'Nghiên cứu',workspace:'Kết nối & bộ sưu tập'};
const evidenceStatus={checked:'Đã đối chiếu',unverified:'Chưa đối chiếu',superseded:'Lịch sử · đã thay thế'};
const paperStatus={queued:'Chờ đọc',reading:'Đang đọc',extracted:'Đã trích xuất',excluded:'Đã loại (giữ hồ sơ)'};
const join=(...v)=>v.filter(x=>x!==null&&x!==undefined&&x!=='').join(' · ');
const asText=v=>String(v??'');
// Recompose Hangul after accent folding: 가 must not match 각.
const fold=v=>baseFold(v).normalize('NFC');
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('vi',{granularity:'grapheme'}):null;
function* clusters(text){if(segmenter){for(const x of segmenter.segment(text))yield {part:x.segment,index:x.index};}else for(const m of text.matchAll(/[\u1100-\u115f]+[\u1160-\u11a7]+[\u11a8-\u11ff]*\p{M}*|[^\p{M}]\p{M}*|\p{M}+/gu))yield {part:m[0],index:m.index};}
export function queryTerms(query){
 const q=asText(query).trim();
 if(q.length>MAX_QUERY)throw Error('Tìm tối đa 160 ký tự.');
 const tokens=[...new Set(fold(q).split(/\s+/u).filter(Boolean))];
 if(tokens.length>12)throw Error('Tìm tối đa 12 từ một lượt.');
 return tokens;
}
// Find literal, accent-insensitive matches and map decomposed UTF-16 offsets to
// the exact, unmodified source. Never inject markup from source content.
export function findTextRanges(source,term,limit=200){
 source=asText(source);const needle=fold(term).trim();
 if(!needle||!source)return {ranges:[],truncated:false};
 const normalized=fold(source),positions=[];
 let pos=0;
 while(positions.length<=limit){
  const i=normalized.indexOf(needle,pos);if(i<0)break;
  positions.push([i,i+needle.length]);pos=i+needle.length;
 }
 const truncated=positions.length>limit;
 if(truncated)positions.pop();
 if(!positions.length)return {ranges:[],truncated:false};
 const ranges=[];let n=0,p=0,start=null;
 for(const m of clusters(source)){
  const part=fold(m.part),end=n+part.length;
  // If contextual case folding differs, do not claim an exact source span.
  if(normalized.slice(n,end)!==part)return {ranges:[],truncated:false};
  while(p<positions.length&&positions[p][0]<end){
   if(start===null)start=m.index;
   if(positions[p][1]>end)break;
   const r={start,end:m.index+m.part.length};
   const prev=ranges.at(-1);
   if(prev&&r.start<prev.end)prev.end=Math.max(prev.end,r.end);else ranges.push(r);
   p++;start=null;
  }
  n=end;if(p===positions.length)break;
 }
 return {ranges,truncated};
}
export function matchingSnippet(source,terms,size=210){
 const text=asText(source),normalized=fold(text);
 let term='',first=Infinity;
 for(const t of terms){const i=normalized.indexOf(t);if(i>=0&&i<first){first=i;term=t;}}
 const hit=term?findTextRanges(text,term,1).ranges[0]:null;
 let start=hit?Math.max(0,hit.start-55):0,end=Math.min(text.length,start+size);
 // Avoid splitting surrogate pairs (e.g. emoji).
 if(start>0&&/[\uDC00-\uDFFF]/.test(text[start]))start--;
 if(end<text.length&&/[\uDC00-\uDFFF]/.test(text[end]))end++;
 return (start?'…':'')+text.slice(start,end)+(end<text.length?'…':'');
}
function* records({items=[],links=[],study, courses,research,workspace}){
 const byId=new Map(items.map(i=>[i.id,i]));
 const bound=r=>{const i=r&&byId.get(r.id);return i&&sameRef(r,i)?i:null;};
 const docTarget=(i,section='source')=>i?{kind:'reader',id:i.id,dateAdded:i.dateAdded,section}:null;
 const r=(scope,kind,id,title,meta,body,target,sourceText='')=>({scope,kind,id,title:asText(title),meta:asText(meta),body:asText(body),target,sourceText:asText(sourceText)});
 for(const i of items)yield r('document','Tài liệu',i.id,i.title,join(i.author,i.domain,i.sourceUrl,...visibleTags(i)),i.rawContent,docTarget(i),i.rawContent);
 for(const n of study?.notes??[]){const i=bound(n);yield r('study','Ghi chú',n.id,i?.title??'Ghi chú · nguồn không khớp',i?'Ghi chú cá nhân':'Nguồn không khớp · giữ nguyên hồ sơ',n.text,docTarget(i,'note'));}
 for(const c of study?.cards??[]){const i=bound(c.source);yield r('study','Thẻ tự kiểm tra',c.id,c.question,join(i?.title??'Nguồn không khớp','Chỉ tìm câu hỏi'),'',docTarget(i,'card'));}
 for(const t of study?.tasks??[])yield r('study','Việc cần làm',t.id,t.text,join(t.day,t.done?'Đã hoàn thành':'Chưa hoàn thành'),'',{kind:'home'});
 const cs=new Map((courses?.courses??[]).map(c=>[c.id,c])),hs=new Map((courses?.chapters??[]).map(h=>[h.id,h]));
 for(const c of cs.values())yield r('course','Môn học',c.id,c.name,c.exam?'Thi '+c.exam:'',c.goal,{kind:'course',courseId:c.id});
 for(const h of hs.values())yield r('course','Chương',h.id,h.name,cs.get(h.courseId)?.name,h.goal,{kind:'course',courseId:h.courseId,chapterId:h.id});
 for(const e of courses?.exercises??[]){const h=hs.get(e.chapterId),i=bound(e.source);yield r('course','Bài luyện',e.id,e.question,join(cs.get(h?.courseId)?.name,h?.name,i?.title,e.source&&!i?'Nguồn không khớp':'','Chỉ tìm câu hỏi'),'',{kind:'exercise',id:e.id});}
 const projects=new Map((research?.projects??[]).map(p=>[p.id,p])),papers=new Map((research?.papers??[]).map(p=>[p.id,p]));
 for(const p of projects.values())yield r('research','Dự án',p.id,p.name,'',p.goal,{kind:'research',projectId:p.id});
 for(const p of papers.values())yield r('research','Bài báo',p.id,p.title,join(projects.get(p.projectId)?.name,p.authors,p.year,p.doi,paperStatus[p.status],p.source&&!bound(p.source)?'Nguồn không khớp':''),join(p.citation,p.notes),{kind:'research',projectId:p.projectId,paperId:p.id});
 for(const e of research?.evidence??[])yield r('research','Bằng chứng',e.id,e.topic,join(projects.get(e.projectId)?.name,papers.get(e.paperId)?.title,e.locator,evidenceStatus[e.status]),join(e.value,e.unit,e.context,e.method,e.limitations),{kind:'research',projectId:e.projectId,section:'evidence'});
 for(const j of research?.journal??[])yield r('research','Nhật ký nghiên cứu',j.id,j.title,join(projects.get(j.projectId)?.name,j.status==='open'?'Đang mở':'Đã đóng'),j.body,{kind:'research',projectId:j.projectId,section:'journal'});
 for(const c of workspace?.collections??[])yield r('workspace','Bộ sưu tập',c.id,c.name,join(c.members.length+' mục',...c.members.map(m=>bound(m)?.title??'Nguồn không khớp')),'',{kind:'collections'});
 for(const l of links){const a=byId.get(l.sourceId),b=byId.get(l.targetId);yield r('workspace','Kết nối',l.id,join(a?.title??l.sourceTitle,'↔',b?.title??l.targetTitle),join(l.relationshipType,l.isHypothesis?'Giả thuyết':'Nhận định'),l.commonality,docTarget(a));}
}
// In-memory only, run on explicit submit. No index file, network or persisted data.
// Retain lightweight match descriptors; paginate rendering, with exact total and stable ranking.
export function searchKnowledge(data,query,{scope='all',page=1}={}){
 if(!SCOPES.includes(scope))throw Error('Bộ lọc không hợp lệ.');
 const terms=queryTerms(query);
 if(!terms.length)return {total:0,page:1,pages:0,results:[]};
 const matched=[];
 for(const row of records(data)){
  if(scope!=='all'&&row.scope!==scope)continue;
  const title=fold(row.title),meta=fold(row.meta),body=fold(row.body);
  if(!terms.every(t=>title.includes(t)||meta.includes(t)||body.includes(t)))continue;
  const score=terms.reduce((n,t)=>n+(title.includes(t)?8:0)+(meta.includes(t)?3:0)+(body.includes(t)?1:0),0);
  matched.push({row,score});
 }
 matched.sort((a,b)=>b.score-a.score||a.row.title.localeCompare(b.row.title,'vi')||a.row.kind.localeCompare(b.row.kind)||a.row.id.localeCompare(b.row.id));
 const total=matched.length,pages=Math.ceil(total/PAGE_SIZE),actual=Math.max(1,Math.min(pages||1,Number.isSafeInteger(page)?page:1));
 return {total,pages,page:actual,results:matched.slice((actual-1)*PAGE_SIZE,actual*PAGE_SIZE).map(({row})=>{
  const matchingBody=terms.some(t=>fold(row.body).includes(t));
  const sourceTerm=row.sourceText?terms.find(t=>fold(row.sourceText).includes(t))??'':'';
  return {scope:row.scope,label:scopeLabels[row.scope],kind:row.kind,id:row.id,title:matchingSnippet(row.title,terms,200),meta:matchingSnippet(row.meta,terms,250),snippet:matchingBody?matchingSnippet(row.body,terms):'',target:row.target,sourceTerm};
 })};
}
// Use only explicit labels emitted by the existing OCR composer, not a guessed page.
export function quoteSelection(source,start,end){
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>source.length||start>=end)throw Error('Chọn đoạn văn bản hợp lệ.');
 const text=source.slice(start,end);
 if(!text.trim()||text.length>4000)throw Error('Chọn đoạn từ 1 đến 4.000 ký tự.');
 const markers=[...source.matchAll(/^\[[^\r\n]+?(?: · trang [1-9]\d*)? · (?:OCR|PDF text) — chưa xác minh\]$/gm)];
 const previous=markers.filter(m=>m.index+m[0].length<=start).at(-1);
 const crosses=markers.some(m=>m.index<end&&m.index+m[0].length>start);
 const label=previous&&!crosses?previous[0]:'';
 return {text,label};
}
export function appendQuote(draft,quote){
 const block='Trích từ văn bản đã lưu (chưa đối chiếu nguồn)'+(quote.label?'\n'+quote.label:'')+':\n'+quote.text;
 const result=draft+(draft?'\n\n':'')+block;
 if(result.length>20000)throw Error('Ghi chú vượt 20.000 ký tự. Chọn đoạn ngắn hơn.');
 return result;
}

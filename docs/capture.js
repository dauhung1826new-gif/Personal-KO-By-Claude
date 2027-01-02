import {uuid} from './study-lock.js';
export const INBOX='__pko_sc_inbox';
export const DOMAINS=['Tâm lý & Hành vi','Tư duy hệ thống & Trí tuệ','Kinh tế & Ra quyết định','Công nghệ & AI','Sức khỏe & Khoa học','Giao tiếp & Đạo đức','Quản trị & Năng suất','Chưa phân loại'];
export const RELATIONS=['Tương đồng','Bổ sung','Mâu thuẫn/Phản biện','Nhân quả','Nguyên lý chung - Ca cụ thể','Mô hình tư duy chung','Điều kiện biên'];
export const MAX_TEXT=200000, MAX_URL=4096;
const hosts={youtube:['youtube.com','www.youtube.com','m.youtube.com','youtu.be'],instagram:['instagram.com','www.instagram.com'],threads:['threads.net','www.threads.net','threads.com','www.threads.com'],facebook:['facebook.com','www.facebook.com','m.facebook.com','fb.watch'],tiktok:['tiktok.com','www.tiktok.com','vm.tiktok.com','vt.tiktok.com']};
const labels={youtube:'YouTube',instagram:'Instagram',threads:'Threads',facebook:'Facebook',tiktok:'TikTok',web:'Website'};
export function parseSource(value){
 const original=String(value??'').trim(); if(!original)return null;
 if(original.length>MAX_URL||/[\u0000-\u0020\u007f\\]/u.test(original))throw Error('URL quá dài hoặc chứa ký tự không hợp lệ.');
 let u;try{u=new URL(original)}catch{throw Error('Cần URL đầy đủ bắt đầu bằng http:// hoặc https://.');}
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Chỉ nhận URL HTTP(S) không chứa thông tin đăng nhập.');
 const platform=Object.keys(hosts).find(k=>hosts[k].includes(u.hostname))||'web';
 // Preserve input. Only known platform hosts, standard ports, specific routes and documented tracking patterns are canonicalized for candidate matching.
 let key=u.href;
 if(platform!=='web'&&!u.port){
  for(const k of [...u.searchParams.keys()])if(/^utm_(source|medium|campaign|term|content|id)$/i.test(k)||(platform==='facebook'&&k==='fbclid')||(platform==='instagram'&&k==='igsh')||(platform==='youtube'&&k==='si'))u.searchParams.delete(k);
  if(platform==='youtube'){
   let id=null;
   if(u.hostname==='youtu.be')id=/^\/([\w-]{11})\/?$/.exec(u.pathname)?.[1];
   else if(u.pathname==='/watch'&&u.searchParams.getAll('v').length===1)id=u.searchParams.get('v');
   else id=/^\/(?:shorts|live)\/([\w-]{11})\/?$/.exec(u.pathname)?.[1];
   if(id&&/^[\w-]{11}$/.test(id)){u.hostname='www.youtube.com';u.pathname='/watch';u.searchParams.delete('v');u.searchParams.set('v',id);}
  }
  if(platform==='instagram'&&/^\/(p|reel|tv)\/[\w-]+\/?$/.test(u.pathname)){u.hostname='www.instagram.com';u.pathname=u.pathname.replace(/\/?$/,'/');}
  // Do not reorder repeated or unknown query parameters: semantics may depend on order.
  if(platform==='youtube'&&u.pathname==='/watch'&&[...u.searchParams.keys()].every(k=>['v','t','start','list','index'].includes(k))&&new Set(u.searchParams.keys()).size===[...u.searchParams.keys()].length)u.searchParams.sort();
  key=u.href;
 }
 return {original,key,platform:labels[platform],hostname:new URL(original).hostname};
}
export const normText=t=>String(t??'').normalize('NFC').replace(/\r\n?/g,'\n');
export async function sha256(data){const bytes=typeof data==='string'?new TextEncoder().encode(data):data;const digest=await crypto.subtle.digest('SHA-256',bytes);return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');}
export function tokens(t){return new Set(normText(t).toLocaleLowerCase('vi').match(/[\p{L}\p{N}]+/gu)||[]);}
export function overlap(a,b){let n=0;for(const k of a)if(b.has(k))n++;return a.size+b.size-n?n/(a.size+b.size-n):0;}
export function topicTags(text){const out=[];for(const value of (Array.isArray(text)?text:String(text??'').split(','))){const tag=String(value).trim().normalize('NFC');if(!tag)continue;if(tag.toLowerCase().startsWith('__pko_sc_'))throw Error('Tên tag thuộc vùng dành riêng cho hệ thống.');if(tag.length>60)throw Error('Tag tối đa 60 ký tự.');if(!out.some(x=>x.toLocaleLowerCase('vi')===tag.toLocaleLowerCase('vi')))out.push(tag);}if(out.length>20)throw Error('Tối đa 20 tag.');return out;}
// Dòng đầu tiên có chữ thật, dùng làm tiêu đề cho ảnh chụp.
export function titleFromText(text){
 const line=String(text).split('\n').map(l=>l.replace(/\s+/g,' ').trim()).find(l=>/\p{L}{3,}/u.test(l)&&l.length>=8&&!l.startsWith('['));
 return line?line.slice(0,90):'';
}
export const FAV='__pko_sc_fav';
export const UNREAD='__pko_sc_unread';
export const visibleTags=item=>(Array.isArray(item.tags)?item.tags:[]).filter(t=>typeof t==='string'&&t!==INBOX&&t!==FAV&&t!==UNREAD);
export function buildItem(input,{id=uuid(),now=new Date()}={}){
 const kind=input.kind;if(!['url','text','note'].includes(kind))throw Error('Loại nguồn chưa được hỗ trợ.');
 const source=parseSource(input.url);if(kind==='url'&&!source)throw Error('Vui lòng dán URL.');
 const raw=String(input.content??'');if(raw.length>MAX_TEXT)throw Error('Văn bản vượt giới hạn 200.000 ký tự của bản mẫu.');
 if(!source&&!raw.trim())throw Error('Vui lòng nhập nội dung.');
 if(kind!=='url'&&!raw.trim())throw Error('Văn bản hoặc ghi chú cần có nội dung.');
 const title=String(input.title??'').trim()|| (source?`${source.platform} · ${source.hostname}${new URL(source.original).pathname}${new URL(source.original).search}`.slice(0,220):raw.trim().split(/\r?\n/)[0].slice(0,100));
 if(!title||title.length>240)throw Error('Tiêu đề tối đa 240 ký tự.');
 if(!DOMAINS.includes(input.domain))throw Error('Chọn một lĩnh vực.');
 const author=String(input.author??'').trim()||'Chưa xác định';if(author.length>200)throw Error('Tác giả quá dài.');
 return {id:`sc-${id}`,title,author,...(source?{sourceUrl:source.original}:{}),sourceType:kind,dateAdded: new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(now),domain:input.domain,purpose:'Tham khảo nhanh',complexity:'Cơ bản',estimatedReadingTimeMinutes:raw.trim()?Math.max(1,Math.ceil(raw.trim().split(/\s+/).length/200)):0,rawContent:raw,provenanceQuotes:[],level1:{mainThesis:'',whyItMatters:'',shouldReadDeepOrSkip:'Chỉ đọc khi cần áp dụng',recommendationReason:'',singleTakeaway:''},level2:{coreSummary:'',keyPoints:[],conceptsAndPrinciples:[],boundaryConditions:[],commonMisconceptions:[],whatCanBeSkipped:[]},level3:{argumentAnalysis:'',simpleExplanations:[],epistemicDistinctions:{facts:[],opinions:[],hypotheses:[],inferences:[]},noveltyVsPriorKnowledge:'',verificationQuestions:[]},actionPlan:{corePerspective:'',practicalSignificance:'',triggerSituation:'',concreteAction:'',microVersion:'',verificationSign:'',practiceStatus:'Chưa thử',practiceLogs:[],reflectionPrompt:''},recallCards:[],understandingStatus:'Chưa xem',tags:[INBOX,UNREAD,...topicTags(input.tags)]};
}
function safeKey(v){try{return parseSource(v)?.key??null}catch{return null}}
// SC.2 provenance headers remain stored verbatim; compare extracted body separately.
function documentBody(raw){const lines=normText(raw).split('\n');const header=/^\[[^\r\n]+ · (?:OCR|PDF text) — chưa xác minh\]$/;if(!header.test(lines[0]||''))return null;return lines.filter(l=>!header.test(l)).join('\n').trim();}
export function findDuplicates(item,items){
 const key=safeKey(item.sourceUrl), raw=String(item.rawContent??''), norm=normText(raw), a=tokens(raw);
 const matches=[];for(const other of items){if(other.id===item.id)continue;const reasons=[];const bRaw=String(other.rawContent??'');if(key&&key===safeKey(other.sourceUrl))reasons.push('SAME_URL');if(raw.trim()&&raw===bRaw)reasons.push('EXACT_TEXT');else if(raw.trim()&&norm===normText(bRaw))reasons.push('NORMALIZED_TEXT');const aDoc=documentBody(raw),bDoc=documentBody(bRaw);if((aDoc||bDoc)&&!reasons.includes('EXACT_TEXT')&&!reasons.includes('NORMALIZED_TEXT')&&(aDoc??norm.trim())===(bDoc??normText(bRaw).trim())&&(aDoc??norm.trim()).length>=12)reasons.push('DOCUMENT_TEXT_MATCH');const b=tokens(bDoc??bRaw);const similarity=overlap(aDoc?tokens(aDoc):a,b);if(!reasons.includes('EXACT_TEXT')&&!reasons.includes('NORMALIZED_TEXT')&&a.size>=12&&b.size>=12&&similarity>=0.78)reasons.push('LEXICAL_NEAR');if(reasons.length)matches.push({id:other.id,title:other.title,reasons,similarity});}
 return matches.sort((a,b)=>Number(b.reasons.some(r=>r!=='LEXICAL_NEAR'))-Number(a.reasons.some(r=>r!=='LEXICAL_NEAR'))||b.similarity-a.similarity||a.id.localeCompare(b.id));
}
export function related(item,items){const a=tokens(`${item.title} ${item.rawContent??''}`);const tags=new Set(visibleTags(item).map(t=>t.toLocaleLowerCase('vi')));return items.filter(x=>x.id!==item.id).map(x=>{const common=visibleTags(x).filter(t=>tags.has(t.toLocaleLowerCase('vi')));const similarity=overlap(a,tokens(`${x.title} ${x.rawContent??''}`));return {id:x.id,title:x.title,common,similarity,score:common.length+similarity}}).filter(x=>x.common.length||x.similarity>=0.25).sort((a,b)=>b.score-a.score).slice(0,5);}
export function buildLink(source,target,relation,reason,{id=uuid(),hypothesis=true}={}){if(!source||!target||source.id===target.id)throw Error('Chọn hai mục khác nhau.');if(!RELATIONS.includes(relation))throw Error('Chọn loại quan hệ.');const text=String(reason??'').trim();if(!text||text.length>2000)throw Error('Ghi lý do kết nối (1–2.000 ký tự).');return {id:`sc-link-${id}`,sourceId:source.id,targetId:target.id,sourceTitle:source.title,targetTitle:target.title,relationshipType:relation,conceptA:'',conceptB:'',commonality:text,whyUseful:'',limitation:'',newInsightOrQuestion:'',isHypothesis:Boolean(hypothesis)};}
export async function inspectAttachment(file){
 if(!file||!Number.isSafeInteger(file.size)||file.size<1)throw Error('Tệp rỗng hoặc không hợp lệ.');
 if(file.size>20*1024*1024)throw Error('Tệp vượt 20 MiB.');
 const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length!==file.size)throw Error('Kích thước tệp không khớp.');
 const start=(...a)=>a.every((x,i)=>bytes[i]===x);let type;
 if(start(0x25,0x50,0x44,0x46,0x2d))type='application/pdf';
 else if(start(0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a))type='image/png';
 else if(start(0xff,0xd8,0xff))type='image/jpeg';
 else if(start(82,73,70,70)&&[87,69,66,80].every((x,i)=>bytes[8+i]===x))type='image/webp';
 else throw Error('Chỉ hỗ trợ xem trước PNG/JPEG/WebP hoặc nhận diện PDF; chữ ký tệp không phù hợp.');
 if(type.startsWith('image/')&&file.size>5*1024*1024)throw Error('Ảnh vượt 5 MiB.');
 return {name:file.name,size:file.size,type,hash:await sha256(bytes)};
}

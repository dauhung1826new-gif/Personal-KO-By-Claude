// Xuất ghi chú thành tệp mở được bằng trình duyệt hoặc trình soạn văn bản, không cần sổ.
import {visibleTags} from './capture.js';
import {liveQuotes} from './learning.js';

const sorted=items=>[...items].sort((a,b)=>String(b.dateAdded).localeCompare(String(a.dateAdded))||a.title.localeCompare(b.title,'vi'));
const parts=(items,workspace)=>{const quotes=liveQuotes(workspace),actions=(workspace.actions||[]).filter(a=>!a.removed);
 return sorted(items).map(i=>({item:i,tags:visibleTags(i),quotes:quotes.filter(q=>q.itemId===i.id),actions:actions.filter(a=>a.itemId===i.id)}));};

export function toMarkdown(items,workspace,today){
 return ['# Sổ Thông Thái',`Xuất ngày ${today}. ${items.length} mục.`,'',...parts(items,workspace).flatMap(p=>[
  '## '+p.item.title.replace(/\s+/g,' '),
  [p.item.dateAdded,p.item.domain,p.tags.map(t=>'#'+t).join(' ')].filter(Boolean).join(' | '),
  ...(p.item.author?['Tác giả: '+p.item.author]:[]),...(p.item.sourceUrl?['Nguồn: '+p.item.sourceUrl]:[]),'',
  p.item.rawContent||'',
  ...(p.quotes.length?['','Trích dẫn:',...p.quotes.map(q=>'> '+q.text.replace(/\n/g,'\n> '))]:[]),
  ...(p.actions.length?['','Việc áp dụng:',...p.actions.map(a=>`- [${a.done?'x':' '}] ${a.text} (đã thử ${a.tries.length} lần)`)]:[]),
  ''])].join('\n');
}
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
export function toHtml(items,workspace,today){
 const body=parts(items,workspace).map(p=>{const url=/^https?:\/\//i.test(p.item.sourceUrl||'')?p.item.sourceUrl:'';
  return `<article><h2>${esc(p.item.title)}</h2><p class="m">${esc([p.item.dateAdded,p.item.domain,p.item.author,p.tags.map(t=>'#'+t).join(' ')].filter(Boolean).join(' | '))}</p>`+
   (url?`<p><a href="${esc(url)}" rel="noopener noreferrer">${esc(url)}</a></p>`:'')+`<div class="t">${esc(p.item.rawContent)}</div>`+
   p.quotes.map(q=>`<blockquote>${esc(q.text)}</blockquote>`).join('')+
   (p.actions.length?'<ul>'+p.actions.map(a=>`<li>${a.done?'✓ ':''}${esc(a.text)} (đã thử ${a.tries.length} lần)</li>`).join('')+'</ul>':'')+'</article>';}).join('');
 return `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sổ Thông Thái</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:720px;margin:auto;padding:20px;color:#0f172a;background:#fff}article{border-top:1px solid #ddd;padding:12px 0}h2{font-size:19px;margin:8px 0}.m{color:#64748b;font-size:13px}.t{white-space:pre-wrap;overflow-wrap:anywhere}a{overflow-wrap:anywhere}blockquote{white-space:pre-wrap;border-left:3px solid #d4af37;margin:10px 0;padding-left:12px}</style><h1>Sổ Thông Thái</h1><p class="m">Xuất ngày ${esc(today)}. ${items.length} mục.</p>${body}</html>`;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {searchKnowledge,findTextRanges,matchingSnippet,quoteSelection,appendQuote,queryTerms,PAGE_SIZE} from '../preview/knowledge-search.js';
const raw=JSON.parse(fs.readFileSync(new URL('../samples-ocr-2.1/PKO-FULL-BACKUP-MAU-RC1.json',import.meta.url)));
const parts=Object.fromEntries(raw.entries.map(e=>[e.type,JSON.parse(e.raw)]));
const sample=()=>structuredClone({...parts.knowledge,study:parts.study,courses:parts.courses,research:parts.research,workspace:parts.workspace});
const hit=(s,q,scope,kind)=>searchKnowledge(s,q,{scope}).results.find(x=>x.kind===kind);
test('RC2-01 Vietnamese accents, English OCR and Korean composed/decomposed text',()=>{
 const s=sample(),i=s.items[0];i.rawContent='Vocabulary 한국어 가 Fluoride hoá học';
 assert.equal(hit(s,'hoa hoc fluoride','document','Tài liệu').id,i.id);
 assert.equal(hit(s,'한국어','document','Tài liệu').id,i.id);
 assert.equal(hit(s,'한국어','document','Tài liệu').id,i.id);
 assert.equal(hit(s,'가','document','Tài liệu').id,i.id);
 i.rawContent='각 항';assert.equal(searchKnowledge(s,'가',{scope:'document'}).total,0);
});
test('RC2-02 all stores searched without modifying sample, source target has exact reference',()=>{
 const s=sample(),before=JSON.stringify(s);
 for(const [q,scope,kind] of [['ghi chu mau','study','Ghi chú'],['hoi','study','Thẻ tự kiểm tra'],['on mau','study','Việc cần làm'],['mon mau','course','Môn học'],['chuong mau','course','Chương'],['cau hoi','course','Bài luyện'],['tong hop so lieu','research','Dự án'],['bai bao a','research','Bài báo'],['tai lieu mau','workspace','Bộ sưu tập']])assert.ok(hit(s,q,scope,kind),q);
 const n=hit(s,'ghi chu mau','study','Ghi chú');
 assert.deepEqual(n.target,{kind:'reader',id:s.items[0].id,dateAdded:s.items[0].dateAdded,section:'note'});
 assert.equal(JSON.stringify(s),before);
});
test('RC2-03 evidence search keeps explicit source locator and verification status',()=>{
 const s=sample(),e=s.research.evidence[0];e.topic='Fluoride';e.locator='Trang 5, bảng 2';e.status='unverified';
 const h=hit(s,'fluoride','research','Bằng chứng');assert.match(h.meta,/Trang 5, bảng 2/);assert.match(h.meta,/Chưa đối chiếu/);assert.equal(h.target.projectId,e.projectId);
});
test('RC2-04 answer and attempt correction never indexed or rendered by search',()=>{
 const s=sample();s.study.cards[0].answer='SECRETCARD';s.courses.exercises[0].answer='SECRETEX';s.courses.attempts[0].correction='SECRETCORR';
 for(const q of ['secretcard','secretex','secretcorr'])assert.equal(searchKnowledge(s,q).total,0);
 assert.doesNotMatch(JSON.stringify(searchKnowledge(s,'hoi')),/SECRET/);
});
test('RC2-05 orphan note retained but cannot open wrong source with reused ID',()=>{
 const s=sample();s.study.notes[0].dateAdded='different';
 const h=hit(s,'ghi chu mau','study','Ghi chú');assert.equal(h.target,null);assert.match(h.meta,/Nguồn không khớp/);
});
test('RC2-06 filter, AND match across fields, stable title-first ranking and pagination',()=>{
 const s=sample(),base=s.items[0];s.items=Array.from({length:62},(_,i)=>({...base,id:'doc'+i,title:'Mục '+String(i).padStart(2,'0'),rawContent:'fluoride water',domain:'Chemistry'}));
 s.items[61].title='Fluoride ưu tiên';
 const a=searchKnowledge(s,'fluoride chemistry',{scope:'document'});assert.equal(a.total,62);assert.equal(a.results[0].id,'doc61');assert.equal(a.results.length,PAGE_SIZE);
 const b=searchKnowledge(s,'fluoride chemistry',{scope:'document',page:2});assert.equal(b.results.length,25);
 const c=searchKnowledge(s,'fluoride chemistry',{scope:'document',page:99});assert.equal(c.page,3);assert.equal(c.results.length,12);
 assert.equal(new Set([...a.results,...b.results,...c.results].map(x=>x.id)).size,62);
 assert.equal(searchKnowledge(s,'fluoride chemistry',{scope:'study'}).total,0);
});
test('RC2-07 empty and excessive queries validated (no regex input execution)',()=>{
 assert.deepEqual(queryTerms(' Hóa  hoa  '),['hoa']);assert.equal(searchKnowledge(sample(),' ').total,0);assert.throws(()=>queryTerms('x'.repeat(161)),/160/);
 assert.throws(()=>queryTerms(Array.from({length:13},(_,i)=>'w'+i).join(' ')),/12/);
 assert.equal(searchKnowledge(sample(),'[.*]').total,0);
});
test('RC2-08 reader exact spans for combining accents, Hangul, emoji, and multiple hits',()=>{
 const source='😀 Ho\u0301a học. HÓA. 한국어 한국어 각';const get=t=>findTextRanges(source,t).ranges.map(r=>source.slice(r.start,r.end));
 assert.deepEqual(get('hoa'),['Ho\u0301a','HÓA']);assert.deepEqual(get('한국어'),['한국어','한국어']);assert.deepEqual(get('가'),[]);assert.deepEqual(get('😀'),['😀']);
});
test('RC2-09 reader cap and late snippet in large document',()=>{
 const long='x'.repeat(190000)+' fluoride!';
 assert.match(matchingSnippet(long,['fluoride']),/fluoride!/);
 const r=findTextRanges('a '.repeat(500),'a',200);assert.equal(r.ranges.length,200);assert.equal(r.truncated,true);
});
test('RC2-10 page label only if explicit and no cross-page selection',()=>{
 const text='[mau.pdf · trang 3 · OCR — chưa xác minh]\nNội dung A\n\n[mau.pdf · trang 4 · PDF text — chưa xác minh]\nNội dung B';
 let a=text.indexOf('Nội dung A'),b=text.indexOf('Nội dung B');
 assert.match(quoteSelection(text,a,a+10).label,/trang 3/);assert.equal(quoteSelection(text,a,b+10).label,'');assert.equal(quoteSelection(text,text.indexOf('trang 4'),b+10).label,'');
 assert.equal(quoteSelection('text no page',0,4).label,'');
 const image='[a.pdf · trang 2 · OCR — chưa xác minh]\nabc\n[b.png · OCR — chưa xác minh]\nxyz';assert.match(quoteSelection(image,image.indexOf('xyz'),image.length).label,/b.png/);
});
test('RC2-11 append quote preserves draft and exact original, refuses excessive text',()=>{
 const source='Hóa <script> & 한국어';const q=quoteSelection(source,0,source.length);
 const actual=appendQuote('Nháp cũ',q);assert.ok(actual.startsWith('Nháp cũ\n\n'));assert.ok(actual.endsWith(source));assert.throws(()=>appendQuote('x'.repeat(19999),q),/20.000/);
 assert.throws(()=>quoteSelection(source,2,999),/hợp lệ/);
});

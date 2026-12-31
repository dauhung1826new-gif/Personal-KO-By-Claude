import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {setupKnowledgeSearch} from '../preview/knowledge-search-ui.js';
import {setupReaderTools} from '../preview/reader-tools.js';
const markup=fs.readFileSync(new URL('../preview/index.html',import.meta.url),'utf8');
const ids=[...markup.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
class Element{
 constructor(tag='div'){this.tag=tag;this.value='';this.hidden=false;this.disabled=false;this.dataset={};this.children=[];this.listeners=new Map();this._text='';this.classList={toggle:(k,on)=>{this.active=on}};}
 set textContent(s){this._text=String(s);this.children=[];}
 get textContent(){return this._text+this.children.map(x=>x.textContent).join('');}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this._text='';this.children=children;}
 addEventListener(k,fn){this.listeners.set(k,fn);}
 fire(k){this.listeners.get(k)?.({preventDefault(){}});}
 focus(){this.focused=true;}
 scrollIntoView(){this.scrolled=true;}
 contains(n){return this===n||this.children.some(c=>c===n||(c.contains&&c.contains(n)));}
}
const later=()=>new Promise(r=>setImmediate(r));
function dom(){
 const map=new Map(ids.map(id=>[id,new Element()])),listeners=new Map(),at=id=>{assert.ok(map.has(id),id);return map.get(id);};
 globalThis.document={getElementById:at,createElement:t=>new Element(t),createTextNode:t=>({textContent:t}),addEventListener:(k,fn)=>listeners.set(k,fn)};
 return {at,listeners};
}
const item={id:'a',title:'Fluoride',dateAdded:'2026-12-31',rawContent:'Hóa môi trường 한국어 <script>',domain:'Hóa học',tags:[]};
test('RC2 UI01 actual search handlers render text, open exact source, filter and clear stale results',async()=>{
 const {at}=dom(),nav=[];let onOpen=0;
 const x=setupKnowledgeSearch({getData:async()=>({items:[item],links:[]}),navigate:(...args)=>nav.push(args),isReady:()=>true,onOpen:()=>onOpen++});
 x.open('hoa moi truong');await later();assert.equal(onOpen,1);assert.match(at('knowledgeSearchStatus').textContent,/1 kết quả/);
 const row=at('knowledgeSearchResults').children[0];assert.match(row.textContent,/<script>/);assert.ok(row.children.every(x=>x.tag!=='script'));
 row.children.at(-1).fire('click');assert.deepEqual(nav[0][0],{kind:'reader',id:'a',dateAdded:'2026-12-31',section:'source'});assert.equal(nav[0][1],'hoa');
 at('knowledgeScope').value='research';at('knowledgeScope').fire('change');await later();assert.match(at('knowledgeSearchStatus').textContent,/0 kết quả/);
 at('knowledgeQuery').value='other';at('knowledgeQuery').fire('input');assert.equal(at('knowledgeSearchResults').children.length,0);
});
test('RC2 UI02 stale asynchronous result cannot overwrite newer query',async()=>{
 const {at}=dom();const pend=[];const x=setupKnowledgeSearch({getData:()=>new Promise(r=>pend.push(r)),navigate(){},isReady:()=>true,onOpen(){}});
 x.open('hoa');x.open('unknown');pend[1]({items:[item]});await later();pend[0]({items:[item]});await later();assert.match(at('knowledgeSearchStatus').textContent,/0 kết quả/);
});
test('RC2 UI03 actual search pagination and blocked store',async()=>{
 const {at}=dom();let ready=false;
 const x=setupKnowledgeSearch({getData:async()=>({items:Array.from({length:30},(_,i)=>({...item,id:String(i)}))}),navigate(){},isReady:()=>ready,onOpen(){}});
 x.open('fluoride');await later();assert.match(at('knowledgeSearchStatus').textContent,/chưa sẵn sàng/);
 ready=true;at('knowledgeSearchForm').fire('submit');await later();assert.equal(at('knowledgeSearchResults').children.length,25);
 at('knowledgeSearchNext').fire('click');await later();assert.equal(at('knowledgeSearchResults').children.length,5);assert.equal(at('knowledgeSearchPage').textContent,'Trang 2/2');
});
test('RC2 UI04 reader highlights exact text and navigates without replacing original',()=>{
 const {at}=dom(),reader=setupReaderTools();const source='Hóa học và HÓA học <script>';
 reader.show({...item,rawContent:source},'hoa');const pre=at('readerContent');assert.equal(pre.textContent,source);
 assert.equal(pre.children.filter(x=>x.tag==='mark').length,2);assert.equal(at('readerFindStatus').textContent,'1/2');
 at('readerFindNext').fire('click');assert.equal(at('readerFindStatus').textContent,'2/2');assert.equal(pre.textContent,source);
 at('readerFindInput').value='';at('readerFindInput').fire('input');assert.equal(pre.textContent,source);assert.equal(pre.children.filter(x=>x.tag==='mark').length,0);
});
test('RC2 UI05 selection quote goes only into draft and retains old text, clear on switch',()=>{
 const {at,listeners}=dom(),reader=setupReaderTools();
 const source='[test.pdf · trang 2 · OCR — chưa xác minh]\nHóa học';
 reader.show({...item,rawContent:source});at('reader').open=true;at('studyReaderNote').value='Nháp cũ';
 const pre=at('readerContent'),node=pre.children[0],start=source.indexOf('Hóa học');
 const r={startContainer:node,endContainer:node,startOffset:start,endOffset:source.length,toString:()=>source.slice(start)};
 document.getSelection=()=>({rangeCount:1,isCollapsed:false,getRangeAt:()=>r});document.createRange=()=>({selectNodeContents(){},setEnd(){},toString:()=>source.slice(0,start)});
 listeners.get('selectionchange')();assert.equal(at('readerQuoteActions').hidden,false);assert.match(at('readerQuotePreview').textContent,/trang 2/);
 at('readerQuoteAppend').fire('click');assert.match(at('studyReaderNote').value,/^Nháp cũ/);assert.match(at('studyReaderNote').value,/Hóa học$/);assert.match(at('readerStatus').textContent,/bản nháp/);assert.equal(pre.textContent,source);
 reader.show({...item,id:'b',rawContent:'mục khác'});assert.equal(at('readerQuoteActions').hidden,true);assert.equal(pre.textContent,'mục khác');
});
test('RC2 UI06 unique markup IDs',()=>assert.equal(new Set(ids).size,ids.length));
test('RC5 note archive handlers attach, deduplicate, report missing and reject invalid replacement', async()=>{
 const {at}=dom();
 const field=at('studyReaderNote'), input=at('noteCatalog'), status=at('archiveStatus');
 field.value='Động học'; field.maxLength=20000; field.dispatchEvent=()=>true;
 await import('../preview/note-archive.js');
 const data=JSON.parse(fs.readFileSync(new URL('../samples-rc5/danh-muc-mau.json',import.meta.url),'utf8'));
 async function load(value){input.files=[new Blob([JSON.stringify(value)])];input.fire('change');await later();}
 await load(data);
 at('archiveQuery').value='dong';at('archiveQuery').fire('input');
 const button=at('archiveMatches').children[0];button.fire('click');
 const saved=field.value;assert.ok(saved.startsWith('Động học\nPKO-ARCHIVE SHA256:'));
 button.fire('click');assert.equal(field.value,saved);
 at('checkArchiveRefs').fire('click');assert.match(status.textContent,/1\/1/);
 await load({...data,entries:[]});at('checkArchiveRefs').fire('click');assert.match(status.textContent,/0\/1/);
 await load({});assert.match(status.textContent,/không hợp lệ/);assert.equal(at('archiveMatches').children.length,0);assert.equal(field.value,saved);
});

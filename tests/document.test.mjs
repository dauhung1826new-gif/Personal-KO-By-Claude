import test from 'node:test';import assert from 'node:assert/strict';import {validateBatch,readBatch,extractText,composeResult,mergeContent,metadataNote,pixelScale} from '../preview/document-reader.js';
const file=(name,bytes)=>new File([new Uint8Array(bytes)],name);const png=()=>file('test.png',[137,80,78,71,13,10,26,10,1]);const pdf=()=>file('test.pdf',[37,80,68,70,45,1]);const image=()=>({file:png(),info:{name:'Ảnh.png',type:'image/png'}});const doc=()=>({file:pdf(),info:{name:'Tệp.pdf',type:'application/pdf'}});
const noOCR=()=>{throw Error('unexpected OCR')};const noPDF=()=>{throw Error('unexpected PDF')};
function fakePdf(texts,{cleanup=()=>{},destroy=()=>{}}={}){return async()=>({numPages:texts.length,getPage:async n=>({getTextContent:async()=>({items:[{str:texts[n-1],hasEOL:true}]}),toImage:async()=>({n}),cleanup}),destroy});}
test('SC2-01 identical files dedup within current batch',async()=>assert.equal((await validateBatch([png(),png()])).length,1));
test('SC2-02 invalid signature rejected',async()=>assert.rejects(validateBatch([file('bad.png',[1,2,3])])));
test('SC2-03 batch count bounded',async()=>assert.rejects(validateBatch(Array.from({length:21},png)),/20 tệp/));
test('SC2-04 aggregate bytes bounded before reading',async()=>assert.rejects(validateBatch([{size:91*1024*1024}]),/90 MiB/));
test('SC2-05 text extraction handles EOL and nontext items',()=>assert.equal(extractText([{str:'Xin',hasEOL:false},{str:'chào',hasEOL:true},{type:'markedContent'},{str:'한글'}]),'Xin chào\n한글'));
test('SC2-06 multilingual OCR mock passes chosen language and provenance',async()=>{let calls=0;const r=await readBatch([image()],{language:'vie+eng+kor',ocr:async(_,l)=>{calls++;assert.equal(l,'vie+eng+kor');return 'Xin chào English 안녕'},openPdf:noPDF});assert.equal(calls,1);assert.match(r.text,/chưa xác minh/);assert.match(r.text,/안녕/)});
test('SC2-07 searchable PDF extracts without OCR',async()=>{const r=await readBatch([doc()],{ocr:noOCR,openPdf:fakePdf(['page one','page two'])});assert.equal(r.parts.length,2);assert.match(r.text,/trang 2/)});
test('SC2-08 mixed PDF falls back only on blank page',async()=>{const calls=[];const r=await readBatch([doc()],{ocr:async i=>{calls.push(i.n);return 'scanned text'},openPdf:fakePdf(['digital',''])});assert.deepEqual(calls,[2]);assert.equal(r.parts.length,2)});
test('SC2-09 forced OCR all pages',async()=>{const r=await readBatch([doc()],{mode:'ocr',ocr:async i=>'OCR '+i.n,openPdf:fakePdf(['a','b'])});assert.ok(r.parts.every(x=>x.method.startsWith('OCR')))});
test('SC2-10 text only blank page warns',async()=>{const r=await readBatch([doc()],{mode:'text',ocr:noOCR,openPdf:fakePdf([''])});assert.equal(r.text,'');assert.equal(r.warnings.length,1)});
test('SC2-11 page limit fail explicit and closes PDF',async()=>{let closed=0;const r=await readBatch([doc()],{ocr:noOCR,openPdf:fakePdf(Array(21).fill('text'),{destroy:()=>closed++})});assert.equal(closed,1);assert.match(r.warnings[0],/20 trang/)});
test('SC2-12 failure does not silently invent text; partial warning',async()=>{let n=0;const r=await readBatch([image(),image()],{ocr:async()=>{if(n++)throw Error('missing engine');return 'known'},openPdf:noPDF});assert.equal(r.parts.length,1);assert.match(r.warnings[0],/missing engine/)});
test('SC2-13 abort rejects stale completion',async()=>{const c=new AbortController();await assert.rejects(readBatch([image()],{signal:c.signal,ocr:async()=>{c.abort();return 'stale'},openPdf:noPDF}),{name:'AbortError'})});
test('SC2-14 preserve existing text on insert',()=>assert.equal(mergeContent('  old  ','new'),'  old  \n\nnew'));
test('SC2-15 limit text no silent truncation',()=>assert.throws(()=>composeResult([{name:'a',method:'OCR',text:'x'.repeat(200001)}]),/200.000/));
test('SC2-16 metadata fallback explicitly no original file',async()=>assert.match(metadataNote(await validateBatch([png()])),/không lưu tệp gốc/));
test('SC2-17 pixel scale bounded',()=>{const s=pixelScale(10000,10000);assert.ok(10000*10000*s*s<=8000000.0001);assert.throws(()=>pixelScale(0,1))});
test('SC2-18 PDF page cleanup and document close',async()=>{let a=0,b=0;await readBatch([doc()],{ocr:noOCR,openPdf:fakePdf(['a','b'],{cleanup:()=>a++,destroy:()=>b++})});assert.equal(a,2);assert.equal(b,1)});
test('SC2-19 reject unsupported language or PDF mode',async()=>assert.rejects(readBatch([image()],{language:'other',ocr:noOCR,openPdf:noPDF}),/không hợp lệ/));

import {findDuplicates} from '../preview/capture.js';
test('SC2-20 same extracted body with different file names prompts duplicate',()=>{const a={id:'a',rawContent:'[a.png · OCR — chưa xác minh]\nNội dung kiểm thử giống nhau'},b={id:'b',rawContent:'[b.png · OCR — chưa xác minh]\nNội dung kiểm thử giống nhau'};assert.ok(findDuplicates(a,[b])[0].reasons.includes('DOCUMENT_TEXT_MATCH'));});

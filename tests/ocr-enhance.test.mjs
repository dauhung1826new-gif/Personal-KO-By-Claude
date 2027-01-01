import test from 'node:test';import assert from 'node:assert/strict';
import {straightenLines,readingFrom,looksKorean} from '../preview/ocr-enhance.js';
const W=800,H=1000;
function page(curve){const d=new Uint8ClampedArray(W*H*4).fill(255);for(let line=0;line<14;line++)for(let x=60;x<740;x++){const y=Math.round(120+line*55+curve(x));for(let t=0;t<12;t++)if(x%9<6)d.fill(0,((y+t)*W+x)*4,((y+t)*W+x)*4+3);}return d;}
// Độ lệch dọc của dòng đen đầu tiên giữa các cột.
function wobble(d){const tops=[];for(let x=100;x<700;x+=45){let y=0;while(y<H&&d[(y*W+x)*4]>128)y++;tops.push(y);}return Math.max(...tops)-Math.min(...tops);}
test('OCR-E1 straightens curved text lines',()=>{const bent=page(x=>40*((x-400)/400)**2+.04*(x-400)),fixed=straightenLines(bent,W,H);assert.ok(wobble(bent)>20);assert.ok(fixed);assert.ok(wobble(fixed.data)<=5,String(wobble(fixed.data)));assert.ok(Math.abs(fixed.rowOf(400,300)-300)<20);});
test('OCR-E2 leaves a page with too little text alone',()=>{assert.equal(straightenLines(new Uint8ClampedArray(W*H*4).fill(255),W,H),null);});
test('OCR-E3 drops unsure lines and recognises Korean',()=>{const r=readingFrom({blocks:[{paragraphs:[{lines:[{text:'한국어 교재 출판을 축하합니다',confidence:90},{text:'~ |',confidence:20}]}]}]});assert.equal(r.text,'한국어 교재 출판을 축하합니다');assert.equal(looksKorean(r),true);assert.equal(looksKorean({text:'Xin chúc mừng',confidence:95}),false);});

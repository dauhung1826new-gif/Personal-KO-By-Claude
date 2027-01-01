import test from 'node:test';
import assert from 'node:assert/strict';
import {addQuote,removeQuote,liveQuotes} from '../preview/learning.js';
import {toHtml,toMarkdown} from '../preview/export.js';
import {titleFromText} from '../preview/capture.js';
import {emptyWorkspace} from '../preview/workspace.js';
import {rebase} from '../preview/rebase.js';
import {purgeParts} from '../preview/purge.js';

const item={id:'a',dateAdded:'2027-01-01',title:'<b>Mẹo</b>',rawContent:'Học <script>x</script>',tags:['học'],sourceUrl:'javascript:alert(1)'};

test('QUOTE01 thêm, chặn trùng, bỏ, xóa mục thì mất theo',()=>{
 const w=addQuote(emptyWorkspace(),'q1',item,' Câu hay ',5);
 assert.equal(liveQuotes(w)[0].text,'Câu hay');
 assert.throws(()=>addQuote(w,'q2',item,'Câu hay',6),/đã có/);
 assert.throws(()=>addQuote(w,'q3',item,'x'.repeat(2001),6),/2\.000/);
 assert.equal(liveQuotes(removeQuote(w,'q1')).length,0);
 const parts={study:{notes:[],cards:[]},courses:{chapters:[],exercises:[]},research:{papers:[]},workspace:w};
 assert.equal(purgeParts(parts,new Set(['a'])).workspace.quotes.length,0);
});
test('QUOTE02 máy bản cũ không làm mất trích dẫn',()=>{
 const w=addQuote(emptyWorkspace(),'q1',item,'Câu',5);
 const empty={knowledge:{items:[],links:[]},study:{},courses:{},research:{},workspace:emptyWorkspace()};
 assert.equal(rebase({...empty,workspace:w},{...empty,workspace:w},empty)[0].workspace.quotes.length,1);
});
test('EXPORT01 tệp xuất không chạy mã lạ và có đủ nội dung',()=>{
 const w=addQuote(emptyWorkspace(),'q1',item,'Câu <i>',5);
 const html=toHtml([item],w,'2027-01-01');
 assert.ok(!html.includes('<script>')&&!html.includes('href="javascript'));
 assert.ok(html.includes('&lt;b&gt;Mẹo')&&html.includes('Câu &lt;i&gt;'));
 assert.match(toMarkdown([item],w,'2027-01-01'),/## <b>Mẹo<\/b>[\s\S]*> Câu <i>/);
});
test('PHOTO01 tiêu đề lấy từ dòng chữ đầu tiên',()=>{
 assert.equal(titleFromText('12\n| .\nChương 3: Trí nhớ dài hạn\nNội dung'),'Chương 3: Trí nhớ dài hạn');
 assert.equal(titleFromText('..'),'');
 assert.equal(titleFromText('[a.png · OCR — chưa xác minh]\nDòng chữ thật đầu tiên'),'Dòng chữ thật đầu tiên');
});

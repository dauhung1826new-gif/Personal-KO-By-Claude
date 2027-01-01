import test from 'node:test';import assert from 'node:assert/strict';
import {tidyText,cleanPref,remember,KEEP} from '../preview/reading.js';
const page=`[a.jpg · OCR — chưa xác minh]
TỰA ĐỀ
Tôi xin gửi lời chúc mừng chân thành nhất nhân dịp giáo trình dành cho người

Việt Nam được xuất bản tại Việt Nam.
Cùng với phát triển quan hệ hữu nghị giữa hai nước, các hoạt động trong lĩnh
vực kinh tế cũng tăng trưởng rất nhanh, theo đó nhu cầu học tăng lên cùng
số lượng trường.
- mục một
- mục hai`;
test('READ01 joins wrapped lines and keeps headings, paragraphs and lists',()=>{const p=tidyText(page).split('\n\n');assert.equal(p.length,5);assert.equal(p[0],'TỰA ĐỀ');assert.match(p[1],/cho người Việt Nam được xuất bản tại Việt Nam\.$/);assert.match(p[2],/^Cùng .*trong lĩnh vực kinh tế.*số lượng trường\.$/);assert.equal(p[4],'- mục hai');assert.equal(tidyText(tidyText(page)),tidyText(page));});
test('READ02 empty and header-only text',()=>{assert.equal(tidyText(''),'');assert.equal(tidyText('[b.pdf · trang 2 · PDF text — chưa xác minh]\n\n'),'');});
test('READ03 preference and saved position',()=>{assert.deepEqual(cleanPref({size:9,leading:'x'}),{size:1,leading:1});assert.deepEqual(remember([['a',.5]],'a',0),[]);assert.deepEqual(remember(null,'a',.5),[['a',.5]]);let l=[];for(let i=0;i<KEEP+5;i++)l=remember(l,'k'+i,.5);assert.equal(l.length,KEEP);});
import {joinPages,movePage,pageName} from '../preview/reading.js';
test('READ04 joins a sentence running over to the next page',()=>{assert.equal(joinPages(['Câu còn dở','ở trang sau.','','Đoạn mới.']),'Câu còn dở ở trang sau.\n\nĐoạn mới.');});
test('READ05 page order and names',()=>{assert.deepEqual(movePage([1,2,3],1,-1),[2,1,3]);assert.deepEqual(movePage([1,2],0,-1),[1,2]);assert.equal(pageName(1,3,'image.jpg'),'Trang 02 - image.jpg');assert.equal(pageName(0,1,'a.jpg'),'a.jpg');});

import test from 'node:test';
import assert from 'node:assert/strict';
import {hashtags,quickInput,dueForReading,describe} from '../preview/home.js';
import {visibleTags,FAV,INBOX} from '../preview/capture.js';

test('HOME01 #chủ-đề trong ô lưu nhanh thành tag, bỏ qua dấu # trong link',()=>{
 assert.deepEqual(hashtags('Hay #học-tập và #nghề #nghề https://a.vn/x#muc'),['học-tập','nghề']);
 assert.equal(quickInput('Ghi #marketing').tags,'marketing');
});
test('HOME02 chỉ nhắc đọc lại mục cũ và chưa xem gần đây',()=>{
 const now=Date.parse('2027-01-10T05:00:00Z'),day=86400000;
 const items=[{id:'today',dateAdded:'2027-01-10'},{id:'old',dateAdded:'2027-01-01'},{id:'seen',dateAdded:'2027-01-01'},{id:'long',dateAdded:'2027-01-01'}];
 const reviews=[{id:'seen',dateAdded:'2027-01-01',at:now-day},{id:'long',dateAdded:'2027-01-01',at:now-4*day}];
 assert.deepEqual(dueForReading(items,{reviews},now).map(i=>i.id),['old','long']);
});
test('HOME03 dấu yêu thích và inbox không hiện như tag thường',()=>{
 assert.deepEqual(visibleTags({tags:[INBOX,FAV,'nghề']}),['nghề']);
});
test('HOME04 trang đầu không lặp tiêu đề và đổi ngày thành chữ dễ đọc',()=>{
 const now=Date.parse('2027-01-10T05:00:00Z');
 assert.deepEqual(describe({title:'Ôn tập #học',rawContent:'Ôn tập #học\nchia nhỏ ra',dateAdded:'2027-01-09'},now),{title:'Ôn tập',text:'chia nhỏ ra',when:'Hôm qua',kind:'note'});
});

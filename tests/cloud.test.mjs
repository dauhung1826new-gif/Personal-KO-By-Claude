import test from 'node:test';import assert from 'node:assert/strict';
import {rebase,fingerprint,LISTS} from '../preview/rebase.js';
import {deriveKey,seal,open,saltOf,github,Conflict} from '../preview/cloud.js';
const parts=(tasks=[])=>{const p=Object.fromEntries(Object.entries(LISTS).map(([g,n])=>[g,Object.fromEntries(n.map(k=>[k,[]]))]));p.study.tasks=tasks;return p;};
const t=(id,done=false)=>({id,done});
test('CLOUD01 only the changed side wins, including unticking and removal',()=>{
 const base=parts([t('a',true),t('b'),t('c')]);
 const [l,r]=rebase(base,parts([t('a',false),t('b'),t('c')]),parts([t('a',true),t('c'),t('d')]));
 assert.deepEqual(l.study.tasks,[t('a'),t('c')]);
 assert.deepEqual(r.study.tasks,[t('a'),t('c'),t('d')]);
});
test('CLOUD02 without a base nothing is dropped; fingerprint ignores order',()=>{
 const a=parts([t('a')]),b=parts([]);assert.deepEqual(rebase(null,a,b),[a,b]);
 assert.equal(fingerprint(parts([t('a'),t('b')])),fingerprint(parts([t('b'),t('a')])));
});
test('CLOUD03 encrypted file round-trips and rejects a wrong password',async()=>{
 const salt=crypto.getRandomValues(new Uint8Array(16)),key=await deriveKey('mật khẩu đủ dài',salt);
 const bytes=await seal('{"ghi":"chú"}',key,salt);
 assert.deepEqual(saltOf(bytes),salt);assert.equal(await open(bytes,key),'{"ghi":"chú"}');
 assert.ok(!new TextDecoder().decode(bytes).includes('chú'));
 await assert.rejects(open(bytes,await deriveKey('sai mật khẩu rồi',salt)),/Sai mật khẩu/);
});
test('CLOUD04 public repo refused, stale write is a conflict',async()=>{
 const reply=(status,body)=>async()=>new Response(JSON.stringify(body),{status});
 await assert.rejects(github({repo:'a/b',token:'x'},reply(200,{private:false})).check(),/công khai/);
 await assert.rejects(github({repo:'a/b',token:'x'},reply(409,{})).write(new Uint8Array(1),'s'),Conflict);
});

import {tokenNotice} from '../preview/cloud.js';
test('CLOUD05 nhắc mã sắp hết hạn trước 14 ngày',()=>{
 const now=Date.parse('2027-01-01T03:00:00Z');
 assert.equal(tokenNotice('',now),null);
 assert.equal(tokenNotice('2027-03-01',now).urgent,false);
 assert.equal(tokenNotice('2027-01-15',now).urgent,true);
 assert.equal(tokenNotice('2027-01-16',now).urgent,false);
 assert.match(tokenNotice('2027-01-01',now).text,/hôm nay/);
 assert.match(tokenNotice('2026-12-31',now).text,/đã hết hạn/);
});

import {syncedText,staleDays} from '../preview/cloud.js';
test('CLOUD06 giờ đồng bộ gần nhất và nhắc sau 3 ngày',()=>{
 const now=Date.parse('2027-01-10T05:00:00Z');
 assert.equal(syncedText(undefined,now),'');
 assert.equal(syncedText(now,now),'12:00');
 assert.match(syncedText(now-86400000,now),/ngày 09\/01/);
 assert.equal(staleDays(now-2*86400000,now),0);
 assert.equal(staleDays(now-4*86400000,now),4);
});

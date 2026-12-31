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

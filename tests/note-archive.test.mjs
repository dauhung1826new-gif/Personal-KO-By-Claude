import test from 'node:test';
import assert from 'node:assert/strict';
import {fold, noteHashes, reference, readCatalog} from '../preview/archive-records.js';
const row = {version:1, name:'Động học.txt', hash:'e'.repeat(64), id:'d'.repeat(64), size:8};
const pack = entries => new Blob([JSON.stringify({format:'PKO-EXTERNAL-CATALOG',version:1,entries,issues:[]})]);
test('existing RC4 references resolve and search ignores Vietnamese accents',async () => {
  assert.deepEqual((await readCatalog(pack([row]))).entries,[row]);
  assert.equal(fold(row.name),'dong hoc.txt');
  assert.deepEqual([...noteHashes('note\n'+reference(row)+'\n'+reference(row))],[row.hash]);
  assert.equal(noteHashes('PKO-ARCHIVE SHA256:'+row.hash+'a | file').size,0);
});
test('reject malformed, oversized and ambiguous catalogs',async () => {
  for (const rows of [[row,row],[{...row, name:'../file'}],[{...row, hash:[row.hash]}]]) {
    await assert.rejects(readCatalog(pack(rows)));
  }
  await assert.rejects(readCatalog(new Blob(['{'])));
  await assert.rejects(readCatalog({size:20*1048576+1}));
});

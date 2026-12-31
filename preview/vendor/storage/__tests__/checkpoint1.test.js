import assert from 'node:assert/strict';
import { INITIAL_KNOWLEDGE_ITEMS, INITIAL_KNOWLEDGE_LINKS, } from '../../data/initialKnowledge.js';
import { buildCanonicalSnapshot, calculateSha256, computeIntegrityCounts, verifySnapshotIntegrity, } from '../canonicalChecksum.js';
import { IndexedDbClient } from '../indexedDbClient.js';
import { StorageRepository } from '../StorageRepository.js';
import { PKOS_DB_NAME, PKOS_DB_VERSION, STORE_ITEMS, STORE_LINKS, STORE_MIGRATION_META, } from '../types.js';
import { validateKnowledgeBackupStrict } from '../validation.js';
import { MockIndexedDbFactory, MockLocalStorage } from './mockIndexedDb.js';
function clone(v) {
    return JSON.parse(JSON.stringify(v));
}
function makeTestRepo(factory = new MockIndexedDbFactory(), ls = new MockLocalStorage(), dbName = PKOS_DB_NAME) {
    const client = new IndexedDbClient({
        dbName,
        dbVersion: PKOS_DB_VERSION,
        idbFactory: factory,
        blockedTimeoutMs: 50,
    });
    const repo = new StorageRepository({
        client,
        localStorageRef: ls,
        initialItems: clone(INITIAL_KNOWLEDGE_ITEMS),
        initialLinks: clone(INITIAL_KNOWLEDGE_LINKS),
    });
    return { factory, ls, client, repo };
}
export async function runCheckpoint1Tests() {
    console.log('=== CHECKPOINT 1 TESTS: IDB Schema, Repository, Checksum & Validation ===');
    // 1. Strictly 3 object stores & exact indexes
    {
        const { factory, repo } = makeTestRepo();
        const status = await repo.initialize();
        assert.equal(status.initialized, true);
        assert.equal(status.recoveryMode, false);
        const rawDb = factory.inspectRawDb(PKOS_DB_NAME);
        assert.ok(rawDb, 'Database pkos_db_v1 should exist');
        assert.equal(rawDb.version, 1);
        const storeNames = Array.from(rawDb.stores.keys()).sort();
        assert.deepEqual(storeNames, [STORE_ITEMS, STORE_LINKS, STORE_MIGRATION_META].sort());
        const itemsIndexes = Array.from(rawDb.stores.get(STORE_ITEMS).indexes.keys()).sort();
        assert.deepEqual(itemsIndexes, ['dateAdded', 'domain', 'understandingStatus']);
        const linksIndexes = Array.from(rawDb.stores.get(STORE_LINKS).indexes.keys()).sort();
        assert.deepEqual(linksIndexes, ['relationshipType', 'sourceId', 'targetId']);
        const metaIndexes = Array.from(rawDb.stores.get(STORE_MIGRATION_META).indexes.keys());
        assert.deepEqual(metaIndexes, []);
        console.log('PASS [T1]: Strictly 3 object stores (items, links, migration_meta) & exact indexes');
    }
    // 2. putItem & getItemById preserve nested recallCards and practiceLogs
    {
        const { repo } = makeTestRepo();
        await repo.initialize();
        const item = clone(INITIAL_KNOWLEDGE_ITEMS[0]);
        const putRes = await repo.putItem(item);
        assert.equal(putRes.success, true);
        const got = await repo.getItemById(item.id);
        assert.equal(got.success, true);
        assert.equal(got.data?.recallCards.length, item.recallCards.length);
        assert.equal(got.data?.actionPlan.practiceLogs.length, item.actionPlan.practiceLogs.length);
        console.log('PASS [T2]: putItem & getItemById preserve nested recallCards & practiceLogs');
    }
    // 3. updateItem reads latest state in single tx & handles concurrent serialized updates cleanly
    {
        const { repo } = makeTestRepo();
        await repo.initialize();
        const item = clone(INITIAL_KNOWLEDGE_ITEMS[0]);
        await repo.putItem(item);
        // Concurrent updates on different nested fields must NOT overwrite each other
        const [r1, r2] = await Promise.all([
            repo.updateItem(item.id, (curr) => ({
                ...curr,
                understandingStatus: 'Đã ôn lại',
            })),
            repo.updateItem(item.id, (curr) => ({
                ...curr,
                actionPlan: {
                    ...curr.actionPlan,
                    practiceLogs: [
                        ...curr.actionPlan.practiceLogs,
                        {
                            id: 'log-concurrent',
                            date: '2026-11-23',
                            note: 'Concurrent log',
                            successLevel: 'Tốt',
                        },
                    ],
                },
            })),
        ]);
        assert.equal(r1.success, true);
        assert.equal(r2.success, true);
        const finalItem = (await repo.getItemById(item.id)).data;
        assert.equal(finalItem.understandingStatus, 'Đã ôn lại');
        assert.equal(finalItem.actionPlan.practiceLogs.some((l) => l.id === 'log-concurrent'), true);
        // Reject async updater returning Promise
        const badAsync = await repo.updateItem(item.id, (async (curr) => curr));
        assert.equal(badAsync.success, false);
        assert.equal(badAsync.errorCode, 'VALIDATION_ERROR');
        console.log('PASS [T3]: updateItem serializes concurrent updates & rejects async updaters');
    }
    // 4 & 5. saveNewItemWithLinks atomic rollback on links quota failure & idempotent retry
    {
        const { factory, repo } = makeTestRepo();
        await repo.initialize();
        const seed = clone(INITIAL_KNOWLEDGE_ITEMS[0]);
        await repo.putItem(seed);
        const newItem = {
            ...clone(INITIAL_KNOWLEDGE_ITEMS[1]),
            id: 'k-new-atomic',
            title: 'Tài liệu mới kiểm thử atomic',
        };
        const link = {
            ...clone(INITIAL_KNOWLEDGE_LINKS[0]),
            id: 'link-atomic-1',
            sourceId: newItem.id,
            targetId: seed.id,
            sourceTitle: newItem.title,
            targetTitle: seed.title,
        };
        // Inject quota error on links store -> item write MUST roll back too!
        factory.faults.failPutOnStore = STORE_LINKS;
        const failSave = await repo.saveNewItemWithLinks(newItem, [link]);
        assert.equal(failSave.success, false);
        assert.equal(failSave.errorCode, 'QUOTA_EXCEEDED');
        assert.equal(failSave.isQuotaError, true);
        const checkItem = await repo.getItemById(newItem.id);
        assert.equal(checkItem.data, null, 'Item should be rolled back when link fails');
        factory.resetFaults();
        // Retry with same IDs succeeds idempotently
        const okSave1 = await repo.saveNewItemWithLinks(newItem, [link]);
        const okSave2 = await repo.saveNewItemWithLinks(newItem, [link]);
        assert.equal(okSave1.success, true);
        assert.equal(okSave2.success, true);
        assert.equal((await repo.getAllItems()).data.length, 2);
        assert.equal((await repo.getAllLinks()).data.length, 1);
        console.log('PASS [T4-T5]: saveNewItemWithLinks atomic rollback & idempotent retry');
    }
    // 6. deleteItem removes item & all connected links atomically
    {
        const { repo } = makeTestRepo();
        await repo.initialize();
        await repo.replaceAll(clone(INITIAL_KNOWLEDGE_ITEMS), clone(INITIAL_KNOWLEDGE_LINKS));
        const delRes = await repo.deleteItem('k-hab-02');
        assert.equal(delRes.success, true);
        assert.equal(delRes.data.deletedItemId, 'k-hab-02');
        // link-01 (k-sys-01 -> k-hab-02) and link-03 (k-hab-02 -> k-cog-03) must both be removed
        assert.deepEqual(delRes.data.removedLinkIds.sort(), ['link-01', 'link-03']);
        const linksLeft = (await repo.getAllLinks()).data;
        assert.deepEqual(linksLeft.map((l) => l.id), ['link-02']);
        console.log('PASS [T6]: deleteItem atomically removes item + matching links');
    }
    // 7. addLink rejects semantic duplicate (bidirectional) and missing item
    {
        const { repo } = makeTestRepo();
        await repo.initialize();
        await repo.replaceAll(clone(INITIAL_KNOWLEDGE_ITEMS), clone(INITIAL_KNOWLEDGE_LINKS));
        const reverseDup = {
            ...clone(INITIAL_KNOWLEDGE_LINKS[0]),
            id: 'link-dup-reverse',
            sourceId: INITIAL_KNOWLEDGE_LINKS[0].targetId,
            targetId: INITIAL_KNOWLEDGE_LINKS[0].sourceId,
            sourceTitle: INITIAL_KNOWLEDGE_LINKS[0].targetTitle,
            targetTitle: INITIAL_KNOWLEDGE_LINKS[0].sourceTitle,
        };
        const dupRes = await repo.addLink(reverseDup);
        assert.equal(dupRes.success, false);
        assert.equal(dupRes.errorCode, 'CONFLICT_OR_DUPLICATE');
        const missingEndpoint = {
            ...clone(INITIAL_KNOWLEDGE_LINKS[0]),
            id: 'link-missing',
            targetId: 'non-existent-id',
        };
        const missingRes = await repo.addLink(missingEndpoint);
        assert.equal(missingRes.success, false);
        assert.equal(missingRes.errorCode, 'NOT_FOUND');
        console.log('PASS [T7]: addLink enforces semantic uniqueness & endpoint existence');
    }
    // 8. replaceAll & merge rollback completely on QuotaExceededError
    {
        const { factory, repo } = makeTestRepo();
        await repo.initialize();
        await repo.replaceAll(clone(INITIAL_KNOWLEDGE_ITEMS), clone(INITIAL_KNOWLEDGE_LINKS));
        factory.faults.failPutAfterCount = {
            store: STORE_ITEMS,
            count: 2,
            error: Object.assign(new Error('Simulated quota error'), {
                name: 'QuotaExceededError',
                code: 22,
            }),
        };
        const replaceFail = await repo.replaceAll([clone(INITIAL_KNOWLEDGE_ITEMS[0]), clone(INITIAL_KNOWLEDGE_ITEMS[1])], []);
        assert.equal(replaceFail.success, false);
        assert.equal(replaceFail.errorCode, 'QUOTA_EXCEEDED');
        factory.resetFaults();
        // All 4 original items & 3 original links must still exist after clear+put rollback!
        const snap = (await repo.loadSnapshot()).data;
        assert.equal(snap.items.length, 4);
        assert.equal(snap.links.length, 3);
        console.log('PASS [T8]: replaceAll rolls back clear+puts atomically on QuotaExceededError');
    }
    // 9. exportData Backup JSON v1.0 & strict validation / importData
    {
        const { repo } = makeTestRepo();
        await repo.initialize();
        await repo.resetToInitial();
        const exp = await repo.exportData();
        assert.equal(exp.success, true);
        assert.equal(exp.data.version, '1.0');
        assert.equal(exp.data.app, 'Personal Knowledge OS');
        assert.equal(exp.data.itemCount, INITIAL_KNOWLEDGE_ITEMS.length);
        assert.equal(exp.data.linkCount, INITIAL_KNOWLEDGE_LINKS.length);
        const invalidJsonRes = await repo.importData('{"items":[{"id":"x","title":"bad"}]}', 'overwrite');
        assert.equal(invalidJsonRes.success, false);
        assert.equal(invalidJsonRes.errorCode, 'VALIDATION_ERROR');
        // Original data must remain untouched
        assert.equal((await repo.getAllItems()).data.length, INITIAL_KNOWLEDGE_ITEMS.length);
        // Valid import merge skips duplicates and adds new
        const extraItem = {
            ...clone(INITIAL_KNOWLEDGE_ITEMS[0]),
            id: 'k-extra-imported',
            title: 'Tài liệu nhập khẩu mới',
        };
        const importBundle = JSON.stringify({
            version: '1.0',
            items: [clone(INITIAL_KNOWLEDGE_ITEMS[0]), extraItem],
            links: [],
        });
        const mergeRes = await repo.importData(importBundle, 'merge');
        assert.equal(mergeRes.success, true);
        assert.equal(mergeRes.data.addedItemsCount, 1);
        assert.equal((await repo.getAllItems()).data.length, 5);
        console.log('PASS [T9]: exportData v1.0, strict validation rejection & merge deduplication');
    }
    // 10. Blocked, Unavailable, VersionChange lifecycle handling
    {
        const factory = new MockIndexedDbFactory();
        factory.faults.forceBlocked = true;
        const { repo } = makeTestRepo(factory);
        const blockedStatus = await repo.initialize();
        assert.equal(blockedStatus.recoveryMode, true);
        assert.equal(blockedStatus.recoveryErrorCode, 'IDB_BLOCKED');
        factory.resetFaults();
        factory.faults.forceUnavailable = true;
        const unavailStatus = await repo.reinitializeConnection();
        assert.equal(unavailStatus.recoveryMode, true);
        assert.equal(unavailStatus.recoveryErrorCode, 'IDB_UNAVAILABLE');
        factory.resetFaults();
        const okStatus = await repo.reinitializeConnection();
        assert.equal(okStatus.recoveryMode, false);
        // VersionChange triggers callback and closes DB cleanly
        let versionChangeFired = false;
        repo.setOnVersionChange(() => {
            versionChangeFired = true;
        });
        const db = (await repo.getClient().open());
        db.triggerVersionChange();
        assert.equal(versionChangeFired, true);
        assert.equal(repo.getClient().isOpen(), false);
        console.log('PASS [T10]: IDB_BLOCKED, IDB_UNAVAILABLE, versionchange & reinitializeConnection');
    }
    // 11. Canonical JSON & SHA-256 + Validation strictness
    {
        const itemsFwd = clone(INITIAL_KNOWLEDGE_ITEMS);
        const itemsRev = [...clone(INITIAL_KNOWLEDGE_ITEMS)].reverse();
        const linksFwd = clone(INITIAL_KNOWLEDGE_LINKS);
        const linksRev = [...clone(INITIAL_KNOWLEDGE_LINKS)].reverse();
        const c1 = buildCanonicalSnapshot(itemsFwd, linksFwd);
        const c2 = buildCanonicalSnapshot(itemsRev, linksRev);
        assert.equal(c1, c2, 'Canonical snapshot must be deterministic regardless of top-level array order');
        const sha1 = await calculateSha256(c1);
        const sha2 = await calculateSha256(c2);
        assert.equal(sha1.ok, true);
        assert.equal(sha2.ok, true);
        if (sha1.ok && sha2.ok) {
            assert.equal(sha1.hash, sha2.hash);
            assert.equal(sha1.hash.length, 64);
        }
        const verif = await verifySnapshotIntegrity(itemsFwd, linksFwd, itemsRev, linksRev);
        assert.equal(verif.valid, true);
        assert.equal(verif.method, 'sha256_subtle');
        const counts = computeIntegrityCounts(itemsFwd, linksFwd);
        assert.equal(counts.itemsCount, 4);
        assert.equal(counts.linksCount, 3);
        assert.equal(counts.recallCardsCount, 5);
        assert.equal(counts.practiceLogsCount, 3);
        const dupIdCheck = validateKnowledgeBackupStrict(JSON.stringify({
            version: '1.0',
            items: [clone(INITIAL_KNOWLEDGE_ITEMS[0]), clone(INITIAL_KNOWLEDGE_ITEMS[0])],
            links: [],
        }));
        assert.equal(dupIdCheck.valid, false);
        console.log('PASS [T11]: Canonical JSON, real SHA-256 verification, and strict validation');
    }
    console.log('ALL CHECKPOINT 1 TESTS PASSED!');
}
const isMain = typeof process !== 'undefined' &&
    Array.isArray(process.argv) &&
    process.argv[1]?.includes('checkpoint1.test');
if (isMain) {
    runCheckpoint1Tests().catch((err) => {
        console.error('CHECKPOINT 1 TEST FAILED:', err);
        process.exit(1);
    });
}

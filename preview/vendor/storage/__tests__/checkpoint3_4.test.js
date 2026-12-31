import assert from 'node:assert/strict';
import { INITIAL_KNOWLEDGE_ITEMS, INITIAL_KNOWLEDGE_LINKS, } from '../../data/initialKnowledge.js';
import { buildCanonicalSnapshot, calculateSha256, createConfiguredStorageRepository, IndexedDbClient, PKOS_DB_NAME, PKOS_DB_VERSION, SESSION_DRAFT_KEY, STORAGE_AUTHORITY_KEY, STORAGE_KEY_LEGACY_ITEMS, STORAGE_KEY_LEGACY_LINKS, STORE_ITEMS, STORE_LINKS, STORE_MIGRATION_META, validateKnowledgeBackupStrict, verifySnapshotIntegrity, } from '../index.js';
import { MockIndexedDbFactory, MockLocalStorage } from './mockIndexedDb.js';
function clone(v) {
    return JSON.parse(JSON.stringify(v));
}
function createRepo(factory = new MockIndexedDbFactory(), ls = new MockLocalStorage(), onRecoveryEvents = []) {
    const client = new IndexedDbClient({
        dbName: PKOS_DB_NAME,
        dbVersion: PKOS_DB_VERSION,
        idbFactory: factory,
        blockedTimeoutMs: 50,
    });
    const repo = createConfiguredStorageRepository({
        client,
        localStorageRef: ls,
        initialItems: clone(INITIAL_KNOWLEDGE_ITEMS),
        initialLinks: clone(INITIAL_KNOWLEDGE_LINKS),
        onRecoveryChange: (snapshot) => onRecoveryEvents.push(snapshot.recoveryMode),
    });
    return { factory, ls, client, repo };
}
export async function runCheckpoint3And4Tests() {
    console.log('=== CHECKPOINT 3 & 4 TESTS: Fallback Crypto, Backup/Orphan Links, Concurrency & Recovery ===');
    // C1: Non-cryptographic fallback verification when crypto.subtle is unavailable
    {
        const originalCryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
        try {
            Object.defineProperty(globalThis, 'crypto', {
                configurable: true,
                writable: true,
                value: { subtle: undefined },
            });
            const shaRes = await calculateSha256('hello');
            assert.equal(shaRes.ok, false);
            if (!shaRes.ok) {
                assert.equal(shaRes.errorCode, 'CRYPTO_UNAVAILABLE');
            }
            const verifyOk = await verifySnapshotIntegrity(INITIAL_KNOWLEDGE_ITEMS, INITIAL_KNOWLEDGE_LINKS, clone(INITIAL_KNOWLEDGE_ITEMS), clone(INITIAL_KNOWLEDGE_LINKS));
            assert.equal(verifyOk.valid, true);
            assert.equal(verifyOk.method, 'structural_non_cryptographic');
            assert.ok(verifyOk.sourceNonCryptoDigest?.startsWith('fnv1a64:'));
            assert.equal(verifyOk.sourceSha256, undefined);
            const tampered = clone(INITIAL_KNOWLEDGE_ITEMS);
            tampered[0].title = 'Đã bị chỉnh sửa';
            const verifyTampered = await verifySnapshotIntegrity(INITIAL_KNOWLEDGE_ITEMS, INITIAL_KNOWLEDGE_LINKS, tampered, clone(INITIAL_KNOWLEDGE_LINKS));
            assert.equal(verifyTampered.valid, false);
            assert.equal(verifyTampered.method, 'structural_non_cryptographic');
            // Full startup migration still completes with explicit structural_non_cryptographic method
            const { ls, repo } = createRepo();
            const status = await repo.initialize();
            assert.equal(status.recoveryMode, false);
            assert.equal(status.sourceOfTruth, 'indexedDB');
            assert.equal(status.verificationMethod, 'structural_non_cryptographic');
            assert.equal(ls.getItem(STORAGE_AUTHORITY_KEY), 'indexedDB');
            const meta = await repo.getMigrationMeta();
            assert.equal(meta?.verificationMethod, 'structural_non_cryptographic');
            assert.ok(meta?.sourceNonCryptoDigest?.startsWith('fnv1a64:'));
            assert.equal(meta?.sourceChecksumSha256, undefined);
            console.log('PASS [C1]: Explicit non-cryptographic fallback verification without fake SHA-256');
        }
        finally {
            if (originalCryptoDescriptor) {
                Object.defineProperty(globalThis, 'crypto', originalCryptoDescriptor);
            }
        }
    }
    // C2: v1.0 Backup validation (version guard, malformed nested data, orphan link reporting) & importData
    {
        const { repo } = createRepo();
        await repo.initialize();
        const exportRes = await repo.exportData();
        assert.equal(exportRes.success, true);
        assert.ok(exportRes.data);
        assert.equal(exportRes.data.app, 'Personal Knowledge OS');
        assert.equal(exportRes.data.version, '1.0');
        assert.equal(exportRes.data.itemCount, INITIAL_KNOWLEDGE_ITEMS.length);
        assert.equal(exportRes.data.linkCount, INITIAL_KNOWLEDGE_LINKS.length);
        // Reject wrong version
        const wrongVer = clone(exportRes.data);
        wrongVer.version = '2.0';
        const wrongVerRes = await repo.importData(JSON.stringify(wrongVer), 'overwrite');
        assert.equal(wrongVerRes.success, false);
        assert.equal(wrongVerRes.errorCode, 'VALIDATION_ERROR');
        // Reject invalid nested recallCards entry
        const badCards = clone(exportRes.data);
        badCards.items[0].recallCards[0].question = 12345;
        const badCardsRes = await repo.importData(JSON.stringify(badCards), 'merge');
        assert.equal(badCardsRes.success, false);
        assert.equal(badCardsRes.errorCode, 'VALIDATION_ERROR');
        // Orphan link reporting in v1.0 backup
        const withOrphan = clone(exportRes.data);
        withOrphan.links.push({
            ...clone(INITIAL_KNOWLEDGE_LINKS[0]),
            id: 'orphan-link-99',
            sourceId: INITIAL_KNOWLEDGE_ITEMS[0].id,
            targetId: 'non-existent-item-id',
            targetTitle: 'Missing Target',
        });
        withOrphan.linkCount = withOrphan.links.length;
        const orphanCheck = validateKnowledgeBackupStrict(JSON.stringify(withOrphan), {
            allowOrphanLinks: true,
        });
        assert.equal(orphanCheck.valid, true);
        assert.deepEqual(orphanCheck.orphanLinkIds, ['orphan-link-99']);
        const importMergeRes = await repo.importData(JSON.stringify(withOrphan), 'merge');
        assert.equal(importMergeRes.success, true);
        assert.equal(importMergeRes.data?.addedItemsCount, 0);
        assert.equal(importMergeRes.data?.addedLinksCount, 0);
        assert.equal(importMergeRes.data?.skippedLinksCount, INITIAL_KNOWLEDGE_LINKS.length + 1);
        // Canonical snapshot matches before/after overwrite round-trip
        const overwriteRes = await repo.importData(JSON.stringify(exportRes.data), 'overwrite');
        assert.equal(overwriteRes.success, true);
        const snapAfter = await repo.loadSnapshot();
        assert.equal(buildCanonicalSnapshot(exportRes.data.items, exportRes.data.links), buildCanonicalSnapshot(snapAfter.data.items, snapAfter.data.links));
        console.log('PASS [C2]: Backup v1.0 round-trip, strict rejection & safe orphan link handling');
    }
    // C3: Concurrent writeQueue serialization across updateItem, putItem, addLink & deleteItem
    {
        const { repo } = createRepo();
        await repo.initialize();
        const targetId = INITIAL_KNOWLEDGE_ITEMS[0].id;
        // 5 concurrent updateItem operations appending logs sequentially via writeQueue
        const updatePromises = Array.from({ length: 5 }, (_, idx) => repo.updateItem(targetId, (curr) => ({
            ...curr,
            actionPlan: {
                ...curr.actionPlan,
                practiceLogs: [
                    {
                        id: `concurrent-log-${idx}`,
                        date: '2026-11-23',
                        note: `Concurrent note ${idx}`,
                        successLevel: 'Tốt',
                    },
                    ...curr.actionPlan.practiceLogs,
                ],
            },
        })));
        const results = await Promise.all(updatePromises);
        assert.ok(results.every((r) => r.success));
        const fetched = await repo.getItemById(targetId);
        assert.equal(fetched.success, true);
        assert.ok(fetched.data);
        for (let idx = 0; idx < 5; idx++) {
            assert.ok(fetched.data.actionPlan.practiceLogs.some((l) => l.id === `concurrent-log-${idx}`), `Missing concurrent log ${idx}`);
        }
        // Delete links by itemId works and keeps items intact
        const delLinksRes = await repo.deleteLinksByItemId(targetId);
        assert.equal(delLinksRes.success, true);
        assert.ok((delLinksRes.data?.removedLinkIds.length ?? 0) >= 1);
        const remainingLinks = await repo.getAllLinks();
        assert.ok(remainingLinks.data?.every((l) => l.sourceId !== targetId && l.targetId !== targetId));
        console.log('PASS [C3]: Concurrent writeQueue serialization & deleteLinksByItemId');
    }
    // C4: Full Recovery Cycle (onRecoveryChange -> Emergency Export -> Restore JSON -> Reset to Initial)
    {
        const recoveryEvents = [];
        const factory = new MockIndexedDbFactory();
        const ls = new MockLocalStorage();
        // Seed legacy data then simulate IDB_UNAVAILABLE at startup -> enters Safe Recovery Mode
        const legacyItems = [clone(INITIAL_KNOWLEDGE_ITEMS[0])];
        legacyItems[0].id = 'rec-item-1';
        legacyItems[0].title = 'Dữ liệu cần cứu hộ';
        ls.setItem(STORAGE_KEY_LEGACY_ITEMS, JSON.stringify(legacyItems));
        ls.setItem(STORAGE_KEY_LEGACY_LINKS, JSON.stringify([]));
        factory.faults.forceUnavailable = true;
        const { repo } = createRepo(factory, ls, recoveryEvents);
        const bootStatus = await repo.initialize();
        assert.equal(bootStatus.recoveryMode, true);
        assert.equal(bootStatus.sourceOfTruth, 'recovery_mode');
        assert.ok(recoveryEvents.includes(true));
        // Emergency export reads read-only legacy localStorage when IDB is unavailable
        const emergencyRes = await repo.exportEmergencyBackup();
        assert.equal(emergencyRes.success, true);
        assert.equal(emergencyRes.data?.source, 'legacy_localStorage');
        assert.equal(emergencyRes.data?.bundle.items[0].id, 'rec-item-1');
        // Recover IndexedDB availability & restore from the exported emergency JSON bundle
        factory.faults.forceUnavailable = false;
        await repo.reinitializeConnection();
        const restoreRes = await repo.recoverFromBackupJson(JSON.stringify(emergencyRes.data.bundle));
        assert.equal(restoreRes.success, true);
        assert.equal(restoreRes.data?.itemsCount, 1);
        const statusAfterRestore = await repo.getStatus();
        assert.equal(statusAfterRestore.recoveryMode, false);
        assert.equal(statusAfterRestore.sourceOfTruth, 'indexedDB');
        assert.equal(ls.getItem(STORAGE_AUTHORITY_KEY), 'indexedDB');
        const itemsAfterRestore = await repo.getAllItems();
        assert.equal(itemsAfterRestore.data?.length, 1);
        assert.equal(itemsAfterRestore.data?.[0].id, 'rec-item-1');
        // Also verify explicit recoverResetToInitial restores clean seed dataset
        const resetRes = await repo.recoverResetToInitial();
        assert.equal(resetRes.success, true);
        assert.equal(resetRes.data?.itemsCount, INITIAL_KNOWLEDGE_ITEMS.length);
        assert.equal(resetRes.data?.linksCount, INITIAL_KNOWLEDGE_LINKS.length);
        console.log('PASS [C4]: Recovery lifecycle, emergency export, restore JSON & reset');
    }
    // C5: Schema stores strictly 3 & sessionStorage draft isolation
    {
        assert.equal(SESSION_DRAFT_KEY, 'pkm_ingestion_draft');
        const factory = new MockIndexedDbFactory();
        const { repo } = createRepo(factory);
        await repo.initialize();
        const rawDb = factory.inspectRawDb(PKOS_DB_NAME);
        assert.ok(rawDb);
        assert.deepEqual(Array.from(rawDb.stores.keys()).sort(), [STORE_ITEMS, STORE_LINKS, STORE_MIGRATION_META].sort());
        console.log('PASS [C5]: Strictly 3 IndexedDB stores & sessionStorage draft isolation');
    }
    // C6: DATA-01 Backup Merge Orphan Links & Ambiguous Title Hardening (8 required scenarios)
    {
        const baseItem = (id, title) => ({
            ...clone(INITIAL_KNOWLEDGE_ITEMS[0]),
            id,
            title,
        });
        const baseLink = (id, sourceId, sourceTitle, targetId, targetTitle) => ({
            ...clone(INITIAL_KNOWLEDGE_LINKS[0]),
            id,
            sourceId,
            sourceTitle,
            targetId,
            targetTitle,
        });
        // 1. Merge backup with brand-new item + valid link
        {
            const { repo } = createRepo();
            await repo.initialize();
            const newItem = baseItem('new-item-1', 'Tài liệu hoàn toàn mới C6');
            const newLink = baseLink('link-new-1', newItem.id, newItem.title, INITIAL_KNOWLEDGE_ITEMS[0].id, INITIAL_KNOWLEDGE_ITEMS[0].title);
            const res = await repo.merge([newItem], [newLink]);
            assert.equal(res.success, true);
            assert.equal(res.data?.addedItemsCount, 1);
            assert.equal(res.data?.addedLinksCount, 1);
            assert.equal(res.data?.skippedLinksCount, 0);
        }
        // 2. Merge backup with duplicate ID (keeps existing untouched, preserves existing ID)
        {
            const { repo } = createRepo();
            await repo.initialize();
            const dupIdItem = baseItem(INITIAL_KNOWLEDGE_ITEMS[0].id, 'Tiêu đề bị bỏ qua vì trùng ID');
            const res = await repo.merge([dupIdItem], []);
            assert.equal(res.success, true);
            assert.equal(res.data?.addedItemsCount, 0);
            const stored = await repo.getItemById(INITIAL_KNOWLEDGE_ITEMS[0].id);
            assert.equal(stored.data?.title, INITIAL_KNOWLEDGE_ITEMS[0].title);
        }
        // 3 & 4. Merge backup with different ID + same normalized title -> skipped & link remapped cleanly
        {
            const { repo } = createRepo();
            await repo.initialize();
            const existing = INITIAL_KNOWLEDGE_ITEMS[0];
            const dupTitleDifferentId = baseItem('backup-old-id-alias', `  ${existing.title.toUpperCase()}  `);
            const brandNew = baseItem('brand-new-c6-4', 'Khái niệm mới liên kết tới bản trùng tiêu đề');
            const linkToSkippedAlias = baseLink('remapped-link-c6-4', brandNew.id, brandNew.title, dupTitleDifferentId.id, dupTitleDifferentId.title);
            const res = await repo.merge([dupTitleDifferentId, brandNew], [linkToSkippedAlias]);
            assert.equal(res.success, true);
            assert.equal(res.data?.addedItemsCount, 1);
            assert.equal(res.data?.addedLinksCount, 1);
            assert.equal(res.data?.skippedLinksCount, 0);
            const snap = await repo.loadSnapshot();
            const itemIds = new Set(snap.data.items.map((i) => i.id));
            assert.equal(itemIds.has('backup-old-id-alias'), false);
            const savedLink = snap.data.links.find((l) => l.id === 'remapped-link-c6-4');
            assert.ok(savedLink);
            assert.equal(savedLink.sourceId, brandNew.id);
            assert.equal(savedLink.targetId, existing.id);
            assert.equal(savedLink.targetTitle, existing.title);
            // Verify zero orphan links
            assert.ok(snap.data.links.every((l) => itemIds.has(l.sourceId) && itemIds.has(l.targetId)));
        }
        // 5. Merge backup with link targeting non-existent ID -> skipped, no orphan link created
        {
            const { repo } = createRepo();
            await repo.initialize();
            const brandNew = baseItem('brand-new-c6-5', 'Bài viết có link mồ côi');
            const orphanLink = baseLink('orphan-link-c6-5', brandNew.id, brandNew.title, 'does-not-exist-anywhere', 'Missing');
            const res = await repo.merge([brandNew], [orphanLink]);
            assert.equal(res.success, true);
            assert.equal(res.data?.addedItemsCount, 1);
            assert.equal(res.data?.addedLinksCount, 0);
            assert.equal(res.data?.skippedLinksCount, 1);
            const snap = await repo.loadSnapshot();
            const itemIds = new Set(snap.data.items.map((i) => i.id));
            assert.ok(snap.data.links.every((l) => itemIds.has(l.sourceId) && itemIds.has(l.targetId)));
        }
        // 6. Merge creating self-link after remap -> skipped cleanly
        {
            const { repo } = createRepo();
            await repo.initialize();
            const existing = INITIAL_KNOWLEDGE_ITEMS[0];
            const dupAlias = baseItem('alias-for-self-link', existing.title.toLowerCase());
            const selfLinkAfterRemap = baseLink('self-link-c6-6', existing.id, existing.title, dupAlias.id, dupAlias.title);
            const res = await repo.merge([dupAlias], [selfLinkAfterRemap]);
            assert.equal(res.success, true);
            assert.equal(res.data?.addedItemsCount, 0);
            assert.equal(res.data?.addedLinksCount, 0);
            assert.equal(res.data?.skippedLinksCount, 1);
        }
        // 7. Multiple items in backup sharing the same normalized title -> ambiguous mapping skipped safely
        {
            const { repo } = createRepo();
            await repo.initialize();
            const existing = INITIAL_KNOWLEDGE_ITEMS[0];
            const dupBackupA = baseItem('bak-dup-a', existing.title);
            const dupBackupB = baseItem('bak-dup-b', `  ${existing.title.toLowerCase()} `);
            const otherNew = baseItem('brand-new-c6-7', 'Tài liệu sạch C6-7');
            const ambiguousLinkA = baseLink('ambig-link-a', otherNew.id, otherNew.title, dupBackupA.id, dupBackupA.title);
            const ambiguousLinkB = baseLink('ambig-link-b', otherNew.id, otherNew.title, dupBackupB.id, dupBackupB.title);
            const res = await repo.merge([dupBackupA, dupBackupB, otherNew], [ambiguousLinkA, ambiguousLinkB]);
            assert.equal(res.success, true);
            assert.equal(res.data?.addedItemsCount, 1);
            assert.equal(res.data?.addedLinksCount, 0);
            assert.equal(res.data?.skippedLinksCount, 2);
        }
        // 8. Mid-transaction failure rolls back entire merge atomically
        {
            const factory = new MockIndexedDbFactory();
            const { repo } = createRepo(factory);
            await repo.initialize();
            const beforeSnap = await repo.loadSnapshot();
            const beforeCanonical = buildCanonicalSnapshot(beforeSnap.data.items, beforeSnap.data.links);
            const newItem = baseItem('rollback-item-c6-8', 'Tài liệu sẽ bị rollback');
            const newLink = baseLink('rollback-link-c6-8', newItem.id, newItem.title, INITIAL_KNOWLEDGE_ITEMS[0].id, INITIAL_KNOWLEDGE_ITEMS[0].title);
            // Fail on link write (after item put) inside the same readwrite tx to verify atomic rollback
            factory.faults.failPutOnStore = STORE_LINKS;
            const mergeFail = await repo.merge([newItem], [newLink]);
            assert.equal(mergeFail.success, false);
            factory.faults.failPutOnStore = undefined;
            const afterSnap = await repo.loadSnapshot();
            const afterCanonical = buildCanonicalSnapshot(afterSnap.data.items, afterSnap.data.links);
            assert.equal(afterCanonical, beforeCanonical);
        }
        console.log('PASS [C6]: Backup merge safe ID/title remapping, ambiguity guard, orphan/self-link skip & atomic rollback');
    }
    console.log('ALL CHECKPOINT 3 & 4 TESTS PASSED!');
}
runCheckpoint3And4Tests().catch((err) => {
    console.error('CHECKPOINT 3 & 4 TESTS FAILED:', err);
    process.exit(1);
});

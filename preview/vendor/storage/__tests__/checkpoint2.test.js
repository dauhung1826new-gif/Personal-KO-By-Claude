import assert from 'node:assert/strict';
import { INITIAL_KNOWLEDGE_ITEMS, INITIAL_KNOWLEDGE_LINKS, } from '../../data/initialKnowledge.js';
import { createConfiguredStorageRepository } from '../index.js';
import { IndexedDbClient } from '../indexedDbClient.js';
import { MIGRATION_META_RECORD_ID, PKOS_DB_NAME, PKOS_DB_VERSION, STORAGE_AUTHORITY_KEY, STORAGE_KEY_LEGACY_ITEMS, STORAGE_KEY_LEGACY_LINKS, STORE_ITEMS, STORE_MIGRATION_META, } from '../types.js';
import { MockIndexedDbFactory, MockLocalStorage } from './mockIndexedDb.js';
function clone(v) {
    return JSON.parse(JSON.stringify(v));
}
function makeMigrationHarness(factory = new MockIndexedDbFactory(), ls = new MockLocalStorage()) {
    const phases = [];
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
        onMigrationPhaseChange: (p) => phases.push(p),
    });
    return { factory, ls, client, repo, phases };
}
export async function runCheckpoint2Tests() {
    console.log('=== CHECKPOINT 2 TESTS: Migration Engine, Authority Gate & Recovery ===');
    // M1: First boot with empty localStorage seeds once and marks authority
    {
        const { ls, repo, phases } = makeMigrationHarness();
        const s1 = await repo.initialize();
        assert.equal(s1.recoveryMode, false);
        assert.equal(s1.sourceOfTruth, 'indexedDB');
        assert.equal(s1.migrationStatus, 'completed');
        assert.equal(s1.counts?.itemsCount, INITIAL_KNOWLEDGE_ITEMS.length);
        assert.equal(s1.counts?.linksCount, INITIAL_KNOWLEDGE_LINKS.length);
        assert.equal(ls.getItem(STORAGE_AUTHORITY_KEY), 'indexedDB');
        assert.deepEqual(phases, ['initializing', 'migrating', 'verifying']);
        // Mutate IDB and reboot -> second boot must NOT re-seed or duplicate
        const extraItem = {
            ...clone(INITIAL_KNOWLEDGE_ITEMS[0]),
            id: 'k-second-boot-keep',
            title: 'Tài liệu tạo sau migration',
        };
        await repo.putItem(extraItem);
        repo.close();
        const s2 = await repo.initialize();
        assert.equal(s2.recoveryMode, false);
        assert.equal(s2.counts?.itemsCount, INITIAL_KNOWLEDGE_ITEMS.length + 1);
        console.log('PASS [M1]: First boot seed, SHA-256 verification & idempotent reboot');
    }
    // M2: Valid legacy dataset migrates with nested recallCards & practiceLogs + read-only snapshot intact
    {
        const ls = new MockLocalStorage();
        const customItem = clone(INITIAL_KNOWLEDGE_ITEMS[0]);
        customItem.id = 'legacy-custom-1';
        customItem.title = 'Tài liệu legacy tùy biến';
        customItem.actionPlan.practiceLogs.push({
            id: 'log-legacy-extra',
            date: '2026-11-22',
            note: 'Nhật ký thực hành cũ',
            successLevel: 'Tốt',
        });
        const customItems = [customItem, clone(INITIAL_KNOWLEDGE_ITEMS[1])];
        const customLinks = [
            {
                ...clone(INITIAL_KNOWLEDGE_LINKS[0]),
                id: 'legacy-link-1',
                sourceId: 'legacy-custom-1',
                targetId: INITIAL_KNOWLEDGE_ITEMS[1].id,
            },
        ];
        const rawItemsBefore = JSON.stringify(customItems);
        const rawLinksBefore = JSON.stringify(customLinks);
        ls.setItem(STORAGE_KEY_LEGACY_ITEMS, rawItemsBefore);
        ls.setItem(STORAGE_KEY_LEGACY_LINKS, rawLinksBefore);
        const { repo } = makeMigrationHarness(new MockIndexedDbFactory(), ls);
        const status = await repo.initialize();
        assert.equal(status.recoveryMode, false);
        assert.equal(status.sourceOfTruth, 'indexedDB');
        assert.equal(status.migrationStatus, 'completed');
        assert.equal(status.counts?.itemsCount, 2);
        assert.equal(status.counts?.linksCount, 1);
        assert.equal(status.counts?.recallCardsCount, 3);
        assert.equal(status.counts?.practiceLogsCount, 3);
        assert.equal(ls.getItem(STORAGE_AUTHORITY_KEY), 'indexedDB');
        // Legacy localStorage must remain unmodified read-only snapshot
        assert.equal(ls.getItem(STORAGE_KEY_LEGACY_ITEMS), rawItemsBefore);
        assert.equal(ls.getItem(STORAGE_KEY_LEGACY_LINKS), rawLinksBefore);
        const meta = await repo.getMigrationMeta();
        assert.equal(meta?.status, 'completed');
        assert.ok(meta?.targetChecksumSha256 && meta.targetChecksumSha256.length === 64);
        console.log('PASS [M2]: Legacy valid migration preserves nested data & read-only localStorage snapshot');
    }
    // M3: Empty array [] in localStorage must NOT be overwritten with seed items
    {
        const ls = new MockLocalStorage();
        ls.setItem(STORAGE_KEY_LEGACY_ITEMS, '[]');
        ls.setItem(STORAGE_KEY_LEGACY_LINKS, '[]');
        const { repo } = makeMigrationHarness(new MockIndexedDbFactory(), ls);
        const status = await repo.initialize();
        assert.equal(status.recoveryMode, false);
        assert.equal(status.counts?.itemsCount, 0);
        assert.equal(status.counts?.linksCount, 0);
        assert.equal(ls.getItem(STORAGE_AUTHORITY_KEY), 'indexedDB');
        console.log('PASS [M3]: Empty [] legacy dataset preserved without seed overwrite');
    }
    // M4: Corrupted JSON in localStorage enters Recovery Mode without overwriting anything
    {
        const ls = new MockLocalStorage();
        const corruptRaw = '{"broken": [';
        ls.setItem(STORAGE_KEY_LEGACY_ITEMS, corruptRaw);
        ls.setItem(STORAGE_KEY_LEGACY_LINKS, '[]');
        const { repo } = makeMigrationHarness(new MockIndexedDbFactory(), ls);
        const status = await repo.initialize();
        assert.equal(status.recoveryMode, true);
        assert.equal(status.sourceOfTruth, 'recovery_mode');
        assert.equal(status.migrationStatus, 'failed');
        assert.equal(status.recoveryErrorCode, 'VALIDATION_ERROR');
        assert.equal(ls.getItem(STORAGE_AUTHORITY_KEY), null);
        assert.equal(ls.getItem(STORAGE_KEY_LEGACY_ITEMS), corruptRaw);
        // Normal writes blocked while in recovery mode
        const blockedWrite = await repo.putItem(clone(INITIAL_KNOWLEDGE_ITEMS[0]));
        assert.equal(blockedWrite.success, false);
        assert.equal(blockedWrite.errorCode, 'RECOVERY_MODE_READONLY');
        console.log('PASS [M4]: Corrupted legacy JSON enters Safe Recovery Mode cleanly');
    }
    // M5: Interrupted migration (in_progress + stale IDB record) re-runs idempotently without duplicates
    {
        const factory = new MockIndexedDbFactory();
        const ls = new MockLocalStorage();
        ls.setItem(STORAGE_KEY_LEGACY_ITEMS, JSON.stringify(INITIAL_KNOWLEDGE_ITEMS.slice(0, 2)));
        ls.setItem(STORAGE_KEY_LEGACY_LINKS, JSON.stringify([INITIAL_KNOWLEDGE_LINKS[0]]));
        // Pre-seed interrupted state in IDB directly
        const client = new IndexedDbClient({
            dbName: PKOS_DB_NAME,
            dbVersion: PKOS_DB_VERSION,
            idbFactory: factory,
        });
        await client.open();
        await client.putRecord(STORE_ITEMS, clone(INITIAL_KNOWLEDGE_ITEMS[3])); // stale partial record
        const interruptedMeta = {
            id: MIGRATION_META_RECORD_ID,
            schemaVersion: 1,
            status: 'in_progress',
            sourceOfTruth: 'localStorage',
            lastUpdatedAt: '2026-11-23T00:00:00.000Z',
            journal: [{ step: 'in_progress', timestamp: '2026-11-23T00:00:00.000Z', detail: 'Interrupted' }],
        };
        await client.putRecord(STORE_MIGRATION_META, interruptedMeta);
        client.close();
        const { repo } = makeMigrationHarness(factory, ls);
        const status = await repo.initialize();
        assert.equal(status.recoveryMode, false);
        assert.equal(status.migrationStatus, 'completed');
        assert.equal(status.counts?.itemsCount, 2);
        assert.equal(status.counts?.linksCount, 1);
        const finalMeta = await repo.getMigrationMeta();
        assert.equal(finalMeta?.journal.some((j) => j.step === 'interrupted'), true);
        assert.equal(ls.getItem(STORAGE_AUTHORITY_KEY), 'indexedDB');
        console.log('PASS [M5]: Interrupted migration recovers idempotently with zero stale/duplicate records');
    }
    // M6: Quota failure mid-migration rolls back, refuses authority switch, allows emergency legacy export
    {
        const factory = new MockIndexedDbFactory();
        const ls = new MockLocalStorage();
        const legacyItems = clone(INITIAL_KNOWLEDGE_ITEMS);
        const legacyLinks = clone(INITIAL_KNOWLEDGE_LINKS);
        ls.setItem(STORAGE_KEY_LEGACY_ITEMS, JSON.stringify(legacyItems));
        ls.setItem(STORAGE_KEY_LEGACY_LINKS, JSON.stringify(legacyLinks));
        factory.faults.failPutAfterCount = {
            store: STORE_ITEMS,
            count: 2,
            error: Object.assign(new Error('Disk quota exceeded'), {
                name: 'QuotaExceededError',
                code: 22,
            }),
        };
        const { repo } = makeMigrationHarness(factory, ls);
        const status = await repo.initialize();
        assert.equal(status.recoveryMode, true);
        assert.equal(status.migrationStatus, 'failed');
        assert.equal(status.recoveryErrorCode, 'QUOTA_EXCEEDED');
        assert.equal(ls.getItem(STORAGE_AUTHORITY_KEY), null);
        // Emergency backup still exports intact legacy localStorage without mutating anything
        const emergency = await repo.exportEmergencyBackup();
        assert.equal(emergency.success, true);
        assert.equal(emergency.data.source, 'legacy_localStorage');
        assert.equal(emergency.data.bundle.itemCount, legacyItems.length);
        console.log('PASS [M6]: Quota failure rolls back IDB & preserves emergency legacy backup');
    }
    // M7: Post-migration IDB unavailable NEVER fallbacks to localStorage & recovers cleanly
    {
        const factory = new MockIndexedDbFactory();
        const ls = new MockLocalStorage();
        ls.setItem(STORAGE_KEY_LEGACY_ITEMS, JSON.stringify(clone(INITIAL_KNOWLEDGE_ITEMS)));
        ls.setItem(STORAGE_KEY_LEGACY_LINKS, JSON.stringify(clone(INITIAL_KNOWLEDGE_LINKS)));
        const { repo } = makeMigrationHarness(factory, ls);
        const okInit = await repo.initialize();
        assert.equal(okInit.recoveryMode, false);
        // Add a new item ONLY in IDB (legacy localStorage still has 4 items)
        const idbOnlyItem = {
            ...clone(INITIAL_KNOWLEDGE_ITEMS[0]),
            id: 'k-idb-only',
            title: 'Dữ liệu chỉ có trong IndexedDB',
        };
        await repo.putItem(idbOnlyItem);
        const legacySnapshotBefore = ls.getItem(STORAGE_KEY_LEGACY_ITEMS);
        // Simulate next boot where IDB is unavailable
        repo.close();
        factory.faults.forceUnavailable = true;
        const brokenBoot = await repo.initialize();
        assert.equal(brokenBoot.recoveryMode, true);
        assert.equal(brokenBoot.sourceOfTruth, 'recovery_mode');
        assert.equal(brokenBoot.recoveryErrorCode, 'IDB_UNAVAILABLE');
        // Writes MUST NOT fallback to localStorage
        const writeAttempt = await repo.putItem(clone(INITIAL_KNOWLEDGE_ITEMS[1]));
        assert.equal(writeAttempt.success, false);
        assert.equal(writeAttempt.errorCode, 'RECOVERY_MODE_READONLY');
        assert.equal(ls.getItem(STORAGE_KEY_LEGACY_ITEMS), legacySnapshotBefore);
        // Reinitialize when IDB comes back -> sees 5 items (NOT overwritten by legacy localStorage!)
        factory.resetFaults();
        const recoveredBoot = await repo.reinitializeConnection();
        assert.equal(recoveredBoot.recoveryMode, false);
        assert.equal(recoveredBoot.counts?.itemsCount, 5);
        // Also test explicit recoverFromBackupJson & recoverResetToInitial from Recovery Mode
        const backupBundle = JSON.stringify({
            version: '1.0',
            items: [clone(INITIAL_KNOWLEDGE_ITEMS[0])],
            links: [],
        });
        const restoreRes = await repo.recoverFromBackupJson(backupBundle);
        assert.equal(restoreRes.success, true);
        assert.equal(restoreRes.data.itemsCount, 1);
        const resetRes = await repo.recoverResetToInitial();
        assert.equal(resetRes.success, true);
        assert.equal(resetRes.data.itemsCount, INITIAL_KNOWLEDGE_ITEMS.length);
        console.log('PASS [M7]: Post-migration authority never falls back to localStorage & recovery actions restore cleanly');
    }
    // M8: Authority anomaly (authority === 'indexedDB', IDB wiped while non-empty legacy exists) triggers Recovery Mode
    {
        const factory = new MockIndexedDbFactory();
        const ls = new MockLocalStorage();
        ls.setItem(STORAGE_AUTHORITY_KEY, 'indexedDB');
        ls.setItem(STORAGE_KEY_LEGACY_ITEMS, JSON.stringify(clone(INITIAL_KNOWLEDGE_ITEMS)));
        ls.setItem(STORAGE_KEY_LEGACY_LINKS, JSON.stringify(clone(INITIAL_KNOWLEDGE_LINKS)));
        const { repo } = makeMigrationHarness(factory, ls);
        const anomalyStatus = await repo.initialize();
        assert.equal(anomalyStatus.recoveryMode, true);
        assert.equal(anomalyStatus.recoveryErrorCode, 'IDB_CORRUPTED');
        console.log('PASS [M8]: Authority/IDB-empty mismatch enters Safe Recovery Mode instead of silent data wipe');
    }
    console.log('ALL CHECKPOINT 2 TESTS PASSED!');
}
const isMain = typeof process !== 'undefined' &&
    Array.isArray(process.argv) &&
    process.argv[1]?.includes('checkpoint2.test');
if (isMain) {
    runCheckpoint2Tests().catch((err) => {
        console.error('CHECKPOINT 2 TEST FAILED:', err);
        process.exit(1);
    });
}

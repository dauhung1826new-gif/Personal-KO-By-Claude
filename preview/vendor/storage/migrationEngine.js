import { buildCanonicalSnapshot, calculateSha256, computeIntegrityCounts, computeNonCryptographicDigest, verifySnapshotIntegrity, } from './canonicalChecksum.js';
import { classifyIdbError } from './indexedDbClient.js';
import { MIGRATION_META_RECORD_ID, STORAGE_AUTHORITY_KEY, STORAGE_KEY_LEGACY_ITEMS, STORAGE_KEY_LEGACY_LINKS, } from './types.js';
import { validateKnowledgeDataset } from './validation.js';
function readStorageSafe(storage, key) {
    if (!storage)
        return null;
    try {
        return storage.getItem(key);
    }
    catch {
        return null;
    }
}
function setAuthoritySafe(storage, value) {
    if (!storage)
        return false;
    try {
        storage.setItem(STORAGE_AUTHORITY_KEY, value);
        return true;
    }
    catch {
        return false;
    }
}
/**
 * Inspects legacy localStorage keys directly via raw getItem (NEVER triggers auto-seeding).
 */
export function inspectLegacyLocalStorageSnapshot(storage = typeof globalThis !== 'undefined' && 'localStorage' in globalThis
    ? globalThis.localStorage
    : null) {
    const rawItems = readStorageSafe(storage, STORAGE_KEY_LEGACY_ITEMS);
    const rawLinks = readStorageSafe(storage, STORAGE_KEY_LEGACY_LINKS);
    const hasLegacyItemsKey = rawItems !== null;
    const hasLegacyLinksKey = rawLinks !== null;
    if (!hasLegacyItemsKey && !hasLegacyLinksKey) {
        return {
            hasLegacyItemsKey: false,
            hasLegacyLinksKey: false,
            legacyItemsEmpty: true,
            legacyLinksEmpty: true,
            valid: true,
            items: [],
            links: [],
        };
    }
    let parsedItems = [];
    if (hasLegacyItemsKey) {
        try {
            parsedItems = JSON.parse(rawItems);
        }
        catch (err) {
            return {
                hasLegacyItemsKey,
                hasLegacyLinksKey,
                legacyItemsEmpty: false,
                legacyLinksEmpty: false,
                valid: false,
                error: `Dữ liệu tài liệu cũ trong localStorage (${STORAGE_KEY_LEGACY_ITEMS}) bị lỗi cú pháp JSON: ${err?.message || 'Invalid JSON'}.`,
                items: [],
                links: [],
            };
        }
    }
    else {
        // Legacy links key exists without items key -> treat safely instead of silently discarding links
        try {
            const maybeLinks = JSON.parse(rawLinks);
            if (Array.isArray(maybeLinks) && maybeLinks.length > 0) {
                return {
                    hasLegacyItemsKey,
                    hasLegacyLinksKey,
                    legacyItemsEmpty: true,
                    legacyLinksEmpty: false,
                    valid: false,
                    error: `Phát hiện dữ liệu liên kết cũ (${STORAGE_KEY_LEGACY_LINKS}) nhưng thiếu khóa tài liệu (${STORAGE_KEY_LEGACY_ITEMS}).`,
                    items: [],
                    links: [],
                };
            }
            parsedItems = [];
        }
        catch (err) {
            return {
                hasLegacyItemsKey,
                hasLegacyLinksKey,
                legacyItemsEmpty: true,
                legacyLinksEmpty: false,
                valid: false,
                error: `Dữ liệu liên kết cũ trong localStorage (${STORAGE_KEY_LEGACY_LINKS}) bị lỗi cú pháp JSON: ${err?.message || 'Invalid JSON'}.`,
                items: [],
                links: [],
            };
        }
    }
    let parsedLinks = [];
    if (hasLegacyLinksKey) {
        try {
            parsedLinks = JSON.parse(rawLinks);
        }
        catch (err) {
            return {
                hasLegacyItemsKey,
                hasLegacyLinksKey,
                legacyItemsEmpty: Array.isArray(parsedItems) ? parsedItems.length === 0 : false,
                legacyLinksEmpty: false,
                valid: false,
                error: `Dữ liệu liên kết cũ trong localStorage (${STORAGE_KEY_LEGACY_LINKS}) bị lỗi cú pháp JSON: ${err?.message || 'Invalid JSON'}.`,
                items: [],
                links: [],
            };
        }
    }
    const validation = validateKnowledgeDataset(parsedItems, parsedLinks, {
        allowOrphanLinks: true,
    });
    if (validation.valid === false || !validation.data) {
        return {
            hasLegacyItemsKey,
            hasLegacyLinksKey,
            legacyItemsEmpty: Array.isArray(parsedItems) ? parsedItems.length === 0 : false,
            legacyLinksEmpty: Array.isArray(parsedLinks) ? parsedLinks.length === 0 : false,
            valid: false,
            error: `Dữ liệu cũ trong localStorage không hợp lệ: ${validation.error}`,
            items: [],
            links: [],
        };
    }
    return {
        hasLegacyItemsKey,
        hasLegacyLinksKey,
        legacyItemsEmpty: validation.data.items.length === 0,
        legacyLinksEmpty: validation.data.links.length === 0,
        valid: true,
        items: validation.data.items,
        links: validation.data.links,
    };
}
export function buildLegacyBackupBundleIfReadable(storage = typeof globalThis !== 'undefined' && 'localStorage' in globalThis
    ? globalThis.localStorage
    : null) {
    const inspection = inspectLegacyLocalStorageSnapshot(storage);
    if (!inspection.hasLegacyItemsKey && !inspection.hasLegacyLinksKey) {
        return { available: false, error: 'Không có bản chụp dữ liệu cũ trong localStorage.' };
    }
    if (!inspection.valid) {
        return { available: false, error: inspection.error };
    }
    return {
        available: true,
        bundle: {
            app: 'Personal Knowledge OS',
            exportedAt: new Date().toISOString(),
            version: '1.0',
            itemCount: inspection.items.length,
            linkCount: inspection.links.length,
            items: inspection.items,
            links: inspection.links,
        },
    };
}
function appendJournal(existing, step, detail) {
    const base = Array.isArray(existing) ? [...existing] : [];
    base.push({
        step,
        timestamp: new Date().toISOString(),
        detail,
    });
    return base.slice(-25);
}
/**
 * Executes startup storage authority check and idempotent localStorage -> IndexedDB migration.
 * Guarantees:
 * - Never writes to localStorage data keys (items/links remain read-only snapshot).
 * - Never auto-fallbacks to localStorage after migration authority === 'indexedDB'.
 * - Never seeds over valid empty [] legacy dataset or corrupted legacy dataset.
 * - Sets pkos_storage_authority_v1 = 'indexedDB' ONLY AFTER verification passes and migration_meta === 'completed'.
 */
export async function runStartupMigration(repo, options = {}) {
    const storage = options.localStorageRef !== undefined
        ? options.localStorageRef
        : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
            ? globalThis.localStorage
            : null;
    const notifyPhase = (phase) => {
        if (options.onPhaseChange) {
            options.onPhaseChange(phase);
        }
    };
    notifyPhase('initializing');
    const authorityMarker = readStorageSafe(storage, STORAGE_AUTHORITY_KEY);
    const legacyInspection = inspectLegacyLocalStorageSnapshot(storage);
    const hasLegacyData = legacyInspection.hasLegacyItemsKey || legacyInspection.hasLegacyLinksKey;
    // Step 1: Open IndexedDB
    try {
        await repo.getClient().open();
    }
    catch (err) {
        const classified = classifyIdbError(err, 'mở cơ sở dữ liệu IndexedDB');
        return {
            initialized: true,
            sourceOfTruth: 'recovery_mode',
            migrationStatus: authorityMarker === 'indexedDB' ? 'completed' : 'failed',
            recoveryMode: true,
            recoveryReason: authorityMarker === 'indexedDB'
                ? `Không thể kết nối IndexedDB (nguồn dữ liệu chính sau migration): ${classified.message}`
                : `Không thể khởi tạo IndexedDB: ${classified.message}`,
            recoveryErrorCode: classified.code,
            idbAvailable: repo.getClient().isAvailable(),
            authorityMarker,
            hasLegacyLocalStorageData: hasLegacyData,
        };
    }
    // Step 2: Check existing migration_meta and IndexedDB state
    let existingMeta = null;
    try {
        existingMeta = await repo.getMigrationMeta();
    }
    catch (err) {
        const classified = classifyIdbError(err, 'đọc trạng thái migration_meta');
        return {
            initialized: true,
            sourceOfTruth: 'recovery_mode',
            migrationStatus: 'failed',
            recoveryMode: true,
            recoveryReason: `Lỗi đọc siêu dữ liệu migration từ IndexedDB: ${classified.message}`,
            recoveryErrorCode: classified.code,
            idbAvailable: true,
            authorityMarker,
            hasLegacyLocalStorageData: hasLegacyData,
        };
    }
    // Case 1: Post-migration authority === 'indexedDB'
    if (authorityMarker === 'indexedDB') {
        const snapshotRes = await repo.loadSnapshot();
        if (!snapshotRes.success || !snapshotRes.data) {
            return {
                initialized: true,
                sourceOfTruth: 'recovery_mode',
                migrationStatus: existingMeta?.status ?? 'failed',
                recoveryMode: true,
                recoveryReason: snapshotRes.error ||
                    'Không thể đọc dữ liệu từ IndexedDB sau khi đã chuyển đổi.',
                recoveryErrorCode: snapshotRes.errorCode ?? 'IDB_CORRUPTED',
                idbAvailable: true,
                authorityMarker,
                hasLegacyLocalStorageData: hasLegacyData,
            };
        }
        const idbCounts = computeIntegrityCounts(snapshotRes.data.items, snapshotRes.data.links);
        // Anomaly guard: authority says indexedDB, yet migration_meta is absent AND IDB is unexpectedly empty
        if (!existingMeta &&
            idbCounts.itemsCount === 0 &&
            idbCounts.linksCount === 0 &&
            hasLegacyData &&
            !legacyInspection.legacyItemsEmpty) {
            return {
                initialized: true,
                sourceOfTruth: 'recovery_mode',
                migrationStatus: 'failed',
                recoveryMode: true,
                recoveryReason: 'Dữ liệu IndexedDB trống bất thường và thiếu bản ghi migration_meta dù trình duyệt đánh dấu đã chuyển đổi. Hệ thống kích hoạt Recovery Mode để không ghi đè dữ liệu của bạn.',
                recoveryErrorCode: 'IDB_CORRUPTED',
                idbAvailable: true,
                authorityMarker,
                hasLegacyLocalStorageData: hasLegacyData,
                counts: idbCounts,
            };
        }
        if (existingMeta && existingMeta.status !== 'completed') {
            // Authority marker existed prematurely or DB had unfinished migration meta
            if (existingMeta.status === 'failed') {
                return {
                    initialized: true,
                    sourceOfTruth: 'recovery_mode',
                    migrationStatus: 'failed',
                    recoveryMode: true,
                    recoveryReason: existingMeta.lastError ||
                        'Trạng thái migration_meta trước đó đang ở trạng thái failed.',
                    recoveryErrorCode: existingMeta.lastErrorCode ?? 'MIGRATION_FAILED',
                    idbAvailable: true,
                    authorityMarker,
                    hasLegacyLocalStorageData: hasLegacyData,
                    counts: idbCounts,
                };
            }
        }
        return {
            initialized: true,
            sourceOfTruth: 'indexedDB',
            migrationStatus: existingMeta?.status ?? 'completed',
            recoveryMode: false,
            idbAvailable: true,
            authorityMarker,
            hasLegacyLocalStorageData: hasLegacyData,
            verificationMethod: existingMeta?.verificationMethod,
            lastChecksum: existingMeta?.targetChecksumSha256 ?? existingMeta?.targetNonCryptoDigest,
            counts: idbCounts,
        };
    }
    // Case 2: Authority marker not yet set, check if IDB already completed earlier
    if (existingMeta?.status === 'completed') {
        const snapshotRes = await repo.loadSnapshot();
        if (!snapshotRes.success || !snapshotRes.data) {
            return {
                initialized: true,
                sourceOfTruth: 'recovery_mode',
                migrationStatus: 'failed',
                recoveryMode: true,
                recoveryReason: snapshotRes.error || 'Không thể đọc dữ liệu đã hoàn tất từ IndexedDB.',
                recoveryErrorCode: snapshotRes.errorCode ?? 'IDB_CORRUPTED',
                idbAvailable: true,
                authorityMarker,
                hasLegacyLocalStorageData: hasLegacyData,
            };
        }
        const counts = computeIntegrityCounts(snapshotRes.data.items, snapshotRes.data.links);
        setAuthoritySafe(storage, 'indexedDB');
        return {
            initialized: true,
            sourceOfTruth: 'indexedDB',
            migrationStatus: 'completed',
            recoveryMode: false,
            idbAvailable: true,
            authorityMarker: readStorageSafe(storage, STORAGE_AUTHORITY_KEY) ?? 'indexedDB',
            hasLegacyLocalStorageData: hasLegacyData,
            verificationMethod: existingMeta.verificationMethod,
            lastChecksum: existingMeta.targetChecksumSha256 ?? existingMeta.targetNonCryptoDigest,
            counts,
        };
    }
    // Detect interrupted prior migration attempt
    const nowIso = new Date().toISOString();
    let journal = existingMeta?.journal ? [...existingMeta.journal] : [];
    if (existingMeta &&
        (existingMeta.status === 'in_progress' || existingMeta.status === 'verifying')) {
        journal = appendJournal(journal, 'interrupted', `Phát hiện lần chuyển đổi trước bị gián đoạn ở trạng thái "${existingMeta.status}"; tự động khởi chạy lại an toàn.`);
    }
    // Step 3: pre_check
    journal = appendJournal(journal, 'pre_check', hasLegacyData
        ? 'Đang kiểm tra tính hợp lệ dữ liệu legacy trong localStorage.'
        : 'Không có dữ liệu legacy trong localStorage; chuẩn bị khởi tạo kho tri thức mới.');
    let metaRecord = {
        id: MIGRATION_META_RECORD_ID,
        schemaVersion: 1,
        status: 'pre_check',
        sourceOfTruth: 'localStorage',
        startedAt: existingMeta?.startedAt ?? nowIso,
        lastUpdatedAt: nowIso,
        legacySnapshotInfo: {
            hasLegacyItemsKey: legacyInspection.hasLegacyItemsKey,
            hasLegacyLinksKey: legacyInspection.hasLegacyLinksKey,
            legacyItemsEmpty: legacyInspection.legacyItemsEmpty,
            legacyLinksEmpty: legacyInspection.legacyLinksEmpty,
        },
        journal,
    };
    const persistMetaSafe = async (rec) => {
        try {
            await repo.saveMigrationMeta(rec);
        }
        catch {
            // Do not crash failure reporting if quota blocks metadata write
        }
    };
    await persistMetaSafe(metaRecord);
    // If legacy localStorage exists but is corrupted/invalid -> FAIL safely without overwriting anything
    if (hasLegacyData && !legacyInspection.valid) {
        metaRecord = {
            ...metaRecord,
            status: 'failed',
            sourceOfTruth: 'recovery_mode',
            lastUpdatedAt: new Date().toISOString(),
            lastError: legacyInspection.error,
            lastErrorCode: 'VALIDATION_ERROR',
            journal: appendJournal(metaRecord.journal, 'failed', legacyInspection.error || 'Dữ liệu legacy trong localStorage không hợp lệ.'),
        };
        await persistMetaSafe(metaRecord);
        return {
            initialized: true,
            sourceOfTruth: 'recovery_mode',
            migrationStatus: 'failed',
            recoveryMode: true,
            recoveryReason: legacyInspection.error,
            recoveryErrorCode: 'VALIDATION_ERROR',
            idbAvailable: true,
            authorityMarker,
            hasLegacyLocalStorageData: true,
        };
    }
    // Determine exact source items & links to write into IndexedDB
    let sourceItems;
    let sourceLinks;
    let sourceLabel;
    if (hasLegacyData) {
        sourceItems = legacyInspection.items;
        sourceLinks = legacyInspection.links;
        sourceLabel = 'legacy_localStorage';
    }
    else {
        // Check if IDB already contains partial or pre-existing records without completed meta
        const preSnapshot = await repo.loadSnapshot();
        if (preSnapshot.success &&
            preSnapshot.data &&
            (preSnapshot.data.items.length > 0 || preSnapshot.data.links.length > 0)) {
            sourceItems = preSnapshot.data.items;
            sourceLinks = preSnapshot.data.links;
            sourceLabel = 'first_boot_seed';
        }
        else {
            const seeds = repo.getInitialSeeds();
            sourceItems = seeds.items;
            sourceLinks = seeds.links;
            sourceLabel = 'first_boot_seed';
        }
    }
    notifyPhase('migrating');
    // Step 4: Prepare canonical checksum / counts BEFORE write transaction
    const sourceCounts = computeIntegrityCounts(sourceItems, sourceLinks);
    const sourceCanonical = buildCanonicalSnapshot(sourceItems, sourceLinks);
    const sourceSha = await calculateSha256(sourceCanonical);
    const sourceNonCrypto = computeNonCryptographicDigest(sourceCanonical);
    metaRecord = {
        ...metaRecord,
        status: 'in_progress',
        lastUpdatedAt: new Date().toISOString(),
        sourceCounts,
        sourceChecksumSha256: sourceSha.ok ? sourceSha.hash : undefined,
        sourceNonCryptoDigest: sourceNonCrypto,
        journal: appendJournal(metaRecord.journal, sourceLabel === 'first_boot_seed' ? 'first_boot_seed' : 'in_progress', sourceLabel === 'first_boot_seed'
            ? `Nạp ${sourceCounts.itemsCount} tài liệu mẫu và ${sourceCounts.linksCount} liên kết vào IndexedDB.`
            : `Bắt đầu chuyển ${sourceCounts.itemsCount} tài liệu, ${sourceCounts.linksCount} liên kết, ${sourceCounts.recallCardsCount} thẻ ôn tập và ${sourceCounts.practiceLogsCount} nhật ký sang IndexedDB.`),
    };
    await persistMetaSafe(metaRecord);
    // Atomically populate items & links in IndexedDB (single readwrite transaction)
    const writeRes = await repo.replaceAllInternal(sourceItems, sourceLinks);
    if (!writeRes.success) {
        metaRecord = {
            ...metaRecord,
            status: 'failed',
            sourceOfTruth: 'recovery_mode',
            lastUpdatedAt: new Date().toISOString(),
            lastError: writeRes.error,
            lastErrorCode: writeRes.errorCode ?? 'MIGRATION_FAILED',
            journal: appendJournal(metaRecord.journal, 'failed', `Ghi dữ liệu sang IndexedDB thất bại: ${writeRes.error}`),
        };
        await persistMetaSafe(metaRecord);
        return {
            initialized: true,
            sourceOfTruth: 'recovery_mode',
            migrationStatus: 'failed',
            recoveryMode: true,
            recoveryReason: writeRes.error ||
                'Chuyển đổi dữ liệu sang IndexedDB thất bại. Dữ liệu localStorage cũ vẫn được giữ nguyên.',
            recoveryErrorCode: writeRes.errorCode ?? 'MIGRATION_FAILED',
            idbAvailable: true,
            authorityMarker: readStorageSafe(storage, STORAGE_AUTHORITY_KEY),
            hasLegacyLocalStorageData: hasLegacyData,
        };
    }
    // Step 5: verifying (Read back independently from IDB and verify full counts + checksum)
    notifyPhase('verifying');
    metaRecord = {
        ...metaRecord,
        status: 'verifying',
        lastUpdatedAt: new Date().toISOString(),
        journal: appendJournal(metaRecord.journal, 'verifying', 'Đang đọc lại toàn bộ bản ghi từ IndexedDB để đối chiếu số lượng và checksum.'),
    };
    await persistMetaSafe(metaRecord);
    const readBackRes = await repo.loadSnapshot();
    if (!readBackRes.success || !readBackRes.data) {
        const errMsg = readBackRes.error || 'Không thể đọc lại dữ liệu từ IndexedDB để đối chiếu.';
        metaRecord = {
            ...metaRecord,
            status: 'failed',
            sourceOfTruth: 'recovery_mode',
            lastUpdatedAt: new Date().toISOString(),
            lastError: errMsg,
            lastErrorCode: readBackRes.errorCode ?? 'MIGRATION_FAILED',
            journal: appendJournal(metaRecord.journal, 'failed', errMsg),
        };
        await persistMetaSafe(metaRecord);
        return {
            initialized: true,
            sourceOfTruth: 'recovery_mode',
            migrationStatus: 'failed',
            recoveryMode: true,
            recoveryReason: errMsg,
            recoveryErrorCode: readBackRes.errorCode ?? 'MIGRATION_FAILED',
            idbAvailable: true,
            authorityMarker: readStorageSafe(storage, STORAGE_AUTHORITY_KEY),
            hasLegacyLocalStorageData: hasLegacyData,
        };
    }
    const verification = await verifySnapshotIntegrity(sourceItems, sourceLinks, readBackRes.data.items, readBackRes.data.links);
    if (!verification.valid) {
        const mismatchMsg = verification.mismatchReason ||
            'Checksum hoặc số lượng bản ghi sau chuyển đổi không khớp với dữ liệu nguồn.';
        metaRecord = {
            ...metaRecord,
            status: 'failed',
            sourceOfTruth: 'recovery_mode',
            verificationMethod: verification.method,
            lastUpdatedAt: new Date().toISOString(),
            sourceCounts: verification.sourceCounts,
            targetCounts: verification.targetCounts,
            sourceChecksumSha256: verification.sourceSha256,
            targetChecksumSha256: verification.targetSha256,
            sourceNonCryptoDigest: verification.sourceNonCryptoDigest,
            targetNonCryptoDigest: verification.targetNonCryptoDigest,
            lastError: mismatchMsg,
            lastErrorCode: 'MIGRATION_CHECKSUM_MISMATCH',
            journal: appendJournal(metaRecord.journal, 'failed', mismatchMsg),
        };
        await persistMetaSafe(metaRecord);
        return {
            initialized: true,
            sourceOfTruth: 'recovery_mode',
            migrationStatus: 'failed',
            recoveryMode: true,
            recoveryReason: mismatchMsg,
            recoveryErrorCode: 'MIGRATION_CHECKSUM_MISMATCH',
            idbAvailable: true,
            authorityMarker: readStorageSafe(storage, STORAGE_AUTHORITY_KEY),
            hasLegacyLocalStorageData: hasLegacyData,
            verificationMethod: verification.method,
            counts: verification.targetCounts,
        };
    }
    // Step 6: completed -> commit metadata FIRST, THEN set authority marker
    const completedAt = new Date().toISOString();
    metaRecord = {
        ...metaRecord,
        status: 'completed',
        sourceOfTruth: 'indexedDB',
        verificationMethod: verification.method,
        completedAt,
        lastUpdatedAt: completedAt,
        sourceCounts: verification.sourceCounts,
        targetCounts: verification.targetCounts,
        sourceChecksumSha256: verification.sourceSha256,
        targetChecksumSha256: verification.targetSha256,
        sourceNonCryptoDigest: verification.sourceNonCryptoDigest,
        targetNonCryptoDigest: verification.targetNonCryptoDigest,
        lastError: undefined,
        lastErrorCode: undefined,
        journal: appendJournal(metaRecord.journal, 'completed', `Hoàn tất chuyển đổi và xác minh toàn vẹn (${verification.method}).`),
    };
    try {
        await repo.saveMigrationMeta(metaRecord);
    }
    catch (err) {
        const classified = classifyIdbError(err, 'lưu trạng thái hoàn tất migration_meta');
        return {
            initialized: true,
            sourceOfTruth: 'recovery_mode',
            migrationStatus: 'failed',
            recoveryMode: true,
            recoveryReason: classified.message,
            recoveryErrorCode: classified.code,
            idbAvailable: true,
            authorityMarker: readStorageSafe(storage, STORAGE_AUTHORITY_KEY),
            hasLegacyLocalStorageData: hasLegacyData,
        };
    }
    // ONLY AFTER verifying succeeds and migration_meta === 'completed'
    setAuthoritySafe(storage, 'indexedDB');
    return {
        initialized: true,
        sourceOfTruth: 'indexedDB',
        migrationStatus: 'completed',
        recoveryMode: false,
        idbAvailable: true,
        authorityMarker: readStorageSafe(storage, STORAGE_AUTHORITY_KEY) ?? 'indexedDB',
        hasLegacyLocalStorageData: hasLegacyData,
        verificationMethod: verification.method,
        lastChecksum: verification.targetSha256 ?? verification.targetNonCryptoDigest,
        counts: verification.targetCounts,
    };
}

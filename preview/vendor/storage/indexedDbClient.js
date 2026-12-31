import { PKOS_DB_NAME, PKOS_DB_VERSION, STORE_ITEMS, STORE_LINKS, STORE_MIGRATION_META, } from './types.js';
export class StorageClientError extends Error {
    code;
    isQuotaError;
    originalError;
    constructor(code, message, originalError) {
        super(message);
        this.name = 'StorageClientError';
        this.code = code;
        this.isQuotaError = code === 'QUOTA_EXCEEDED';
        this.originalError = originalError;
    }
}
export function isQuotaExceededStorageError(err) {
    if (!err || typeof err !== 'object')
        return false;
    if (err instanceof StorageClientError && err.code === 'QUOTA_EXCEEDED') {
        return true;
    }
    const anyErr = err;
    const name = String(anyErr.name || '');
    const message = String(anyErr.message || '');
    const code = Number(anyErr.code || 0);
    return (name === 'QuotaExceededError' ||
        name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        code === 22 ||
        code === 1014 ||
        /quota/i.test(message) ||
        /đầy bộ nhớ/i.test(message));
}
export function classifyIdbError(err, fallbackAction = 'thao tác với IndexedDB') {
    if (err instanceof StorageClientError) {
        return err;
    }
    if (isQuotaExceededStorageError(err)) {
        return new StorageClientError('QUOTA_EXCEEDED', `Bộ nhớ trình duyệt (IndexedDB) đã đầy khi ${fallbackAction}. Vui lòng xuất sao lưu JSON hoặc xóa bớt tài liệu cũ trước khi thử lại.`, err);
    }
    const anyErr = err;
    const name = String(anyErr?.name || '');
    const msg = String(anyErr?.message || '');
    if (name === 'SecurityError' ||
        /indexedDB.*unavailable/i.test(msg) ||
        /access.*denied/i.test(msg)) {
        return new StorageClientError('IDB_UNAVAILABLE', `IndexedDB không khả dụng trong môi trường trình duyệt hiện tại (${msg || name}).`, err);
    }
    if (name === 'VersionError' || name === 'NotFoundError') {
        return new StorageClientError('IDB_CORRUPTED', `Cấu trúc cơ sở dữ liệu IndexedDB không hợp lệ hoặc bị hỏng khi ${fallbackAction}: ${msg || name}`, err);
    }
    if (name === 'AbortError' || name === 'TransactionInactiveError') {
        return new StorageClientError('IDB_ABORTED', `Giao dịch IndexedDB bị hủy trước khi hoàn tất khi ${fallbackAction}: ${msg || name}`, err);
    }
    if (name === 'ConstraintError') {
        return new StorageClientError('CONFLICT_OR_DUPLICATE', `Xung đột khóa dữ liệu trong IndexedDB khi ${fallbackAction}: ${msg || name}`, err);
    }
    return new StorageClientError('UNKNOWN_ERROR', msg
        ? `Không thể ${fallbackAction}: ${msg}`
        : `Đã xảy ra lỗi không xác định khi ${fallbackAction}.`, err);
}
export class IndexedDbClient {
    dbName;
    dbVersion;
    customFactory;
    blockedTimeoutMs;
    onVersionChangeCallback;
    db = null;
    openingPromise = null;
    constructor(options = {}) {
        this.dbName = options.dbName ?? PKOS_DB_NAME;
        this.dbVersion = options.dbVersion ?? PKOS_DB_VERSION;
        this.customFactory = options.idbFactory;
        this.blockedTimeoutMs = options.blockedTimeoutMs ?? 4000;
        this.onVersionChangeCallback = options.onVersionChange;
    }
    setOnVersionChange(callback) {
        this.onVersionChangeCallback = callback;
    }
    getFactory() {
        if (this.customFactory)
            return this.customFactory;
        if (typeof globalThis !== 'undefined' && globalThis.indexedDB) {
            return globalThis.indexedDB;
        }
        return null;
    }
    isAvailable() {
        return this.getFactory() !== null;
    }
    isOpen() {
        return this.db !== null;
    }
    close() {
        if (this.db) {
            try {
                this.db.close();
            }
            catch {
                // Ignore close errors
            }
            this.db = null;
        }
    }
    async reinitializeConnection() {
        this.close();
        this.openingPromise = null;
        await this.open();
    }
    ensureSchemaOnUpgrade(db, tx) {
        // 1. items store (keyPath: 'id', indexes: domain, dateAdded, understandingStatus)
        let itemsStore;
        if (!db.objectStoreNames.contains(STORE_ITEMS)) {
            itemsStore = db.createObjectStore(STORE_ITEMS, { keyPath: 'id' });
        }
        else if (tx) {
            itemsStore = tx.objectStore(STORE_ITEMS);
        }
        else {
            throw new StorageClientError('IDB_CORRUPTED', 'Không thể truy cập transaction nâng cấp cho store items.');
        }
        if (!itemsStore.indexNames.contains('domain')) {
            itemsStore.createIndex('domain', 'domain', { unique: false });
        }
        if (!itemsStore.indexNames.contains('dateAdded')) {
            itemsStore.createIndex('dateAdded', 'dateAdded', { unique: false });
        }
        if (!itemsStore.indexNames.contains('understandingStatus')) {
            itemsStore.createIndex('understandingStatus', 'understandingStatus', {
                unique: false,
            });
        }
        // 2. links store (keyPath: 'id', indexes: sourceId, targetId, relationshipType)
        let linksStore;
        if (!db.objectStoreNames.contains(STORE_LINKS)) {
            linksStore = db.createObjectStore(STORE_LINKS, { keyPath: 'id' });
        }
        else if (tx) {
            linksStore = tx.objectStore(STORE_LINKS);
        }
        else {
            throw new StorageClientError('IDB_CORRUPTED', 'Không thể truy cập transaction nâng cấp cho store links.');
        }
        if (!linksStore.indexNames.contains('sourceId')) {
            linksStore.createIndex('sourceId', 'sourceId', { unique: false });
        }
        if (!linksStore.indexNames.contains('targetId')) {
            linksStore.createIndex('targetId', 'targetId', { unique: false });
        }
        if (!linksStore.indexNames.contains('relationshipType')) {
            linksStore.createIndex('relationshipType', 'relationshipType', {
                unique: false,
            });
        }
        // 3. migration_meta store (keyPath: 'id', no secondary indexes)
        if (!db.objectStoreNames.contains(STORE_MIGRATION_META)) {
            db.createObjectStore(STORE_MIGRATION_META, { keyPath: 'id' });
        }
    }
    verifyRequiredStores(db) {
        const required = [STORE_ITEMS, STORE_LINKS, STORE_MIGRATION_META];
        for (const storeName of required) {
            if (!db.objectStoreNames.contains(storeName)) {
                throw new StorageClientError('IDB_CORRUPTED', `IndexedDB thiếu object store bắt buộc "${storeName}".`);
            }
        }
    }
    async open() {
        if (this.db) {
            return this.db;
        }
        if (this.openingPromise) {
            return this.openingPromise;
        }
        const factory = this.getFactory();
        if (!factory) {
            throw new StorageClientError('IDB_UNAVAILABLE', 'Trình duyệt hoặc môi trường hiện tại không hỗ trợ IndexedDB.');
        }
        this.openingPromise = new Promise((resolve, reject) => {
            let settled = false;
            let blockedTimer = null;
            let request;
            const clearBlockedTimer = () => {
                if (blockedTimer !== null) {
                    clearTimeout(blockedTimer);
                    blockedTimer = null;
                }
            };
            const fail = (err) => {
                if (settled)
                    return;
                settled = true;
                clearBlockedTimer();
                this.openingPromise = null;
                reject(err);
            };
            try {
                request = factory.open(this.dbName, this.dbVersion);
            }
            catch (err) {
                fail(classifyIdbError(err, 'mở cơ sở dữ liệu IndexedDB'));
                return;
            }
            request.onupgradeneeded = (event) => {
                try {
                    const upgradedDb = request.result;
                    const upgradeTx = request.transaction || event?.target?.transaction || null;
                    this.ensureSchemaOnUpgrade(upgradedDb, upgradeTx);
                }
                catch (err) {
                    try {
                        request.transaction?.abort();
                    }
                    catch {
                        // ignore
                    }
                    fail(classifyIdbError(err, 'khởi tạo schema IndexedDB'));
                }
            };
            request.onblocked = () => {
                clearBlockedTimer();
                blockedTimer = setTimeout(() => {
                    fail(new StorageClientError('IDB_BLOCKED', 'Kết nối IndexedDB đang bị chặn bởi một tab hoặc tiến trình khác đang mở cơ sở dữ liệu cũ. Hãy đóng các tab khác và thử lại.'));
                }, this.blockedTimeoutMs);
            };
            request.onerror = () => {
                fail(classifyIdbError(request.error, 'mở IndexedDB'));
            };
            request.onsuccess = () => {
                clearBlockedTimer();
                const database = request.result;
                try {
                    this.verifyRequiredStores(database);
                }
                catch (err) {
                    try {
                        database.close();
                    }
                    catch {
                        // ignore
                    }
                    fail(classifyIdbError(err, 'xác minh cấu trúc IndexedDB'));
                    return;
                }
                database.onversionchange = () => {
                    this.close();
                    if (this.onVersionChangeCallback) {
                        this.onVersionChangeCallback();
                    }
                };
                database.onclose = () => {
                    if (this.db === database) {
                        this.db = null;
                    }
                };
                this.db = database;
                if (!settled) {
                    settled = true;
                    this.openingPromise = null;
                    resolve(database);
                }
            };
        });
        return this.openingPromise;
    }
    /**
     * Executes an IndexedDB transaction.
     * CRITICAL: `executor` MUST only schedule synchronous IDB requests (via direct DOM callbacks
     * inside tx/req.onsuccess). Never `await` external async APIs inside `executor`, because IDB
     * auto-commits transactions once no IDB requests remain pending across non-IDB awaits.
     * The returned Promise resolves ONLY on `tx.oncomplete` and rejects on `tx.onabort` / `tx.onerror`.
     */
    async runTransaction(storeNames, mode, executor, actionLabel = 'thực thi giao dịch IndexedDB') {
        const db = await this.open();
        return new Promise((resolve, reject) => {
            let tx;
            try {
                tx = db.transaction(storeNames, mode);
            }
            catch (err) {
                reject(classifyIdbError(err, actionLabel));
                return;
            }
            let hasResult = false;
            let resultValue;
            let explicitError = null;
            let settled = false;
            const setResult = (val) => {
                hasResult = true;
                resultValue = val;
            };
            const abortWithError = (err) => {
                if (!explicitError) {
                    explicitError = err;
                }
                try {
                    tx.abort();
                }
                catch {
                    // Transaction may already be aborting/finished
                }
            };
            const finishReject = (err) => {
                if (settled)
                    return;
                settled = true;
                reject(explicitError ?? classifyIdbError(err, actionLabel));
            };
            tx.oncomplete = () => {
                if (settled)
                    return;
                settled = true;
                if (explicitError) {
                    reject(explicitError);
                    return;
                }
                resolve((hasResult ? resultValue : undefined));
            };
            tx.onabort = () => {
                finishReject(tx.error ||
                    new StorageClientError('IDB_ABORTED', `Giao dịch bị hủy khi ${actionLabel}.`));
            };
            tx.onerror = () => {
                finishReject(tx.error);
            };
            try {
                executor(tx, setResult, abortWithError);
            }
            catch (err) {
                abortWithError(classifyIdbError(err, actionLabel));
            }
        });
    }
    async getAllFromStore(storeName) {
        return this.runTransaction(storeName, 'readonly', (tx, setResult, abortWithError) => {
            const store = tx.objectStore(storeName);
            const req = store.getAll();
            req.onsuccess = () => {
                setResult(Array.isArray(req.result) ? req.result : []);
            };
            req.onerror = () => {
                abortWithError(classifyIdbError(req.error, `đọc dữ liệu từ ${storeName}`));
            };
        }, `đọc danh sách từ ${storeName}`);
    }
    async getByKey(storeName, key) {
        return this.runTransaction(storeName, 'readonly', (tx, setResult, abortWithError) => {
            const store = tx.objectStore(storeName);
            const req = store.get(key);
            req.onsuccess = () => {
                setResult(req.result !== undefined ? req.result : null);
            };
            req.onerror = () => {
                abortWithError(classifyIdbError(req.error, `đọc bản ghi từ ${storeName}`));
            };
        }, `đọc bản ghi từ ${storeName}`);
    }
    async putRecord(storeName, record) {
        return this.runTransaction(storeName, 'readwrite', (tx, setResult, abortWithError) => {
            const store = tx.objectStore(storeName);
            const req = store.put(record);
            req.onsuccess = () => {
                setResult(record);
            };
            req.onerror = () => {
                abortWithError(classifyIdbError(req.error, `lưu bản ghi vào ${storeName}`));
            };
        }, `lưu bản ghi vào ${storeName}`);
    }
}

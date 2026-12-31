/**
 * Test-only in-memory IndexedDB & Storage mocks to verify transactional behavior,
 * schema upgrade, rollback on abort/quota failure, blocked/versionchange events,
 * and migration state machine under Node/tsx without installing external packages.
 */
export class MockDomException extends Error {
    code;
    constructor(name, message, code = 0) {
        super(message);
        this.name = name;
        this.code = code;
    }
}
export class MockLocalStorage {
    map = new Map();
    failOnSetKeys = new Set();
    get length() {
        return this.map.size;
    }
    clear() {
        this.map.clear();
    }
    getItem(key) {
        return this.map.has(key) ? this.map.get(key) : null;
    }
    key(index) {
        return Array.from(this.map.keys())[index] ?? null;
    }
    removeItem(key) {
        this.map.delete(key);
    }
    setItem(key, value) {
        if (this.failOnSetKeys.has(key)) {
            throw new MockDomException('QuotaExceededError', 'localStorage quota exceeded', 22);
        }
        this.map.set(key, String(value));
    }
}
class MockDOMStringList {
    items;
    constructor(items) {
        this.items = Array.from(items);
    }
    get length() {
        return this.items.length;
    }
    contains(val) {
        return this.items.includes(val);
    }
    item(index) {
        return this.items[index] ?? null;
    }
    [Symbol.iterator]() {
        return this.items[Symbol.iterator]();
    }
}
function deepClone(val) {
    return JSON.parse(JSON.stringify(val));
}
export class MockIndexedDbFactory {
    databases = new Map();
    faults = {};
    putCounter = new Map();
    resetFaults() {
        this.faults = {};
        this.putCounter.clear();
    }
    inspectRawDb(name) {
        return this.databases.get(name);
    }
    open(name, version = 1) {
        if (this.faults.forceUnavailable) {
            throw new MockDomException('SecurityError', 'IndexedDB is disabled in private mode');
        }
        const req = {
            result: undefined,
            error: null,
            transaction: null,
            onsuccess: null,
            onerror: null,
            onupgradeneeded: null,
            onblocked: null,
        };
        queueMicrotask(() => {
            if (this.faults.forceBlocked) {
                if (typeof req.onblocked === 'function') {
                    req.onblocked({ target: req });
                }
                return;
            }
            let backing = this.databases.get(name);
            const isNew = !backing;
            const oldVersion = backing ? backing.version : 0;
            if (backing && version < backing.version) {
                req.error = new MockDomException('VersionError', 'Requested version is lower than existing version');
                if (typeof req.onerror === 'function')
                    req.onerror({ target: req });
                return;
            }
            if (!backing) {
                backing = { version: 0, stores: new Map() };
                this.databases.set(name, backing);
            }
            const needsUpgrade = isNew || version > backing.version;
            const dbInstance = new MockIDBDatabase(name, backing, this);
            if (needsUpgrade) {
                backing.version = version;
                const tx = new MockIDBTransaction(dbInstance, backing, Array.from(backing.stores.keys()), 'versionchange', this);
                req.result = dbInstance;
                req.transaction = tx;
                if (typeof req.onupgradeneeded === 'function') {
                    try {
                        req.onupgradeneeded({
                            target: req,
                            oldVersion,
                            newVersion: version,
                        });
                    }
                    catch (err) {
                        tx.abort();
                        req.error = err;
                        if (typeof req.onerror === 'function')
                            req.onerror({ target: req });
                        return;
                    }
                }
                if (tx.aborted) {
                    req.error = tx.error || new MockDomException('AbortError', 'Upgrade aborted');
                    if (typeof req.onerror === 'function')
                        req.onerror({ target: req });
                    return;
                }
                queueMicrotask(() => {
                    tx.complete();
                    if (typeof req.onsuccess === 'function')
                        req.onsuccess({ target: req });
                });
            }
            else {
                req.result = dbInstance;
                if (typeof req.onsuccess === 'function')
                    req.onsuccess({ target: req });
            }
        });
        return req;
    }
    deleteDatabase(name) {
        const req = { onsuccess: null, onerror: null };
        queueMicrotask(() => {
            this.databases.delete(name);
            if (typeof req.onsuccess === 'function')
                req.onsuccess({ target: req });
        });
        return req;
    }
    shouldFailPut(storeName) {
        if (this.faults.failPutOnStore === storeName) {
            return new MockDomException('QuotaExceededError', 'Simulated QuotaExceededError on put', 22);
        }
        if (this.faults.failPutAfterCount && this.faults.failPutAfterCount.store === storeName) {
            const next = (this.putCounter.get(storeName) ?? 0) + 1;
            this.putCounter.set(storeName, next);
            if (next >= this.faults.failPutAfterCount.count) {
                return this.faults.failPutAfterCount.error;
            }
        }
        return null;
    }
}
class MockIDBDatabase {
    name;
    backing;
    factory;
    onversionchange = null;
    onclose = null;
    closed = false;
    constructor(name, backing, factory) {
        this.name = name;
        this.backing = backing;
        this.factory = factory;
    }
    get version() {
        return this.backing.version;
    }
    get objectStoreNames() {
        return new MockDOMStringList(this.backing.stores.keys());
    }
    close() {
        this.closed = true;
        if (typeof this.onclose === 'function') {
            this.onclose({ target: this });
        }
    }
    triggerVersionChange() {
        if (typeof this.onversionchange === 'function') {
            this.onversionchange({ target: this });
        }
    }
    createObjectStore(name, options) {
        const keyPath = typeof options?.keyPath === 'string' ? options.keyPath : 'id';
        const storeBacking = {
            keyPath,
            indexes: new Map(),
            records: new Map(),
        };
        this.backing.stores.set(name, storeBacking);
        return new MockIDBObjectStore(name, storeBacking, undefined, this.factory);
    }
    deleteObjectStore(name) {
        this.backing.stores.delete(name);
    }
    transaction(storeNames, mode = 'readonly') {
        if (this.closed) {
            throw new MockDomException('InvalidStateError', 'Database connection is closing');
        }
        const list = Array.isArray(storeNames) ? storeNames : [storeNames];
        for (const s of list) {
            if (!this.backing.stores.has(s)) {
                throw new MockDomException('NotFoundError', `Object store "${s}" does not exist`);
            }
        }
        const tx = new MockIDBTransaction(this, this.backing, list, mode, this.factory);
        queueMicrotask(() => {
            if (!tx.aborted && !tx.completed && tx.pendingRequests === 0) {
                tx.complete();
            }
        });
        return tx;
    }
}
class MockIDBTransaction {
    db;
    backing;
    storeNamesList;
    mode;
    factory;
    error = null;
    aborted = false;
    completed = false;
    pendingRequests = 0;
    oncomplete = null;
    onabort = null;
    onerror = null;
    // Snapshot before write tx for atomic rollback on abort()
    snapshots = new Map();
    constructor(db, backing, storeNames, mode, factory) {
        this.db = db;
        this.backing = backing;
        this.storeNamesList = storeNames;
        this.mode = mode;
        this.factory = factory;
        if (mode === 'readwrite') {
            for (const name of storeNames) {
                const s = backing.stores.get(name);
                if (s) {
                    const snap = new Map();
                    for (const [k, v] of s.records.entries()) {
                        snap.set(k, deepClone(v));
                    }
                    this.snapshots.set(name, snap);
                }
            }
        }
    }
    objectStore(name) {
        const storeBacking = this.backing.stores.get(name);
        if (!storeBacking) {
            throw new MockDomException('NotFoundError', `Store ${name} not found in transaction`);
        }
        return new MockIDBObjectStore(name, storeBacking, this, this.factory);
    }
    abort() {
        if (this.aborted || this.completed)
            return;
        this.aborted = true;
        // Restore snapshots
        for (const [storeName, snap] of this.snapshots.entries()) {
            const s = this.backing.stores.get(storeName);
            if (s) {
                s.records = snap;
            }
        }
        if (!this.error) {
            this.error = new MockDomException('AbortError', 'Transaction aborted');
        }
        queueMicrotask(() => {
            if (typeof this.onabort === 'function') {
                this.onabort({ target: this });
            }
        });
    }
    complete() {
        if (this.aborted || this.completed)
            return;
        this.completed = true;
        if (typeof this.oncomplete === 'function') {
            this.oncomplete({ target: this });
        }
    }
    scheduleRequest(fn, req) {
        if (this.aborted || this.completed) {
            throw new MockDomException('TransactionInactiveError', 'Transaction is no longer active');
        }
        this.pendingRequests += 1;
        queueMicrotask(() => {
            this.pendingRequests -= 1;
            if (this.aborted) {
                return;
            }
            const outcome = fn();
            if (outcome.ok) {
                req.result = outcome.value;
                if (typeof req.onsuccess === 'function') {
                    req.onsuccess({ target: req });
                }
                queueMicrotask(() => {
                    if (!this.aborted && !this.completed && this.pendingRequests === 0) {
                        this.complete();
                    }
                });
            }
            else {
                req.error = outcome.error;
                this.error = outcome.error;
                if (typeof req.onerror === 'function') {
                    req.onerror({ target: req });
                }
                this.abort();
            }
        });
    }
}
class MockIDBObjectStore {
    name;
    store;
    tx;
    factory;
    constructor(name, store, tx, factory) {
        this.name = name;
        this.store = store;
        this.tx = tx;
        this.factory = factory;
    }
    get indexNames() {
        return new MockDOMStringList(this.store.indexes.keys());
    }
    createIndex(name, keyPath, options) {
        this.store.indexes.set(name, { keyPath, unique: Boolean(options?.unique) });
        return { name, keyPath };
    }
    get(key) {
        const req = { result: undefined, error: null, onsuccess: null, onerror: null };
        this.tx.scheduleRequest(() => {
            const k = String(key);
            const val = this.store.records.get(k);
            return { ok: true, value: val !== undefined ? deepClone(val) : undefined };
        }, req);
        return req;
    }
    getAll() {
        const req = { result: undefined, error: null, onsuccess: null, onerror: null };
        this.tx.scheduleRequest(() => {
            if (this.factory.faults.failGetAllOnStore === this.name) {
                return {
                    ok: false,
                    error: new MockDomException('UnknownError', `Simulated read failure on ${this.name}`),
                };
            }
            const list = Array.from(this.store.records.values()).map((v) => deepClone(v));
            return { ok: true, value: list };
        }, req);
        return req;
    }
    put(value) {
        if (this.tx?.mode === 'readonly') {
            throw new MockDomException('ReadOnlyError', 'Cannot write in readonly transaction');
        }
        const req = { result: undefined, error: null, onsuccess: null, onerror: null };
        this.tx.scheduleRequest(() => {
            const injected = this.factory.shouldFailPut(this.name);
            if (injected) {
                return { ok: false, error: injected };
            }
            const key = value?.[this.store.keyPath];
            if (!key) {
                return {
                    ok: false,
                    error: new MockDomException('DataError', `Missing keyPath "${this.store.keyPath}"`),
                };
            }
            this.store.records.set(String(key), deepClone(value));
            return { ok: true, value: key };
        }, req);
        return req;
    }
    delete(key) {
        if (this.tx?.mode === 'readonly') {
            throw new MockDomException('ReadOnlyError', 'Cannot delete in readonly transaction');
        }
        const req = { result: undefined, error: null, onsuccess: null, onerror: null };
        this.tx.scheduleRequest(() => {
            this.store.records.delete(String(key));
            return { ok: true, value: undefined };
        }, req);
        return req;
    }
    clear() {
        if (this.tx?.mode === 'readonly') {
            throw new MockDomException('ReadOnlyError', 'Cannot clear in readonly transaction');
        }
        const req = { result: undefined, error: null, onsuccess: null, onerror: null };
        this.tx.scheduleRequest(() => {
            this.store.records.clear();
            return { ok: true, value: undefined };
        }, req);
        return req;
    }
}

/**
 * Test-only in-memory IndexedDB & Storage mocks to verify transactional behavior,
 * schema upgrade, rollback on abort/quota failure, blocked/versionchange events,
 * and migration state machine under Node/tsx without installing external packages.
 */

export class MockDomException extends Error {
  public readonly code: number;
  constructor(name: string, message: string, code = 0) {
    super(message);
    this.name = name;
    this.code = code;
  }
}

export class MockLocalStorage implements Storage {
  private map = new Map<string, string>();
  public failOnSetKeys = new Set<string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.failOnSetKeys.has(key)) {
      throw new MockDomException('QuotaExceededError', 'localStorage quota exceeded', 22);
    }
    this.map.set(key, String(value));
  }
}

interface StoreBacking {
  keyPath: string;
  indexes: Map<string, { keyPath: string; unique: boolean }>;
  records: Map<string, any>;
}

interface DbBacking {
  version: number;
  stores: Map<string, StoreBacking>;
}

class MockDOMStringList {
  private items: string[];
  constructor(items: Iterable<string>) {
    this.items = Array.from(items);
  }
  get length(): number {
    return this.items.length;
  }
  contains(val: string): boolean {
    return this.items.includes(val);
  }
  item(index: number): string | null {
    return this.items[index] ?? null;
  }
  [Symbol.iterator](): IterableIterator<string> {
    return this.items[Symbol.iterator]();
  }
}

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val));
}

export interface FaultInjectionConfig {
  forceUnavailable?: boolean;
  forceBlocked?: boolean;
  failPutOnStore?: string;
  failPutAfterCount?: { store: string; count: number; error: Error };
  failGetAllOnStore?: string;
}

export class MockIndexedDbFactory {
  private databases = new Map<string, DbBacking>();
  public faults: FaultInjectionConfig = {};
  private putCounter = new Map<string, number>();

  public resetFaults(): void {
    this.faults = {};
    this.putCounter.clear();
  }

  public inspectRawDb(name: string): DbBacking | undefined {
    return this.databases.get(name);
  }

  public open(name: string, version = 1): IDBOpenDBRequest {
    if (this.faults.forceUnavailable) {
      throw new MockDomException('SecurityError', 'IndexedDB is disabled in private mode');
    }

    const req: any = {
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
        if (typeof req.onerror === 'function') req.onerror({ target: req });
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
        const tx = new MockIDBTransaction(
          dbInstance,
          backing,
          Array.from(backing.stores.keys()),
          'versionchange',
          this
        );
        req.result = dbInstance;
        req.transaction = tx;
        if (typeof req.onupgradeneeded === 'function') {
          try {
            req.onupgradeneeded({
              target: req,
              oldVersion,
              newVersion: version,
            });
          } catch (err: any) {
            tx.abort();
            req.error = err;
            if (typeof req.onerror === 'function') req.onerror({ target: req });
            return;
          }
        }
        if (tx.aborted) {
          req.error = tx.error || new MockDomException('AbortError', 'Upgrade aborted');
          if (typeof req.onerror === 'function') req.onerror({ target: req });
          return;
        }
        queueMicrotask(() => {
          tx.complete();
          if (typeof req.onsuccess === 'function') req.onsuccess({ target: req });
        });
      } else {
        req.result = dbInstance;
        if (typeof req.onsuccess === 'function') req.onsuccess({ target: req });
      }
    });

    return req as IDBOpenDBRequest;
  }

  public deleteDatabase(name: string): IDBOpenDBRequest {
    const req: any = { onsuccess: null, onerror: null };
    queueMicrotask(() => {
      this.databases.delete(name);
      if (typeof req.onsuccess === 'function') req.onsuccess({ target: req });
    });
    return req as IDBOpenDBRequest;
  }

  public shouldFailPut(storeName: string): Error | null {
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
  public readonly name: string;
  private readonly backing: DbBacking;
  private readonly factory: MockIndexedDbFactory;
  public onversionchange: ((ev: any) => void) | null = null;
  public onclose: ((ev: any) => void) | null = null;
  public closed = false;

  constructor(name: string, backing: DbBacking, factory: MockIndexedDbFactory) {
    this.name = name;
    this.backing = backing;
    this.factory = factory;
  }

  get version(): number {
    return this.backing.version;
  }

  get objectStoreNames(): DOMStringList {
    return new MockDOMStringList(this.backing.stores.keys()) as unknown as DOMStringList;
  }

  close(): void {
    this.closed = true;
    if (typeof this.onclose === 'function') {
      this.onclose({ target: this });
    }
  }

  triggerVersionChange(): void {
    if (typeof this.onversionchange === 'function') {
      this.onversionchange({ target: this });
    }
  }

  createObjectStore(name: string, options?: IDBObjectStoreParameters): IDBObjectStore {
    const keyPath = typeof options?.keyPath === 'string' ? options.keyPath : 'id';
    const storeBacking: StoreBacking = {
      keyPath,
      indexes: new Map(),
      records: new Map(),
    };
    this.backing.stores.set(name, storeBacking);
    return new MockIDBObjectStore(name, storeBacking, undefined, this.factory) as unknown as IDBObjectStore;
  }

  deleteObjectStore(name: string): void {
    this.backing.stores.delete(name);
  }

  transaction(
    storeNames: string | string[],
    mode: IDBTransactionMode = 'readonly'
  ): IDBTransaction {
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
    return tx as unknown as IDBTransaction;
  }
}

class MockIDBTransaction {
  public readonly db: MockIDBDatabase;
  private readonly backing: DbBacking;
  private readonly storeNamesList: string[];
  public readonly mode: IDBTransactionMode;
  private readonly factory: MockIndexedDbFactory;

  public error: any = null;
  public aborted = false;
  public completed = false;
  public pendingRequests = 0;

  public oncomplete: ((ev: any) => void) | null = null;
  public onabort: ((ev: any) => void) | null = null;
  public onerror: ((ev: any) => void) | null = null;

  // Snapshot before write tx for atomic rollback on abort()
  private snapshots = new Map<string, Map<string, any>>();

  constructor(
    db: MockIDBDatabase,
    backing: DbBacking,
    storeNames: string[],
    mode: IDBTransactionMode,
    factory: MockIndexedDbFactory
  ) {
    this.db = db;
    this.backing = backing;
    this.storeNamesList = storeNames;
    this.mode = mode;
    this.factory = factory;

    if (mode === 'readwrite') {
      for (const name of storeNames) {
        const s = backing.stores.get(name);
        if (s) {
          const snap = new Map<string, any>();
          for (const [k, v] of s.records.entries()) {
            snap.set(k, deepClone(v));
          }
          this.snapshots.set(name, snap);
        }
      }
    }
  }

  objectStore(name: string): IDBObjectStore {
    const storeBacking = this.backing.stores.get(name);
    if (!storeBacking) {
      throw new MockDomException('NotFoundError', `Store ${name} not found in transaction`);
    }
    return new MockIDBObjectStore(name, storeBacking, this, this.factory) as unknown as IDBObjectStore;
  }

  abort(): void {
    if (this.aborted || this.completed) return;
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

  complete(): void {
    if (this.aborted || this.completed) return;
    this.completed = true;
    if (typeof this.oncomplete === 'function') {
      this.oncomplete({ target: this });
    }
  }

  scheduleRequest(fn: () => { ok: true; value: any } | { ok: false; error: any }, req: any): void {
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
      } else {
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
  public readonly name: string;
  private readonly store: StoreBacking;
  private readonly tx?: MockIDBTransaction;
  private readonly factory: MockIndexedDbFactory;

  constructor(
    name: string,
    store: StoreBacking,
    tx: MockIDBTransaction | undefined,
    factory: MockIndexedDbFactory
  ) {
    this.name = name;
    this.store = store;
    this.tx = tx;
    this.factory = factory;
  }

  get indexNames(): DOMStringList {
    return new MockDOMStringList(this.store.indexes.keys()) as unknown as DOMStringList;
  }

  createIndex(name: string, keyPath: string, options?: IDBIndexParameters): IDBIndex {
    this.store.indexes.set(name, { keyPath, unique: Boolean(options?.unique) });
    return { name, keyPath } as unknown as IDBIndex;
  }

  get(key: IDBValidKey): IDBRequest {
    const req: any = { result: undefined, error: null, onsuccess: null, onerror: null };
    this.tx!.scheduleRequest(() => {
      const k = String(key);
      const val = this.store.records.get(k);
      return { ok: true, value: val !== undefined ? deepClone(val) : undefined };
    }, req);
    return req as IDBRequest;
  }

  getAll(): IDBRequest {
    const req: any = { result: undefined, error: null, onsuccess: null, onerror: null };
    this.tx!.scheduleRequest(() => {
      if (this.factory.faults.failGetAllOnStore === this.name) {
        return {
          ok: false,
          error: new MockDomException('UnknownError', `Simulated read failure on ${this.name}`),
        };
      }
      const list = Array.from(this.store.records.values()).map((v) => deepClone(v));
      return { ok: true, value: list };
    }, req);
    return req as IDBRequest;
  }

  put(value: any): IDBRequest {
    if (this.tx?.mode === 'readonly') {
      throw new MockDomException('ReadOnlyError', 'Cannot write in readonly transaction');
    }
    const req: any = { result: undefined, error: null, onsuccess: null, onerror: null };
    this.tx!.scheduleRequest(() => {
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
    return req as IDBRequest;
  }

  delete(key: IDBValidKey): IDBRequest {
    if (this.tx?.mode === 'readonly') {
      throw new MockDomException('ReadOnlyError', 'Cannot delete in readonly transaction');
    }
    const req: any = { result: undefined, error: null, onsuccess: null, onerror: null };
    this.tx!.scheduleRequest(() => {
      this.store.records.delete(String(key));
      return { ok: true, value: undefined };
    }, req);
    return req as IDBRequest;
  }

  clear(): IDBRequest {
    if (this.tx?.mode === 'readonly') {
      throw new MockDomException('ReadOnlyError', 'Cannot clear in readonly transaction');
    }
    const req: any = { result: undefined, error: null, onsuccess: null, onerror: null };
    this.tx!.scheduleRequest(() => {
      this.store.records.clear();
      return { ok: true, value: undefined };
    }, req);
    return req as IDBRequest;
  }
}

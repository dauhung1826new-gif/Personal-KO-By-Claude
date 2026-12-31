import {
  PKOS_DB_NAME,
  PKOS_DB_VERSION,
  STORE_ITEMS,
  STORE_LINKS,
  STORE_MIGRATION_META,
  StorageErrorCode,
} from './types.ts';

export class StorageClientError extends Error {
  public readonly code: StorageErrorCode;
  public readonly isQuotaError: boolean;
  public readonly originalError?: unknown;

  constructor(
    code: StorageErrorCode,
    message: string,
    originalError?: unknown
  ) {
    super(message);
    this.name = 'StorageClientError';
    this.code = code;
    this.isQuotaError = code === 'QUOTA_EXCEEDED';
    this.originalError = originalError;
  }
}

export function isQuotaExceededStorageError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  if (err instanceof StorageClientError && err.code === 'QUOTA_EXCEEDED') {
    return true;
  }
  const anyErr = err as any;
  const name = String(anyErr.name || '');
  const message = String(anyErr.message || '');
  const code = Number(anyErr.code || 0);
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014 ||
    /quota/i.test(message) ||
    /đầy bộ nhớ/i.test(message)
  );
}

export function classifyIdbError(
  err: unknown,
  fallbackAction = 'thao tác với IndexedDB'
): StorageClientError {
  if (err instanceof StorageClientError) {
    return err;
  }

  if (isQuotaExceededStorageError(err)) {
    return new StorageClientError(
      'QUOTA_EXCEEDED',
      `Bộ nhớ trình duyệt (IndexedDB) đã đầy khi ${fallbackAction}. Vui lòng xuất sao lưu JSON hoặc xóa bớt tài liệu cũ trước khi thử lại.`,
      err
    );
  }

  const anyErr = err as any;
  const name = String(anyErr?.name || '');
  const msg = String(anyErr?.message || '');

  if (
    name === 'SecurityError' ||
    /indexedDB.*unavailable/i.test(msg) ||
    /access.*denied/i.test(msg)
  ) {
    return new StorageClientError(
      'IDB_UNAVAILABLE',
      `IndexedDB không khả dụng trong môi trường trình duyệt hiện tại (${msg || name}).`,
      err
    );
  }

  if (name === 'VersionError' || name === 'NotFoundError') {
    return new StorageClientError(
      'IDB_CORRUPTED',
      `Cấu trúc cơ sở dữ liệu IndexedDB không hợp lệ hoặc bị hỏng khi ${fallbackAction}: ${msg || name}`,
      err
    );
  }

  if (name === 'AbortError' || name === 'TransactionInactiveError') {
    return new StorageClientError(
      'IDB_ABORTED',
      `Giao dịch IndexedDB bị hủy trước khi hoàn tất khi ${fallbackAction}: ${msg || name}`,
      err
    );
  }

  if (name === 'ConstraintError') {
    return new StorageClientError(
      'CONFLICT_OR_DUPLICATE',
      `Xung đột khóa dữ liệu trong IndexedDB khi ${fallbackAction}: ${msg || name}`,
      err
    );
  }

  return new StorageClientError(
    'UNKNOWN_ERROR',
    msg
      ? `Không thể ${fallbackAction}: ${msg}`
      : `Đã xảy ra lỗi không xác định khi ${fallbackAction}.`,
    err
  );
}

export interface IndexedDbClientOptions {
  dbName?: string;
  dbVersion?: number;
  idbFactory?: IDBFactory;
  blockedTimeoutMs?: number;
  onVersionChange?: () => void;
}

export class IndexedDbClient {
  public readonly dbName: string;
  public readonly dbVersion: number;
  private readonly customFactory?: IDBFactory;
  private readonly blockedTimeoutMs: number;
  private onVersionChangeCallback?: () => void;

  private db: IDBDatabase | null = null;
  private openingPromise: Promise<IDBDatabase> | null = null;

  constructor(options: IndexedDbClientOptions = {}) {
    this.dbName = options.dbName ?? PKOS_DB_NAME;
    this.dbVersion = options.dbVersion ?? PKOS_DB_VERSION;
    this.customFactory = options.idbFactory;
    this.blockedTimeoutMs = options.blockedTimeoutMs ?? 4000;
    this.onVersionChangeCallback = options.onVersionChange;
  }

  public setOnVersionChange(callback: (() => void) | undefined): void {
    this.onVersionChangeCallback = callback;
  }

  private getFactory(): IDBFactory | null {
    if (this.customFactory) return this.customFactory;
    if (typeof globalThis !== 'undefined' && (globalThis as any).indexedDB) {
      return (globalThis as any).indexedDB as IDBFactory;
    }
    return null;
  }

  public isAvailable(): boolean {
    return this.getFactory() !== null;
  }

  public isOpen(): boolean {
    return this.db !== null;
  }

  public close(): void {
    if (this.db) {
      try {
        this.db.close();
      } catch {
        // Ignore close errors
      }
      this.db = null;
    }
  }

  public async reinitializeConnection(): Promise<void> {
    this.close();
    this.openingPromise = null;
    await this.open();
  }

  private ensureSchemaOnUpgrade(db: IDBDatabase, tx: IDBTransaction | null): void {
    // 1. items store (keyPath: 'id', indexes: domain, dateAdded, understandingStatus)
    let itemsStore: IDBObjectStore;
    if (!db.objectStoreNames.contains(STORE_ITEMS)) {
      itemsStore = db.createObjectStore(STORE_ITEMS, { keyPath: 'id' });
    } else if (tx) {
      itemsStore = tx.objectStore(STORE_ITEMS);
    } else {
      throw new StorageClientError(
        'IDB_CORRUPTED',
        'Không thể truy cập transaction nâng cấp cho store items.'
      );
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
    let linksStore: IDBObjectStore;
    if (!db.objectStoreNames.contains(STORE_LINKS)) {
      linksStore = db.createObjectStore(STORE_LINKS, { keyPath: 'id' });
    } else if (tx) {
      linksStore = tx.objectStore(STORE_LINKS);
    } else {
      throw new StorageClientError(
        'IDB_CORRUPTED',
        'Không thể truy cập transaction nâng cấp cho store links.'
      );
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

  private verifyRequiredStores(db: IDBDatabase): void {
    const required = [STORE_ITEMS, STORE_LINKS, STORE_MIGRATION_META];
    for (const storeName of required) {
      if (!db.objectStoreNames.contains(storeName)) {
        throw new StorageClientError(
          'IDB_CORRUPTED',
          `IndexedDB thiếu object store bắt buộc "${storeName}".`
        );
      }
    }
  }

  public async open(): Promise<IDBDatabase> {
    if (this.db) {
      return this.db;
    }
    if (this.openingPromise) {
      return this.openingPromise;
    }

    const factory = this.getFactory();
    if (!factory) {
      throw new StorageClientError(
        'IDB_UNAVAILABLE',
        'Trình duyệt hoặc môi trường hiện tại không hỗ trợ IndexedDB.'
      );
    }

    this.openingPromise = new Promise<IDBDatabase>((resolve, reject) => {
      let settled = false;
      let blockedTimer: ReturnType<typeof setTimeout> | null = null;
      let request: IDBOpenDBRequest;

      const clearBlockedTimer = () => {
        if (blockedTimer !== null) {
          clearTimeout(blockedTimer);
          blockedTimer = null;
        }
      };

      const fail = (err: StorageClientError) => {
        if (settled) return;
        settled = true;
        clearBlockedTimer();
        this.openingPromise = null;
        reject(err);
      };

      try {
        request = factory.open(this.dbName, this.dbVersion);
      } catch (err) {
        fail(classifyIdbError(err, 'mở cơ sở dữ liệu IndexedDB'));
        return;
      }

      request.onupgradeneeded = (event: any) => {
        try {
          const upgradedDb = request.result;
          const upgradeTx = request.transaction || event?.target?.transaction || null;
          this.ensureSchemaOnUpgrade(upgradedDb, upgradeTx);
        } catch (err) {
          try {
            request.transaction?.abort();
          } catch {
            // ignore
          }
          fail(classifyIdbError(err, 'khởi tạo schema IndexedDB'));
        }
      };

      request.onblocked = () => {
        clearBlockedTimer();
        blockedTimer = setTimeout(() => {
          fail(
            new StorageClientError(
              'IDB_BLOCKED',
              'Kết nối IndexedDB đang bị chặn bởi một tab hoặc tiến trình khác đang mở cơ sở dữ liệu cũ. Hãy đóng các tab khác và thử lại.'
            )
          );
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
        } catch (err) {
          try {
            database.close();
          } catch {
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
  public async runTransaction<T>(
    storeNames: string | string[],
    mode: IDBTransactionMode,
    executor: (
      tx: IDBTransaction,
      setResult: (value: T) => void,
      abortWithError: (error: StorageClientError) => void
    ) => void,
    actionLabel = 'thực thi giao dịch IndexedDB'
  ): Promise<T> {
    const db = await this.open();

    return new Promise<T>((resolve, reject) => {
      let tx: IDBTransaction;
      try {
        tx = db.transaction(storeNames, mode);
      } catch (err) {
        reject(classifyIdbError(err, actionLabel));
        return;
      }

      let hasResult = false;
      let resultValue: T;
      let explicitError: StorageClientError | null = null;
      let settled = false;

      const setResult = (val: T) => {
        hasResult = true;
        resultValue = val;
      };

      const abortWithError = (err: StorageClientError) => {
        if (!explicitError) {
          explicitError = err;
        }
        try {
          tx.abort();
        } catch {
          // Transaction may already be aborting/finished
        }
      };

      const finishReject = (err: unknown) => {
        if (settled) return;
        settled = true;
        reject(explicitError ?? classifyIdbError(err, actionLabel));
      };

      tx.oncomplete = () => {
        if (settled) return;
        settled = true;
        if (explicitError) {
          reject(explicitError);
          return;
        }
        resolve((hasResult ? resultValue : undefined) as T);
      };

      tx.onabort = () => {
        finishReject(
          tx.error ||
            new StorageClientError('IDB_ABORTED', `Giao dịch bị hủy khi ${actionLabel}.`)
        );
      };

      tx.onerror = () => {
        finishReject(tx.error);
      };

      try {
        executor(tx, setResult, abortWithError);
      } catch (err) {
        abortWithError(classifyIdbError(err, actionLabel));
      }
    });
  }

  public async getAllFromStore<T>(storeName: string): Promise<T[]> {
    return this.runTransaction<T[]>(
      storeName,
      'readonly',
      (tx, setResult, abortWithError) => {
        const store = tx.objectStore(storeName);
        const req = store.getAll();
        req.onsuccess = () => {
          setResult(Array.isArray(req.result) ? (req.result as T[]) : []);
        };
        req.onerror = () => {
          abortWithError(classifyIdbError(req.error, `đọc dữ liệu từ ${storeName}`));
        };
      },
      `đọc danh sách từ ${storeName}`
    );
  }

  public async getByKey<T>(storeName: string, key: IDBValidKey): Promise<T | null> {
    return this.runTransaction<T | null>(
      storeName,
      'readonly',
      (tx, setResult, abortWithError) => {
        const store = tx.objectStore(storeName);
        const req = store.get(key);
        req.onsuccess = () => {
          setResult(req.result !== undefined ? (req.result as T) : null);
        };
        req.onerror = () => {
          abortWithError(classifyIdbError(req.error, `đọc bản ghi từ ${storeName}`));
        };
      },
      `đọc bản ghi từ ${storeName}`
    );
  }

  public async putRecord<T>(storeName: string, record: T): Promise<T> {
    return this.runTransaction<T>(
      storeName,
      'readwrite',
      (tx, setResult, abortWithError) => {
        const store = tx.objectStore(storeName);
        const req = store.put(record);
        req.onsuccess = () => {
          setResult(record);
        };
        req.onerror = () => {
          abortWithError(classifyIdbError(req.error, `lưu bản ghi vào ${storeName}`));
        };
      },
      `lưu bản ghi vào ${storeName}`
    );
  }
}

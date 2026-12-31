import { KnowledgeItem, KnowledgeLink } from '../types/index.ts';
import {
  INITIAL_KNOWLEDGE_ITEMS,
  INITIAL_KNOWLEDGE_LINKS,
} from '../data/initialKnowledge.ts';
import { computeIntegrityCounts } from './canonicalChecksum.ts';
import {
  classifyIdbError,
  IndexedDbClient,
  StorageClientError,
} from './indexedDbClient.ts';
import {
  BackupBundleV1,
  DataIntegrityCounts,
  IStorageRepository,
  MIGRATION_META_RECORD_ID,
  MigrationMetaRecord,
  STORAGE_AUTHORITY_KEY,
  STORAGE_KEY_LEGACY_ITEMS,
  STORAGE_KEY_LEGACY_LINKS,
  StorageErrorCode,
  StorageMutationResult,
  StorageStatusSnapshot,
  STORE_ITEMS,
  STORE_LINKS,
  STORE_MIGRATION_META,
} from './types.ts';
import {
  validateKnowledgeBackupStrict,
  validateKnowledgeDataset,
  validateKnowledgeItem,
  validateKnowledgeLink,
} from './validation.ts';

function cloneRecord<T>(value: T): T {
  if (typeof globalThis !== 'undefined' && typeof (globalThis as any).structuredClone === 'function') {
    try {
      return (globalThis as any).structuredClone(value);
    } catch {
      // Fallback to JSON deep clone
    }
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function readStorageSafe(storage: Storage | null | undefined, key: string): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

export interface StorageRepositoryOptions {
  client?: IndexedDbClient;
  initialItems?: KnowledgeItem[];
  initialLinks?: KnowledgeLink[];
  localStorageRef?: Storage | null;
  initializer?: (repo: StorageRepository) => Promise<StorageStatusSnapshot>;
  onRecoveryChange?: (snapshot: StorageStatusSnapshot) => void;
}

export class StorageRepository implements IStorageRepository {
  private readonly client: IndexedDbClient;
  private readonly initialItems: KnowledgeItem[];
  private readonly initialLinks: KnowledgeLink[];
  private readonly localStorageRef: Storage | null;
  private initializer?: (repo: StorageRepository) => Promise<StorageStatusSnapshot>;
  private onRecoveryChange?: (snapshot: StorageStatusSnapshot) => void;

  private writeQueue: Promise<unknown> = Promise.resolve();
  private statusSnapshot: StorageStatusSnapshot;

  constructor(options: StorageRepositoryOptions = {}) {
    this.client = options.client ?? new IndexedDbClient();
    this.initialItems = options.initialItems ?? INITIAL_KNOWLEDGE_ITEMS;
    this.initialLinks = options.initialLinks ?? INITIAL_KNOWLEDGE_LINKS;
    this.localStorageRef =
      options.localStorageRef !== undefined
        ? options.localStorageRef
        : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
          ? globalThis.localStorage
          : null;
    this.initializer = options.initializer;
    this.onRecoveryChange = options.onRecoveryChange;

    this.statusSnapshot = this.buildDefaultStatusSnapshot();
  }

  public setInitializer(
    initializer: (repo: StorageRepository) => Promise<StorageStatusSnapshot>
  ): void {
    this.initializer = initializer;
  }

  public setOnRecoveryChange(
    callback: ((snapshot: StorageStatusSnapshot) => void) | undefined
  ): void {
    this.onRecoveryChange = callback;
  }

  public setOnVersionChange(callback: (() => void) | undefined): void {
    this.client.setOnVersionChange(callback);
  }

  public getClient(): IndexedDbClient {
    return this.client;
  }

  public getInitialSeeds(): { items: KnowledgeItem[]; links: KnowledgeLink[] } {
    return {
      items: cloneRecord(this.initialItems),
      links: cloneRecord(this.initialLinks),
    };
  }

  private buildDefaultStatusSnapshot(): StorageStatusSnapshot {
    const authorityMarker = readStorageSafe(this.localStorageRef, STORAGE_AUTHORITY_KEY);
    const hasLegacyItems =
      readStorageSafe(this.localStorageRef, STORAGE_KEY_LEGACY_ITEMS) !== null;
    const hasLegacyLinks =
      readStorageSafe(this.localStorageRef, STORAGE_KEY_LEGACY_LINKS) !== null;

    return {
      initialized: false,
      sourceOfTruth: authorityMarker === 'indexedDB' ? 'indexedDB' : 'localStorage',
      migrationStatus: 'not_started',
      recoveryMode: false,
      idbAvailable: this.client.isAvailable(),
      authorityMarker,
      hasLegacyLocalStorageData: hasLegacyItems || hasLegacyLinks,
    };
  }

  public updateStatusSnapshot(snapshot: StorageStatusSnapshot): void {
    this.statusSnapshot = snapshot;
    if (snapshot.recoveryMode && this.onRecoveryChange) {
      this.onRecoveryChange(snapshot);
    }
  }

  public getCurrentStatusSync(): StorageStatusSnapshot {
    return this.statusSnapshot;
  }

  public async initialize(): Promise<StorageStatusSnapshot> {
    if (this.initializer) {
      const status = await this.initializer(this);
      this.updateStatusSnapshot(status);
      return status;
    }

    // Minimal default initialization when used standalone before migrationEngine is attached
    try {
      await this.client.open();
      const snapshot = await this.readItemsAndLinksRaw();
      const counts = computeIntegrityCounts(snapshot.items, snapshot.links);
      const authorityMarker = readStorageSafe(this.localStorageRef, STORAGE_AUTHORITY_KEY);
      const hasLegacyItems =
        readStorageSafe(this.localStorageRef, STORAGE_KEY_LEGACY_ITEMS) !== null;
      const hasLegacyLinks =
        readStorageSafe(this.localStorageRef, STORAGE_KEY_LEGACY_LINKS) !== null;

      const status: StorageStatusSnapshot = {
        initialized: true,
        sourceOfTruth: 'indexedDB',
        migrationStatus: 'completed',
        recoveryMode: false,
        idbAvailable: true,
        authorityMarker,
        hasLegacyLocalStorageData: hasLegacyItems || hasLegacyLinks,
        counts,
      };
      this.updateStatusSnapshot(status);
      return status;
    } catch (err) {
      const classified = classifyIdbError(err, 'khởi tạo IndexedDB');
      const status: StorageStatusSnapshot = {
        initialized: true,
        sourceOfTruth: 'recovery_mode',
        migrationStatus: 'failed',
        recoveryMode: true,
        recoveryReason: classified.message,
        recoveryErrorCode: classified.code,
        idbAvailable: this.client.isAvailable(),
        authorityMarker: readStorageSafe(this.localStorageRef, STORAGE_AUTHORITY_KEY),
        hasLegacyLocalStorageData:
          readStorageSafe(this.localStorageRef, STORAGE_KEY_LEGACY_ITEMS) !== null ||
          readStorageSafe(this.localStorageRef, STORAGE_KEY_LEGACY_LINKS) !== null,
      };
      this.updateStatusSnapshot(status);
      return status;
    }
  }

  public async getStatus(): Promise<StorageStatusSnapshot> {
    if (!this.statusSnapshot.initialized) {
      return this.statusSnapshot;
    }
    if (!this.statusSnapshot.recoveryMode) {
      try {
        const countsRes = await this.getIntegrityCounts();
        if (countsRes.success && countsRes.data) {
          this.statusSnapshot = {
            ...this.statusSnapshot,
            counts: countsRes.data,
          };
        }
      } catch {
        // Ignore read count errors here
      }
    }
    return this.statusSnapshot;
  }

  public close(): void {
    this.client.close();
  }

  public async reinitializeConnection(): Promise<StorageStatusSnapshot> {
    try {
      await this.client.reinitializeConnection();
      return await this.initialize();
    } catch (err) {
      const classified = classifyIdbError(err, 'kết nối lại IndexedDB');
      const snapshot: StorageStatusSnapshot = {
        ...this.statusSnapshot,
        initialized: true,
        sourceOfTruth: 'recovery_mode',
        recoveryMode: true,
        recoveryReason: classified.message,
        recoveryErrorCode: classified.code,
        idbAvailable: this.client.isAvailable(),
      };
      this.updateStatusSnapshot(snapshot);
      return snapshot;
    }
  }

  private enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(task, task);
    this.writeQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private failResult<T>(
    err: unknown,
    actionLabel: string
  ): StorageMutationResult<T> {
    const classified = classifyIdbError(err, actionLabel);
    const requiresRecovery =
      classified.code === 'IDB_UNAVAILABLE' ||
      classified.code === 'IDB_CORRUPTED' ||
      classified.code === 'RECOVERY_MODE_READONLY' ||
      this.statusSnapshot.recoveryMode;

    return {
      success: false,
      error: classified.message,
      errorCode: classified.code,
      isQuotaError: classified.isQuotaError,
      requiresRecovery,
    };
  }

  private checkRecoveryWriteGuard<T>(): StorageMutationResult<T> | null {
    if (this.statusSnapshot.recoveryMode) {
      return {
        success: false,
        error:
          this.statusSnapshot.recoveryReason ||
          'Hệ thống đang ở Chế độ Khôi phục An toàn (Recovery Mode) để bảo vệ dữ liệu. Mọi thao tác ghi đã tạm khóa; hãy xuất sao lưu JSON hoặc khôi phục kết nối IndexedDB trước.',
        errorCode: 'RECOVERY_MODE_READONLY',
        requiresRecovery: true,
      };
    }
    return null;
  }

  private async readItemsAndLinksRaw(): Promise<{
    items: KnowledgeItem[];
    links: KnowledgeLink[];
  }> {
    return this.client.runTransaction<{
      items: KnowledgeItem[];
      links: KnowledgeLink[];
    }>(
      [STORE_ITEMS, STORE_LINKS],
      'readonly',
      (tx, setResult, abortWithError) => {
        const itemsStore = tx.objectStore(STORE_ITEMS);
        const linksStore = tx.objectStore(STORE_LINKS);

        const itemsReq = itemsStore.getAll();
        itemsReq.onerror = () => {
          abortWithError(classifyIdbError(itemsReq.error, 'đọc danh sách tài liệu'));
        };
        itemsReq.onsuccess = () => {
          const items = Array.isArray(itemsReq.result)
            ? (itemsReq.result as KnowledgeItem[])
            : [];
          const linksReq = linksStore.getAll();
          linksReq.onerror = () => {
            abortWithError(classifyIdbError(linksReq.error, 'đọc danh sách liên kết'));
          };
          linksReq.onsuccess = () => {
            const links = Array.isArray(linksReq.result)
              ? (linksReq.result as KnowledgeLink[])
              : [];
            setResult({ items, links });
          };
        };
      },
      'đọc snapshot dữ liệu'
    );
  }

  public async getMigrationMeta(): Promise<MigrationMetaRecord | null> {
    return this.client.getByKey<MigrationMetaRecord>(
      STORE_MIGRATION_META,
      MIGRATION_META_RECORD_ID
    );
  }

  public async saveMigrationMeta(
    record: MigrationMetaRecord
  ): Promise<MigrationMetaRecord> {
    return this.client.putRecord<MigrationMetaRecord>(STORE_MIGRATION_META, record);
  }

  public async getAllItems(): Promise<StorageMutationResult<KnowledgeItem[]>> {
    try {
      const items = await this.client.getAllFromStore<KnowledgeItem>(STORE_ITEMS);
      return { success: true, data: items };
    } catch (err) {
      return this.failResult(err, 'đọc danh sách tài liệu từ IndexedDB');
    }
  }

  public async getItemById(
    id: string
  ): Promise<StorageMutationResult<KnowledgeItem | null>> {
    try {
      const item = await this.client.getByKey<KnowledgeItem>(STORE_ITEMS, id);
      return { success: true, data: item };
    } catch (err) {
      return this.failResult(err, 'đọc chi tiết tài liệu từ IndexedDB');
    }
  }

  public async getAllLinks(): Promise<StorageMutationResult<KnowledgeLink[]>> {
    try {
      const links = await this.client.getAllFromStore<KnowledgeLink>(STORE_LINKS);
      return { success: true, data: links };
    } catch (err) {
      return this.failResult(err, 'đọc danh sách liên kết từ IndexedDB');
    }
  }

  public async loadSnapshot(): Promise<
    StorageMutationResult<{ items: KnowledgeItem[]; links: KnowledgeLink[] }>
  > {
    try {
      const data = await this.readItemsAndLinksRaw();
      return { success: true, data };
    } catch (err) {
      return this.failResult(err, 'tải dữ liệu từ IndexedDB');
    }
  }

  public async putItem(
    item: KnowledgeItem
  ): Promise<StorageMutationResult<KnowledgeItem>> {
    const guard = this.checkRecoveryWriteGuard<KnowledgeItem>();
    if (guard) return guard;

    const validation = validateKnowledgeItem(item, 'Tài liệu');
    if (validation.valid === false) {
      return {
        success: false,
        error: validation.error,
        errorCode: 'VALIDATION_ERROR',
      };
    }

    const cloned = cloneRecord(validation.item);
    return this.enqueueWrite(async () => {
      try {
        const saved = await this.client.putRecord<KnowledgeItem>(STORE_ITEMS, cloned);
        return { success: true, data: cloneRecord(saved) };
      } catch (err) {
        return this.failResult(err, 'lưu tài liệu');
      }
    });
  }

  public async updateItem(
    id: string,
    updater: (current: KnowledgeItem) => KnowledgeItem
  ): Promise<StorageMutationResult<KnowledgeItem>> {
    const guard = this.checkRecoveryWriteGuard<KnowledgeItem>();
    if (guard) return guard;

    if (!id || typeof id !== 'string') {
      return {
        success: false,
        error: 'Thiếu mã định danh tài liệu hợp lệ để cập nhật.',
        errorCode: 'VALIDATION_ERROR',
      };
    }

    return this.enqueueWrite(async () => {
      try {
        const updated = await this.client.runTransaction<KnowledgeItem>(
          [STORE_ITEMS],
          'readwrite',
          (tx, setResult, abortWithError) => {
            const store = tx.objectStore(STORE_ITEMS);
            const getReq = store.get(id);

            getReq.onerror = () => {
              abortWithError(
                classifyIdbError(getReq.error, 'đọc tài liệu trước khi cập nhật')
              );
            };

            getReq.onsuccess = () => {
              const existing = getReq.result as KnowledgeItem | undefined;
              if (!existing) {
                abortWithError(
                  new StorageClientError(
                    'NOT_FOUND',
                    `Không tìm thấy tài liệu với id "${id}" để cập nhật.`
                  )
                );
                return;
              }

              let candidate: KnowledgeItem;
              try {
                candidate = updater(cloneRecord(existing));
              } catch (updaterErr: any) {
                abortWithError(
                  new StorageClientError(
                    'VALIDATION_ERROR',
                    `Lỗi xử lý dữ liệu cập nhật tài liệu: ${updaterErr?.message || 'Không xác định'}`,
                    updaterErr
                  )
                );
                return;
              }

              if (
                candidate &&
                typeof (candidate as any).then === 'function'
              ) {
                abortWithError(
                  new StorageClientError(
                    'VALIDATION_ERROR',
                    'Hàm cập nhật updateItem phải là đồng bộ (không trả về Promise) để đảm bảo an toàn giao dịch IndexedDB.'
                  )
                );
                return;
              }

              const validation = validateKnowledgeItem(candidate, 'Tài liệu cập nhật');
              if (validation.valid === false) {
                abortWithError(
                  new StorageClientError('VALIDATION_ERROR', validation.error)
                );
                return;
              }

              if (validation.item.id !== id) {
                abortWithError(
                  new StorageClientError(
                    'VALIDATION_ERROR',
                    `Không được phép thay đổi id tài liệu khi cập nhật ("${id}" -> "${validation.item.id}").`
                  )
                );
                return;
              }

              const toPersist = cloneRecord(validation.item);
              const putReq = store.put(toPersist);
              putReq.onerror = () => {
                abortWithError(
                  classifyIdbError(putReq.error, 'ghi tài liệu đã cập nhật')
                );
              };
              putReq.onsuccess = () => {
                setResult(toPersist);
              };
            };
          },
          'cập nhật tài liệu'
        );

        return { success: true, data: cloneRecord(updated) };
      } catch (err) {
        return this.failResult(err, 'cập nhật tài liệu');
      }
    });
  }

  public async saveNewItemWithLinks(
    newItem: KnowledgeItem,
    newLinks: KnowledgeLink[] = []
  ): Promise<
    StorageMutationResult<{ item: KnowledgeItem; addedLinks: KnowledgeLink[] }>
  > {
    const guard = this.checkRecoveryWriteGuard<{
      item: KnowledgeItem;
      addedLinks: KnowledgeLink[];
    }>();
    if (guard) return guard;

    const itemCheck = validateKnowledgeItem(newItem, 'Tài liệu mới');
    if (itemCheck.valid === false) {
      return {
        success: false,
        error: itemCheck.error,
        errorCode: 'VALIDATION_ERROR',
      };
    }

    const validatedLinks: KnowledgeLink[] = [];
    const seenNewLinkIds = new Set<string>();
    for (let i = 0; i < newLinks.length; i++) {
      const linkCheck = validateKnowledgeLink(
        newLinks[i],
        `Liên kết đính kèm thứ ${i + 1}`
      );
      if (linkCheck.valid === false) {
        return {
          success: false,
          error: linkCheck.error,
          errorCode: 'VALIDATION_ERROR',
        };
      }
      if (!seenNewLinkIds.has(linkCheck.link.id)) {
        seenNewLinkIds.add(linkCheck.link.id);
        validatedLinks.push(cloneRecord(linkCheck.link));
      }
    }

    const itemToSave = cloneRecord(itemCheck.item);

    return this.enqueueWrite(async () => {
      try {
        const saved = await this.client.runTransaction<{
          item: KnowledgeItem;
          addedLinks: KnowledgeLink[];
        }>(
          [STORE_ITEMS, STORE_LINKS],
          'readwrite',
          (tx, setResult, abortWithError) => {
            const itemsStore = tx.objectStore(STORE_ITEMS);
            const linksStore = tx.objectStore(STORE_LINKS);

            const putItemReq = itemsStore.put(itemToSave);
            putItemReq.onerror = () => {
              abortWithError(
                classifyIdbError(putItemReq.error, 'lưu tài liệu mới')
              );
            };
            putItemReq.onsuccess = () => {
              if (validatedLinks.length === 0) {
                setResult({ item: itemToSave, addedLinks: [] });
                return;
              }

              const existingLinksReq = linksStore.getAll();
              existingLinksReq.onerror = () => {
                abortWithError(
                  classifyIdbError(existingLinksReq.error, 'kiểm tra liên kết hiện có')
                );
              };
              existingLinksReq.onsuccess = () => {
                const existingLinks = Array.isArray(existingLinksReq.result)
                  ? (existingLinksReq.result as KnowledgeLink[])
                  : [];
                const existingIds = new Set(existingLinks.map((l) => l.id));

                const addedLinks: KnowledgeLink[] = [];
                for (const link of validatedLinks) {
                  if (existingIds.has(link.id)) {
                    continue;
                  }
                  const semanticDuplicate = existingLinks.some(
                    (l) =>
                      ((l.sourceId === link.sourceId && l.targetId === link.targetId) ||
                        (l.sourceId === link.targetId && l.targetId === link.sourceId)) &&
                      l.relationshipType === link.relationshipType
                  );
                  if (semanticDuplicate) {
                    continue;
                  }
                  existingIds.add(link.id);
                  existingLinks.push(link);
                  addedLinks.push(link);
                }

                if (addedLinks.length === 0) {
                  setResult({ item: itemToSave, addedLinks: [] });
                  return;
                }

                let pending = addedLinks.length;
                for (const link of addedLinks) {
                  const putLinkReq = linksStore.put(link);
                  putLinkReq.onerror = () => {
                    abortWithError(
                      classifyIdbError(putLinkReq.error, 'lưu liên kết cho tài liệu mới')
                    );
                  };
                  putLinkReq.onsuccess = () => {
                    pending -= 1;
                    if (pending === 0) {
                      setResult({ item: itemToSave, addedLinks });
                    }
                  };
                }
              };
            };
          },
          'lưu tài liệu mới và liên kết'
        );

        return { success: true, data: cloneRecord(saved) };
      } catch (err) {
        return this.failResult(err, 'lưu tài liệu mới');
      }
    });
  }

  public async deleteItem(
    id: string
  ): Promise<
    StorageMutationResult<{ deletedItemId: string; removedLinkIds: string[] }>
  > {
    const guard = this.checkRecoveryWriteGuard<{
      deletedItemId: string;
      removedLinkIds: string[];
    }>();
    if (guard) return guard;

    if (!id || typeof id !== 'string') {
      return {
        success: false,
        error: 'Thiếu mã định danh tài liệu hợp lệ để xóa.',
        errorCode: 'VALIDATION_ERROR',
      };
    }

    return this.enqueueWrite(async () => {
      try {
        const result = await this.client.runTransaction<{
          deletedItemId: string;
          removedLinkIds: string[];
        }>(
          [STORE_ITEMS, STORE_LINKS],
          'readwrite',
          (tx, setResult, abortWithError) => {
            const itemsStore = tx.objectStore(STORE_ITEMS);
            const linksStore = tx.objectStore(STORE_LINKS);

            const getItemReq = itemsStore.get(id);
            getItemReq.onerror = () => {
              abortWithError(
                classifyIdbError(getItemReq.error, 'kiểm tra tài liệu trước khi xóa')
              );
            };
            getItemReq.onsuccess = () => {
              if (!getItemReq.result) {
                abortWithError(
                  new StorageClientError(
                    'NOT_FOUND',
                    `Không tìm thấy tài liệu với id "${id}" để xóa.`
                  )
                );
                return;
              }

              const delItemReq = itemsStore.delete(id);
              delItemReq.onerror = () => {
                abortWithError(classifyIdbError(delItemReq.error, 'xóa tài liệu'));
              };
              delItemReq.onsuccess = () => {
                const linksReq = linksStore.getAll();
                linksReq.onerror = () => {
                  abortWithError(
                    classifyIdbError(linksReq.error, 'tìm liên kết cần xóa theo tài liệu')
                  );
                };
                linksReq.onsuccess = () => {
                  const allLinks = Array.isArray(linksReq.result)
                    ? (linksReq.result as KnowledgeLink[])
                    : [];
                  const toDelete = allLinks.filter(
                    (l) => l.sourceId === id || l.targetId === id
                  );
                  const removedLinkIds = toDelete.map((l) => l.id);

                  if (toDelete.length === 0) {
                    setResult({ deletedItemId: id, removedLinkIds: [] });
                    return;
                  }

                  let pending = toDelete.length;
                  for (const link of toDelete) {
                    const delLinkReq = linksStore.delete(link.id);
                    delLinkReq.onerror = () => {
                      abortWithError(
                        classifyIdbError(delLinkReq.error, 'xóa liên kết liên quan')
                      );
                    };
                    delLinkReq.onsuccess = () => {
                      pending -= 1;
                      if (pending === 0) {
                        setResult({ deletedItemId: id, removedLinkIds });
                      }
                    };
                  }
                };
              };
            };
          },
          'xóa tài liệu'
        );

        return { success: true, data: result };
      } catch (err) {
        return this.failResult(err, 'xóa tài liệu');
      }
    });
  }

  public async addLink(
    link: KnowledgeLink
  ): Promise<StorageMutationResult<KnowledgeLink>> {
    const guard = this.checkRecoveryWriteGuard<KnowledgeLink>();
    if (guard) return guard;

    const validation = validateKnowledgeLink(link, 'Liên kết tri thức');
    if (validation.valid === false) {
      return {
        success: false,
        error: validation.error,
        errorCode: 'VALIDATION_ERROR',
      };
    }

    const linkToSave = cloneRecord(validation.link);

    return this.enqueueWrite(async () => {
      try {
        const saved = await this.client.runTransaction<KnowledgeLink>(
          [STORE_ITEMS, STORE_LINKS],
          'readwrite',
          (tx, setResult, abortWithError) => {
            const itemsStore = tx.objectStore(STORE_ITEMS);
            const linksStore = tx.objectStore(STORE_LINKS);

            const srcReq = itemsStore.get(linkToSave.sourceId);
            srcReq.onerror = () => {
              abortWithError(
                classifyIdbError(srcReq.error, 'kiểm tra tài liệu nguồn của liên kết')
              );
            };
            srcReq.onsuccess = () => {
              if (!srcReq.result) {
                abortWithError(
                  new StorageClientError(
                    'NOT_FOUND',
                    `Tài liệu nguồn (${linkToSave.sourceId}) không tồn tại trong kho tri thức.`
                  )
                );
                return;
              }

              const tgtReq = itemsStore.get(linkToSave.targetId);
              tgtReq.onerror = () => {
                abortWithError(
                  classifyIdbError(tgtReq.error, 'kiểm tra tài liệu đích của liên kết')
                );
              };
              tgtReq.onsuccess = () => {
                if (!tgtReq.result) {
                  abortWithError(
                    new StorageClientError(
                      'NOT_FOUND',
                      `Tài liệu đích (${linkToSave.targetId}) không tồn tại trong kho tri thức.`
                    )
                  );
                  return;
                }

                const existingLinksReq = linksStore.getAll();
                existingLinksReq.onerror = () => {
                  abortWithError(
                    classifyIdbError(existingLinksReq.error, 'kiểm tra trùng lặp liên kết')
                  );
                };
                existingLinksReq.onsuccess = () => {
                  const existingLinks = Array.isArray(existingLinksReq.result)
                    ? (existingLinksReq.result as KnowledgeLink[])
                    : [];

                  const sameId = existingLinks.find((l) => l.id === linkToSave.id);
                  const duplicateSemanticLink = existingLinks.find(
                    (l) =>
                      l.id !== linkToSave.id &&
                      ((l.sourceId === linkToSave.sourceId &&
                        l.targetId === linkToSave.targetId) ||
                        (l.sourceId === linkToSave.targetId &&
                          l.targetId === linkToSave.sourceId)) &&
                      l.relationshipType === linkToSave.relationshipType
                  );

                  if (duplicateSemanticLink) {
                    abortWithError(
                      new StorageClientError(
                        'CONFLICT_OR_DUPLICATE',
                        `Liên kết kiểu "${linkToSave.relationshipType}" giữa "${linkToSave.sourceTitle}" và "${linkToSave.targetTitle}" đã tồn tại.`
                      )
                    );
                    return;
                  }

                  if (sameId) {
                    abortWithError(
                      new StorageClientError(
                        'CONFLICT_OR_DUPLICATE',
                        `Liên kết với id "${linkToSave.id}" đã tồn tại.`
                      )
                    );
                    return;
                  }

                  const putReq = linksStore.put(linkToSave);
                  putReq.onerror = () => {
                    abortWithError(
                      classifyIdbError(putReq.error, 'lưu liên kết tri thức')
                    );
                  };
                  putReq.onsuccess = () => {
                    setResult(linkToSave);
                  };
                };
              };
            };
          },
          'lưu liên kết tri thức'
        );

        return { success: true, data: cloneRecord(saved) };
      } catch (err) {
        return this.failResult(err, 'lưu liên kết tri thức');
      }
    });
  }

  public async deleteLinksByItemId(
    itemId: string
  ): Promise<StorageMutationResult<{ removedLinkIds: string[] }>> {
    const guard = this.checkRecoveryWriteGuard<{ removedLinkIds: string[] }>();
    if (guard) return guard;

    return this.enqueueWrite(async () => {
      try {
        const result = await this.client.runTransaction<{ removedLinkIds: string[] }>(
          [STORE_LINKS],
          'readwrite',
          (tx, setResult, abortWithError) => {
            const linksStore = tx.objectStore(STORE_LINKS);
            const linksReq = linksStore.getAll();
            linksReq.onerror = () => {
              abortWithError(
                classifyIdbError(linksReq.error, 'tìm liên kết theo tài liệu')
              );
            };
            linksReq.onsuccess = () => {
              const allLinks = Array.isArray(linksReq.result)
                ? (linksReq.result as KnowledgeLink[])
                : [];
              const toDelete = allLinks.filter(
                (l) => l.sourceId === itemId || l.targetId === itemId
              );
              const removedLinkIds = toDelete.map((l) => l.id);

              if (toDelete.length === 0) {
                setResult({ removedLinkIds: [] });
                return;
              }

              let pending = toDelete.length;
              for (const link of toDelete) {
                const delReq = linksStore.delete(link.id);
                delReq.onerror = () => {
                  abortWithError(
                    classifyIdbError(delReq.error, 'xóa liên kết tri thức')
                  );
                };
                delReq.onsuccess = () => {
                  pending -= 1;
                  if (pending === 0) {
                    setResult({ removedLinkIds });
                  }
                };
              }
            };
          },
          'xóa liên kết theo tài liệu'
        );

        return { success: true, data: result };
      } catch (err) {
        return this.failResult(err, 'xóa liên kết theo tài liệu');
      }
    });
  }

  /**
   * Internal / transactional dataset replacement (also used by Recovery restore/reset flows).
   */
  public async replaceAllInternal(
    items: KnowledgeItem[],
    links: KnowledgeLink[]
  ): Promise<StorageMutationResult<DataIntegrityCounts>> {
    const validation = validateKnowledgeDataset(items, links, {
      allowOrphanLinks: true,
    });
    if (validation.valid === false || !validation.data) {
      return {
        success: false,
        error: validation.error || 'Dữ liệu thay thế không hợp lệ.',
        errorCode: 'VALIDATION_ERROR',
      };
    }

    const nextItems = cloneRecord(validation.data.items);
    const nextLinks = cloneRecord(validation.data.links);

    return this.enqueueWrite(async () => {
      try {
        const counts = await this.client.runTransaction<DataIntegrityCounts>(
          [STORE_ITEMS, STORE_LINKS],
          'readwrite',
          (tx, setResult, abortWithError) => {
            const itemsStore = tx.objectStore(STORE_ITEMS);
            const linksStore = tx.objectStore(STORE_LINKS);

            const clearItemsReq = itemsStore.clear();
            clearItemsReq.onerror = () => {
              abortWithError(
                classifyIdbError(clearItemsReq.error, 'xóa dữ liệu tài liệu cũ')
              );
            };
            clearItemsReq.onsuccess = () => {
              const clearLinksReq = linksStore.clear();
              clearLinksReq.onerror = () => {
                abortWithError(
                  classifyIdbError(clearLinksReq.error, 'xóa dữ liệu liên kết cũ')
                );
              };
              clearLinksReq.onsuccess = () => {
                const totalWrites = nextItems.length + nextLinks.length;
                if (totalWrites === 0) {
                  setResult(computeIntegrityCounts(nextItems, nextLinks));
                  return;
                }

                let pending = totalWrites;
                const onSinglePutSuccess = () => {
                  pending -= 1;
                  if (pending === 0) {
                    setResult(computeIntegrityCounts(nextItems, nextLinks));
                  }
                };

                for (const item of nextItems) {
                  const req = itemsStore.put(item);
                  req.onerror = () => {
                    abortWithError(
                      classifyIdbError(req.error, 'ghi tài liệu trong quá trình thay thế')
                    );
                  };
                  req.onsuccess = onSinglePutSuccess;
                }

                for (const link of nextLinks) {
                  const req = linksStore.put(link);
                  req.onerror = () => {
                    abortWithError(
                      classifyIdbError(req.error, 'ghi liên kết trong quá trình thay thế')
                    );
                  };
                  req.onsuccess = onSinglePutSuccess;
                }
              };
            };
          },
          'thay thế toàn bộ dữ liệu'
        );

        return { success: true, data: counts };
      } catch (err) {
        return this.failResult(err, 'thay thế toàn bộ dữ liệu');
      }
    });
  }

  public async replaceAll(
    items: KnowledgeItem[],
    links: KnowledgeLink[]
  ): Promise<StorageMutationResult<DataIntegrityCounts>> {
    const guard = this.checkRecoveryWriteGuard<DataIntegrityCounts>();
    if (guard) return guard;
    return this.replaceAllInternal(items, links);
  }

  public async merge(
    items: KnowledgeItem[],
    links: KnowledgeLink[]
  ): Promise<
    StorageMutationResult<{
      addedItemsCount: number;
      addedLinksCount: number;
      skippedLinksCount?: number;
    }>
  > {
    const guard = this.checkRecoveryWriteGuard<{
      addedItemsCount: number;
      addedLinksCount: number;
      skippedLinksCount?: number;
    }>();
    if (guard) return guard;

    const validation = validateKnowledgeDataset(items, links, {
      allowOrphanLinks: true,
    });
    if (validation.valid === false || !validation.data) {
      return {
        success: false,
        error: validation.error || 'Dữ liệu cần gộp không hợp lệ.',
        errorCode: 'VALIDATION_ERROR',
      };
    }

    const incomingItems = cloneRecord(validation.data.items);
    const incomingLinks = cloneRecord(validation.data.links);

    return this.enqueueWrite(async () => {
      try {
        const result = await this.client.runTransaction<{
          addedItemsCount: number;
          addedLinksCount: number;
          skippedLinksCount: number;
        }>(
          [STORE_ITEMS, STORE_LINKS],
          'readwrite',
          (tx, setResult, abortWithError) => {
            const itemsStore = tx.objectStore(STORE_ITEMS);
            const linksStore = tx.objectStore(STORE_LINKS);

            const getItemsReq = itemsStore.getAll();
            getItemsReq.onerror = () => {
              abortWithError(
                classifyIdbError(getItemsReq.error, 'đọc tài liệu hiện tại để gộp')
              );
            };
            getItemsReq.onsuccess = () => {
              const currentItems = Array.isArray(getItemsReq.result)
                ? (getItemsReq.result as KnowledgeItem[])
                : [];

              const getLinksReq = linksStore.getAll();
              getLinksReq.onerror = () => {
                abortWithError(
                  classifyIdbError(getLinksReq.error, 'đọc liên kết hiện tại để gộp')
                );
              };
              getLinksReq.onsuccess = () => {
                const currentLinks = Array.isArray(getLinksReq.result)
                  ? (getLinksReq.result as KnowledgeLink[])
                  : [];

                const AMBIGUOUS = Symbol('AMBIGUOUS');
                const existingIds = new Set<string>(currentItems.map((i) => i.id));
                const canonicalItemsById = new Map<string, KnowledgeItem>(
                  currentItems.map((i) => [i.id, i])
                );
                const existingTitleToId = new Map<string, string | typeof AMBIGUOUS>();
                for (const curr of currentItems) {
                  const norm = curr.title.toLowerCase().trim();
                  if (!norm) continue;
                  if (existingTitleToId.has(norm)) {
                    existingTitleToId.set(norm, AMBIGUOUS);
                  } else {
                    existingTitleToId.set(norm, curr.id);
                  }
                }

                // Count normalized titles in the incoming backup to detect ambiguity within backup itself
                const incomingTitleCounts = new Map<string, number>();
                for (const item of incomingItems) {
                  const norm = item.title.toLowerCase().trim();
                  if (!norm) continue;
                  incomingTitleCounts.set(norm, (incomingTitleCounts.get(norm) ?? 0) + 1);
                }

                const backupIdToCanonicalId = new Map<string, string | typeof AMBIGUOUS>();
                const itemsToAdd: KnowledgeItem[] = [];

                for (const item of incomingItems) {
                  const normalizedTitle = item.title.toLowerCase().trim();

                  // 1. Exact ID match: keep existing item untouched; exact ID identity is unambiguous
                  if (existingIds.has(item.id)) {
                    backupIdToCanonicalId.set(item.id, item.id);
                    continue;
                  }

                  // 2. Normalized title already exists: skip adding item; map only when 100% unambiguous
                  const existingTitleMatch = normalizedTitle
                    ? existingTitleToId.get(normalizedTitle)
                    : undefined;
                  if (existingTitleMatch !== undefined) {
                    const backupCount = incomingTitleCounts.get(normalizedTitle) ?? 0;
                    if (existingTitleMatch !== AMBIGUOUS && backupCount === 1) {
                      backupIdToCanonicalId.set(item.id, existingTitleMatch);
                    } else {
                      backupIdToCanonicalId.set(item.id, AMBIGUOUS);
                    }
                    continue;
                  }

                  // 3. Brand-new item: insert into store and map its own ID unambiguously
                  itemsToAdd.push(item);
                  existingIds.add(item.id);
                  canonicalItemsById.set(item.id, item);
                  if (normalizedTitle) {
                    existingTitleToId.set(normalizedTitle, item.id);
                  }
                  backupIdToCanonicalId.set(item.id, item.id);
                }

                const existingLinkIds = new Set(currentLinks.map((l) => l.id));
                const buildSemanticLinkKey = (
                  sourceId: string,
                  targetId: string,
                  relationshipType: string
                ) => {
                  const [a, b] = sourceId < targetId ? [sourceId, targetId] : [targetId, sourceId];
                  return `${a}::${b}::${relationshipType}`;
                };
                const existingSemanticKeys = new Set(
                  currentLinks.map((l) =>
                    buildSemanticLinkKey(l.sourceId, l.targetId, l.relationshipType)
                  )
                );

                const resolveEndpointId = (rawId: string): string | null => {
                  const mapped = backupIdToCanonicalId.get(rawId);
                  if (mapped === AMBIGUOUS) {
                    return null;
                  }
                  if (typeof mapped === 'string') {
                    return existingIds.has(mapped) ? mapped : null;
                  }
                  return existingIds.has(rawId) ? rawId : null;
                };

                const linksToAdd: KnowledgeLink[] = [];
                let skippedLinksCount = 0;

                for (const link of incomingLinks) {
                  if (existingLinkIds.has(link.id)) {
                    skippedLinksCount += 1;
                    continue;
                  }

                  const resolvedSourceId = resolveEndpointId(link.sourceId);
                  const resolvedTargetId = resolveEndpointId(link.targetId);

                  // Skip orphan links or links whose endpoint mapping is ambiguous
                  if (!resolvedSourceId || !resolvedTargetId) {
                    skippedLinksCount += 1;
                    continue;
                  }

                  // Never create self-links after remapping
                  if (resolvedSourceId === resolvedTargetId) {
                    skippedLinksCount += 1;
                    continue;
                  }

                  const semanticKey = buildSemanticLinkKey(
                    resolvedSourceId,
                    resolvedTargetId,
                    link.relationshipType
                  );
                  if (existingSemanticKeys.has(semanticKey)) {
                    skippedLinksCount += 1;
                    continue;
                  }

                  const sourceItem = canonicalItemsById.get(resolvedSourceId);
                  const targetItem = canonicalItemsById.get(resolvedTargetId);

                  const remappedLink: KnowledgeLink = {
                    ...link,
                    sourceId: resolvedSourceId,
                    targetId: resolvedTargetId,
                    sourceTitle: sourceItem?.title || link.sourceTitle,
                    targetTitle: targetItem?.title || link.targetTitle,
                  };

                  linksToAdd.push(remappedLink);
                  existingLinkIds.add(remappedLink.id);
                  existingSemanticKeys.add(semanticKey);
                }

                const totalWrites = itemsToAdd.length + linksToAdd.length;
                if (totalWrites === 0) {
                  setResult({
                    addedItemsCount: 0,
                    addedLinksCount: 0,
                    skippedLinksCount,
                  });
                  return;
                }

                let pending = totalWrites;
                const onPutDone = () => {
                  pending -= 1;
                  if (pending === 0) {
                    setResult({
                      addedItemsCount: itemsToAdd.length,
                      addedLinksCount: linksToAdd.length,
                      skippedLinksCount,
                    });
                  }
                };

                for (const item of itemsToAdd) {
                  const req = itemsStore.put(item);
                  req.onerror = () => {
                    abortWithError(
                      classifyIdbError(req.error, 'ghi tài liệu mới khi gộp dữ liệu')
                    );
                  };
                  req.onsuccess = onPutDone;
                }

                for (const link of linksToAdd) {
                  const req = linksStore.put(link);
                  req.onerror = () => {
                    abortWithError(
                      classifyIdbError(req.error, 'ghi liên kết mới khi gộp dữ liệu')
                    );
                  };
                  req.onsuccess = onPutDone;
                }
              };
            };
          },
          'gộp dữ liệu sao lưu'
        );

        return { success: true, data: result };
      } catch (err) {
        return this.failResult(err, 'gộp dữ liệu sao lưu');
      }
    });
  }

  public async resetToInitial(): Promise<StorageMutationResult<DataIntegrityCounts>> {
    const guard = this.checkRecoveryWriteGuard<DataIntegrityCounts>();
    if (guard) return guard;
    return this.replaceAllInternal(
      cloneRecord(this.initialItems),
      cloneRecord(this.initialLinks)
    );
  }

  public async exportData(): Promise<StorageMutationResult<BackupBundleV1>> {
    try {
      const { items, links } = await this.readItemsAndLinksRaw();
      return {
        success: true,
        data: {
          app: 'Personal Knowledge OS',
          exportedAt: new Date().toISOString(),
          version: '1.0',
          itemCount: items.length,
          linkCount: links.length,
          items,
          links,
        },
      };
    } catch (err) {
      return this.failResult(err, 'xuất bản sao lưu JSON');
    }
  }

  public async importData(
    jsonString: string,
    mode: 'overwrite' | 'merge'
  ): Promise<
    StorageMutationResult<{
      mode: 'overwrite' | 'merge';
      itemCount: number;
      linkCount: number;
      addedItemsCount?: number;
      addedLinksCount?: number;
      skippedLinksCount?: number;
    }>
  > {
    const guard = this.checkRecoveryWriteGuard<{
      mode: 'overwrite' | 'merge';
      itemCount: number;
      linkCount: number;
      addedItemsCount?: number;
      addedLinksCount?: number;
      skippedLinksCount?: number;
    }>();
    if (guard) return guard;

    const validation = validateKnowledgeBackupStrict(jsonString, {
      allowOrphanLinks: true,
    });
    if (validation.valid === false || !validation.data) {
      return {
        success: false,
        error: validation.error || 'Tệp sao lưu JSON không hợp lệ.',
        errorCode: 'VALIDATION_ERROR',
      };
    }

    if (mode === 'overwrite') {
      const res = await this.replaceAllInternal(
        validation.data.items,
        validation.data.links
      );
      if (!res.success || !res.data) {
        return {
          success: false,
          error: res.error,
          errorCode: res.errorCode,
          isQuotaError: res.isQuotaError,
          requiresRecovery: res.requiresRecovery,
        };
      }
      return {
        success: true,
        data: {
          mode: 'overwrite',
          itemCount: res.data.itemsCount,
          linkCount: res.data.linksCount,
        },
      };
    }

    const mergeRes = await this.merge(validation.data.items, validation.data.links);
    if (!mergeRes.success || !mergeRes.data) {
      return {
        success: false,
        error: mergeRes.error,
        errorCode: mergeRes.errorCode,
        isQuotaError: mergeRes.isQuotaError,
        requiresRecovery: mergeRes.requiresRecovery,
      };
    }

    const countsRes = await this.getIntegrityCounts();
    return {
      success: true,
      data: {
        mode: 'merge',
        itemCount: countsRes.data?.itemsCount ?? validation.data.items.length,
        linkCount: countsRes.data?.linksCount ?? validation.data.links.length,
        addedItemsCount: mergeRes.data.addedItemsCount,
        addedLinksCount: mergeRes.data.addedLinksCount,
        skippedLinksCount: mergeRes.data.skippedLinksCount,
      },
    };
  }

  public async getIntegrityCounts(): Promise<
    StorageMutationResult<DataIntegrityCounts>
  > {
    try {
      const { items, links } = await this.readItemsAndLinksRaw();
      return {
        success: true,
        data: computeIntegrityCounts(items, links),
      };
    } catch (err) {
      return this.failResult(err, 'kiểm tra số lượng dữ liệu trong IndexedDB');
    }
  }

  /**
   * Emergency read-only backup export during Recovery Mode:
   * - Reads IndexedDB if accessible.
   * - Falls back to read-only inspection of legacy localStorage ONLY for emergency export if IDB is unavailable or empty while legacy data exists.
   * - Never writes to localStorage.
   */
  public async exportEmergencyBackup(): Promise<
    StorageMutationResult<{
      bundle: BackupBundleV1;
      source: 'indexedDB' | 'legacy_localStorage';
    }>
  > {
    const idbRes = await this.exportData();
    if (
      idbRes.success &&
      idbRes.data &&
      (idbRes.data.itemCount > 0 ||
        idbRes.data.linkCount > 0 ||
        this.statusSnapshot.authorityMarker === 'indexedDB')
    ) {
      return {
        success: true,
        data: { bundle: idbRes.data, source: 'indexedDB' },
      };
    }

    const rawItems = readStorageSafe(this.localStorageRef, STORAGE_KEY_LEGACY_ITEMS);
    const rawLinks = readStorageSafe(this.localStorageRef, STORAGE_KEY_LEGACY_LINKS);
    if (rawItems !== null || rawLinks !== null) {
      try {
        const parsedItems = rawItems !== null ? JSON.parse(rawItems) : [];
        const parsedLinks = rawLinks !== null ? JSON.parse(rawLinks) : [];
        const validation = validateKnowledgeDataset(parsedItems, parsedLinks, {
          allowOrphanLinks: true,
        });
        if (validation.valid && validation.data) {
          return {
            success: true,
            data: {
              source: 'legacy_localStorage',
              bundle: {
                app: 'Personal Knowledge OS',
                exportedAt: new Date().toISOString(),
                version: '1.0',
                itemCount: validation.data.items.length,
                linkCount: validation.data.links.length,
                items: validation.data.items,
                links: validation.data.links,
              },
            },
          };
        }
      } catch {
        // Ignore parse failures here and report original error below
      }
    }

    if (idbRes.success && idbRes.data) {
      return {
        success: true,
        data: { bundle: idbRes.data, source: 'indexedDB' },
      };
    }

    return {
      success: false,
      error:
        idbRes.error ||
        'Không thể đọc dữ liệu từ IndexedDB hoặc bản chụp localStorage để xuất sao lưu khẩn cấp.',
      errorCode: idbRes.errorCode ?? 'IDB_UNAVAILABLE',
      requiresRecovery: true,
    };
  }

  private async finalizeRecoveryState(
    counts: DataIntegrityCounts,
    detail: string,
    step: 'backup_snapshot' | 'first_boot_seed'
  ): Promise<void> {
    const nowIso = new Date().toISOString();
    let existingMeta: MigrationMetaRecord | null = null;
    try {
      existingMeta = await this.getMigrationMeta();
    } catch {
      existingMeta = null;
    }

    const journal = Array.isArray(existingMeta?.journal)
      ? [...existingMeta.journal]
      : [];
    journal.push({
      step,
      timestamp: nowIso,
      detail,
    });

    const nextMeta: MigrationMetaRecord = {
      id: MIGRATION_META_RECORD_ID,
      schemaVersion: 1,
      status: 'completed',
      sourceOfTruth: 'indexedDB',
      verificationMethod: existingMeta?.verificationMethod,
      startedAt: existingMeta?.startedAt ?? nowIso,
      completedAt: nowIso,
      lastUpdatedAt: nowIso,
      targetCounts: counts,
      journal: journal.slice(-25),
    };

    try {
      await this.saveMigrationMeta(nextMeta);
    } catch {
      // Non-fatal if meta fails after data write
    }

    if (this.localStorageRef) {
      try {
        this.localStorageRef.setItem(STORAGE_AUTHORITY_KEY, 'indexedDB');
      } catch {
        // Ignore storage write errors on authority marker
      }
    }

    this.updateStatusSnapshot({
      initialized: true,
      sourceOfTruth: 'indexedDB',
      migrationStatus: 'completed',
      recoveryMode: false,
      idbAvailable: true,
      authorityMarker:
        readStorageSafe(this.localStorageRef, STORAGE_AUTHORITY_KEY) ?? 'indexedDB',
      hasLegacyLocalStorageData:
        readStorageSafe(this.localStorageRef, STORAGE_KEY_LEGACY_ITEMS) !== null ||
        readStorageSafe(this.localStorageRef, STORAGE_KEY_LEGACY_LINKS) !== null,
      counts,
    });
  }

  /**
   * Explicit user-initiated recovery from a validated Backup JSON v1.0 file.
   */
  public async recoverFromBackupJson(
    jsonString: string
  ): Promise<StorageMutationResult<DataIntegrityCounts>> {
    const validation = validateKnowledgeBackupStrict(jsonString, {
      allowOrphanLinks: true,
    });
    if (validation.valid === false || !validation.data) {
      return {
        success: false,
        error: validation.error || 'Tệp sao lưu JSON không hợp lệ.',
        errorCode: 'VALIDATION_ERROR',
      };
    }

    const writeRes = await this.replaceAllInternal(
      validation.data.items,
      validation.data.links
    );
    if (!writeRes.success || !writeRes.data) {
      return writeRes;
    }

    await this.finalizeRecoveryState(
      writeRes.data,
      `Khôi phục dữ liệu từ bản sao lưu JSON v1.0 (${writeRes.data.itemsCount} tài liệu, ${writeRes.data.linksCount} liên kết).`,
      'backup_snapshot'
    );

    return writeRes;
  }

  /**
   * Explicit user-confirmed recovery reset to initial sample dataset.
   */
  public async recoverResetToInitial(): Promise<
    StorageMutationResult<DataIntegrityCounts>
  > {
    const writeRes = await this.replaceAllInternal(
      cloneRecord(this.initialItems),
      cloneRecord(this.initialLinks)
    );
    if (!writeRes.success || !writeRes.data) {
      return writeRes;
    }

    await this.finalizeRecoveryState(
      writeRes.data,
      `Khôi phục về dữ liệu mẫu mặc định (${writeRes.data.itemsCount} tài liệu, ${writeRes.data.linksCount} liên kết).`,
      'first_boot_seed'
    );

    return writeRes;
  }
}

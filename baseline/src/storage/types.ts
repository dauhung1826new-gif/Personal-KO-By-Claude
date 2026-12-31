import { KnowledgeItem, KnowledgeLink } from '../types/index.ts';

export const STORAGE_KEY_LEGACY_ITEMS = 'pkos_knowledge_items_v1';
export const STORAGE_KEY_LEGACY_LINKS = 'pkos_knowledge_links_v1';
export const STORAGE_AUTHORITY_KEY = 'pkos_storage_authority_v1';
export const SESSION_DRAFT_KEY = 'pkm_ingestion_draft';

export const PKOS_DB_NAME = 'pkos_db_v1';
export const PKOS_DB_VERSION = 1;

export const STORE_ITEMS = 'items' as const;
export const STORE_LINKS = 'links' as const;
export const STORE_MIGRATION_META = 'migration_meta' as const;

export const MIGRATION_META_RECORD_ID = 'localStorage_to_indexeddb_v1' as const;

export type StorageSourceOfTruth = 'localStorage' | 'indexedDB' | 'recovery_mode';

export type MigrationStatus =
  | 'not_started'
  | 'pre_check'
  | 'in_progress'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'interrupted';

export type StorageErrorCode =
  | 'QUOTA_EXCEEDED'
  | 'IDB_UNAVAILABLE'
  | 'IDB_BLOCKED'
  | 'IDB_ABORTED'
  | 'IDB_CORRUPTED'
  | 'IDB_VERSION_CHANGE'
  | 'CRYPTO_UNAVAILABLE'
  | 'MIGRATION_CHECKSUM_MISMATCH'
  | 'MIGRATION_FAILED'
  | 'RECOVERY_MODE_READONLY'
  | 'VALIDATION_ERROR'
  | 'CONFLICT_OR_DUPLICATE'
  | 'NOT_FOUND'
  | 'UNKNOWN_ERROR';

export interface StorageMutationResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
  errorCode?: StorageErrorCode;
  isQuotaError?: boolean;
  requiresRecovery?: boolean;
}

export interface DataIntegrityCounts {
  itemsCount: number;
  linksCount: number;
  recallCardsCount: number;
  practiceLogsCount: number;
}

export type IntegrityVerificationMethod = 'sha256_subtle' | 'structural_non_cryptographic';

export interface MigrationJournalEntry {
  step: MigrationStatus | 'backup_snapshot' | 'rollback_check' | 'first_boot_seed';
  timestamp: string;
  detail: string;
}

export interface MigrationMetaRecord {
  id: typeof MIGRATION_META_RECORD_ID;
  schemaVersion: number;
  status: MigrationStatus;
  sourceOfTruth: StorageSourceOfTruth;
  verificationMethod?: IntegrityVerificationMethod;
  startedAt?: string;
  completedAt?: string;
  lastUpdatedAt: string;
  sourceChecksumSha256?: string;
  targetChecksumSha256?: string;
  sourceNonCryptoDigest?: string;
  targetNonCryptoDigest?: string;
  sourceCounts?: DataIntegrityCounts;
  targetCounts?: DataIntegrityCounts;
  legacySnapshotInfo?: {
    hasLegacyItemsKey: boolean;
    hasLegacyLinksKey: boolean;
    legacyItemsEmpty: boolean;
    legacyLinksEmpty: boolean;
  };
  lastError?: string;
  lastErrorCode?: StorageErrorCode;
  journal: MigrationJournalEntry[];
}

export interface StorageStatusSnapshot {
  initialized: boolean;
  sourceOfTruth: StorageSourceOfTruth;
  migrationStatus: MigrationStatus;
  recoveryMode: boolean;
  recoveryReason?: string;
  recoveryErrorCode?: StorageErrorCode;
  idbAvailable: boolean;
  authorityMarker: string | null;
  hasLegacyLocalStorageData: boolean;
  verificationMethod?: IntegrityVerificationMethod;
  lastChecksum?: string;
  counts?: DataIntegrityCounts;
}

export interface BackupBundleV1 {
  app: 'Personal Knowledge OS';
  exportedAt: string;
  version: '1.0';
  itemCount: number;
  linkCount: number;
  items: KnowledgeItem[];
  links: KnowledgeLink[];
}

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  itemCount: number;
  linkCount: number;
  orphanLinkIds?: string[];
  data?: {
    items: KnowledgeItem[];
    links: KnowledgeLink[];
  };
}

export interface IStorageRepository {
  initialize(): Promise<StorageStatusSnapshot>;
  getStatus(): Promise<StorageStatusSnapshot>;
  close(): void;
  reinitializeConnection(): Promise<StorageStatusSnapshot>;

  getAllItems(): Promise<StorageMutationResult<KnowledgeItem[]>>;
  getItemById(id: string): Promise<StorageMutationResult<KnowledgeItem | null>>;
  getAllLinks(): Promise<StorageMutationResult<KnowledgeLink[]>>;
  loadSnapshot(): Promise<StorageMutationResult<{ items: KnowledgeItem[]; links: KnowledgeLink[] }>>;

  putItem(item: KnowledgeItem): Promise<StorageMutationResult<KnowledgeItem>>;
  updateItem(
    id: string,
    updater: (current: KnowledgeItem) => KnowledgeItem
  ): Promise<StorageMutationResult<KnowledgeItem>>;
  saveNewItemWithLinks(
    newItem: KnowledgeItem,
    newLinks?: KnowledgeLink[]
  ): Promise<StorageMutationResult<{ item: KnowledgeItem; addedLinks: KnowledgeLink[] }>>;
  deleteItem(id: string): Promise<StorageMutationResult<{ deletedItemId: string; removedLinkIds: string[] }>>;
  addLink(link: KnowledgeLink): Promise<StorageMutationResult<KnowledgeLink>>;
  deleteLinksByItemId(itemId: string): Promise<StorageMutationResult<{ removedLinkIds: string[] }>>;

  replaceAll(
    items: KnowledgeItem[],
    links: KnowledgeLink[]
  ): Promise<StorageMutationResult<DataIntegrityCounts>>;
  merge(
    items: KnowledgeItem[],
    links: KnowledgeLink[]
  ): Promise<
    StorageMutationResult<{
      addedItemsCount: number;
      addedLinksCount: number;
      skippedLinksCount?: number;
    }>
  >;
  resetToInitial(): Promise<StorageMutationResult<DataIntegrityCounts>>;
  exportData(): Promise<StorageMutationResult<BackupBundleV1>>;
  importData(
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
  >;
  getIntegrityCounts(): Promise<StorageMutationResult<DataIntegrityCounts>>;
}

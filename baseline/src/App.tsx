import React, { useState, useEffect, useCallback } from 'react';
import { Navbar, ActiveTab } from './components/Navbar.tsx';
import { DailyCockpit } from './components/DailyCockpit.tsx';
import { DocumentReader } from './components/DocumentReader.tsx';
import { IngestionModal } from './components/IngestionModal.tsx';
import { KnowledgeGraphView } from './components/KnowledgeGraphView.tsx';
import { ActionVault } from './components/ActionVault.tsx';
import { SpacedRepetitionDeck } from './components/SpacedRepetitionDeck.tsx';
import { KnowledgeQueryAssistant } from './components/KnowledgeQueryAssistant.tsx';
import { LibraryView } from './components/LibraryView.tsx';
import { BackupExportModal } from './components/BackupExportModal.tsx';
import {
  StorageRecoveryModal,
  StorageStartupPhase,
} from './components/StorageRecoveryModal.tsx';
import { KnowledgeItem, KnowledgeLink } from './types/index.ts';
import {
  AlertCircle,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  storageRepository,
  runStartupMigration,
  StorageMutationResult,
  StorageStatusSnapshot,
} from './storage/index.ts';
import { isCardDueToday } from './utils/spacedRepetition.ts';

export default function App() {
  const [items, setItems] = useState<KnowledgeItem[]>([]);
  const [links, setLinks] = useState<KnowledgeLink[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>('today');
  const [selectedItem, setSelectedItem] = useState<KnowledgeItem | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);

  const [storagePhase, setStoragePhase] = useState<StorageStartupPhase>('initializing');
  const [storageStatus, setStorageStatus] = useState<StorageStatusSnapshot | null>(null);
  const [versionChangeNotice, setVersionChangeNotice] = useState(false);

  const [isIngestOpen, setIsIngestOpen] = useState(false);
  const [isBackupOpen, setIsBackupOpen] = useState(false);

  const enterRecoveryMode = useCallback(
    (reason?: string, snapshotOverride?: StorageStatusSnapshot) => {
      const base = snapshotOverride ?? storageRepository.getCurrentStatusSync();
      setStorageStatus({
        ...base,
        initialized: true,
        sourceOfTruth: 'recovery_mode',
        recoveryMode: true,
        recoveryReason: reason ?? base.recoveryReason,
      });
      setStoragePhase('recovery');
    },
    []
  );

  // Startup Gate: run migration / verification against IndexedDB before rendering workspace
  useEffect(() => {
    let cancelled = false;

    storageRepository.setInitializer((repo) =>
      runStartupMigration(repo, {
        onPhaseChange: (phase) => {
          if (!cancelled) {
            setStoragePhase(phase);
          }
        },
      })
    );

    storageRepository.setOnRecoveryChange((snapshot) => {
      if (!cancelled && snapshot.recoveryMode) {
        setStorageStatus(snapshot);
        setStoragePhase('recovery');
      }
    });

    storageRepository.setOnVersionChange(() => {
      if (!cancelled) {
        setVersionChangeNotice(true);
      }
    });

    const bootstrapStorage = async () => {
      try {
        const status = await storageRepository.initialize();
        if (cancelled) return;

        setStorageStatus(status);
        if (status.recoveryMode) {
          setStoragePhase('recovery');
          return;
        }

        const snapshotRes = await storageRepository.loadSnapshot();
        if (cancelled) return;

        if (!snapshotRes.success || !snapshotRes.data) {
          enterRecoveryMode(
            snapshotRes.error ||
              'Không thể đọc dữ liệu ban đầu từ IndexedDB sau khi khởi động.',
            status
          );
          return;
        }

        setItems(snapshotRes.data.items);
        setLinks(snapshotRes.data.links);
        setStorageError(null);
        setStoragePhase('ready');
      } catch (err: any) {
        if (cancelled) return;
        enterRecoveryMode(
          err?.message || 'Lỗi không mong muốn khi khởi động kho lưu trữ IndexedDB.'
        );
      }
    };

    void bootstrapStorage();

    return () => {
      cancelled = true;
      storageRepository.setOnRecoveryChange(undefined);
      storageRepository.setOnVersionChange(undefined);
    };
  }, [enterRecoveryMode]);

  // Reload snapshot after backup import, reset, or recovery completion
  const handleDataReload = useCallback(async () => {
    const snapshotRes = await storageRepository.loadSnapshot();
    const latestStatus = storageRepository.getCurrentStatusSync();
    setStorageStatus(latestStatus);

    if (!snapshotRes.success || !snapshotRes.data) {
      if (snapshotRes.requiresRecovery || latestStatus.recoveryMode) {
        enterRecoveryMode(snapshotRes.error, latestStatus);
      } else {
        setStorageError(
          snapshotRes.error || 'Không thể tải lại dữ liệu từ IndexedDB.'
        );
      }
      return;
    }

    setItems(snapshotRes.data.items);
    setLinks(snapshotRes.data.links);
    setSelectedItem(null);
    setStorageError(null);
    setVersionChangeNotice(false);
    if (!latestStatus.recoveryMode) {
      setStoragePhase('ready');
    }
  }, [enterRecoveryMode]);

  const handleReconnectAfterVersionChange = async () => {
    setStoragePhase('initializing');
    const nextStatus = await storageRepository.reinitializeConnection();
    setStorageStatus(nextStatus);
    if (nextStatus.recoveryMode) {
      setStoragePhase('recovery');
      return;
    }
    await handleDataReload();
  };

  // Atomic partial update inside a serialized IndexedDB readwrite transaction
  const handleAtomicUpdateItem = async (
    id: string,
    updater: (current: KnowledgeItem) => KnowledgeItem
  ): Promise<StorageMutationResult<KnowledgeItem>> => {
    const result = await storageRepository.updateItem(id, updater);
    if (!result.success || !result.data) {
      const msg =
        result.error || 'Không thể cập nhật tài liệu vào IndexedDB.';
      setStorageError(msg);
      if (result.requiresRecovery) {
        enterRecoveryMode(msg);
      } else if (result.errorCode === 'NOT_FOUND') {
        setItems((prev) => prev.filter((i) => i.id !== id));
        setSelectedItem((prev) => (prev && prev.id === id ? null : prev));
      }
      return result;
    }

    const saved = result.data;
    setItems((prev) => prev.map((i) => (i.id === saved.id ? saved : i)));
    setSelectedItem((prev) => (prev && prev.id === saved.id ? saved : prev));
    setStorageError(null);
    return result;
  };

  // Update item via serialized IndexedDB write queue
  const handleUpdateItem = async (
    updated: KnowledgeItem
  ): Promise<StorageMutationResult<KnowledgeItem>> => {
    const result = await storageRepository.putItem(updated);
    if (!result.success || !result.data) {
      const msg =
        result.error || 'Không thể cập nhật tài liệu vào IndexedDB.';
      setStorageError(msg);
      if (result.requiresRecovery) {
        enterRecoveryMode(msg);
      }
      return result;
    }

    const saved = result.data;
    setItems((prev) => prev.map((i) => (i.id === saved.id ? saved : i)));
    setSelectedItem((prev) => (prev && prev.id === saved.id ? saved : prev));
    setStorageError(null);
    return result;
  };

  // Add new item and potential links in one atomic IndexedDB transaction
  const handleSaveNewItem = async (
    newItem: KnowledgeItem,
    newLinks?: KnowledgeLink[]
  ): Promise<
    StorageMutationResult<{ item: KnowledgeItem; addedLinks: KnowledgeLink[] }>
  > => {
    const result = await storageRepository.saveNewItemWithLinks(
      newItem,
      newLinks ?? []
    );
    if (!result.success || !result.data) {
      if (result.requiresRecovery) {
        enterRecoveryMode(result.error);
      }
      return result;
    }

    const { item: savedItem, addedLinks } = result.data;
    setItems((prev) => [savedItem, ...prev.filter((i) => i.id !== savedItem.id)]);
    if (addedLinks.length > 0) {
      setLinks((prev) => [...prev, ...addedLinks]);
    }
    setStorageError(null);

    // Open reader only after persistence succeeds
    setSelectedItem(savedItem);
    return result;
  };

  // Delete item and its related links in one atomic IndexedDB transaction
  const handleDeleteItem = async (
    id: string
  ): Promise<
    StorageMutationResult<{ deletedItemId: string; removedLinkIds: string[] }>
  > => {
    const result = await storageRepository.deleteItem(id);
    if (!result.success || !result.data) {
      const msg = result.error || 'Không thể xóa tài liệu khỏi IndexedDB.';
      setStorageError(msg);
      if (result.requiresRecovery) {
        enterRecoveryMode(msg);
      }
      return result;
    }

    const removedLinkSet = new Set(result.data.removedLinkIds);
    setItems((prev) => prev.filter((i) => i.id !== id));
    setLinks((prev) =>
      prev.filter(
        (l) => !removedLinkSet.has(l.id) && l.sourceId !== id && l.targetId !== id
      )
    );
    setSelectedItem((prev) => (prev?.id === id ? null : prev));
    setStorageError(null);
    return result;
  };

  // Toggle reference-only inside transactional updateItem
  const handleToggleReferenceOnly = async (
    id: string
  ): Promise<StorageMutationResult<KnowledgeItem>> => {
    const result = await storageRepository.updateItem(id, (curr) => ({
      ...curr,
      isReferenceOnly: !curr.isReferenceOnly,
    }));

    if (!result.success || !result.data) {
      const msg =
        result.error || 'Không thể thay đổi trạng thái tham khảo.';
      setStorageError(msg);
      if (result.requiresRecovery) {
        enterRecoveryMode(msg);
      }
      return result;
    }

    const updated = result.data;
    setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    setSelectedItem((prev) => (prev && prev.id === updated.id ? updated : prev));
    setStorageError(null);
    return result;
  };

  // Add custom link cleanly into IndexedDB
  const handleAddLink = async (
    newLink: KnowledgeLink
  ): Promise<StorageMutationResult<KnowledgeLink>> => {
    const result = await storageRepository.addLink(newLink);
    if (!result.success || !result.data) {
      const msg = result.error || 'Không thể lưu liên kết tri thức.';
      if (result.requiresRecovery) {
        enterRecoveryMode(msg);
      }
      return result;
    }

    const savedLink = result.data;
    setLinks((prev) => [...prev, savedLink]);
    setStorageError(null);
    return result;
  };

  // Open related item from inside reader
  const handleOpenRelatedItemById = (id: string) => {
    const target = items.find((i) => i.id === id);
    if (target) {
      setSelectedItem(target);
    }
  };

  // Startup Gate & Safe Recovery Mode block normal UI until storage is verified ready
  if (storagePhase !== 'ready') {
    return (
      <StorageRecoveryModal
        phase={storagePhase}
        status={storageStatus}
        onRecovered={handleDataReload}
      />
    );
  }

  // Calculate due cards count
  const allCards = items.flatMap((i) => i.recallCards || []);
  const dueCardCount = allCards.filter(isCardDueToday).length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-amber-500/30 selection:text-amber-200">
      {/* Top Navbar */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={(tab) => {
          setActiveTab(tab);
          setSelectedItem(null);
        }}
        items={items}
        dueCardCount={dueCardCount}
        onOpenIngest={() => setIsIngestOpen(true)}
        onOpenBackup={() => setIsBackupOpen(true)}
      />

      {/* Main Body */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {versionChangeNotice && (
          <div className="mb-4 p-3.5 rounded-xl bg-amber-950/60 border border-amber-500/40 text-amber-200 text-xs flex flex-wrap items-center justify-between gap-3 animate-fadeIn">
            <div className="flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">
                Phiên bản cơ sở dữ liệu vừa được cập nhật từ tab khác. Hãy kết nối lại để đồng bộ an toàn.
              </span>
            </div>
            <button
              type="button"
              onClick={handleReconnectAfterVersionChange}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Kết nối lại ngay</span>
            </button>
          </div>
        )}

        {storageError && (
          <div className="mb-4 p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-start justify-between gap-3 animate-fadeIn">
            <div className="flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{storageError}</span>
            </div>
            <button
              type="button"
              onClick={() => setStorageError(null)}
              aria-label="Đóng thông báo lỗi lưu trữ"
              className="p-1 rounded-lg text-rose-300 hover:text-white hover:bg-rose-500/20 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {selectedItem ? (
          <DocumentReader
            item={selectedItem}
            allLinks={links}
            onBack={() => setSelectedItem(null)}
            onUpdateItem={handleUpdateItem}
            onAtomicUpdateItem={handleAtomicUpdateItem}
            onOpenRelatedItemById={handleOpenRelatedItemById}
          />
        ) : (
          <>
            {activeTab === 'today' && (
              <DailyCockpit
                items={items}
                links={links}
                dueCardCount={dueCardCount}
                onOpenItem={(item) => setSelectedItem(item)}
                onStartReview={() => setActiveTab('review')}
                onOpenActions={() => setActiveTab('actions')}
                onOpenGraph={() => setActiveTab('graph')}
                onOpenIngest={() => setIsIngestOpen(true)}
                onUpdateItem={handleUpdateItem}
              />
            )}

            {activeTab === 'library' && (
              <LibraryView
                items={items}
                onOpenItem={(item) => setSelectedItem(item)}
                onDeleteItem={handleDeleteItem}
                onToggleReferenceOnly={handleToggleReferenceOnly}
                onOpenIngest={() => setIsIngestOpen(true)}
              />
            )}

            {activeTab === 'actions' && (
              <ActionVault
                items={items}
                onOpenItem={(item) => setSelectedItem(item)}
                onUpdateItem={handleUpdateItem}
              />
            )}

            {activeTab === 'graph' && (
              <KnowledgeGraphView
                items={items}
                links={links}
                onOpenItem={(item) => setSelectedItem(item)}
                onAddLink={handleAddLink}
              />
            )}

            {activeTab === 'review' && (
              <SpacedRepetitionDeck
                items={items}
                onUpdateItem={handleUpdateItem}
                onOpenItem={(item) => setSelectedItem(item)}
              />
            )}

            {activeTab === 'assistant' && (
              <KnowledgeQueryAssistant
                items={items}
                onOpenItem={(item) => setSelectedItem(item)}
              />
            )}
          </>
        )}
      </main>

      {/* Ingestion Modal */}
      <IngestionModal
        isOpen={isIngestOpen}
        onClose={() => setIsIngestOpen(false)}
        existingItems={items}
        onSaveNewItem={handleSaveNewItem}
      />

      {/* Backup & Export Modal */}
      <BackupExportModal
        isOpen={isBackupOpen}
        onClose={() => setIsBackupOpen(false)}
        onDataReload={handleDataReload}
        itemCount={items.length}
        linkCount={links.length}
      />
    </div>
  );
}


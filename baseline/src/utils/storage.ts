import { KnowledgeItem, KnowledgeLink } from '../types/index.ts';
import { INITIAL_KNOWLEDGE_ITEMS, INITIAL_KNOWLEDGE_LINKS } from '../data/initialKnowledge.ts';
import { BackupBundleV1, BackupValidationResult } from '../storage/types.ts';
import { validateKnowledgeBackupStrict } from '../storage/validation.ts';

const STORAGE_KEY_ITEMS = 'pkos_knowledge_items_v1';
const STORAGE_KEY_LINKS = 'pkos_knowledge_links_v1';

function isPlainObject(val: unknown): val is Record<string, any> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function getStoredItems(): KnowledgeItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ITEMS);
    if (!raw) {
      try {
        saveStoredItems(INITIAL_KNOWLEDGE_ITEMS);
      } catch {
        // Fallback gracefully in read-only/quota-exceeded environment
      }
      return INITIAL_KNOWLEDGE_ITEMS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : INITIAL_KNOWLEDGE_ITEMS;
  } catch (err) {
    console.error('Failed to read knowledge items from localStorage', err);
    return INITIAL_KNOWLEDGE_ITEMS;
  }
}

export interface StorageMutationResult {
  success: boolean;
  error?: string;
  isQuotaError?: boolean;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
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

export function formatStorageWriteError(err: unknown, actionLabel = 'lưu dữ liệu'): string {
  if (isQuotaExceededError(err)) {
    return `Bộ nhớ trình duyệt (localStorage) đã đầy khi ${actionLabel}. Vui lòng xuất sao lưu JSON hoặc xóa bớt tài liệu cũ trước khi thử lại.`;
  }
  const rawMsg = (err as any)?.message;
  return rawMsg
    ? `Không thể ${actionLabel}: ${rawMsg}`
    : `Đã xảy ra lỗi khi ${actionLabel} vào bộ nhớ trình duyệt.`;
}

function createWrappedStorageError(err: any, fallbackMessage: string): Error {
  const wrapped: any = new Error(err?.message || fallbackMessage);
  if (err?.name) wrapped.name = err.name;
  if (err?.code !== undefined) wrapped.code = err.code;
  return wrapped;
}

export function saveStoredItems(items: KnowledgeItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_ITEMS, JSON.stringify(items));
  } catch (err: any) {
    console.error('Failed to save knowledge items to localStorage', err);
    throw createWrappedStorageError(
      err,
      'Không thể lưu tài liệu vào localStorage (có thể do đầy bộ nhớ).'
    );
  }
}

export function getStoredLinks(): KnowledgeLink[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_LINKS);
    if (!raw) {
      try {
        saveStoredLinks(INITIAL_KNOWLEDGE_LINKS);
      } catch {
        // Fallback gracefully in read-only/quota-exceeded environment
      }
      return INITIAL_KNOWLEDGE_LINKS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : INITIAL_KNOWLEDGE_LINKS;
  } catch (err) {
    console.error('Failed to read knowledge links from localStorage', err);
    return INITIAL_KNOWLEDGE_LINKS;
  }
}

export function saveStoredLinks(links: KnowledgeLink[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_LINKS, JSON.stringify(links));
  } catch (err: any) {
    console.error('Failed to save knowledge links to localStorage', err);
    throw createWrappedStorageError(
      err,
      'Không thể lưu liên kết vào localStorage (có thể do đầy bộ nhớ).'
    );
  }
}

export function persistNewItemSafely(
  currentItems: KnowledgeItem[],
  currentLinks: KnowledgeLink[],
  newItem: KnowledgeItem,
  newLinks?: KnowledgeLink[]
): StorageMutationResult & { nextItems?: KnowledgeItem[]; nextLinks?: KnowledgeLink[] } {
  const previousItemsRaw = (() => {
    try {
      return localStorage.getItem(STORAGE_KEY_ITEMS);
    } catch {
      return null;
    }
  })();

  // Prevent duplicate KnowledgeItem if retried with the same id
  const alreadyHasItem = currentItems.some((i) => i.id === newItem.id);
  const nextItems = alreadyHasItem
    ? currentItems.map((i) => (i.id === newItem.id ? newItem : i))
    : [newItem, ...currentItems];

  const existingLinkIds = new Set(currentLinks.map((l) => l.id));
  const linksToAdd = (newLinks || []).filter((l) => !existingLinkIds.has(l.id));
  const nextLinks = linksToAdd.length > 0 ? [...linksToAdd, ...currentLinks] : currentLinks;

  let itemsWritten = false;
  try {
    saveStoredItems(nextItems);
    itemsWritten = true;
    if (linksToAdd.length > 0) {
      saveStoredLinks(nextLinks);
    }
    return { success: true, nextItems, nextLinks };
  } catch (err) {
    if (itemsWritten) {
      try {
        if (previousItemsRaw !== null) {
          localStorage.setItem(STORAGE_KEY_ITEMS, previousItemsRaw);
        } else {
          localStorage.removeItem(STORAGE_KEY_ITEMS);
        }
      } catch (rollbackErr) {
        console.error('Rollback items failed after link write error:', rollbackErr);
      }
    }
    return {
      success: false,
      isQuotaError: isQuotaExceededError(err),
      error: formatStorageWriteError(err, 'lưu tài liệu mới'),
    };
  }
}

export function persistDeleteItemSafely(
  currentItems: KnowledgeItem[],
  currentLinks: KnowledgeLink[],
  id: string
): StorageMutationResult & { nextItems?: KnowledgeItem[]; nextLinks?: KnowledgeLink[] } {
  const previousItemsRaw = (() => {
    try {
      return localStorage.getItem(STORAGE_KEY_ITEMS);
    } catch {
      return null;
    }
  })();

  const nextItems = currentItems.filter((i) => i.id !== id);
  const nextLinks = currentLinks.filter((l) => l.sourceId !== id && l.targetId !== id);

  let itemsWritten = false;
  try {
    saveStoredItems(nextItems);
    itemsWritten = true;
    saveStoredLinks(nextLinks);
    return { success: true, nextItems, nextLinks };
  } catch (err) {
    if (itemsWritten) {
      try {
        if (previousItemsRaw !== null) {
          localStorage.setItem(STORAGE_KEY_ITEMS, previousItemsRaw);
        } else {
          localStorage.removeItem(STORAGE_KEY_ITEMS);
        }
      } catch (rollbackErr) {
        console.error('Rollback items failed after delete links error:', rollbackErr);
      }
    }
    return {
      success: false,
      isQuotaError: isQuotaExceededError(err),
      error: formatStorageWriteError(err, 'xóa tài liệu'),
    };
  }
}

export function persistAddLinkSafely(
  currentLinks: KnowledgeLink[],
  newLink: KnowledgeLink
): StorageMutationResult & { nextLinks?: KnowledgeLink[] } {
  const alreadyHasLink = currentLinks.some((l) => l.id === newLink.id);
  if (!alreadyHasLink) {
    const duplicateSemanticLink = currentLinks.find(
      (l) =>
        ((l.sourceId === newLink.sourceId && l.targetId === newLink.targetId) ||
          (l.sourceId === newLink.targetId && l.targetId === newLink.sourceId)) &&
        l.relationshipType === newLink.relationshipType
    );
    if (duplicateSemanticLink) {
      return {
        success: false,
        error: `Liên kết kiểu "${newLink.relationshipType}" giữa "${newLink.sourceTitle}" và "${newLink.targetTitle}" đã tồn tại.`,
      };
    }
  }

  const nextLinks = alreadyHasLink
    ? currentLinks.map((l) => (l.id === newLink.id ? newLink : l))
    : [newLink, ...currentLinks];

  try {
    saveStoredLinks(nextLinks);
    return { success: true, nextLinks };
  } catch (err) {
    return {
      success: false,
      isQuotaError: isQuotaExceededError(err),
      error: formatStorageWriteError(err, 'lưu liên kết tri thức'),
    };
  }
}

export function buildBackupBundleV1(
  items: KnowledgeItem[],
  links: KnowledgeLink[]
): BackupBundleV1 {
  return {
    app: 'Personal Knowledge OS',
    exportedAt: new Date().toISOString(),
    version: '1.0',
    itemCount: items.length,
    linkCount: links.length,
    items,
    links,
  };
}

export function downloadBackupBundleAsJson(
  exportBundle: BackupBundleV1,
  fileNamePrefix = 'personal-knowledge-os-backup'
): void {
  const blob = new Blob([JSON.stringify(exportBundle, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileNamePrefix}-${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

// Legacy localStorage wrapper (Phase 0 compatibility until UI migrates in Checkpoint 3)
export function exportKnowledgeAsJson(): void {
  const items = getStoredItems();
  const links = getStoredLinks();
  downloadBackupBundleAsJson(buildBackupBundleV1(items, links));
}

// Export knowledge repository as human-readable Markdown from a snapshot
export function downloadKnowledgeAsMarkdown(
  items: KnowledgeItem[],
  links: KnowledgeLink[]
): void {

  let md = `# PERSONAL KNOWLEDGE OS — KHO TRI THỨC CÁ NHÂN\n`;
  md += `*Xuất bản ngày: ${new Date().toLocaleDateString('vi-VN')}*\n\n`;
  md += `> **Nguyên tắc cốt lõi:** Không tối ưu số lượng tài liệu đã đọc hoặc đã lưu. Tối ưu khả năng hiểu, nhớ lại, kết nối và sử dụng kiến thức đúng lúc.\n\n`;

  md += `## MỤC LỤC TÀI LIỆU (${items.length} mục)\n\n`;
  items.forEach((item, idx) => {
    md += `${idx + 1}. **${item.title}** [${item.domain}] — *Trạng thái hiểu: ${item.understandingStatus}* | *Thực hành: ${item.actionPlan?.practiceStatus || 'Chưa thử'}*\n`;
  });

  md += `\n---\n\n## CHI TIẾT TỪNG TÀI LIỆU\n\n`;

  items.forEach((item, idx) => {
    md += `### ${idx + 1}. ${item.title}\n\n`;
    md += `- **Tác giả / Nguồn:** ${item.author}\n`;
    md += `- **Lĩnh vực:** ${item.domain} | **Độ phức tạp:** ${item.complexity} | **Mục đích:** ${item.purpose}\n`;
    md += `- **Ngày nạp:** ${item.dateAdded}\n\n`;

    md += `#### CẤP 1 — NẮM BẮT NHANH (30–60s)\n`;
    md += `- **Luận điểm chính:** ${item.level1.mainThesis}\n`;
    md += `- **Vì sao quan trọng:** ${item.level1.whyItMatters}\n`;
    md += `- **Khuyến nghị:** ${item.level1.shouldReadDeepOrSkip} (${item.level1.recommendationReason})\n`;
    md += `- **Ý cốt lõi duy nhất:** *${item.level1.singleTakeaway}*\n\n`;

    md += `#### CẤP 2 — HIỂU CỐT LÕI (3–5 PHÚT)\n`;
    md += `${item.level2.coreSummary}\n\n`;
    md += `**Các luận điểm chính:**\n`;
    item.level2.keyPoints.forEach((kp) => {
      md += `- **${kp.title}:** ${kp.explanation} *(Logic: ${kp.reasoning})*\n`;
    });
    md += `\n**Điều kiện giới hạn & Khi nào quy tắc KHÔNG ĐÚNG:**\n`;
    item.level2.boundaryConditions.forEach((bc) => (md += `- ${bc}\n`));
    md += `\n**Hiểu lầm phổ biến:**\n`;
    item.level2.commonMisconceptions.forEach((cm) => (md += `- ${cm}\n`));
    md += `\n`;

    if (item.actionPlan) {
      md += `#### TỪ ĐIỀU MÌNH ĐỌC ĐẾN ĐIỀU MÌNH LÀM\n`;
      md += `- **Quan điểm cốt lõi:** ${item.actionPlan.corePerspective || ''}\n`;
      md += `- **Ý nghĩa thực tế:** ${item.actionPlan.practicalSignificance || ''}\n`;
      md += `- **Tình huống kích hoạt:** ${item.actionPlan.triggerSituation || ''}\n`;
      md += `- **Hành động cụ thể:** ${item.actionPlan.concreteAction || ''}\n`;
      md += `- **Phiên bản vi mô (1-5 phút):** ${item.actionPlan.microVersion || ''}\n`;
      md += `- **Dấu hiệu thực hiện:** ${item.actionPlan.verificationSign || ''}\n`;
      md += `- **Trạng thái thực hành:** ${item.actionPlan.practiceStatus || 'Chưa thử'}\n\n`;
    }

    md += `---\n\n`;
  });

  md += `## BẢN ĐỒ LIÊN KẾT TRI THỨC LIÊN NGÀNH (${links.length} liên kết)\n\n`;
  links.forEach((link, idx) => {
    md += `### Liên kết ${idx + 1}: ${link.sourceTitle} ↔ ${link.targetTitle}\n`;
    md += `- **Loại quan hệ:** ${link.relationshipType} ${link.isHypothesis ? '(Giả thuyết đề xuất)' : '(Đã xác thực)'}\n`;
    md += `- **Khái niệm A:** ${link.conceptA}\n`;
    md += `- **Khái niệm B:** ${link.conceptB}\n`;
    md += `- **Bản chất mối quan hệ:** ${link.commonality}\n`;
    md += `- **Vì sao hữu ích:** ${link.whyUseful}\n`;
    md += `- **Giới hạn phép liên hệ:** ${link.limitation}\n`;
    md += `- **Ứng dụng / Câu hỏi mới sinh ra:** ${link.newInsightOrQuestion}\n\n`;
  });

  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `personal-knowledge-os-${new Date().toISOString().split('T')[0]}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

// Legacy localStorage wrapper
export function exportKnowledgeAsMarkdown(): void {
  downloadKnowledgeAsMarkdown(getStoredItems(), getStoredLinks());
}

export type { BackupValidationResult };

// Validate JSON backup content strictly without modifying any stored data
export function validateKnowledgeBackup(jsonString: string): BackupValidationResult {
  return validateKnowledgeBackupStrict(jsonString, { allowOrphanLinks: true });
}

function readRawStorageKeySafely(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function restoreRawStorageKey(key: string, previousRaw: string | null, label: string): void {
  try {
    if (previousRaw !== null) {
      localStorage.setItem(key, previousRaw);
    } else {
      localStorage.removeItem(key);
    }
  } catch (rollbackErr) {
    console.error(`Lỗi khi hoàn tác ${label}:`, rollbackErr);
  }
}

// Overwrite existing storage with backup data (with rollback protection against partial writes)
export function overwriteKnowledgeData(
  newItems: KnowledgeItem[],
  newLinks: KnowledgeLink[]
): { success: boolean; message: string; itemCount: number; linkCount: number } {
  const previousItemsRaw = readRawStorageKeySafely(STORAGE_KEY_ITEMS);
  const previousLinksRaw = readRawStorageKeySafely(STORAGE_KEY_LINKS);
  let itemsWritten = false;

  try {
    saveStoredItems(newItems);
    itemsWritten = true;
    saveStoredLinks(newLinks);
    return {
      success: true,
      message: `Đã thay thế toàn bộ kho bằng ${newItems.length} tài liệu và ${newLinks.length} liên kết từ tệp sao lưu!`,
      itemCount: newItems.length,
      linkCount: newLinks.length,
    };
  } catch (err: any) {
    // If partial write occurred (items written, links failed), restore exact prior state of both keys
    if (itemsWritten) {
      restoreRawStorageKey(STORAGE_KEY_ITEMS, previousItemsRaw, 'dữ liệu items sau lỗi ghi links');
      restoreRawStorageKey(STORAGE_KEY_LINKS, previousLinksRaw, 'dữ liệu links sau lỗi ghi links');
    }
    return {
      success: false,
      message: `Lỗi khi lưu dữ liệu: ${err.message}`,
      itemCount: 0,
      linkCount: 0,
    };
  }
}

// Safely merge backup data into existing storage (with rollback protection against partial writes)
export function mergeKnowledgeData(
  newItems: KnowledgeItem[],
  newLinks: KnowledgeLink[]
): { success: boolean; message: string; addedItemsCount: number; addedLinksCount: number } {
  const previousItemsRaw = readRawStorageKeySafely(STORAGE_KEY_ITEMS);
  const previousLinksRaw = readRawStorageKeySafely(STORAGE_KEY_LINKS);
  let itemsWritten = false;

  try {
    const currentItems = getStoredItems();
    const currentLinks = getStoredLinks();

    const existingIds = new Set(currentItems.map((i) => i.id));
    const existingTitles = new Set(currentItems.map((i) => i.title.toLowerCase().trim()));

    const itemsToAdd: KnowledgeItem[] = [];
    for (const item of newItems) {
      const normalizedTitle = item.title.toLowerCase().trim();
      if (!existingIds.has(item.id) && !existingTitles.has(normalizedTitle)) {
        itemsToAdd.push(item);
        existingIds.add(item.id);
        existingTitles.add(normalizedTitle);
      }
    }

    const mergedItems = [...currentItems, ...itemsToAdd];

    const existingLinkIds = new Set(currentLinks.map((l) => l.id));
    const linksToAdd: KnowledgeLink[] = [];
    for (const link of newLinks) {
      if (!existingLinkIds.has(link.id)) {
        linksToAdd.push(link);
        existingLinkIds.add(link.id);
      }
    }

    const mergedLinks = [...currentLinks, ...linksToAdd];

    saveStoredItems(mergedItems);
    itemsWritten = true;
    saveStoredLinks(mergedLinks);

    return {
      success: true,
      message: `Đã gộp thành công! Thêm mới ${itemsToAdd.length} tài liệu và ${linksToAdd.length} liên kết tri thức (giữ nguyên ${currentItems.length} tài liệu hiện có).`,
      addedItemsCount: itemsToAdd.length,
      addedLinksCount: linksToAdd.length,
    };
  } catch (err: any) {
    if (itemsWritten || previousItemsRaw === null || previousLinksRaw === null) {
      restoreRawStorageKey(STORAGE_KEY_ITEMS, previousItemsRaw, 'dữ liệu items sau lỗi gộp links');
      restoreRawStorageKey(STORAGE_KEY_LINKS, previousLinksRaw, 'dữ liệu links sau lỗi gộp links');
    }
    return {
      success: false,
      message: `Lỗi khi gộp dữ liệu: ${err.message}`,
      addedItemsCount: 0,
      addedLinksCount: 0,
    };
  }
}

// Legacy wrapper for backwards compatibility
export function importKnowledgeFromJson(jsonString: string): { success: boolean; message: string; count?: number } {
  const validation = validateKnowledgeBackup(jsonString);
  if (!validation.valid || !validation.data) {
    return { success: false, message: validation.error || 'Tệp không hợp lệ' };
  }
  const res = overwriteKnowledgeData(validation.data.items, validation.data.links);
  return { success: res.success, message: res.message, count: res.itemCount };
}

// Reset data to initial curated state (with rollback protection against partial writes)
export function resetKnowledgeToInitial(): void {
  const previousItemsRaw = readRawStorageKeySafely(STORAGE_KEY_ITEMS);
  const previousLinksRaw = readRawStorageKeySafely(STORAGE_KEY_LINKS);
  let itemsWritten = false;

  try {
    saveStoredItems(INITIAL_KNOWLEDGE_ITEMS);
    itemsWritten = true;
    saveStoredLinks(INITIAL_KNOWLEDGE_LINKS);
  } catch (err) {
    if (itemsWritten) {
      restoreRawStorageKey(STORAGE_KEY_ITEMS, previousItemsRaw, 'dữ liệu items sau lỗi reset links');
      restoreRawStorageKey(STORAGE_KEY_LINKS, previousLinksRaw, 'dữ liệu links sau lỗi reset links');
    }
    throw err;
  }
}

// Calculate Anti-Information Overload & Practice Metrics
export function calculateCognitiveMetrics(items: KnowledgeItem[]) {
  const totalItems = items.length;
  const unreadCount = items.filter((i) => i.understandingStatus === 'Chưa xem').length;
  const deepCount = items.filter(
    (i) => i.understandingStatus === 'Đã tự giải thích được' || i.understandingStatus === 'Đã áp dụng thực tế'
  ).length;

  const practicedCount = items.filter(
    (i) =>
      i.actionPlan?.practiceStatus === 'Đã thử một lần' ||
      i.actionPlan?.practiceStatus === 'Đang hình thành thói quen' ||
      i.actionPlan?.practiceStatus === 'Đã duy trì tương đối ổn định'
  ).length;

  const pendingPracticeCount = items.filter(
    (i) => i.actionPlan?.practiceStatus === 'Chưa thử' || i.actionPlan?.practiceStatus === 'Đã lên kế hoạch'
  ).length;

  // Overload threshold: if user has >= 5 items with pending practice and 0 practice in recent saves
  const isHoardingRisk = totalItems >= 4 && practicedCount === 0;
  const practiceRatio = totalItems > 0 ? Math.round((practicedCount / totalItems) * 100) : 0;

  return {
    totalItems,
    unreadCount,
    deepCount,
    practicedCount,
    pendingPracticeCount,
    isHoardingRisk,
    practiceRatio,
  };
}

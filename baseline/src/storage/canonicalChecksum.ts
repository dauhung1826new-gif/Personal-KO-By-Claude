import { KnowledgeItem, KnowledgeLink } from '../types/index.ts';
import { DataIntegrityCounts, IntegrityVerificationMethod } from './types.ts';

function isPlainObject(val: unknown): val is Record<string, unknown> {
  if (typeof val !== 'object' || val === null || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

/**
 * Deterministic canonicalization following JSON.stringify semantics:
 * - Object keys are sorted lexicographically.
 * - Object properties with undefined values are omitted.
 * - Array element order is strictly preserved (undefined array entries serialize as null per JSON.stringify).
 */
export function canonicalizeValue(value: unknown): unknown {
  if (value === null) return null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((el) => (el === undefined || typeof el === 'function' || typeof el === 'symbol' ? null : canonicalizeValue(el)));
  }
  if (isPlainObject(value) || typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sortedKeys = Object.keys(obj).sort();
    const out: Record<string, unknown> = {};
    for (const key of sortedKeys) {
      const prop = obj[key];
      if (prop === undefined || typeof prop === 'function' || typeof prop === 'symbol') {
        continue;
      }
      out[key] = canonicalizeValue(prop);
    }
    return out;
  }
  return null;
}

/**
 * Builds deterministic canonical JSON string for (items, links).
 * - Top-level items and links are sorted by `id` for order-independent comparison between localStorage and IDB.
 * - Nested arrays inside each item retain their semantic order.
 * - No migration or export timestamps are included.
 */
export function buildCanonicalSnapshot(
  items: KnowledgeItem[],
  links: KnowledgeLink[]
): string {
  const sortedItems = [...items].sort((a, b) => a.id.localeCompare(b.id));
  const sortedLinks = [...links].sort((a, b) => a.id.localeCompare(b.id));

  const canonicalPayload = canonicalizeValue({
    items: sortedItems,
    links: sortedLinks,
  });

  return JSON.stringify(canonicalPayload);
}

/**
 * Counts items, links, nested recallCards, and nested practiceLogs.
 */
export function computeIntegrityCounts(
  items: KnowledgeItem[],
  links: KnowledgeLink[]
): DataIntegrityCounts {
  let recallCardsCount = 0;
  let practiceLogsCount = 0;

  for (const item of items) {
    recallCardsCount += Array.isArray(item.recallCards) ? item.recallCards.length : 0;
    practiceLogsCount += Array.isArray(item.actionPlan?.practiceLogs)
      ? item.actionPlan.practiceLogs.length
      : 0;
  }

  return {
    itemsCount: items.length,
    linksCount: links.length,
    recallCardsCount,
    practiceLogsCount,
  };
}

export function isSubtleCryptoAvailable(): boolean {
  if (typeof globalThis === 'undefined') return false;
  const subtle = (globalThis as any).crypto?.subtle;
  if (!subtle || typeof subtle.digest !== 'function') return false;
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    return false;
  }
  return true;
}

export type Sha256Result =
  | { ok: true; hash: string }
  | { ok: false; errorCode: 'CRYPTO_UNAVAILABLE'; error: string };

/**
 * Computes real SHA-256 hex digest (64 lowercase hex characters) via Web Crypto API.
 * Returns CRYPTO_UNAVAILABLE if SubtleCrypto is not available — never fabricates a fake SHA-256.
 */
export async function calculateSha256(input: string): Promise<Sha256Result> {
  if (!isSubtleCryptoAvailable()) {
    return {
      ok: false,
      errorCode: 'CRYPTO_UNAVAILABLE',
      error:
        'Trình duyệt không hỗ trợ crypto.subtle.digest (có thể đang chạy ngoài Secure Context HTTPS/localhost).',
    };
  }

  try {
    const encoder = new TextEncoder();
    const data = encoder.encode(input);
    const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', data);
    const bytes = new Uint8Array(hashBuffer);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return { ok: true, hash: hex };
  } catch (err: any) {
    return {
      ok: false,
      errorCode: 'CRYPTO_UNAVAILABLE',
      error: `Không thể tính SHA-256 bằng crypto.subtle: ${err?.message || 'Lỗi không xác định'}`,
    };
  }
}

/**
 * Explicit non-cryptographic structural digest (FNV-1a 64-bit) used ONLY when SubtleCrypto is unavailable.
 * Clearly labeled as non-cryptographic; never disguised as SHA-256.
 */
export function computeNonCryptographicDigest(canonicalText: string): string {
  let hash = BigInt('0xcbf29ce484222325');
  const prime = BigInt('0x100000001b3');
  const mask64 = BigInt('0xffffffffffffffff');

  for (let i = 0; i < canonicalText.length; i++) {
    hash ^= BigInt(canonicalText.charCodeAt(i));
    hash = (hash * prime) & mask64;
  }

  return `fnv1a64:${hash.toString(16).padStart(16, '0')}:len:${canonicalText.length}`;
}

export interface SnapshotIntegrityVerificationResult {
  valid: boolean;
  method: IntegrityVerificationMethod;
  sourceCounts: DataIntegrityCounts;
  targetCounts: DataIntegrityCounts;
  sourceSha256?: string;
  targetSha256?: string;
  sourceNonCryptoDigest?: string;
  targetNonCryptoDigest?: string;
  mismatchReason?: string;
}

/**
 * Verifies full data integrity between source snapshot and target snapshot read back from IndexedDB:
 * 1. Exact top-level & nested counts (items, links, recallCards, practiceLogs).
 * 2. Per-item nested array length verification (recallCards & practiceLogs).
 * 3. Cryptographic SHA-256 checksum comparison (when crypto.subtle is available),
 *    or explicit non-cryptographic canonical JSON equality + FNV-1a64 digest (when crypto.subtle is unavailable).
 */
export async function verifySnapshotIntegrity(
  sourceItems: KnowledgeItem[],
  sourceLinks: KnowledgeLink[],
  targetItems: KnowledgeItem[],
  targetLinks: KnowledgeLink[]
): Promise<SnapshotIntegrityVerificationResult> {
  const sourceCounts = computeIntegrityCounts(sourceItems, sourceLinks);
  const targetCounts = computeIntegrityCounts(targetItems, targetLinks);

  if (
    sourceCounts.itemsCount !== targetCounts.itemsCount ||
    sourceCounts.linksCount !== targetCounts.linksCount ||
    sourceCounts.recallCardsCount !== targetCounts.recallCardsCount ||
    sourceCounts.practiceLogsCount !== targetCounts.practiceLogsCount
  ) {
    return {
      valid: false,
      method: isSubtleCryptoAvailable() ? 'sha256_subtle' : 'structural_non_cryptographic',
      sourceCounts,
      targetCounts,
      mismatchReason: `Số lượng bản ghi không khớp: nguồn (${sourceCounts.itemsCount} items, ${sourceCounts.linksCount} links, ${sourceCounts.recallCardsCount} recallCards, ${sourceCounts.practiceLogsCount} practiceLogs) vs đích (${targetCounts.itemsCount} items, ${targetCounts.linksCount} links, ${targetCounts.recallCardsCount} recallCards, ${targetCounts.practiceLogsCount} practiceLogs).`,
    };
  }

  // Verify nested structure per item ID
  const targetById = new Map<string, KnowledgeItem>();
  for (const item of targetItems) {
    targetById.set(item.id, item);
  }
  for (const srcItem of sourceItems) {
    const tgtItem = targetById.get(srcItem.id);
    if (!tgtItem) {
      return {
        valid: false,
        method: isSubtleCryptoAvailable() ? 'sha256_subtle' : 'structural_non_cryptographic',
        sourceCounts,
        targetCounts,
        mismatchReason: `Thiếu tài liệu id="${srcItem.id}" khi đọc kiểm tra lại từ IndexedDB.`,
      };
    }
    const srcCardsLen = Array.isArray(srcItem.recallCards) ? srcItem.recallCards.length : 0;
    const tgtCardsLen = Array.isArray(tgtItem.recallCards) ? tgtItem.recallCards.length : 0;
    const srcLogsLen = Array.isArray(srcItem.actionPlan?.practiceLogs)
      ? srcItem.actionPlan.practiceLogs.length
      : 0;
    const tgtLogsLen = Array.isArray(tgtItem.actionPlan?.practiceLogs)
      ? tgtItem.actionPlan.practiceLogs.length
      : 0;

    if (srcCardsLen !== tgtCardsLen || srcLogsLen !== tgtLogsLen) {
      return {
        valid: false,
        method: isSubtleCryptoAvailable() ? 'sha256_subtle' : 'structural_non_cryptographic',
        sourceCounts,
        targetCounts,
        mismatchReason: `Dữ liệu lồng (recallCards/practiceLogs) không khớp ở tài liệu id="${srcItem.id}".`,
      };
    }
  }

  const sourceCanonical = buildCanonicalSnapshot(sourceItems, sourceLinks);
  const targetCanonical = buildCanonicalSnapshot(targetItems, targetLinks);

  const shaSource = await calculateSha256(sourceCanonical);
  const shaTarget = await calculateSha256(targetCanonical);

  if (shaSource.ok && shaTarget.ok) {
    const matches = shaSource.hash === shaTarget.hash;
    return {
      valid: matches,
      method: 'sha256_subtle',
      sourceCounts,
      targetCounts,
      sourceSha256: shaSource.hash,
      targetSha256: shaTarget.hash,
      mismatchReason: matches
        ? undefined
        : `Checksum SHA-256 không khớp (${shaSource.hash.slice(0, 12)}... vs ${shaTarget.hash.slice(0, 12)}...).`,
    };
  }

  // Explicit non-cryptographic fallback when crypto.subtle is unavailable
  const sourceNonCryptoDigest = computeNonCryptographicDigest(sourceCanonical);
  const targetNonCryptoDigest = computeNonCryptographicDigest(targetCanonical);
  const exactMatch =
    sourceNonCryptoDigest === targetNonCryptoDigest && sourceCanonical === targetCanonical;

  return {
    valid: exactMatch,
    method: 'structural_non_cryptographic',
    sourceCounts,
    targetCounts,
    sourceNonCryptoDigest,
    targetNonCryptoDigest,
    mismatchReason: exactMatch
      ? undefined
      : 'Nội dung canonical JSON (kiểm tra cấu trúc phi mật mã) không khớp sau khi ghi IndexedDB.',
  };
}

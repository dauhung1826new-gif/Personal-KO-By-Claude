import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Globe,
  FileText,
  Upload,
  PenTool,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  ShieldAlert,
  Flame,
  RotateCcw,
  Trash2,
  FileCheck,
  Save
} from 'lucide-react';
import {
  KnowledgeItem,
  KnowledgeLink,
  DomainCategory,
  ReadingPurpose,
  ComplexityLevel,
} from '../types/index.ts';
import {
  safeParseApiResponse,
  isNonRetryableHttpStatus,
  isRetryableHttpStatus,
} from '../utils/safeResponse.ts';
import {
  AI_ANALYSIS_CHAR_LIMIT,
  buildMinimalExistingItemsContext,
  normalizeAndValidateIngestedAiResponse,
  sanitizeSourceUrlForAi,
} from '../utils/aiEnrichment.ts';
import { StorageMutationResult } from '../storage/types.ts';

interface IngestionModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingItems: KnowledgeItem[];
  onSaveNewItem: (
    item: KnowledgeItem,
    newLinks?: KnowledgeLink[]
  ) => Promise<StorageMutationResult<any>>;
}

const DRAFT_STORAGE_KEY = 'pkm_ingestion_draft';

const DOMAIN_OPTIONS: DomainCategory[] = [
  'Tâm lý & Hành vi',
  'Tư duy hệ thống & Trí tuệ',
  'Kinh tế & Ra quyết định',
  'Công nghệ & AI',
  'Sức khỏe & Khoa học',
  'Giao tiếp & Đạo đức',
  'Quản trị & Năng suất',
];

interface IngestionDraft {
  sourceType: 'url' | 'text' | 'file' | 'note';
  urlInput: string;
  titleInput: string;
  contentInput: string;
  authorInput: string;
  domain?: DomainCategory;
  purpose: ReadingPurpose;
  complexity: ComplexityLevel;
  fileName?: string;
  fileSize?: number;
  updatedAt: string;
}

function loadDraftFromSession(): IngestionDraft | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function saveDraftToSession(draft: IngestionDraft) {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Graceful handling for quota exceeded or private browsing
  }
}

function clearDraftFromSession() {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Graceful error ignore
  }
}

export const IngestionModal: React.FC<IngestionModalProps> = ({
  isOpen,
  onClose,
  existingItems,
  onSaveNewItem,
}) => {
  const [sourceType, setSourceType] = useState<'url' | 'text' | 'file' | 'note'>('url');
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [contentInput, setContentInput] = useState('');
  const [authorInput, setAuthorInput] = useState('');
  const [domainInput, setDomainInput] = useState<DomainCategory>('Tư duy hệ thống & Trí tuệ');
  const [purpose, setPurpose] = useState<ReadingPurpose>('Ứng dụng thực tế');
  const [complexity, setComplexity] = useState<ComplexityLevel>('Trung bình');
  const [fileMeta, setFileMeta] = useState<{ name: string; size: number } | null>(null);
  const [isDraftRestored, setIsDraftRestored] = useState(false);

  const [isFetchingUrl, setIsFetchingUrl] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [isRetryable, setIsRetryable] = useState(false);
  const [hasAiError, setHasAiError] = useState(false);

  // Analysis result for preview before confirming
  const [analyzedItem, setAnalyzedItem] = useState<KnowledgeItem | null>(null);
  const [proposedLinks, setProposedLinks] = useState<KnowledgeLink[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Ref-managed request lifecycle to isolate sessions and abort cleanly
  const analyzeAbortRef = useRef<AbortController | null>(null);
  const fetchUrlAbortRef = useRef<AbortController | null>(null);
  const requestSessionRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);
  const prevIsOpenRef = useRef<boolean>(false);
  const skipNextAutoClearRef = useRef<boolean>(false);

  const abortActiveRequests = useCallback(() => {
    requestSessionRef.current += 1;
    if (analyzeAbortRef.current) {
      analyzeAbortRef.current.abort();
      analyzeAbortRef.current = null;
    }
    if (fetchUrlAbortRef.current) {
      fetchUrlAbortRef.current.abort();
      fetchUrlAbortRef.current = null;
    }
    setIsAnalyzing(false);
    setIsFetchingUrl(false);
    setStatusMessage('');
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestSessionRef.current += 1;
      if (analyzeAbortRef.current) {
        analyzeAbortRef.current.abort();
        analyzeAbortRef.current = null;
      }
      if (fetchUrlAbortRef.current) {
        fetchUrlAbortRef.current.abort();
        fetchUrlAbortRef.current = null;
      }
    };
  }, []);

  // Handle modal open/close transitions & restore draft on open
  useEffect(() => {
    const wasOpen = prevIsOpenRef.current;
    prevIsOpenRef.current = isOpen;

    if (wasOpen && !isOpen) {
      abortActiveRequests();
      return;
    }

    if (isOpen && !wasOpen) {
      requestSessionRef.current += 1;
      skipNextAutoClearRef.current = true;
      const draft = loadDraftFromSession();
      const draftHasText = Boolean(
        draft &&
          (draft.urlInput?.trim() ||
            draft.titleInput?.trim() ||
            draft.contentInput?.trim() ||
            draft.authorInput?.trim())
      );

      if (draft && draftHasText) {
        if (draft.sourceType) setSourceType(draft.sourceType);
        setUrlInput(draft.urlInput || '');
        setTitleInput(draft.titleInput || '');
        setContentInput(draft.contentInput || '');
        setAuthorInput(draft.authorInput || '');
        if (draft.domain) setDomainInput(draft.domain);
        if (draft.purpose) setPurpose(draft.purpose);
        if (draft.complexity) setComplexity(draft.complexity);
        if (draft.fileName) {
          setFileMeta({ name: draft.fileName, size: draft.fileSize || 0 });
        } else {
          setFileMeta(null);
        }
        setIsDraftRestored(true);
      } else {
        clearDraftFromSession();
        setIsDraftRestored(false);
      }
    }
  }, [isOpen, abortActiveRequests]);

  // Synchronize draft in sessionStorage strictly with current non-empty content
  useEffect(() => {
    if (!isOpen) return;

    const hasAnyContent = Boolean(
      urlInput.trim() || titleInput.trim() || contentInput.trim() || authorInput.trim()
    );

    if (skipNextAutoClearRef.current) {
      skipNextAutoClearRef.current = false;
      if (hasAnyContent) {
        saveDraftToSession({
          sourceType,
          urlInput,
          titleInput,
          contentInput,
          authorInput,
          domain: domainInput,
          purpose,
          complexity,
          fileName: fileMeta?.name,
          fileSize: fileMeta?.size,
          updatedAt: new Date().toISOString(),
        });
      }
      return;
    }

    if (hasAnyContent) {
      saveDraftToSession({
        sourceType,
        urlInput,
        titleInput,
        contentInput,
        authorInput,
        domain: domainInput,
        purpose,
        complexity,
        fileName: fileMeta?.name,
        fileSize: fileMeta?.size,
        updatedAt: new Date().toISOString(),
      });
    } else {
      // User manually cleared all content -> clear draft immediately so deleted draft cannot resurrect
      clearDraftFromSession();
      setIsDraftRestored(false);
    }
  }, [isOpen, sourceType, urlInput, titleInput, contentInput, authorInput, domainInput, purpose, complexity, fileMeta]);

  if (!isOpen) return null;

  const resetFormAndDraft = () => {
    clearDraftFromSession();
    setUrlInput('');
    setTitleInput('');
    setContentInput('');
    setAuthorInput('');
    setDomainInput('Tư duy hệ thống & Trí tuệ');
    setFileMeta(null);
    setAnalyzedItem(null);
    setProposedLinks([]);
    setErrorNotice(null);
    setSaveError(null);
    setIsRetryable(false);
    setHasAiError(false);
    setIsDraftRestored(false);
  };

  // Clear draft manually (blocked while request/save is in-flight)
  const handleClearDraft = () => {
    if (isAnalyzing || isFetchingUrl || isSaving) return;
    requestSessionRef.current += 1;
    resetFormAndDraft();
  };

  const handleRequestClose = () => {
    if (isSaving) return;
    abortActiveRequests();
    onClose();
  };

  // Check potential duplicates
  const detectDuplicates = () => {
    const textToCheck = (titleInput + ' ' + contentInput.slice(0, 300)).toLowerCase();
    return existingItems.filter((item) => {
      const itemTitle = item.title.toLowerCase();
      return (
        itemTitle.includes(titleInput.toLowerCase().slice(0, 20)) ||
        (titleInput.length > 5 && itemTitle.includes(titleInput.toLowerCase()))
      );
    });
  };

  const potentialDuplicates = titleInput.trim().length > 4 ? detectDuplicates() : [];

  // 1. Fetch URL Content
  const handleFetchUrl = async () => {
    if (isFetchingUrl || isAnalyzing || isSaving) return;
    if (!urlInput.trim()) {
      setErrorNotice('Vui lòng nhập đường dẫn URL');
      return;
    }

    if (fetchUrlAbortRef.current) {
      fetchUrlAbortRef.current.abort();
      fetchUrlAbortRef.current = null;
    }

    const mySessionId = ++requestSessionRef.current;
    const controller = new AbortController();
    fetchUrlAbortRef.current = controller;
    let isTimedOut = false;
    const timeoutId = window.setTimeout(() => {
      isTimedOut = true;
      controller.abort();
    }, 20000);

    setErrorNotice(null);
    setIsRetryable(false);
    setHasAiError(false);
    setIsFetchingUrl(true);
    setStatusMessage('Đang kết nối và trích xuất nội dung văn bản từ URL...');

    try {
      const res = await fetch('/api/fetch-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUrl: urlInput.trim() }),
        signal: controller.signal,
      });

      if (!isMountedRef.current || requestSessionRef.current !== mySessionId) {
        return;
      }

      const parsed = await safeParseApiResponse<{
        success: boolean;
        title?: string;
        content?: string;
        error?: string;
      }>(res, 'đường dẫn web');

      if (!isMountedRef.current || requestSessionRef.current !== mySessionId) {
        return;
      }

      if (!parsed.ok || !parsed.data?.success) {
        setErrorNotice(
          parsed.errorMessage || parsed.data?.error || 'Không thể trích xuất nội dung từ URL này.'
        );
      } else {
        setContentInput(parsed.data.content || '');
        if (parsed.data.title && !titleInput) {
          setTitleInput(parsed.data.title);
        }
      }
    } catch (err: any) {
      if (!isMountedRef.current || requestSessionRef.current !== mySessionId) {
        return;
      }
      if (err?.name === 'AbortError') {
        if (!isTimedOut) {
          return;
        }
        setErrorNotice(
          'Quá thời gian chờ phản hồi từ máy chủ khi tải URL. Đường dẫn của bạn vẫn được giữ lại; bạn có thể thử lại hoặc chuyển sang mục "Dán văn bản".'
        );
        return;
      }
      setErrorNotice(
        `Lỗi mạng: ${err.message || 'Không thể kết nối máy chủ'}. Bạn vui lòng sao chép nội dung bài viết và chuyển sang mục "Dán văn bản".`
      );
    } finally {
      window.clearTimeout(timeoutId);
      if (fetchUrlAbortRef.current === controller) {
        fetchUrlAbortRef.current = null;
      }
      if (isMountedRef.current && requestSessionRef.current === mySessionId) {
        setIsFetchingUrl(false);
        setStatusMessage('');
      }
    }
  };

  // 2. Handle File Upload
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileMeta({ name: file.name, size: file.size });
    if (!titleInput) {
      setTitleInput(file.name.replace(/\.[^/.]+$/, ''));
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      setContentInput(text || '');
    };
    reader.readAsText(file);
  };

  // 3. Run Multi-Level AI Analysis
  const handleAnalyze = async () => {
    if (isAnalyzing || isFetchingUrl || isSaving) return;

    if (!contentInput.trim() || contentInput.trim().length < 20) {
      setHasAiError(false);
      setIsRetryable(false);
      setErrorNotice('Nội dung quá ngắn để phân tích AI (cần tối thiểu 20 ký tự). Bạn có thể bổ sung văn bản hoặc chọn "Lưu thủ công, không cần AI".');
      return;
    }

    if (analyzeAbortRef.current) {
      analyzeAbortRef.current.abort();
      analyzeAbortRef.current = null;
    }

    const mySessionId = ++requestSessionRef.current;
    const controller = new AbortController();
    analyzeAbortRef.current = controller;
    let isTimedOut = false;
    const timeoutId = window.setTimeout(() => {
      isTimedOut = true;
      controller.abort();
    }, 55000);

    setErrorNotice(null);
    setIsRetryable(false);
    setHasAiError(false);
    setIsAnalyzing(true);
    setStatusMessage('Đang phân tích 3 cấp độ đọc, trích xuất hành động và tìm liên kết tri thức...');

    try {
      const trimmedContent = contentInput.trim();
      const contentForAi = trimmedContent.slice(0, AI_ANALYSIS_CHAR_LIMIT);
      // Strictly send minimal cross-link fields (id, title, domain; max 15) and omit personal takeaways/notes
      const existingSummary = buildMinimalExistingItemsContext(
        existingItems,
        domainInput,
        15
      );
      const safeUrlHint = sanitizeSourceUrlForAi(urlInput);

      const res = await fetch('/api/analyze-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: contentForAi,
          title: titleInput.trim() || undefined,
          url: safeUrlHint,
          domainHint: domainInput,
          purpose,
          complexityPreference: complexity,
          existingItemsSummary: existingSummary,
        }),
        signal: controller.signal,
      });

      if (!isMountedRef.current || requestSessionRef.current !== mySessionId) {
        return;
      }

      const parsed = await safeParseApiResponse<any>(res, 'tài liệu');

      if (!isMountedRef.current || requestSessionRef.current !== mySessionId) {
        return;
      }

      if (!parsed.ok || !parsed.data) {
        const nonRetryable = isNonRetryableHttpStatus(res.status);
        setHasAiError(true);
        setIsRetryable(
          !nonRetryable && (parsed.isTransient || isRetryableHttpStatus(res.status))
        );
        throw new Error(parsed.errorMessage || 'Phân tích tài liệu bằng AI thất bại.');
      }

      const assembled = normalizeAndValidateIngestedAiResponse(
        parsed.data,
        {
          titleInput,
          authorInput,
          urlInput,
          sourceType,
          contentInput,
          domainInput,
          purpose,
          complexity,
        },
        existingItems
      );

      if (!isMountedRef.current || requestSessionRef.current !== mySessionId) {
        return;
      }

      if (assembled.ok === false) {
        setHasAiError(true);
        setIsRetryable(true);
        throw new Error(assembled.error);
      }

      setAnalyzedItem(assembled.item);
      setProposedLinks(assembled.links);
    } catch (err: any) {
      if (!isMountedRef.current || requestSessionRef.current !== mySessionId) {
        return;
      }
      if (err?.name === 'AbortError') {
        if (!isTimedOut) {
          return;
        }
        setHasAiError(true);
        setIsRetryable(true);
        setErrorNotice(
          'Yêu cầu phân tích AI quá thời gian chờ. Nội dung của bạn vẫn được giữ nguyên; bạn có thể thử lại hoặc lưu thủ công.'
        );
      } else if (err instanceof TypeError || /network|failed to fetch/i.test(String(err?.message || ''))) {
        setHasAiError(true);
        setIsRetryable(true);
        setErrorNotice(
          'Không thể kết nối đến dịch vụ AI do lỗi mạng. Nội dung của bạn vẫn được giữ nguyên; bạn có thể thử lại hoặc lưu thủ công.'
        );
      } else {
        setHasAiError(true);
        setErrorNotice(err?.message || 'Lỗi khi xử lý tài liệu bằng AI.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (analyzeAbortRef.current === controller) {
        analyzeAbortRef.current = null;
      }
      if (isMountedRef.current && requestSessionRef.current === mySessionId) {
        setIsAnalyzing(false);
        setStatusMessage('');
      }
    }
  };

  // 3b. Manual Save directly into IndexedDB without AI
  const handleManualSave = async () => {
    if (isSaving || isAnalyzing || isFetchingUrl) return;

    const trimmedTitle = titleInput.trim();
    const trimmedContent = contentInput.trim();

    if (!trimmedTitle) {
      setErrorNotice('Vui lòng nhập tiêu đề tài liệu trước khi lưu thủ công.');
      return;
    }

    if (!trimmedContent) {
      setErrorNotice('Vui lòng nhập nội dung tài liệu hoặc ghi chú trước khi lưu thủ công.');
      return;
    }

    setErrorNotice(null);
    setSaveError(null);
    setIsSaving(true);

    try {
      const today = new Date().toISOString().split('T')[0];
      const newItemId = `k-${Date.now()}`;
      const wordCount = trimmedContent.split(/\s+/).filter(Boolean).length;
      const estimatedReadingTimeMinutes = Math.max(1, Math.ceil(wordCount / 200));

      const manualItem: KnowledgeItem = {
        id: newItemId,
        title: trimmedTitle,
        author: authorInput.trim() || 'Chưa xác định',
        sourceUrl: urlInput.trim() || undefined,
        sourceType,
        dateAdded: today,
        domain: domainInput,
        purpose,
        complexity,
        estimatedReadingTimeMinutes,
        rawContent: contentInput,
        provenanceQuotes: [],
        level1: {
          mainThesis: '',
          whyItMatters: '',
          shouldReadDeepOrSkip: 'Chỉ đọc khi cần áp dụng',
          recommendationReason: '',
          singleTakeaway: '',
        },
        level2: {
          coreSummary: '',
          keyPoints: [],
          conceptsAndPrinciples: [],
          boundaryConditions: [],
          commonMisconceptions: [],
          whatCanBeSkipped: [],
        },
        level3: {
          argumentAnalysis: '',
          simpleExplanations: [],
          epistemicDistinctions: {
            facts: [],
            opinions: [],
            hypotheses: [],
            inferences: [],
          },
          noveltyVsPriorKnowledge: '',
          verificationQuestions: [],
        },
        actionPlan: {
          corePerspective: '',
          practicalSignificance: '',
          triggerSituation: '',
          concreteAction: '',
          microVersion: '',
          verificationSign: '',
          practiceStatus: 'Chưa thử',
          practiceLogs: [],
          reflectionPrompt: '',
        },
        recallCards: [],
        understandingStatus: 'Chưa xem',
        tags: [],
      };

      const result = await onSaveNewItem(manualItem, []);
      if (!result || !result.success) {
        setErrorNotice(
          result?.error ||
            'Không thể lưu tài liệu vào IndexedDB. Tiêu đề, nội dung và bản nháp của bạn vẫn được giữ nguyên.'
        );
        return;
      }

      resetFormAndDraft();
      onClose();
    } catch (err: any) {
      setErrorNotice(
        err?.message ||
          'Lỗi không xác định khi lưu tài liệu vào IndexedDB. Tiêu đề, nội dung và bản nháp của bạn vẫn được giữ nguyên.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  // 4. Save and close only when persistence succeeds
  const handleConfirmSave = async () => {
    if (!analyzedItem || isSaving) return;
    setIsSaving(true);
    setSaveError(null);

    try {
      const result = await onSaveNewItem(analyzedItem, proposedLinks);
      if (!result || !result.success) {
        setSaveError(
          result?.error ||
            'Không thể lưu tài liệu vào IndexedDB. Bản nháp và kết quả phân tích của bạn vẫn được giữ nguyên.'
        );
        return;
      }

      resetFormAndDraft();
      onClose();
    } catch (err: any) {
      setSaveError(
        err?.message ||
          'Lỗi không xác định khi lưu tài liệu vào IndexedDB. Bản nháp và kết quả phân tích của bạn vẫn được giữ nguyên.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
      <div className="relative w-full max-w-3xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl p-5 sm:p-7 space-y-6 my-8 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center space-x-2">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Tiếp Nhận & Sàng Lọc Tri Thức Mới
              </h2>
              <p className="text-xs text-slate-400">
                Chuyển hóa văn bản thô thành 3 cấp độ đọc, thẻ nhớ lại và 1 hành vi thực tế
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            {(contentInput || urlInput || titleInput || authorInput) && (
              <button
                type="button"
                onClick={handleClearDraft}
                disabled={isAnalyzing || isFetchingUrl || isSaving}
                className="flex items-center space-x-1 px-2.5 py-1.5 rounded-lg text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-950/40 border border-rose-900/40 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                title="Xóa toàn bộ bản nháp đang nhập"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Xóa bản nháp</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleRequestClose}
              disabled={isSaving}
              aria-label="Đóng cửa sổ tiếp nhận"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* If already analyzed, show confirmation preview */}
        {analyzedItem ? (
          <div className="space-y-5 animate-fadeIn">
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center space-x-3 text-emerald-300">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <div className="text-xs">
                <span className="font-bold">Đã phân tích xong thành công!</span> Hệ thống đã trích xuất
                xong 3 cấp độ đọc, 1 hành động vi mô, {analyzedItem.recallCards.length} thẻ ôn tập và{' '}
                {proposedLinks.length} đề xuất liên kết tri thức.
              </div>
            </div>

            {/* Quick Preview Card */}
            <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/20 font-semibold">
                  {analyzedItem.domain}
                </span>
                <span className="text-xs text-slate-400">
                  {analyzedItem.level1?.shouldReadDeepOrSkip || 'Chỉ đọc khi cần áp dụng'}
                </span>
              </div>

              <h3 className="text-lg font-bold text-white">{analyzedItem.title}</h3>

              {analyzedItem.level1?.singleTakeaway?.trim() && (
                <div className="p-3 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200">
                  <span className="font-bold text-amber-400 block mb-1">Ý cốt lõi duy nhất:</span>
                  "{analyzedItem.level1.singleTakeaway}"
                </div>
              )}

              {analyzedItem.actionPlan?.microVersion?.trim() && (
                <div className="p-3 rounded-xl bg-slate-900 border border-emerald-500/20 text-xs text-slate-200">
                  <span className="font-bold text-emerald-400 block mb-1">
                    Hành vi vi mô (Từ điều đọc đến điều làm):
                  </span>
                  {analyzedItem.actionPlan.microVersion}
                </div>
              )}

              {(analyzedItem.rawContent || '').trim().length > AI_ANALYSIS_CHAR_LIMIT && (
                <div
                  data-testid="preview-truncation-notice"
                  className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 leading-relaxed"
                >
                  <span className="font-bold text-amber-300">Lưu ý giới hạn phân tích AI: </span>
                  AI đã phân tích {AI_ANALYSIS_CHAR_LIMIT.toLocaleString('vi-VN')} ký tự đầu tiên. Toàn bộ{' '}
                  {(analyzedItem.rawContent || '').length.toLocaleString('vi-VN')} ký tự gốc của bạn vẫn được lưu nguyên vẹn trong{' '}
                  <code className="font-mono text-amber-300">rawContent</code>.
                </div>
              )}

              {proposedLinks.length > 0 && (
                <div className="text-xs text-purple-300 bg-purple-500/10 p-3 rounded-xl border border-purple-500/20">
                  <span className="font-bold block mb-1">🔗 Đề xuất liên kết tri thức:</span>
                  {proposedLinks.map((pl, idx) => (
                    <div key={idx} className="mt-1">
                      • {pl.relationshipType}: {pl.conceptA} ↔ {pl.conceptB}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {saveError && (
              <div className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-xs space-y-1.5 animate-fadeIn">
                <div className="flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <span className="font-bold block text-rose-300">Lưu tài liệu chưa thành công</span>
                    <span className="leading-relaxed block">{saveError}</span>
                    <span className="text-[11px] text-amber-300/90 block">
                      Bản nháp và kết quả phân tích của bạn vẫn được giữ nguyên 100%. Sau khi dọn bộ nhớ hoặc sao lưu, hãy bấm nút lưu để thử lại.
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setAnalyzedItem(null);
                  setSaveError(null);
                }}
                disabled={isSaving}
                className="px-4 py-2 rounded-xl text-xs text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-50"
              >
                Chỉnh sửa lại đầu vào
              </button>
              <button
                type="button"
                onClick={handleConfirmSave}
                disabled={isSaving}
                className="flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-xs transition-all shadow-lg shadow-amber-500/20 disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang lưu...</span>
                  </>
                ) : (
                  <>
                    <span>{saveError ? 'Thử lưu lại vào Personal Knowledge OS' : 'Lưu vào Personal Knowledge OS'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          /* Form Input Section */
          <div className="space-y-5">
            {/* Draft restoration notification */}
            {isDraftRestored && (contentInput || urlInput || titleInput) && (
              <div className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-xs flex items-center justify-between animate-fadeIn">
                <div className="flex items-center space-x-2">
                  <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Đã tự động khôi phục nội dung từ bản nháp phiên làm việc trước.</span>
                </div>
                <button
                  type="button"
                  onClick={handleClearDraft}
                  disabled={isAnalyzing || isFetchingUrl || isSaving}
                  className="text-amber-400 underline hover:text-amber-200 text-xs ml-3 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Xóa làm mới
                </button>
              </div>
            )}

            {/* Source Type Selector */}
            <div className="grid grid-cols-4 gap-2 p-1 bg-slate-950 rounded-xl border border-slate-800 text-xs font-medium">
              <button
                type="button"
                onClick={() => setSourceType('url')}
                className={`flex items-center justify-center space-x-1.5 py-2 rounded-lg transition-all ${
                  sourceType === 'url' ? 'bg-amber-500 text-slate-950 font-bold shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Globe className="w-4 h-4" />
                <span>URL Web</span>
              </button>
              <button
                type="button"
                onClick={() => setSourceType('text')}
                className={`flex items-center justify-center space-x-1.5 py-2 rounded-lg transition-all ${
                  sourceType === 'text' ? 'bg-amber-500 text-slate-950 font-bold shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>Dán văn bản</span>
              </button>
              <button
                type="button"
                onClick={() => setSourceType('file')}
                className={`flex items-center justify-center space-x-1.5 py-2 rounded-lg transition-all ${
                  sourceType === 'file' ? 'bg-amber-500 text-slate-950 font-bold shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Upload className="w-4 h-4" />
                <span>Tải tệp</span>
              </button>
              <button
                type="button"
                onClick={() => setSourceType('note')}
                className={`flex items-center justify-center space-x-1.5 py-2 rounded-lg transition-all ${
                  sourceType === 'note' ? 'bg-amber-500 text-slate-950 font-bold shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <PenTool className="w-4 h-4" />
                <span>Ghi chú riêng</span>
              </button>
            </div>

            {/* URL Input Section */}
            {sourceType === 'url' && (
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-300">Đường dẫn bài viết / tài liệu:</label>
                <div className="flex space-x-2">
                  <input
                    type="url"
                    placeholder="https://example.com/bai-viet-hay..."
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    className="flex-1 text-xs px-3 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                  <button
                    type="button"
                    onClick={handleFetchUrl}
                    disabled={isFetchingUrl || isAnalyzing || isSaving}
                    className="flex items-center space-x-1.5 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-semibold rounded-xl border border-slate-700 transition-all disabled:opacity-50"
                  >
                    {isFetchingUrl ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Globe className="w-4 h-4" />
                    )}
                    <span>Trích xuất</span>
                  </button>
                </div>
              </div>
            )}

            {/* File Upload Section */}
            {sourceType === 'file' && (
              <div className="space-y-3">
                {fileMeta && (
                  <div className="p-3.5 rounded-xl bg-slate-950 border border-amber-500/30 flex items-center justify-between text-xs text-amber-200">
                    <div className="flex items-center space-x-2">
                      <FileCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                      <div>
                        <span className="font-semibold text-white">{fileMeta.name}</span>
                        {fileMeta.size > 0 && (
                          <span className="text-[11px] text-slate-400 ml-2 font-mono">
                            ({Math.round(fileMeta.size / 1024)} KB)
                          </span>
                        )}
                        <span className="block text-[11px] text-emerald-400/90 mt-0.5">
                          ✓ Đã nạp nội dung văn bản an toàn vào bộ nhớ
                        </span>
                      </div>
                    </div>
                  </div>
                )}
                <div className="p-5 border-2 border-dashed border-slate-700 hover:border-amber-500/50 rounded-2xl bg-slate-950/60 text-center space-y-2">
                  <Upload className="w-7 h-7 text-amber-400 mx-auto" />
                  <div className="text-xs text-slate-300">
                    {fileMeta
                      ? 'Chọn tệp khác nếu bạn muốn thay thế tài liệu hiện tại (.txt, .md, .markdown)'
                      : 'Kéo thả hoặc nhấp để chọn tệp (.txt, .md, .markdown)'}
                  </div>
                  <input
                    type="file"
                    accept=".txt,.md,.markdown,.json"
                    onChange={handleFileUpload}
                    className="text-xs text-slate-500 file:mr-4 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-800 file:text-slate-300 hover:file:bg-slate-700 cursor-pointer"
                  />
                </div>
              </div>
            )}

            {/* Title & Author */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">
                  Tiêu đề <span className="text-slate-500">(Bắt buộc khi lưu thủ công; AI tự đặt nếu để trống)</span>:
                </label>
                <input
                  type="text"
                  placeholder="Ví dụ: Tư duy phản biện trong thời đại AI"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  className="w-full text-xs px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">Tác giả / Nguồn:</label>
                <input
                  type="text"
                  placeholder="Ví dụ: James Clear, Harvard Business Review..."
                  value={authorInput}
                  onChange={(e) => setAuthorInput(e.target.value)}
                  className="w-full text-xs px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* Duplicate detection warning */}
            {potentialDuplicates.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-300 text-xs flex items-start space-x-2">
                <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Phát hiện tài liệu tương tự đã có trong kho:</span>
                  <div className="mt-1 space-y-0.5">
                    {potentialDuplicates.map((dup) => (
                      <div key={dup.id} className="text-amber-200 underline">
                        • {dup.title} ({dup.domain})
                      </div>
                    ))}
                  </div>
                  <span className="text-[11px] text-amber-400/90 block mt-1">
                    Bạn vẫn có thể tiếp tục lưu hoặc phân tích nếu đây là bản cập nhật hoặc tài liệu bổ trợ.
                  </span>
                </div>
              </div>
            )}

            {/* Domain, Purpose & Complexity Preferences */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">Lĩnh vực tri thức:</label>
                <select
                  value={domainInput}
                  onChange={(e) => setDomainInput(e.target.value as DomainCategory)}
                  className="w-full text-xs px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-200 focus:outline-none focus:border-amber-500 font-medium"
                >
                  {DOMAIN_OPTIONS.map((dom) => (
                    <option key={dom} value={dom}>
                      {dom}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">Mục đích đọc của bạn:</label>
                <select
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value as ReadingPurpose)}
                  className="w-full text-xs px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-200 focus:outline-none focus:border-amber-500 font-medium"
                >
                  <option value="Ứng dụng thực tế">Ứng dụng thực tế (Chuyển thành hành động)</option>
                  <option value="Nghiên cứu sâu">Nghiên cứu sâu (Hiểu bản chất học thuật)</option>
                  <option value="Đổi mới tư duy">Đổi mới tư duy (Mô hình tư duy mới)</option>
                  <option value="Tham khảo nhanh">Tham khảo nhanh (Chỉ nắm luận điểm)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-300">Mức độ phức tạp:</label>
                <select
                  value={complexity}
                  onChange={(e) => setComplexity(e.target.value as ComplexityLevel)}
                  className="w-full text-xs px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-200 focus:outline-none focus:border-amber-500 font-medium"
                >
                  <option value="Cơ bản">Cơ bản (Dễ hiểu, trực quan, ít thuật ngữ)</option>
                  <option value="Trung bình">Trung bình (Giữ đủ logic và nguyên lý)</option>
                  <option value="Chuyên sâu">Chuyên sâu (Đầy đủ cấu trúc lập luận và phản biện)</option>
                </select>
              </div>
            </div>

            {/* Content Input Area */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">
                  {sourceType === 'note' ? 'Nội dung ghi chú / ý tưởng:' : 'Nội dung văn bản cần phân tích:'}
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    contentInput.trim().length > AI_ANALYSIS_CHAR_LIMIT
                      ? 'text-amber-400 font-bold'
                      : 'text-slate-500'
                  }`}
                >
                  {contentInput.length.toLocaleString('vi-VN')} ký tự
                  {contentInput.trim().length > AI_ANALYSIS_CHAR_LIMIT &&
                    ` (vượt ngưỡng AI ${AI_ANALYSIS_CHAR_LIMIT.toLocaleString('vi-VN')})`}
                </span>
              </div>
              <textarea
                rows={7}
                placeholder="Dán nội dung bài viết, chương sách, hoặc ghi chú suy nghĩ của bạn vào đây..."
                value={contentInput}
                onChange={(e) => setContentInput(e.target.value)}
                className="w-full text-xs p-3 bg-slate-950 border border-slate-700 rounded-xl text-slate-200 placeholder-slate-600 focus:outline-none focus:border-amber-500 leading-relaxed"
              />
              {contentInput.trim().length > AI_ANALYSIS_CHAR_LIMIT && (
                <div
                  data-testid="ai-length-warning"
                  role="note"
                  className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/40 text-amber-200 text-xs space-y-1.5 animate-fadeIn"
                >
                  <div className="flex items-start space-x-2">
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1 leading-relaxed">
                      <div className="font-bold text-amber-300">
                        Văn bản vượt giới hạn phân tích của AI ({AI_ANALYSIS_CHAR_LIMIT.toLocaleString('vi-VN')} ký tự)
                      </div>
                      <div>
                        • <strong>Nội dung gốc được lưu:</strong> Toàn bộ{' '}
                        <span className="font-mono text-white">
                          {contentInput.length.toLocaleString('vi-VN')}
                        </span>{' '}
                        ký tự vẫn được giữ nguyên 100% khi lưu (kể cả lưu thủ công hoặc lưu sau phân tích AI).
                      </div>
                      <div>
                        • <strong>Nội dung gửi cho AI:</strong> Chỉ{' '}
                        <span className="font-mono text-white">
                          {AI_ANALYSIS_CHAR_LIMIT.toLocaleString('vi-VN')}
                        </span>{' '}
                        ký tự đầu tiên được gửi để phân tích;{' '}
                        <span className="font-mono text-amber-300">
                          {(contentInput.trim().length - AI_ANALYSIS_CHAR_LIMIT).toLocaleString('vi-VN')}
                        </span>{' '}
                        ký tự cuối sẽ được rút gọn khỏi yêu cầu AI.
                      </div>
                      <div className="text-[11px] text-emerald-300">
                        Bạn có thể bấm <strong>"Lưu thủ công, không cần AI"</strong> để lưu trọn vẹn toàn bộ văn bản ngay lập tức.
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Status & Error notice */}
            {statusMessage && (
              <div className="flex items-center space-x-2 text-xs text-amber-400 bg-amber-500/10 p-3 rounded-xl border border-amber-500/20">
                <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                <span>{statusMessage}</span>
              </div>
            )}

            {errorNotice && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-200 text-xs flex flex-col gap-3 animate-fadeIn"
              >
                <div className="flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <span className="leading-relaxed block">{errorNotice}</span>
                    {hasAiError && (
                      <span className="text-[11px] text-amber-300/90 block">
                        Tiêu đề, nội dung và bản nháp của bạn vẫn được giữ nguyên.{' '}
                        {isRetryable
                          ? 'Bạn có thể thử lại AI hoặc lưu thủ công ngay vào Thư viện.'
                          : 'Bạn có thể kiểm tra lại nội dung hoặc lưu thủ công ngay vào Thư viện.'}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-rose-500/20">
                  {sourceType === 'url' && (
                    <button
                      type="button"
                      onClick={() => {
                        setSourceType('text');
                        setErrorNotice(null);
                      }}
                      className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-semibold text-xs cursor-pointer transition-all"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Chuyển sang "Dán văn bản"</span>
                    </button>
                  )}
                  {isRetryable && (
                    <button
                      type="button"
                      onClick={handleAnalyze}
                      disabled={isAnalyzing || isSaving}
                      className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 font-semibold text-xs cursor-pointer transition-all disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Thử lại</span>
                    </button>
                  )}
                  {hasAiError && (
                    <button
                      type="button"
                      onClick={handleManualSave}
                      disabled={isSaving || isAnalyzing || isFetchingUrl}
                      className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/40 font-semibold text-xs cursor-pointer transition-all disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Lưu thủ công, không cần AI</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Submit Actions: Manual Save vs AI Analysis */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
              <div className="flex items-center space-x-2">
                {(contentInput || urlInput || titleInput || authorInput) && (
                  <button
                    type="button"
                    onClick={handleClearDraft}
                    disabled={isAnalyzing || isFetchingUrl || isSaving}
                    className="flex items-center space-x-1 px-3 py-2 rounded-xl text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-950/40 border border-rose-900/40 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa bản nháp</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleRequestClose}
                  disabled={isSaving}
                  className="px-4 py-2 rounded-xl text-xs text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleManualSave}
                  disabled={isSaving || isAnalyzing || isFetchingUrl}
                  className="flex items-center space-x-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/30 font-semibold text-xs transition-all disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Đang lưu...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>Lưu thủ công, không cần AI</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleAnalyze}
                  disabled={isAnalyzing || isFetchingUrl || isSaving || !contentInput.trim()}
                  className="flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-xs transition-all shadow-lg shadow-amber-500/20 disabled:opacity-50 cursor-pointer"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Đang xử lý nhận thức...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Phân tích bằng AI</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

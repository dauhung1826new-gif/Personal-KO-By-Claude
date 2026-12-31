import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Clock,
  ExternalLink,
  Tag,
  CheckCircle2,
  Zap,
  HelpCircle,
  AlertTriangle,
  Lightbulb,
  Layers,
  Quote,
  Flame,
  BookmarkCheck,
  Plus,
  Compass,
  FileText,
  Edit3,
  Save,
  X,
  Trash2,
  Check,
  Sparkles,
  Loader2,
} from 'lucide-react';
import {
  KnowledgeItem,
  DomainCategory,
  UnderstandingStatus,
  PracticeStatus,
  KnowledgeLink,
  ReadingLevel1,
  ReadingLevel2,
  ActionPlan,
  KeyPoint,
} from '../types/index.ts';
import { StorageMutationResult } from '../storage/types.ts';
import { safeParseApiResponse, isNonRetryableHttpStatus, isRetryableHttpStatus } from '../utils/safeResponse.ts';
import {
  AI_ANALYSIS_CHAR_LIMIT,
  applyEnrichmentMerge,
  detectMissingAiSections,
  EnrichmentMergeChoices,
  EnrichmentUiStatus,
  NormalizedEnrichmentResult,
  normalizeAiEnrichmentPayload,
  sanitizeSourceUrlForAi,
} from '../utils/aiEnrichment.ts';
import { AiEnrichmentModal } from './AiEnrichmentModal.tsx';

const DOMAIN_OPTIONS: DomainCategory[] = [
  'Tâm lý & Hành vi',
  'Tư duy hệ thống & Trí tuệ',
  'Kinh tế & Ra quyết định',
  'Công nghệ & AI',
  'Sức khỏe & Khoa học',
  'Giao tiếp & Đạo đức',
  'Quản trị & Năng suất',
];

interface DocumentReaderProps {
  item: KnowledgeItem;
  allLinks: KnowledgeLink[];
  onBack: () => void;
  onUpdateItem: (
    updated: KnowledgeItem
  ) => Promise<StorageMutationResult<KnowledgeItem> | boolean | void>;
  onAtomicUpdateItem?: (
    id: string,
    updater: (current: KnowledgeItem) => KnowledgeItem
  ) => Promise<StorageMutationResult<KnowledgeItem>>;
  onOpenRelatedItemById: (id: string) => void;
}

export const DocumentReader: React.FC<DocumentReaderProps> = ({
  item,
  allLinks,
  onBack,
  onUpdateItem,
  onAtomicUpdateItem,
  onOpenRelatedItemById,
}) => {
  // Tabs: level1 | level2 | level3 | action | quotes | raw
  const [activeSubTab, setActiveSubTab] = useState<'level1' | 'level2' | 'level3' | 'action' | 'quotes' | 'raw'>('level1');
  const [newLogNote, setNewLogNote] = useState('');
  const [newLogSuccess, setNewLogSuccess] = useState<'Tốt' | 'Cần cải thiện' | 'Khó khăn'>('Tốt');
  const [showLogForm, setShowLogForm] = useState(false);

  // Inline edit state
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingLog, setIsSavingLog] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // AI Enrichment state
  const [enrichmentStatus, setEnrichmentStatus] = useState<EnrichmentUiStatus>('idle');
  const [isEnrichModalOpen, setIsEnrichModalOpen] = useState(false);
  const [enrichmentError, setEnrichmentError] = useState<string | null>(null);
  const [isEnrichmentRetryable, setIsEnrichmentRetryable] = useState(true);
  const [enrichmentProposal, setEnrichmentProposal] = useState<NormalizedEnrichmentResult | null>(null);
  const [isApplyingEnrichment, setIsApplyingEnrichment] = useState(false);
  const [enrichmentSaveError, setEnrichmentSaveError] = useState<string | null>(null);
  const enrichAbortRef = React.useRef<AbortController | null>(null);
  const enrichRequestIdRef = React.useRef(0);

  // Form states initialized with item values
  const [editTitle, setEditTitle] = useState(item.title);
  const [editAuthor, setEditAuthor] = useState(item.author || '');
  const [editDomain, setEditDomain] = useState<DomainCategory>(item.domain);
  const [editRawContent, setEditRawContent] = useState(item.rawContent ?? '');
  const [editLevel1, setEditLevel1] = useState<ReadingLevel1>({ ...item.level1 });
  const [editLevel2, setEditLevel2] = useState<ReadingLevel2>({
    ...item.level2,
    keyPoints: item.level2.keyPoints.map((kp) => ({ ...kp })),
    conceptsAndPrinciples: item.level2.conceptsAndPrinciples ? item.level2.conceptsAndPrinciples.map((cp) => ({ ...cp })) : [],
    boundaryConditions: [...(item.level2.boundaryConditions || [])],
    commonMisconceptions: [...(item.level2.commonMisconceptions || [])],
    whatCanBeSkipped: [...(item.level2.whatCanBeSkipped || [])],
  });
  const [editActionPlan, setEditActionPlan] = useState<ActionPlan>({
    ...item.actionPlan,
    practiceLogs: item.actionPlan.practiceLogs || [],
  });

  const resetEditForm = () => {
    setEditTitle(item.title);
    setEditAuthor(item.author || '');
    setEditDomain(item.domain);
    setEditRawContent(item.rawContent ?? '');
    setEditLevel1({ ...item.level1 });
    setEditLevel2({
      ...item.level2,
      keyPoints: item.level2.keyPoints.map((kp) => ({ ...kp })),
      conceptsAndPrinciples: item.level2.conceptsAndPrinciples ? item.level2.conceptsAndPrinciples.map((cp) => ({ ...cp })) : [],
      boundaryConditions: [...(item.level2.boundaryConditions || [])],
      commonMisconceptions: [...(item.level2.commonMisconceptions || [])],
      whatCanBeSkipped: [...(item.level2.whatCanBeSkipped || [])],
    });
    setEditActionPlan({
      ...item.actionPlan,
      practiceLogs: item.actionPlan.practiceLogs || [],
    });
    setSaveFeedback(null);
  };

  // Sync form and abort any in-flight AI request when item identity changes or reader unmounts
  useEffect(() => {
    resetEditForm();
    setIsEditing(false);
    enrichRequestIdRef.current += 1;
    if (enrichAbortRef.current) {
      enrichAbortRef.current.abort();
      enrichAbortRef.current = null;
    }
    setEnrichmentStatus('idle');
    setIsEnrichModalOpen(false);
    setEnrichmentError(null);
    setIsEnrichmentRetryable(true);
    setEnrichmentProposal(null);
    setEnrichmentSaveError(null);

    return () => {
      enrichRequestIdRef.current += 1;
      if (enrichAbortRef.current) {
        enrichAbortRef.current.abort();
        enrichAbortRef.current = null;
      }
    };
  }, [item.id]);

  const handleStartEdit = () => {
    resetEditForm();
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    resetEditForm();
    setIsEditing(false);
    if (activeSubTab === 'raw' && !item.rawContent) {
      setActiveSubTab('level1');
    }
  };

  const isUpdateFailed = (
    res: StorageMutationResult<KnowledgeItem> | boolean | void
  ): { failed: boolean; error?: string } => {
    if (res === false) {
      return { failed: true };
    }
    if (typeof res === 'object' && res !== null && !res.success) {
      return { failed: true, error: res.error };
    }
    return { failed: false };
  };

  const commitAtomicUpdate = async (
    updater: (current: KnowledgeItem) => KnowledgeItem,
    fallbackItem: KnowledgeItem
  ): Promise<StorageMutationResult<KnowledgeItem> | boolean | void> => {
    if (onAtomicUpdateItem) {
      return onAtomicUpdateItem(item.id, updater);
    }
    return onUpdateItem(fallbackItem);
  };

  const handleSaveEdit = async () => {
    if (isSaving) return; // Prevent double-clicks

    if (!editTitle.trim()) {
      setSaveFeedback({ type: 'error', message: 'Tiêu đề tài liệu không được để trống.' });
      return;
    }

    const hadInitialLevel1 = Boolean(
      item.level1.singleTakeaway.trim() && item.level1.mainThesis.trim()
    );
    if (
      hadInitialLevel1 &&
      (!editLevel1.singleTakeaway.trim() || !editLevel1.mainThesis.trim())
    ) {
      setSaveFeedback({ type: 'error', message: 'Vui lòng nhập đầy đủ điểm cốt lõi và luận điểm chính ở Cấp 1.' });
      return;
    }

    setIsSaving(true);
    setSaveFeedback(null);

    const initialAuthor = item.author ?? '';
    const initialRawContent = item.rawContent ?? '';
    const trimmedTitle = editTitle.trim();
    const rawChanged = editRawContent !== initialRawContent;

    const buildEditedItem = (curr: KnowledgeItem): KnowledgeItem => ({
      ...curr,
      title: trimmedTitle,
      author:
        editAuthor === initialAuthor
          ? curr.author
          : editAuthor.trim() || 'Chưa xác định',
      domain: editDomain,
      rawContent: rawChanged ? editRawContent : curr.rawContent,
      level1: {
        ...curr.level1,
        ...editLevel1,
      },
      level2: {
        ...curr.level2,
        ...editLevel2,
      },
      actionPlan: {
        ...curr.actionPlan,
        ...editActionPlan,
        // STRICT PRESERVATION of latest logs & status from IndexedDB
        practiceLogs: curr.actionPlan.practiceLogs,
        practiceStatus: curr.actionPlan.practiceStatus,
      },
      // STRICT PRESERVATION of unedited knowledge structures from latest IndexedDB record
      recallCards: curr.recallCards,
      provenanceQuotes: curr.provenanceQuotes,
      level3: curr.level3,
      tags: curr.tags,
      understandingStatus: curr.understandingStatus,
    });

    const fallbackEditedItem = buildEditedItem(item);

    try {
      const result = await commitAtomicUpdate(buildEditedItem, fallbackEditedItem);
      const failure = isUpdateFailed(result);
      if (failure.failed) {
        setSaveFeedback({
          type: 'error',
          message:
            failure.error ||
            'Lưu thất bại: Không thể ghi vào bộ nhớ dữ liệu.',
        });
        return;
      }

      setSaveFeedback({ type: 'success', message: 'Đã lưu thay đổi vào kho tri thức thành công!' });
      setIsEditing(false);
      if (activeSubTab === 'raw' && !fallbackEditedItem.rawContent) {
        setActiveSubTab('level1');
      }
      setTimeout(() => {
        setSaveFeedback(null);
      }, 4000);
    } catch (err: any) {
      setSaveFeedback({ type: 'error', message: `Lỗi khi lưu: ${err?.message || 'Không xác định'}` });
    } finally {
      setIsSaving(false);
    }
  };

  // Level 2 key points handlers
  const handleUpdateKeyPoint = (index: number, field: keyof KeyPoint, val: string) => {
    const updated = [...editLevel2.keyPoints];
    updated[index] = { ...updated[index], [field]: val };
    setEditLevel2({ ...editLevel2, keyPoints: updated });
  };

  const handleAddKeyPoint = () => {
    setEditLevel2({
      ...editLevel2,
      keyPoints: [
        ...editLevel2.keyPoints,
        { title: 'Luận điểm mới', explanation: '', reasoning: '' },
      ],
    });
  };

  const handleRemoveKeyPoint = (index: number) => {
    const updated = editLevel2.keyPoints.filter((_, i) => i !== index);
    setEditLevel2({ ...editLevel2, keyPoints: updated });
  };

  // Level 2 boundary conditions handlers
  const handleUpdateBoundary = (index: number, val: string) => {
    const updated = [...editLevel2.boundaryConditions];
    updated[index] = val;
    setEditLevel2({ ...editLevel2, boundaryConditions: updated });
  };

  const handleAddBoundary = () => {
    setEditLevel2({
      ...editLevel2,
      boundaryConditions: [...editLevel2.boundaryConditions, ''],
    });
  };

  const handleRemoveBoundary = (index: number) => {
    setEditLevel2({
      ...editLevel2,
      boundaryConditions: editLevel2.boundaryConditions.filter((_, i) => i !== index),
    });
  };

  // Level 2 misconceptions handlers
  const handleUpdateMisconception = (index: number, val: string) => {
    const updated = [...editLevel2.commonMisconceptions];
    updated[index] = val;
    setEditLevel2({ ...editLevel2, commonMisconceptions: updated });
  };

  const handleAddMisconception = () => {
    setEditLevel2({
      ...editLevel2,
      commonMisconceptions: [...editLevel2.commonMisconceptions, ''],
    });
  };

  const handleRemoveMisconception = (index: number) => {
    setEditLevel2({
      ...editLevel2,
      commonMisconceptions: editLevel2.commonMisconceptions.filter((_, i) => i !== index),
    });
  };

  // Filter links related to this item
  const relatedLinks = allLinks.filter(
    (l) => l.sourceId === item.id || l.targetId === item.id
  );

  const handleStatusChange = async (status: UnderstandingStatus) => {
    try {
      const result = await commitAtomicUpdate(
        (curr) => ({
          ...curr,
          understandingStatus: status,
        }),
        {
          ...item,
          understandingStatus: status,
        }
      );
      const failure = isUpdateFailed(result);
      if (failure.failed) {
        setSaveFeedback({
          type: 'error',
          message:
            failure.error || 'Không thể cập nhật trạng thái hiểu biết vào IndexedDB.',
        });
      }
    } catch (err: any) {
      setSaveFeedback({
        type: 'error',
        message: err?.message || 'Lỗi khi cập nhật trạng thái hiểu biết.',
      });
    }
  };

  const handlePracticeStatusChange = async (status: PracticeStatus) => {
    try {
      const result = await commitAtomicUpdate(
        (curr) => ({
          ...curr,
          actionPlan: {
            ...curr.actionPlan,
            practiceStatus: status,
          },
        }),
        {
          ...item,
          actionPlan: {
            ...item.actionPlan,
            practiceStatus: status,
          },
        }
      );
      const failure = isUpdateFailed(result);
      if (failure.failed) {
        setSaveFeedback({
          type: 'error',
          message:
            failure.error || 'Không thể cập nhật trạng thái thực hành vào IndexedDB.',
        });
      }
    } catch (err: any) {
      setSaveFeedback({
        type: 'error',
        message: err?.message || 'Lỗi khi cập nhật trạng thái thực hành.',
      });
    }
  };

  const handleAddPracticeLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLogNote.trim() || isSavingLog) return;

    setIsSavingLog(true);
    setLogError(null);

    const newLog = {
      id: `log-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      note: newLogNote.trim(),
      successLevel: newLogSuccess,
    };

    const buildWithNewLog = (curr: KnowledgeItem): KnowledgeItem => {
      const nextPracticeStatus: PracticeStatus =
        curr.actionPlan.practiceStatus === 'Chưa thử'
          ? 'Đã thử một lần'
          : curr.actionPlan.practiceStatus === 'Đã thử một lần'
          ? 'Đang hình thành thói quen'
          : curr.actionPlan.practiceStatus;
      return {
        ...curr,
        actionPlan: {
          ...curr.actionPlan,
          practiceStatus: nextPracticeStatus,
          practiceLogs: [newLog, ...(curr.actionPlan.practiceLogs || [])],
        },
      };
    };

    try {
      const result = await commitAtomicUpdate(buildWithNewLog, buildWithNewLog(item));

      const failure = isUpdateFailed(result);
      if (failure.failed) {
        setLogError(
          failure.error ||
            'Không thể lưu nhật ký thực hành vào IndexedDB. Nội dung ghi chú của bạn vẫn được giữ nguyên.'
        );
        return;
      }

      setNewLogNote('');
      setLogError(null);
      setShowLogForm(false);
    } catch (err: any) {
      setLogError(err?.message || 'Lỗi khi lưu nhật ký thực hành.');
    } finally {
      setIsSavingLog(false);
    }
  };

  const missingReport = detectMissingAiSections(item);
  const canShowAiEnrichment =
    missingReport.hasRawContent && missingReport.hasMissingAnalysis;

  const handleStartEnrichment = async () => {
    if (enrichmentStatus === 'analyzing' || isApplyingEnrichment) return;

    if (enrichmentStatus === 'ready_for_confirmation' && enrichmentProposal) {
      setIsEnrichModalOpen(true);
      return;
    }

    const trimmedRaw = (item.rawContent || '').trim();
    if (trimmedRaw.length < 20) {
      setIsEnrichmentRetryable(false);
      setEnrichmentError(
        'Nội dung gốc hiện quá ngắn (cần tối thiểu 20 ký tự để AI phân tích chính xác). Vui lòng bổ sung thêm trong tab "Nội dung gốc" rồi thử lại.'
      );
      setEnrichmentStatus('error');
      setIsEnrichModalOpen(true);
      return;
    }

    setEnrichmentError(null);
    setIsEnrichmentRetryable(true);
    setEnrichmentSaveError(null);
    setEnrichmentProposal(null);
    setEnrichmentStatus('analyzing');
    setIsEnrichModalOpen(true);

    const requestId = ++enrichRequestIdRef.current;
    const controller = new AbortController();
    enrichAbortRef.current = controller;
    let didTimeout = false;
    const timeoutId = window.setTimeout(() => {
      didTimeout = true;
      controller.abort();
    }, 55000);

    try {
      // Strictly send ONLY the active document being enriched, stripped of author and URL query params
      const res = await fetch('/api/analyze-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: trimmedRaw.slice(0, AI_ANALYSIS_CHAR_LIMIT),
          title: item.title,
          url: sanitizeSourceUrlForAi(item.sourceUrl),
          domainHint: item.domain,
          purpose: item.purpose,
          complexityPreference: item.complexity,
        }),
        signal: controller.signal,
      });

      const parsed = await safeParseApiResponse<any>(res, 'tài liệu');
      if (requestId !== enrichRequestIdRef.current || controller.signal.aborted) {
        return;
      }

      if (!parsed.ok) {
        const canRetry =
          !isNonRetryableHttpStatus(parsed.status) &&
          (parsed.isTransient || isRetryableHttpStatus(parsed.status));
        setIsEnrichmentRetryable(canRetry);
        throw new Error(
          parsed.errorMessage || 'Không thể phân tích tài liệu bằng AI.'
        );
      }

      if (!parsed.data) {
        setIsEnrichmentRetryable(true);
        throw new Error(
          'Phản hồi AI không chứa dữ liệu phân tích hợp lệ. Bạn có thể bấm "Thử lại".'
        );
      }

      const normalized = normalizeAiEnrichmentPayload(parsed.data, item);
      setEnrichmentProposal(normalized);
      setEnrichmentStatus('ready_for_confirmation');
    } catch (err: any) {
      if (requestId !== enrichRequestIdRef.current) return;
      if (!didTimeout && controller.signal.aborted) return;

      setEnrichmentStatus('error');
      if (didTimeout || err?.name === 'AbortError') {
        setIsEnrichmentRetryable(true);
        setEnrichmentError(
          'Yêu cầu phân tích AI quá thời gian chờ (timeout). Nội dung gốc và dữ liệu hiện tại của bạn vẫn được giữ nguyên.'
        );
      } else if (
        err instanceof TypeError ||
        /network|failed to fetch/i.test(String(err?.message || ''))
      ) {
        setIsEnrichmentRetryable(true);
        setEnrichmentError(
          'Không thể kết nối tới dịch vụ AI (mất kết nối mạng). Nội dung gốc và dữ liệu hiện tại của bạn vẫn được giữ nguyên.'
        );
      } else {
        setEnrichmentError(err?.message || 'Phân tích AI thất bại.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (enrichAbortRef.current === controller) {
        enrichAbortRef.current = null;
      }
    }
  };

  const handleCancelEnrichment = () => {
    if (isApplyingEnrichment) return;
    enrichRequestIdRef.current += 1;
    if (enrichAbortRef.current) {
      enrichAbortRef.current.abort();
      enrichAbortRef.current = null;
    }
    setIsEnrichModalOpen(false);
    setEnrichmentProposal(null);
    setEnrichmentError(null);
    setIsEnrichmentRetryable(true);
    setEnrichmentSaveError(null);
    setEnrichmentStatus('idle');
  };

  const handleConfirmEnrichment = async (
    choices: EnrichmentMergeChoices,
    updateUnderstandingStatus: boolean
  ) => {
    if (!enrichmentProposal || isApplyingEnrichment) return;
    setIsApplyingEnrichment(true);
    setEnrichmentSaveError(null);

    try {
      const buildMergedItem = (curr: KnowledgeItem): KnowledgeItem =>
        applyEnrichmentMerge(curr, enrichmentProposal, choices, {
          updateUnderstandingStatus,
        });

      const result = await commitAtomicUpdate(buildMergedItem, buildMergedItem(item));
      const failure = isUpdateFailed(result);
      if (failure.failed) {
        setEnrichmentSaveError(
          failure.error ||
            'Không thể lưu kết quả bổ sung vào IndexedDB. Nội dung cũ và bản xem trước vẫn được giữ nguyên.'
        );
        return;
      }

      setIsEnrichModalOpen(false);
      setEnrichmentProposal(null);
      setEnrichmentError(null);
      setIsEnrichmentRetryable(true);
      setEnrichmentSaveError(null);
      setEnrichmentStatus('idle');
      setSaveFeedback({
        type: 'success',
        message:
          'Đã bổ sung tri thức AI vào tài liệu thành công! Dữ liệu gốc, nhật ký thực hành và liên kết được bảo toàn.',
      });
      setTimeout(() => {
        setSaveFeedback(null);
      }, 5000);
    } catch (err: any) {
      setEnrichmentSaveError(
        err?.message || 'Lỗi khi lưu kết quả bổ sung vào IndexedDB.'
      );
    } finally {
      setIsApplyingEnrichment(false);
    }
  };

  const enrichmentBadgeLabel =
    enrichmentStatus === 'analyzing'
      ? 'Đang phân tích'
      : enrichmentStatus === 'ready_for_confirmation'
      ? 'Đã có kết quả chờ xác nhận'
      : enrichmentStatus === 'error'
      ? 'Phân tích thất bại'
      : 'Chưa phân tích';

  const enrichmentBadgeClass =
    enrichmentStatus === 'analyzing'
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
      : enrichmentStatus === 'ready_for_confirmation'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : enrichmentStatus === 'error'
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
      : 'bg-slate-800 text-slate-300 border-slate-700';

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-20">
      {/* Top back bar and metadata breadcrumbs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          onClick={onBack}
          className="flex items-center space-x-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors py-1.5 px-3 rounded-lg hover:bg-slate-800"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Quay lại</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {item.sourceUrl && (
            <a
              href={item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center space-x-1 text-xs text-amber-400 hover:text-amber-300 py-1.5 px-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Nguồn gốc bài viết</span>
            </a>
          )}

          {!isEditing && canShowAiEnrichment && (
            <div className="flex items-center space-x-2">
              <span
                data-testid="ai-enrichment-status"
                className={`text-[11px] px-2.5 py-1 rounded-lg border font-semibold ${enrichmentBadgeClass}`}
              >
                {enrichmentBadgeLabel}
              </span>
              <button
                type="button"
                onClick={handleStartEnrichment}
                disabled={enrichmentStatus === 'analyzing' || isApplyingEnrichment}
                className="flex items-center space-x-1.5 text-xs font-bold text-slate-950 py-1.5 px-3 rounded-lg bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 transition-all shadow-md shadow-amber-500/20 disabled:opacity-50 cursor-pointer"
              >
                {enrichmentStatus === 'analyzing' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Phân tích và bổ sung bằng AI</span>
              </button>
            </div>
          )}

          {!isEditing ? (
            <button
              onClick={handleStartEdit}
              className="flex items-center space-x-1.5 text-xs font-semibold text-amber-300 hover:text-amber-200 py-1.5 px-3 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 transition-all cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Chỉnh sửa nội dung</span>
            </button>
          ) : (
            <div className="flex items-center space-x-2">
              <button
                onClick={handleCancelEdit}
                disabled={isSaving}
                className="flex items-center space-x-1 text-xs font-semibold text-slate-300 hover:text-white py-1.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-all disabled:opacity-50 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Hủy</span>
              </button>
              <button
                onClick={handleSaveEdit}
                disabled={isSaving}
                className="flex items-center space-x-1.5 text-xs font-bold text-slate-950 py-1.5 px-3.5 rounded-lg bg-amber-400 hover:bg-amber-300 transition-all shadow-md shadow-amber-500/20 disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-slate-900 border-t-transparent rounded-full animate-spin" />
                    <span>Đang lưu...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    <span>Lưu thay đổi</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Editing Notice Banner */}
      {isEditing && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-200 animate-fadeIn">
          <div className="flex items-center space-x-2.5">
            <Edit3 className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>Chế độ chỉnh sửa trực tiếp:</strong> Bạn có thể sửa trực tiếp <strong>Tiêu đề, Tác giả, Lĩnh vực</strong>, <strong>Nội dung gốc</strong>, cũng như các tab <strong>Cấp 1</strong>, <strong>Cấp 2</strong> và <strong>Từ Đọc Đến Làm</strong>. Thẻ ôn tập SRS, liên kết và nhật ký thực hành luôn được bảo toàn trọn vẹn.
            </span>
          </div>
          <div className="flex items-center space-x-2 shrink-0 self-end sm:self-auto">
            <button
              onClick={handleCancelEdit}
              disabled={isSaving}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium cursor-pointer"
            >
              Hủy
            </button>
            <button
              onClick={handleSaveEdit}
              disabled={isSaving}
              className="px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs cursor-pointer"
            >
              {isSaving ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </div>
        </div>
      )}

      {/* Save Feedback Toast / Banner */}
      {saveFeedback && (
        <div
          role={saveFeedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl p-3 flex items-center space-x-2.5 text-xs font-semibold animate-fadeIn ${
            saveFeedback.type === 'success'
              ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/15 border border-rose-500/40 text-rose-300'
          }`}
        >
          {saveFeedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{saveFeedback.message}</span>
        </div>
      )}

      {/* Header Info Card */}
      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {isEditing ? (
            <select
              aria-label="Lĩnh vực tri thức"
              value={editDomain}
              onChange={(e) => setEditDomain(e.target.value as DomainCategory)}
              className="text-xs px-2.5 py-1 rounded-full bg-slate-950 text-amber-300 border border-amber-500/40 font-semibold focus:outline-none focus:border-amber-400"
            >
              {DOMAIN_OPTIONS.map((dom) => (
                <option key={dom} value={dom}>
                  {dom}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30 font-semibold">
              {item.domain}
            </span>
          )}
          <span className="text-xs px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
            Mục đích: {item.purpose}
          </span>
          <span className="text-xs px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
            Độ phức tạp: {item.complexity}
          </span>
          <span className="flex items-center space-x-1 text-xs text-slate-400 font-mono ml-auto">
            <Clock className="w-3.5 h-3.5 text-slate-500" />
            <span>~{item.estimatedReadingTimeMinutes || 4} phút đọc</span>
          </span>
        </div>

        {isEditing ? (
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              Tiêu đề tài liệu:
            </label>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full text-xl sm:text-2xl font-extrabold bg-slate-950 border border-amber-500/40 rounded-xl px-4 py-2 text-white focus:outline-none focus:border-amber-400"
              placeholder="Nhập tiêu đề tài liệu..."
            />
          </div>
        ) : (
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-snug">
            {item.title}
          </h1>
        )}

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 pt-1 border-t border-slate-800/80">
          {isEditing ? (
            <div className="flex items-center space-x-2">
              <label htmlFor="doc-edit-author" className="text-slate-400 shrink-0">
                Tác giả / Nguồn:
              </label>
              <input
                id="doc-edit-author"
                type="text"
                value={editAuthor}
                onChange={(e) => setEditAuthor(e.target.value)}
                placeholder="Nhập tác giả hoặc nguồn..."
                className="text-xs px-2.5 py-1 bg-slate-950 border border-amber-500/40 rounded-lg text-slate-200 focus:outline-none focus:border-amber-400"
              />
            </div>
          ) : (
            <div>
              <span className="text-slate-500">Tác giả / Nguồn:</span>{' '}
              <span className="text-slate-200 font-medium">{item.author || 'Chưa xác định'}</span>
            </div>
          )}
          <div>
            <span className="text-slate-500">Ngày nạp:</span>{' '}
            <span className="text-slate-200 font-mono">{item.dateAdded}</span>
          </div>
          {item.tags && item.tags.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <Tag className="w-3 h-3 text-slate-500" />
              {item.tags.map((t, idx) => (
                <span key={idx} className="text-[11px] px-2 py-0.5 rounded bg-slate-800/80 text-slate-400">
                  #{t}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Dual Cognitive & Practice Status Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-slate-800">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center space-x-1.5">
              <Compass className="w-3.5 h-3.5 text-sky-400" />
              <span>Trạng thái hiểu biết (Cognitive State):</span>
            </label>
            <select
              value={item.understandingStatus}
              onChange={(e) => handleStatusChange(e.target.value as UnderstandingStatus)}
              className="w-full text-xs px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-200 focus:outline-none focus:border-amber-500 font-medium"
            >
              <option value="Chưa xem">Chưa xem</option>
              <option value="Đã đọc tóm tắt">Đã đọc tóm tắt</option>
              <option value="Đã hiểu sơ bộ">Đã hiểu sơ bộ</option>
              <option value="Đã tự giải thích được">Đã tự giải thích được (Feynman)</option>
              <option value="Đã ôn lại">Đã ôn lại qua Active Recall</option>
              <option value="Đã áp dụng thực tế">Đã áp dụng thực tế</option>
              <option value="Cần kiểm chứng thêm">Cần kiểm chứng thêm</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center space-x-1.5">
              <Zap className="w-3.5 h-3.5 text-amber-400" />
              <span>Trạng thái thực hành (Action State):</span>
            </label>
            <select
              value={item.actionPlan.practiceStatus}
              onChange={(e) => handlePracticeStatusChange(e.target.value as PracticeStatus)}
              className="w-full text-xs px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-200 focus:outline-none focus:border-amber-500 font-medium"
            >
              <option value="Chưa thử">Chưa thử</option>
              <option value="Đã lên kế hoạch">Đã lên kế hoạch</option>
              <option value="Đã thử một lần">Đã thử một lần</option>
              <option value="Đang hình thành thói quen">Đang hình thành thói quen</option>
              <option value="Đã duy trì tương đối ổn định">Đã duy trì tương đối ổn định</option>
              <option value="Cần điều chỉnh">Cần điều chỉnh hoặc đánh giá lại</option>
            </select>
          </div>
        </div>
      </div>

      {/* Reader Tabs Navigator */}
      <div className="flex border-b border-slate-800 space-x-2 overflow-x-auto no-scrollbar">
        <button
          onClick={() => setActiveSubTab('level1')}
          className={`px-4 py-2.5 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center space-x-2 whitespace-nowrap cursor-pointer ${
            activeSubTab === 'level1'
              ? 'border-amber-500 text-amber-400 bg-slate-900/80'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Cấp 1: Nắm bắt (30–60s)</span>
        </button>

        <button
          onClick={() => setActiveSubTab('level2')}
          className={`px-4 py-2.5 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center space-x-2 whitespace-nowrap cursor-pointer ${
            activeSubTab === 'level2'
              ? 'border-amber-500 text-amber-400 bg-slate-900/80'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Compass className="w-4 h-4" />
          <span>Cấp 2: Hiểu cốt lõi (3–5m)</span>
        </button>

        <button
          onClick={() => setActiveSubTab('level3')}
          className={`px-4 py-2.5 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center space-x-2 whitespace-nowrap cursor-pointer ${
            activeSubTab === 'level3'
              ? 'border-amber-500 text-amber-400 bg-slate-900/80'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Lightbulb className="w-4 h-4" />
          <span>Cấp 3: Đọc sâu & Tích hợp</span>
        </button>

        <button
          onClick={() => setActiveSubTab('action')}
          className={`px-4 py-2.5 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center space-x-2 whitespace-nowrap cursor-pointer ${
            activeSubTab === 'action'
              ? 'border-emerald-500 text-emerald-400 bg-slate-900/80'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Zap className="w-4 h-4" />
          <span>Từ Đọc Đến Làm</span>
        </button>

        <button
          onClick={() => setActiveSubTab('quotes')}
          className={`px-4 py-2.5 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center space-x-2 whitespace-nowrap cursor-pointer ${
            activeSubTab === 'quotes'
              ? 'border-sky-500 text-sky-400 bg-slate-900/80'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Quote className="w-4 h-4" />
          <span>Trích dẫn ({(item.provenanceQuotes || []).filter((q) => Boolean(q?.text?.trim())).length})</span>
        </button>

        {(item.rawContent || isEditing) && (
          <button
            onClick={() => setActiveSubTab('raw')}
            className={`px-4 py-2.5 text-xs font-bold rounded-t-xl transition-all border-b-2 flex items-center space-x-2 whitespace-nowrap cursor-pointer ${
              activeSubTab === 'raw'
                ? 'border-slate-400 text-slate-200 bg-slate-900/80'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Nội dung gốc</span>
          </button>
        )}
      </div>

      {/* Tab Contents */}
      <div className="space-y-6">
        {/* SUBTAB 1: CẤP 1 — NẮM BẮT TRONG 30–60 GIÂY */}
        {activeSubTab === 'level1' && (
          <div className="space-y-5 animate-fadeIn">
            {isEditing ? (
              <div className="space-y-4">
                {/* The single takeaway edit */}
                <div className="rounded-2xl bg-slate-900 border border-amber-500/50 p-5 space-y-2">
                  <div className="flex items-center space-x-2 text-xs font-bold text-amber-400 uppercase tracking-wider">
                    <Flame className="w-4 h-4 text-amber-400" />
                    <span>Nếu chỉ nhớ DUY NHẤT một điều (Điểm cốt lõi):</span>
                  </div>
                  <textarea
                    rows={2}
                    value={editLevel1.singleTakeaway}
                    onChange={(e) => setEditLevel1({ ...editLevel1, singleTakeaway: e.target.value })}
                    className="w-full text-base font-bold bg-slate-950 border border-amber-500/30 rounded-xl p-3 text-white focus:outline-none focus:border-amber-400"
                    placeholder="Nhập điểm cốt lõi duy nhất..."
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Main Thesis edit */}
                  <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                    <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                      Luận điểm cốt lõi nhất (Main Thesis):
                    </div>
                    <textarea
                      rows={3}
                      value={editLevel1.mainThesis}
                      onChange={(e) => setEditLevel1({ ...editLevel1, mainThesis: e.target.value })}
                      className="w-full text-sm bg-slate-950 border border-slate-700 rounded-xl p-3 text-slate-200 focus:outline-none focus:border-amber-500 font-medium"
                      placeholder="Nhập luận điểm chính của tác giả..."
                    />
                  </div>

                  {/* Why it matters edit */}
                  <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                    <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                      Vì sao điều này đáng quan tâm? (Why it matters):
                    </div>
                    <textarea
                      rows={3}
                      value={editLevel1.whyItMatters}
                      onChange={(e) => setEditLevel1({ ...editLevel1, whyItMatters: e.target.value })}
                      className="w-full text-sm bg-slate-950 border border-slate-700 rounded-xl p-3 text-slate-200 focus:outline-none focus:border-amber-500"
                      placeholder="Vì sao luận điểm này quan trọng với bạn..."
                    />
                  </div>
                </div>

                {/* Recommendation & Reason edit */}
                <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
                  <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                    Đánh giá giá trị & Khuyến nghị đọc:
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] text-slate-500 block mb-1">Mức độ nên đọc:</label>
                      <select
                        value={editLevel1.shouldReadDeepOrSkip}
                        onChange={(e) =>
                          setEditLevel1({
                            ...editLevel1,
                            shouldReadDeepOrSkip: e.target.value as ReadingLevel1['shouldReadDeepOrSkip'],
                          })
                        }
                        className="w-full text-xs px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-200 focus:outline-none focus:border-amber-500"
                      >
                        <option value="Đáng đọc sâu">Đáng đọc sâu</option>
                        <option value="Nên lướt qua">Nên lướt qua</option>
                        <option value="Chỉ đọc khi cần áp dụng">Chỉ đọc khi cần áp dụng</option>
                        <option value="Có thể bỏ qua">Có thể bỏ qua</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[11px] text-slate-500 block mb-1">Lý do khuyến nghị:</label>
                      <input
                        type="text"
                        value={editLevel1.recommendationReason}
                        onChange={(e) =>
                          setEditLevel1({ ...editLevel1, recommendationReason: e.target.value })
                        }
                        className="w-full text-xs px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-200 focus:outline-none focus:border-amber-500"
                        placeholder="Lý do vì sao nên/không nên đọc sâu..."
                      />
                    </div>
                  </div>
                </div>
              </div>
            ) : (() => {
              const l1Takeaway = item.level1.singleTakeaway?.trim() || '';
              const l1Thesis = item.level1.mainThesis?.trim() || '';
              const l1Why = item.level1.whyItMatters?.trim() || '';
              const l1Reason = item.level1.recommendationReason?.trim() || '';
              const hasAnyLevel1Content = Boolean(l1Takeaway || l1Thesis || l1Why || l1Reason);

              if (!hasAnyLevel1Content) {
                return (
                  <div className="space-y-4">
                    <div
                      data-testid="level1-empty-state"
                      className="rounded-2xl bg-slate-900/60 border border-dashed border-slate-700 p-6 text-center space-y-3"
                    >
                      <p className="text-sm font-semibold text-slate-200">
                        Tài liệu này chưa có phần tóm tắt Cấp 1.
                      </p>
                      <p className="text-xs text-slate-400 max-w-xl mx-auto leading-relaxed">
                        Nội dung gốc của bạn vẫn được lưu nguyên vẹn. Bạn có thể đọc trực tiếp văn bản gốc, tự chỉnh sửa ghi chú, hoặc dùng AI để bổ sung phân tích sau.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                        {Boolean(item.rawContent?.trim()) && (
                          <button
                            type="button"
                            onClick={() => setActiveSubTab('raw')}
                            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-700 cursor-pointer"
                          >
                            Xem Nội dung gốc →
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleStartEdit}
                          className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-xs font-bold text-amber-300 border border-amber-500/30 cursor-pointer"
                        >
                          Chỉnh sửa thủ công
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <>
                  {/* View mode: The single takeaway box (rendered only when non-empty) */}
                  {l1Takeaway && (
                    <div className="rounded-2xl bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-amber-500/10 border border-amber-500/40 p-5 shadow-lg">
                      <div className="flex items-center space-x-2 text-xs font-bold text-amber-400 uppercase tracking-wider mb-2">
                        <Flame className="w-4 h-4 text-amber-400" />
                        <span>Nếu chỉ nhớ DUY NHẤT một điều, hãy nhớ điều này:</span>
                      </div>
                      <p className="text-base sm:text-lg font-bold text-white leading-relaxed">
                        "{l1Takeaway}"
                      </p>
                    </div>
                  )}

                  {(l1Thesis || l1Why) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {l1Thesis && (
                        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                          <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                            Luận điểm cốt lõi nhất:
                          </div>
                          <p className="text-sm text-slate-200 leading-relaxed font-medium">
                            {l1Thesis}
                          </p>
                        </div>
                      )}

                      {l1Why && (
                        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                          <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                            Tại sao điều này đáng quan tâm?
                          </div>
                          <p className="text-sm text-slate-200 leading-relaxed">
                            {l1Why}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                        Đánh giá giá trị đọc:
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-xs px-3 py-1 rounded-full font-bold ${
                            item.level1.shouldReadDeepOrSkip === 'Đáng đọc sâu'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : item.level1.shouldReadDeepOrSkip === 'Nên lướt qua'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                              : 'bg-slate-800 text-slate-300 border border-slate-700'
                          }`}
                        >
                          {item.level1.shouldReadDeepOrSkip}
                        </span>
                        {l1Reason && (
                          <span className="text-xs text-slate-400">
                            — {l1Reason}
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      onClick={() => setActiveSubTab('level2')}
                      className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-amber-400 transition-colors border border-slate-700 self-start sm:self-auto cursor-pointer"
                    >
                      Chuyển sang Cấp 2 (3–5m) →
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        )}

        {/* SUBTAB 2: CẤP 2 — HIỂU TRONG 3–5 PHÚT */}
        {activeSubTab === 'level2' && (
          <div className="space-y-6 animate-fadeIn">
            {isEditing ? (
              <div className="space-y-6">
                {/* Edit Core Summary */}
                <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                  <h3 className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                    Tóm tắt cốt lõi (Core Summary):
                  </h3>
                  <textarea
                    rows={4}
                    value={editLevel2.coreSummary}
                    onChange={(e) => setEditLevel2({ ...editLevel2, coreSummary: e.target.value })}
                    className="w-full text-sm bg-slate-950 border border-slate-700 rounded-xl p-3 text-slate-200 focus:outline-none focus:border-amber-500 font-normal leading-relaxed"
                    placeholder="Tóm tắt nội dung cốt lõi của bài viết/sách..."
                  />
                </div>

                {/* Edit Key Points */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                      Các luận điểm then chốt & Logic dẫn xuất ({editLevel2.keyPoints.length} luận điểm):
                    </h3>
                    <button
                      type="button"
                      onClick={handleAddKeyPoint}
                      className="flex items-center space-x-1 px-3 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Thêm luận điểm</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    {editLevel2.keyPoints.map((kp, idx) => (
                      <div key={idx} className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center space-x-2 flex-1">
                            <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 text-xs font-mono font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <input
                              type="text"
                              value={kp.title}
                              onChange={(e) => handleUpdateKeyPoint(idx, 'title', e.target.value)}
                              placeholder="Tiêu đề luận điểm..."
                              className="w-full text-sm font-bold bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white focus:outline-none focus:border-amber-500"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveKeyPoint(idx)}
                            className="text-slate-500 hover:text-rose-400 p-1 rounded transition-colors cursor-pointer"
                            title="Xóa luận điểm này"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div>
                          <label className="text-[10px] text-slate-500 block mb-0.5">Giải thích nội dung:</label>
                          <textarea
                            rows={2}
                            value={kp.explanation}
                            onChange={(e) => handleUpdateKeyPoint(idx, 'explanation', e.target.value)}
                            placeholder="Giải thích chi tiết luận điểm..."
                            className="w-full text-xs bg-slate-950 border border-slate-700 rounded-lg p-2 text-slate-300 focus:outline-none focus:border-amber-500 leading-relaxed"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] text-amber-400/80 block mb-0.5">Logic / Bằng chứng dẫn xuất:</label>
                          <input
                            type="text"
                            value={kp.reasoning}
                            onChange={(e) => handleUpdateKeyPoint(idx, 'reasoning', e.target.value)}
                            placeholder="Cơ sở lý luận hoặc bằng chứng..."
                            className="w-full text-xs font-mono bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-amber-300 focus:outline-none focus:border-amber-500"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Edit Boundary conditions & Common misconceptions */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Boundary Conditions */}
                  <div className="p-4 rounded-xl bg-slate-900/80 border border-rose-500/20 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-rose-400 flex items-center space-x-1.5">
                        <AlertTriangle className="w-4 h-4" />
                        <span>Điều kiện đúng & khi nào KHÔNG ĐÚNG:</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddBoundary}
                        className="text-[11px] text-rose-300 hover:text-rose-200 px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/20 cursor-pointer"
                      >
                        + Thêm
                      </button>
                    </div>

                    <div className="space-y-2">
                      {editLevel2.boundaryConditions.map((bc, idx) => (
                        <div key={idx} className="flex items-center space-x-1.5">
                          <input
                            type="text"
                            value={bc}
                            onChange={(e) => handleUpdateBoundary(idx, e.target.value)}
                            placeholder="Mô tả điều kiện biên / ngoại lệ..."
                            className="flex-1 text-xs bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-200 focus:outline-none focus:border-rose-400"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveBoundary(idx)}
                            className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Common Misconceptions */}
                  <div className="p-4 rounded-xl bg-slate-900/80 border border-amber-500/20 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-amber-400 flex items-center space-x-1.5">
                        <HelpCircle className="w-4 h-4" />
                        <span>Những hiểu lầm dễ mắc:</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddMisconception}
                        className="text-[11px] text-amber-300 hover:text-amber-200 px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 cursor-pointer"
                      >
                        + Thêm
                      </button>
                    </div>

                    <div className="space-y-2">
                      {editLevel2.commonMisconceptions.map((cm, idx) => (
                        <div key={idx} className="flex items-center space-x-1.5">
                          <input
                            type="text"
                            value={cm}
                            onChange={(e) => handleUpdateMisconception(idx, e.target.value)}
                            placeholder="Mô tả hiểu lầm thường gặp..."
                            className="flex-1 text-xs bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-200 focus:outline-none focus:border-amber-400"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveMisconception(idx)}
                            className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : (() => {
              const l2CoreSummary = item.level2.coreSummary?.trim() || '';
              const l2KeyPoints = (item.level2.keyPoints || []).filter(
                (kp) => Boolean(kp?.title?.trim() || kp?.explanation?.trim() || kp?.reasoning?.trim())
              );
              const l2Concepts = (item.level2.conceptsAndPrinciples || []).filter(
                (cp) => Boolean(cp?.term?.trim() || cp?.definition?.trim())
              );
              const l2Boundaries = (item.level2.boundaryConditions || []).filter((x) => Boolean(x?.trim()));
              const l2Misconceptions = (item.level2.commonMisconceptions || []).filter((x) => Boolean(x?.trim()));
              const l2Skippable = (item.level2.whatCanBeSkipped || []).filter((x) => Boolean(x?.trim()));
              const hasAnyLevel2Content = Boolean(
                l2CoreSummary ||
                  l2KeyPoints.length > 0 ||
                  l2Concepts.length > 0 ||
                  l2Boundaries.length > 0 ||
                  l2Misconceptions.length > 0 ||
                  l2Skippable.length > 0
              );

              if (!hasAnyLevel2Content) {
                return (
                  <div
                    data-testid="level2-empty-state"
                    className="rounded-2xl bg-slate-900/60 border border-dashed border-slate-700 p-6 text-center space-y-3"
                  >
                    <p className="text-sm font-semibold text-slate-200">
                      Chưa có nội dung phân tích Cấp 2 cho tài liệu này.
                    </p>
                    <p className="text-xs text-slate-400 max-w-xl mx-auto leading-relaxed">
                      Bạn có thể chỉnh sửa để tự ghi tóm tắt cốt lõi hoặc chạy phân tích AI khi sẵn sàng.
                    </p>
                  </div>
                );
              }

              return (
                <>
                  {/* View mode Core Summary */}
                  {l2CoreSummary && (
                    <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                      <h3 className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                        Tóm tắt cốt lõi (Không máy móc từng đoạn):
                      </h3>
                      <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line font-normal">
                        {l2CoreSummary}
                      </p>
                    </div>
                  )}

                  {/* 3-7 Key points with logical reasoning */}
                  {l2KeyPoints.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                        Các luận điểm then chốt &amp; Logic dẫn xuất ({l2KeyPoints.length} luận điểm):
                      </h3>
                      <div className="grid grid-cols-1 gap-3">
                        {l2KeyPoints.map((kp, idx) => (
                          <div key={idx} className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1.5">
                            <div className="flex items-center space-x-2">
                              <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 text-xs font-mono font-bold flex items-center justify-center">
                                {idx + 1}
                              </span>
                              <h4 className="text-sm font-bold text-white">{kp.title}</h4>
                            </div>
                            {kp.explanation?.trim() && (
                              <p className="text-xs text-slate-300 leading-relaxed pl-7">{kp.explanation}</p>
                            )}
                            {kp.reasoning?.trim() && (
                              <div className="text-[11px] text-amber-400/90 pl-7 font-mono pt-1">
                                ↳ <span className="font-semibold">Logic / Bằng chứng:</span> {kp.reasoning}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Concepts and principles */}
                  {l2Concepts.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                        Khái niệm &amp; Nguyên lý cốt lõi:
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {l2Concepts.map((cp, idx) => (
                          <div key={idx} className="p-4 rounded-xl bg-slate-900/60 border border-slate-800/80 space-y-2">
                            <div className="font-bold text-xs text-sky-400">{cp.term}</div>
                            <div className="text-xs text-slate-300 leading-relaxed">{cp.definition}</div>
                            {cp.example?.trim() && (
                              <div className="text-[11px] text-slate-400 bg-slate-950 p-2 rounded-lg border border-slate-800/60 italic">
                                Ví dụ: {cp.example}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Boundary conditions & Common misconceptions */}
                  {(l2Boundaries.length > 0 || l2Misconceptions.length > 0) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {l2Boundaries.length > 0 && (
                        <div className="p-4 rounded-xl bg-slate-900/80 border border-rose-500/20 space-y-2">
                          <div className="text-xs font-bold text-rose-400 flex items-center space-x-1.5">
                            <AlertTriangle className="w-4 h-4" />
                            <span>Điều kiện đúng &amp; Khi nào KHÔNG CÒN ĐÚNG:</span>
                          </div>
                          <ul className="text-xs text-slate-300 space-y-1.5 list-disc pl-5">
                            {l2Boundaries.map((bc, idx) => (
                              <li key={idx} className="leading-relaxed">{bc}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {l2Misconceptions.length > 0 && (
                        <div className="p-4 rounded-xl bg-slate-900/80 border border-amber-500/20 space-y-2">
                          <div className="text-xs font-bold text-amber-400 flex items-center space-x-1.5">
                            <HelpCircle className="w-4 h-4" />
                            <span>Những hiểu lầm dễ mắc:</span>
                          </div>
                          <ul className="text-xs text-slate-300 space-y-1.5 list-disc pl-5">
                            {l2Misconceptions.map((cm, idx) => (
                              <li key={idx} className="leading-relaxed">{cm}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {/* What can be skipped */}
                  {l2Skippable.length > 0 && (
                    <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800/80 text-xs text-slate-400">
                      <span className="font-semibold text-slate-300">Có thể lướt qua ở lần đọc đầu: </span>
                      {l2Skippable.join(', ')}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {/* SUBTAB 3: CẤP 3 — ĐỌC SÂU & TÍCH HỢP HỆ THỐNG */}
        {activeSubTab === 'level3' && (() => {
          const l3Arg = item.level3.argumentAnalysis?.trim() || '';
          const l3Simple = (item.level3.simpleExplanations || []).filter(
            (fn) => Boolean(fn?.concept?.trim() || fn?.plainLanguage?.trim())
          );
          const l3Facts = (item.level3.epistemicDistinctions?.facts || []).filter((x) => Boolean(x?.trim()));
          const l3Opinions = (item.level3.epistemicDistinctions?.opinions || []).filter((x) => Boolean(x?.trim()));
          const l3Hypotheses = (item.level3.epistemicDistinctions?.hypotheses || []).filter((x) => Boolean(x?.trim()));
          const l3Inferences = (item.level3.epistemicDistinctions?.inferences || []).filter((x) => Boolean(x?.trim()));
          const hasAnyEpistemic = Boolean(
            l3Facts.length || l3Opinions.length || l3Hypotheses.length || l3Inferences.length
          );
          const l3Novelty = item.level3.noveltyVsPriorKnowledge?.trim() || '';
          const l3Verification = (item.level3.verificationQuestions || []).filter((x) => Boolean(x?.trim()));
          const hasAnyLevel3Content = Boolean(
            l3Arg ||
              l3Simple.length > 0 ||
              hasAnyEpistemic ||
              l3Novelty ||
              l3Verification.length > 0 ||
              relatedLinks.length > 0
          );

          if (!hasAnyLevel3Content) {
            return (
              <div
                data-testid="level3-empty-state"
                className="rounded-2xl bg-slate-900/60 border border-dashed border-slate-700 p-6 text-center space-y-3 animate-fadeIn"
              >
                <p className="text-sm font-semibold text-slate-200">
                  Chưa có nội dung phân tích sâu Cấp 3 cho tài liệu này.
                </p>
                <p className="text-xs text-slate-400 max-w-xl mx-auto leading-relaxed">
                  Bạn có thể bổ sung phân tích lập luận, giải thích Feynman và phân biệt nhận thức bằng AI khi cần đọc sâu.
                </p>
              </div>
            );
          }

          return (
            <div className="space-y-6 animate-fadeIn">
              {/* Logic & Argument structure */}
              {l3Arg && (
                <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                  <h3 className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                    Phân tích cấu trúc lập luận (Argument Analysis):
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed font-sans whitespace-pre-line">
                    {l3Arg}
                  </p>
                </div>
              )}

              {/* Feynman Plain Language Explanations */}
              {l3Simple.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center space-x-2 text-xs font-bold text-sky-400 uppercase tracking-wider">
                    <Lightbulb className="w-4 h-4 text-sky-400" />
                    <span>Giải thích Feynman cho người mới bắt đầu:</span>
                  </div>
                  <div className="grid grid-cols-1 gap-3">
                    {l3Simple.map((fn, idx) => (
                      <div key={idx} className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
                        <div className="text-xs font-bold text-white">{fn.concept}</div>
                        <p className="text-xs text-slate-300 leading-relaxed">{fn.plainLanguage}</p>
                        {fn.analogy?.trim() && (
                          <div className="p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/20 text-xs text-sky-200">
                            <span className="font-semibold text-sky-400">Ẩn dụ / Ví von: </span>
                            {fn.analogy}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Epistemic Distinctions (Facts, Opinions, Hypotheses, Inferences) */}
              {hasAnyEpistemic && (
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                    Phân biệt cấp độ nhận thức (Epistemic Distinctions):
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {l3Facts.length > 0 && (
                      <div className="p-4 rounded-xl bg-slate-900 border border-blue-500/20 space-y-1.5">
                        <div className="text-xs font-bold text-blue-400">1. Dữ kiện / Sự thật (Facts):</div>
                        <ul className="text-xs text-slate-300 space-y-1 list-disc pl-4">
                          {l3Facts.map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {l3Opinions.length > 0 && (
                      <div className="p-4 rounded-xl bg-slate-900 border border-purple-500/20 space-y-1.5">
                        <div className="text-xs font-bold text-purple-400">2. Quan điểm / Góc nhìn (Opinions):</div>
                        <ul className="text-xs text-slate-300 space-y-1 list-disc pl-4">
                          {l3Opinions.map((o, i) => (
                            <li key={i}>{o}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {l3Hypotheses.length > 0 && (
                      <div className="p-4 rounded-xl bg-slate-900 border border-amber-500/20 space-y-1.5">
                        <div className="text-xs font-bold text-amber-400">3. Giả thuyết (Hypotheses):</div>
                        <ul className="text-xs text-slate-300 space-y-1 list-disc pl-4">
                          {l3Hypotheses.map((h, i) => (
                            <li key={i}>{h}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {l3Inferences.length > 0 && (
                      <div className="p-4 rounded-xl bg-slate-900 border border-emerald-500/20 space-y-1.5">
                        <div className="text-xs font-bold text-emerald-400">4. Suy luận / Hệ quả (Inferences):</div>
                        <ul className="text-xs text-slate-300 space-y-1 list-disc pl-4">
                          {l3Inferences.map((inf, i) => (
                            <li key={i}>{inf}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Novelty vs Prior Knowledge */}
              {l3Novelty && (
                <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
                  <div className="text-xs font-bold text-amber-400 uppercase tracking-wider">
                    Điểm mới so với tri thức phổ thông:
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {l3Novelty}
                  </p>
                </div>
              )}

              {/* Verification questions */}
              {l3Verification.length > 0 && (
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="text-xs font-bold text-sky-400">Câu hỏi tự chất vấn mức độ hiểu:</div>
                  <ul className="text-xs text-slate-300 space-y-1.5 list-disc pl-5">
                    {l3Verification.map((vq, i) => (
                      <li key={i} className="leading-relaxed">{vq}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Related Knowledge Links in Graph */}
              {relatedLinks.length > 0 && (
                <div className="space-y-3 pt-2">
                  <h3 className="text-xs font-bold text-purple-400 uppercase tracking-wider">
                    Các liên kết tri thức đã kết nối ({relatedLinks.length}):
                  </h3>
                  <div className="grid grid-cols-1 gap-3">
                    {relatedLinks.map((lk) => {
                      const isSource = lk.sourceId === item.id;
                      const otherId = isSource ? lk.targetId : lk.sourceId;
                      const otherTitle = isSource ? lk.targetTitle : lk.sourceTitle;
                      return (
                        <div
                          key={lk.id}
                          className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-2 hover:border-purple-500/40 transition-all"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono text-purple-400 text-[11px] px-2 py-0.5 rounded bg-purple-500/10 border border-purple-500/20">
                              {lk.relationshipType}
                            </span>
                            <button
                              onClick={() => onOpenRelatedItemById(otherId)}
                              className="text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                            >
                              Xem "{otherTitle}" →
                            </button>
                          </div>
                          <p className="text-xs text-slate-200">{lk.commonality}</p>
                          <div className="text-[11px] text-slate-400 font-mono">
                            Khái niệm liên hệ: {lk.conceptA} ↔ {lk.conceptB}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* SUBTAB 4: TỪ ĐIỀU MÌNH ĐỌC ĐẾN ĐIỀU MÌNH LÀM (SECTION 7) */}
        {activeSubTab === 'action' && (
          <div className="space-y-6 animate-fadeIn">
            <div className="rounded-2xl bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-900 border border-emerald-500/30 p-6 space-y-5 shadow-xl">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-emerald-400 font-bold text-xs uppercase tracking-wider">
                  <Zap className="w-4 h-4 text-emerald-400" />
                  <span>Từ Điều Mình Đọc Đến Điều Mình Làm</span>
                </div>
                <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 font-semibold">
                  {item.actionPlan.practiceStatus}
                </span>
              </div>

              {/* 7 Core Elements */}
              {isEditing ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* 1. Core Perspective */}
                  <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-400 uppercase">
                      1. Quan điểm cốt lõi (Core Perspective):
                    </label>
                    <textarea
                      rows={2}
                      value={editActionPlan.corePerspective}
                      onChange={(e) =>
                        setEditActionPlan({ ...editActionPlan, corePerspective: e.target.value })
                      }
                      className="w-full text-xs bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-slate-200 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  {/* 2. Practical Significance */}
                  <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-400 uppercase">
                      2. Ý nghĩa thực tế (Practical Significance):
                    </label>
                    <textarea
                      rows={2}
                      value={editActionPlan.practicalSignificance}
                      onChange={(e) =>
                        setEditActionPlan({ ...editActionPlan, practicalSignificance: e.target.value })
                      }
                      className="w-full text-xs bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-slate-200 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  {/* 3. Trigger Situation */}
                  <div className="p-4 rounded-xl bg-slate-950/80 border border-amber-500/30 space-y-1.5">
                    <label className="text-[11px] font-semibold text-amber-400 uppercase">
                      3. Tình huống kích hoạt (Trigger Situation):
                    </label>
                    <textarea
                      rows={2}
                      value={editActionPlan.triggerSituation}
                      onChange={(e) =>
                        setEditActionPlan({ ...editActionPlan, triggerSituation: e.target.value })
                      }
                      placeholder="Khi gặp tình huống A, tôi sẽ..."
                      className="w-full text-xs bg-slate-900 border border-amber-500/40 rounded-lg p-2.5 text-amber-200 focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  {/* 4. Concrete Action */}
                  <div className="p-4 rounded-xl bg-slate-950/80 border border-emerald-500/30 space-y-1.5">
                    <label className="text-[11px] font-semibold text-emerald-400 uppercase">
                      4. Hành động cụ thể quan sát được (Concrete Action):
                    </label>
                    <textarea
                      rows={2}
                      value={editActionPlan.concreteAction}
                      onChange={(e) =>
                        setEditActionPlan({ ...editActionPlan, concreteAction: e.target.value })
                      }
                      placeholder="Hành động cụ thể có thể nhìn thấy được..."
                      className="w-full text-xs bg-slate-900 border border-emerald-500/40 rounded-lg p-2.5 text-emerald-200 focus:outline-none focus:border-emerald-400"
                    />
                  </div>

                  {/* 5. Micro Version */}
                  <div className="p-4 rounded-xl bg-slate-950/80 border border-sky-500/30 space-y-1.5">
                    <label className="text-[11px] font-semibold text-sky-400 uppercase">
                      5. Phiên bản tối thiểu 1–5 phút (Micro Version):
                    </label>
                    <input
                      type="text"
                      value={editActionPlan.microVersion}
                      onChange={(e) =>
                        setEditActionPlan({ ...editActionPlan, microVersion: e.target.value })
                      }
                      placeholder="Phiên bản 1 phút để bắt đầu ngay..."
                      className="w-full text-xs bg-slate-900 border border-sky-500/40 rounded-lg p-2 text-sky-200 font-mono focus:outline-none focus:border-sky-400"
                    />
                  </div>

                  {/* 6. Verification Sign */}
                  <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-400 uppercase">
                      6. Dấu hiệu thực hiện (Verification Sign):
                    </label>
                    <input
                      type="text"
                      value={editActionPlan.verificationSign}
                      onChange={(e) =>
                        setEditActionPlan({ ...editActionPlan, verificationSign: e.target.value })
                      }
                      placeholder="Dấu hiệu chứng minh bạn đã làm..."
                      className="w-full text-xs bg-slate-900 border border-slate-700 rounded-lg p-2 text-slate-200 focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  {/* 7. Reflection Prompt */}
                  <div className="md:col-span-2 p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                    <label className="text-[11px] font-semibold text-amber-400 uppercase">
                      7. Câu hỏi tự đánh giá (Reflection Prompt):
                    </label>
                    <textarea
                      rows={2}
                      value={editActionPlan.reflectionPrompt}
                      onChange={(e) =>
                        setEditActionPlan({ ...editActionPlan, reflectionPrompt: e.target.value })
                      }
                      placeholder="Câu hỏi để bạn tự vấn vào cuối ngày..."
                      className="w-full text-xs bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-slate-200 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>
              ) : (() => {
                const corePerspective = item.actionPlan.corePerspective?.trim() || '';
                const practicalSignificance = item.actionPlan.practicalSignificance?.trim() || '';
                const triggerSituation = item.actionPlan.triggerSituation?.trim() || '';
                const concreteAction = item.actionPlan.concreteAction?.trim() || '';
                const microVersion = item.actionPlan.microVersion?.trim() || '';
                const verificationSign = item.actionPlan.verificationSign?.trim() || '';
                const reflectionPrompt = item.actionPlan.reflectionPrompt?.trim() || '';

                const hasActionDetails = Boolean(
                  corePerspective ||
                    practicalSignificance ||
                    triggerSituation ||
                    concreteAction ||
                    microVersion ||
                    verificationSign ||
                    reflectionPrompt
                );

                if (!hasActionDetails) {
                  return (
                    <div
                      data-testid="action-empty-state"
                      className="p-5 rounded-xl bg-slate-950/60 border border-dashed border-slate-700 text-center text-xs text-slate-400 space-y-2"
                    >
                      <p className="text-slate-300 font-medium">
                        Chưa có kế hoạch hành động chi tiết cho tài liệu này.
                      </p>
                      <p>
                        Bạn có thể bấm "Chỉnh sửa nội dung", dùng AI để bổ sung, hoặc tự ghi nhận lần thực hành ngay bên dưới.
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {corePerspective && (
                      <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1">
                        <div className="text-[11px] font-semibold text-slate-400 uppercase">1. Quan điểm cốt lõi:</div>
                        <div className="text-xs text-slate-200 leading-relaxed font-medium">
                          {corePerspective}
                        </div>
                      </div>
                    )}

                    {practicalSignificance && (
                      <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1">
                        <div className="text-[11px] font-semibold text-slate-400 uppercase">2. Ý nghĩa thực tế:</div>
                        <div className="text-xs text-slate-200 leading-relaxed">
                          {practicalSignificance}
                        </div>
                      </div>
                    )}

                    {triggerSituation && (
                      <div className="p-4 rounded-xl bg-slate-950/60 border border-amber-500/20 space-y-1">
                        <div className="text-[11px] font-semibold text-amber-400 uppercase">3. Tình huống kích hoạt:</div>
                        <div className="text-xs text-amber-200 leading-relaxed font-medium">
                          {triggerSituation}
                        </div>
                      </div>
                    )}

                    {concreteAction && (
                      <div className="p-4 rounded-xl bg-slate-950/60 border border-emerald-500/20 space-y-1">
                        <div className="text-[11px] font-semibold text-emerald-400 uppercase">4. Hành động cụ thể:</div>
                        <div className="text-xs text-emerald-200 leading-relaxed font-medium">
                          {concreteAction}
                        </div>
                      </div>
                    )}

                    {microVersion && (
                      <div className="p-4 rounded-xl bg-slate-950/60 border border-sky-500/20 space-y-1">
                        <div className="text-[11px] font-semibold text-sky-400 uppercase">5. Phiên bản tối thiểu (1–5 phút):</div>
                        <div className="text-xs text-sky-200 leading-relaxed font-mono">
                          {microVersion}
                        </div>
                      </div>
                    )}

                    {verificationSign && (
                      <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-1">
                        <div className="text-[11px] font-semibold text-slate-400 uppercase">6. Dấu hiệu thực hiện:</div>
                        <div className="text-xs text-slate-200 leading-relaxed">
                          {verificationSign}
                        </div>
                      </div>
                    )}

                    {/* Reflection prompt */}
                    {reflectionPrompt && (
                      <div className="md:col-span-2 p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300">
                        <span className="font-semibold text-amber-400">7. Câu hỏi tự đánh giá (Reflection): </span>
                        {reflectionPrompt}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Practice Logs history (strictly preserved) */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Nhật ký thực hành & Tự đánh giá ({item.actionPlan.practiceLogs.length} lần):
                </h3>
                <button
                  onClick={() => setShowLogForm(!showLogForm)}
                  className="flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ghi nhận lần làm mới</span>
                </button>
              </div>

              {showLogForm && (
                <form
                  onSubmit={handleAddPracticeLog}
                  className="p-4 rounded-xl bg-slate-900 border border-emerald-500/40 space-y-3"
                >
                  <div className="text-xs font-bold text-slate-200">Ghi lại lần thực hành hôm nay:</div>
                  {logError && (
                    <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
                      {logError}
                    </div>
                  )}
                  <textarea
                    rows={2}
                    value={newLogNote}
                    onChange={(e) => setNewLogNote(e.target.value)}
                    placeholder="Mô tả hoàn cảnh bạn đã áp dụng, kết quả và điều cần điều chỉnh..."
                    className="w-full text-xs p-2.5 bg-slate-950 border border-slate-700 rounded-lg text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                    required
                  />
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2 text-xs">
                      <span className="text-slate-400">Mức độ hiệu quả:</span>
                      {(['Tốt', 'Cần cải thiện', 'Khó khăn'] as const).map((lvl) => (
                        <button
                          type="button"
                          key={lvl}
                          disabled={isSavingLog}
                          onClick={() => setNewLogSuccess(lvl)}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer disabled:opacity-50 ${
                            newLogSuccess === lvl
                              ? 'bg-emerald-500 text-slate-950 font-bold'
                              : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                    <div className="flex space-x-2">
                      <button
                        type="button"
                        disabled={isSavingLog}
                        onClick={() => {
                          setShowLogForm(false);
                          setLogError(null);
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-slate-200 cursor-pointer disabled:opacity-50"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingLog}
                        className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        {isSavingLog ? 'Đang lưu...' : 'Lưu nhật ký'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {item.actionPlan.practiceLogs.length === 0 ? (
                <div className="text-center py-8 rounded-xl bg-slate-900/40 border border-dashed border-slate-800 text-xs text-slate-500">
                  Chưa có lần thực hành nào được ghi nhận. Hãy dành 1–3 phút thử phiên bản tối thiểu hôm nay!
                </div>
              ) : (
                <div className="space-y-2">
                  {item.actionPlan.practiceLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex items-start justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="text-[11px] font-mono text-slate-500">{log.date}</span>
                          <span
                            className={`text-[10px] px-2 py-0.2 rounded font-bold ${
                              log.successLevel === 'Tốt'
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : log.successLevel === 'Cần cải thiện'
                                ? 'bg-amber-500/20 text-amber-400'
                                : 'bg-rose-500/20 text-rose-400'
                            }`}
                          >
                            {log.successLevel}
                          </span>
                        </div>
                        <p className="text-xs text-slate-200">{log.note}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* SUBTAB 5: TRÍCH DẪN NGUỒN GỐC (PROVENANCE) */}
        {activeSubTab === 'quotes' && (() => {
          const validQuotes = (item.provenanceQuotes || []).filter((q) => Boolean(q?.text?.trim()));
          return (
            <div className="space-y-4 animate-fadeIn">
              <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                Các đoạn trích nguyên văn đối chiếu:
              </h3>

              {validQuotes.length > 0 ? (
                <div className="space-y-3">
                  {validQuotes.map((q, idx) => (
                    <div key={idx} className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span className="font-semibold text-amber-400">Trích dẫn #{idx + 1}</span>
                        {q.location && <span className="font-mono text-slate-500">{q.location}</span>}
                      </div>
                      <blockquote className="text-sm font-serif text-slate-200 italic border-l-2 border-amber-500/60 pl-4 py-1 leading-relaxed">
                        "{q.text.trim()}"
                      </blockquote>
                      {q.context?.trim() && (
                        <div className="text-[11px] text-slate-400 pt-1">
                          <span className="font-medium text-slate-300">Bối cảnh:</span> {q.context}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-10 rounded-xl bg-slate-900/40 border border-dashed border-slate-800 text-xs text-slate-500">
                  Không có đoạn trích dẫn cụ thể nào được lưu kèm theo.
                </div>
              )}
            </div>
          );
        })()}

        {/* SUBTAB 6: NỘI DUNG GỐC (RAW) */}
        {activeSubTab === 'raw' && (item.rawContent || isEditing) && (
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-3 animate-fadeIn">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-bold text-slate-200">
                {isEditing ? 'Chỉnh sửa văn bản gốc đã nạp:' : 'Văn bản gốc đã nạp vào:'}
              </span>
              <span className="font-mono">
                {(isEditing ? editRawContent : item.rawContent || '').length} ký tự
              </span>
            </div>
            {isEditing ? (
              <textarea
                aria-label="Nội dung văn bản gốc"
                rows={14}
                value={editRawContent}
                onChange={(e) => setEditRawContent(e.target.value)}
                placeholder="Nhập hoặc chỉnh sửa nội dung văn bản gốc..."
                className="w-full text-xs p-4 rounded-xl bg-slate-950 border border-amber-500/40 text-slate-200 font-sans leading-relaxed focus:outline-none focus:border-amber-400"
              />
            ) : (
              <pre className="text-xs text-slate-300 whitespace-pre-wrap font-sans leading-relaxed max-h-[600px] overflow-y-auto p-4 rounded-xl bg-slate-950 border border-slate-800">
                {item.rawContent}
              </pre>
            )}
          </div>
        )}
      </div>

      <AiEnrichmentModal
        isOpen={isEnrichModalOpen}
        item={item}
        status={enrichmentStatus}
        errorMessage={enrichmentError}
        isRetryable={isEnrichmentRetryable}
        proposal={enrichmentProposal}
        isSaving={isApplyingEnrichment}
        saveError={enrichmentSaveError}
        onRetry={handleStartEnrichment}
        onCancel={handleCancelEnrichment}
        onConfirmApply={handleConfirmEnrichment}
      />
    </div>
  );
};

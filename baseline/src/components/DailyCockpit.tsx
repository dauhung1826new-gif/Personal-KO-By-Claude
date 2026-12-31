import React, { useState, useMemo } from 'react';
import {
  Sparkles,
  Zap,
  HelpCircle,
  Network,
  RotateCcw,
  CheckCircle2,
  Clock,
  ArrowRight,
  BookOpen,
  AlertCircle,
  ChevronRight,
  BookmarkPlus,
  Flame,
  Check,
  Compass,
  RefreshCw,
  Layers
} from 'lucide-react';
import { KnowledgeItem, KnowledgeLink } from '../types/index.ts';
import { calculateCognitiveMetrics } from '../utils/storage.ts';
import { isCardDueToday } from '../utils/spacedRepetition.ts';
import { StorageMutationResult } from '../storage/types.ts';

interface DailyCockpitProps {
  items: KnowledgeItem[];
  links: KnowledgeLink[];
  dueCardCount: number;
  onOpenItem: (item: KnowledgeItem) => void;
  onStartReview: () => void;
  onOpenActions: () => void;
  onOpenGraph: () => void;
  onOpenIngest: () => void;
  onUpdateItem: (
    updated: KnowledgeItem
  ) => Promise<StorageMutationResult<KnowledgeItem> | boolean | void>;
}

export const DailyCockpit: React.FC<DailyCockpitProps> = ({
  items,
  links,
  dueCardCount,
  onOpenItem,
  onStartReview,
  onOpenActions,
  onOpenGraph,
  onOpenIngest,
  onUpdateItem,
}) => {
  const metrics = calculateCognitiveMetrics(items || []);

  // All recall cards from all documents
  const allCards = useMemo(() => {
    return (items || []).flatMap((i) => i.recallCards || []);
  }, [items]);

  // Set of item IDs that have cards due today
  const itemsWithDueCards = useMemo(() => {
    const dueCardItemIds = new Set<string>();
    allCards.filter(isCardDueToday).forEach((c) => dueCardItemIds.add(c.itemId));
    return dueCardItemIds;
  }, [allCards]);

  // Smart selection of featured item (DC-06: Not hardcoded to items[0])
  // Priority:
  // 1. Items with cards due today
  // 2. Items in active study ('Đã đọc tóm tắt', 'Đã hiểu sơ bộ', 'Cần kiểm chứng thêm')
  // 3. Most recently added item (by dateAdded descending)
  const candidateFeaturedItems = useMemo(() => {
    if (!items || items.length === 0) return [];
    const sorted = [...items].sort((a, b) => {
      // Prioritize items with cards due today
      const aDue = itemsWithDueCards.has(a.id) ? 1 : 0;
      const bDue = itemsWithDueCards.has(b.id) ? 1 : 0;
      if (aDue !== bDue) return bDue - aDue;

      // Prioritize items in active reading state
      const activeStates = ['Đã đọc tóm tắt', 'Đã hiểu sơ bộ', 'Cần kiểm chứng thêm'];
      const aActive = activeStates.includes(a.understandingStatus) ? 1 : 0;
      const bActive = activeStates.includes(b.understandingStatus) ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;

      // Sort by dateAdded descending
      return (b.dateAdded || '').localeCompare(a.dateAdded || '');
    });
    return sorted;
  }, [items, itemsWithDueCards]);

  const [featuredIndex, setFeaturedIndex] = useState(0);
  const featuredItem = candidateFeaturedItems[featuredIndex] || candidateFeaturedItems[0] || null;

  // Smart selection of action item (DC-03: Safe with empty action plan)
  const candidateActionItems = useMemo(() => {
    if (!items || items.length === 0) return [];
    return items.filter(
      (i) =>
        i.actionPlan &&
        (i.actionPlan.triggerSituation?.trim() || i.actionPlan.microVersion?.trim() || i.actionPlan.concreteAction?.trim())
    );
  }, [items]);

  const pendingActionItem = useMemo(() => {
    if (candidateActionItems.length === 0) return null;
    return (
      candidateActionItems.find((i) => i.actionPlan?.practiceStatus === 'Đang hình thành thói quen') ||
      candidateActionItems.find((i) => i.actionPlan?.practiceStatus === 'Đã lên kế hoạch') ||
      candidateActionItems.find((i) => i.actionPlan?.practiceStatus === 'Chưa thử') ||
      candidateActionItems[0]
    );
  }, [candidateActionItems]);

  // Smart selection of today's reflective question card (DC-04)
  // Priority: cards due today first, then critical/scenario cards
  const todayQuestionCard = useMemo(() => {
    if (allCards.length === 0) return null;
    const dueCards = allCards.filter(isCardDueToday);
    if (dueCards.length > 0) {
      return dueCards.find((c) => c.type === 'critical' || c.type === 'scenario') || dueCards[0];
    }
    return allCards.find((c) => c.type === 'critical' || c.type === 'scenario') || allCards[0];
  }, [allCards]);

  // Today's notable knowledge link
  const todayLink = useMemo(() => {
    if (!links || links.length === 0) return null;
    return links[0];
  }, [links]);

  const [microActionDone, setMicroActionDone] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [reflectionInput, setReflectionInput] = useState('');
  const [showReflectionInput, setShowReflectionInput] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);

  const handleMarkActionDone = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (microActionDone || isSubmittingAction) return;
    if (!pendingActionItem || !pendingActionItem.actionPlan) return;

    setIsSubmittingAction(true);
    setActionError(null);

    const now = new Date().toISOString().split('T')[0];
    const newLog = {
      id: `log-${Date.now()}`,
      date: now,
      note: reflectionInput.trim() || 'Đã hoàn thành hành động tối thiểu trong 2 phút.',
      successLevel: 'Tốt' as const,
    };

    const currentLogs = pendingActionItem.actionPlan.practiceLogs || [];
    const currentStatus = pendingActionItem.actionPlan.practiceStatus;

    const updated: KnowledgeItem = {
      ...pendingActionItem,
      actionPlan: {
        ...pendingActionItem.actionPlan,
        practiceStatus:
          currentStatus === 'Chưa thử'
            ? 'Đã thử một lần'
            : currentStatus === 'Đã thử một lần'
            ? 'Đang hình thành thói quen'
            : currentStatus,
        practiceLogs: [newLog, ...currentLogs],
      },
      understandingStatus:
        pendingActionItem.understandingStatus === 'Chưa xem' ||
        pendingActionItem.understandingStatus === 'Đã đọc tóm tắt'
          ? 'Đã áp dụng thực tế'
          : pendingActionItem.understandingStatus,
    };

    try {
      const result = await onUpdateItem(updated);
      const failed =
        result === false ||
        (typeof result === 'object' && result !== null && !result.success);
      if (failed) {
        const msg =
          typeof result === 'object' && result !== null && result.error
            ? result.error
            : 'Không thể lưu nhật ký thực hành vào IndexedDB (lỗi lưu trữ).';
        setActionError(msg);
        return;
      }
      setMicroActionDone(true);
      setShowReflectionInput(false);
    } catch (err: any) {
      setActionError(err?.message || 'Có lỗi xảy ra khi lưu nhật ký thực hành.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleNextFeaturedItem = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (candidateFeaturedItems.length > 1) {
      setFeaturedIndex((prev) => (prev + 1) % candidateFeaturedItems.length);
    }
  };

  // -------------------------------------------------------------
  // EMPTY STATE: If the knowledge base is completely empty (DC-02)
  // -------------------------------------------------------------
  if (!items || items.length === 0) {
    return (
      <div className="space-y-6 max-w-4xl mx-auto pb-16 pt-4 animate-fadeIn">
        <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 border border-slate-800 p-8 sm:p-10 shadow-2xl text-center space-y-6">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-400 mx-auto flex items-center justify-center shadow-lg shadow-amber-500/5">
            <Sparkles className="w-8 h-8" />
          </div>

          <div className="space-y-2 max-w-xl mx-auto">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Chào mừng bạn đến với Personal Knowledge OS
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              Hệ thống quản lý tri thức cá nhân dựa trên khoa học nhận thức. Nguyên tắc cốt lõi: 
              <strong> Không tối ưu số lượng tài liệu tích trữ. Tối ưu khả năng hiểu sâu, nhớ lâu và thực hành đúng lúc.</strong>
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left max-w-2xl mx-auto pt-2">
            <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-1.5">
              <div className="flex items-center space-x-2 text-amber-400 text-xs font-bold uppercase tracking-wider">
                <BookOpen className="w-4 h-4" />
                <span>1. Đọc 3 Cấp Độ</span>
              </div>
              <p className="text-xs text-slate-300">
                Nắm bắt luận điểm cốt lõi trong 30s, hiểu sâu trong 3-5m và phân tích phản tư theo mô hình Feynman.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-1.5">
              <div className="flex items-center space-x-2 text-emerald-400 text-xs font-bold uppercase tracking-wider">
                <Zap className="w-4 h-4" />
                <span>2. Từ Đọc Đến Làm</span>
              </div>
              <p className="text-xs text-slate-300">
                Chuyển hóa tri thức thành hành động vi mô 1–3 phút, có tình huống kích hoạt và dấu hiệu kiểm chứng.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-1.5">
              <div className="flex items-center space-x-2 text-sky-400 text-xs font-bold uppercase tracking-wider">
                <RotateCcw className="w-4 h-4" />
                <span>3. Active Recall (SM-2)</span>
              </div>
              <p className="text-xs text-slate-300">
                Tự động tạo thẻ câu hỏi phản tư theo thuật toán SuperMemo-2, chống lại đường cong lãng quên.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-1.5">
              <div className="flex items-center space-x-2 text-purple-400 text-xs font-bold uppercase tracking-wider">
                <Network className="w-4 h-4" />
                <span>4. Sơ Đồ Tri Thức Liên Ngành</span>
              </div>
              <p className="text-xs text-slate-300">
                Kết nối các mô hình tư duy chung giữa tâm lý, kinh tế, công nghệ và khoa học; không lưu dữ liệu cô lập.
              </p>
            </div>
          </div>

          <div className="pt-4">
            <button
              onClick={onOpenIngest}
              className="inline-flex items-center space-x-2 px-6 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-sm font-bold shadow-xl shadow-amber-500/20 transition-all cursor-pointer"
            >
              <BookmarkPlus className="w-5 h-5" />
              <span>Nạp tài liệu đầu tiên ngay</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // NORMAL POPULATED COCKPIT
  // -------------------------------------------------------------
  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      {/* Welcome Banner & Summary Strip (DC-01 & Section 3.A) */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 border border-slate-800 p-6 shadow-xl">
        <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-semibold mb-2">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Bảng Điều Khiển Học Tập Hằng Ngày</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Tập trung vào Chuyển hóa, Không Tích trữ
            </h1>
            <p className="text-slate-400 text-xs sm:text-sm mt-1 max-w-2xl leading-relaxed">
              Mục tiêu hôm nay: Đọc ít nhưng nhớ sâu, liên kết một góc nhìn liên ngành và hoàn thành 1 hành vi vi mô trong 2 phút.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              onClick={onOpenIngest}
              className="flex items-center space-x-2 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition-all cursor-pointer"
            >
              <BookmarkPlus className="w-4 h-4 text-amber-400" />
              <span>Thêm nguồn mới</span>
            </button>
            <button
              onClick={onStartReview}
              className="flex items-center space-x-2 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-xs font-bold transition-all shadow-lg shadow-amber-500/20 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{dueCardCount > 0 ? `Ôn tập ngay (${dueCardCount})` : 'Ôn tập tự do'}</span>
            </button>
          </div>
        </div>

        {/* Anti-Information Overload Warning if applicable */}
        {metrics.isHoardingRisk && (
          <div className="mt-5 p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/30 flex items-start space-x-3 text-rose-200 animate-fadeIn">
            <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <span className="font-bold text-rose-300">Lời nhắc khoa học nhận thức:</span>
              <p className="text-rose-200/90 leading-relaxed">
                Bạn đã lưu {metrics.totalItems} bài nhưng chưa thử thực hành nguyên tắc nào. Não bộ thường tìm cảm giác an tâm giả tạo bằng cách tiếp tục gom tài liệu. Hãy dừng việc lưu thêm hôm nay và thử làm hành động vi mô bên dưới trong 2 phút!
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Main Grid: 6 Core Daily Cockpit Zones */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {/* 1. Một kiến thức đáng nhớ hôm nay (DC-06: Non-hardcoded, with quick switcher) */}
        {featuredItem ? (
          <div
            onClick={() => onOpenItem(featuredItem)}
            className="group relative rounded-2xl bg-slate-900/90 border border-slate-800 p-5 hover:border-amber-500/50 transition-all cursor-pointer shadow-lg hover:shadow-amber-500/5 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between text-xs text-amber-400 font-semibold mb-3">
                <span className="flex items-center space-x-1.5">
                  <BookOpen className="w-4 h-4" />
                  <span>Tiêu Điểm Hôm Nay</span>
                </span>
                <div className="flex items-center space-x-1.5">
                  <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700 font-mono">
                    {featuredItem.domain}
                  </span>
                  {candidateFeaturedItems.length > 1 && (
                    <button
                      onClick={handleNextFeaturedItem}
                      className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
                      title="Chuyển sang tài liệu khác"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              <h3 className="text-base font-bold text-white group-hover:text-amber-300 transition-colors line-clamp-2">
                {featuredItem.title}
              </h3>

              {featuredItem.level1?.singleTakeaway && (
                <p className="text-xs text-slate-400 mt-2 line-clamp-3 leading-relaxed italic">
                  "{featuredItem.level1.singleTakeaway}"
                </p>
              )}

              {featuredItem.level1?.mainThesis && (
                <div className="mt-3 p-2.5 rounded-lg bg-slate-950/60 border border-slate-800/80 text-[11px] text-slate-300">
                  <span className="font-medium text-amber-400/90">Luận điểm then chốt:</span>{' '}
                  <span className="line-clamp-2">{featuredItem.level1.mainThesis}</span>
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400 group-hover:text-amber-400">
              <span className="text-[11px] text-slate-500">
                {candidateFeaturedItems.length > 1
                  ? `${featuredIndex + 1}/${candidateFeaturedItems.length} tài liệu`
                  : 'Đọc nhanh'}
              </span>
              <span className="flex items-center space-x-1 font-semibold">
                <span>Đọc bài (30–60s)</span>
                <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </span>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-900/60 border border-dashed border-slate-800 p-5 flex flex-col justify-between text-center space-y-3">
            <BookOpen className="w-8 h-8 text-slate-600 mx-auto mt-4" />
            <div className="space-y-1">
              <div className="text-xs font-bold text-slate-300">Chưa có bài đọc nào</div>
              <p className="text-[11px] text-slate-500">Nạp tài liệu mới để bắt đầu theo dõi tiến độ đọc.</p>
            </div>
            <button
              onClick={onOpenIngest}
              className="mt-2 py-1.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-amber-300 cursor-pointer"
            >
              + Nạp bài viết mới
            </button>
          </div>
        )}

        {/* 2. Một hành động nhỏ cần làm (Micro-Action 1-5 mins) (DC-03) */}
        {pendingActionItem ? (
          <div className="relative rounded-2xl bg-gradient-to-b from-slate-900 to-slate-900/90 border border-amber-500/30 p-5 shadow-lg flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold mb-3">
                <span className="flex items-center space-x-1.5 text-amber-400">
                  <Zap className="w-4 h-4" />
                  <span>Hành Động Vi Mô Hôm Nay</span>
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                  1–3 phút
                </span>
              </div>

              <div className="text-xs text-slate-400 mb-1 truncate">
                Từ bài: <strong className="text-slate-200">"{pendingActionItem.title}"</strong>
              </div>

              <div className="mt-2 p-3 rounded-xl bg-slate-950/70 border border-amber-500/20 text-slate-200 space-y-2">
                {pendingActionItem.actionPlan?.triggerSituation && (
                  <div>
                    <div className="text-[11px] font-semibold text-amber-400 uppercase tracking-wider mb-0.5">
                      Khi nào kích hoạt:
                    </div>
                    <div className="text-xs font-medium text-slate-100 line-clamp-2">
                      {pendingActionItem.actionPlan.triggerSituation}
                    </div>
                  </div>
                )}

                {pendingActionItem.actionPlan?.microVersion && (
                  <div>
                    <div className="text-[11px] font-semibold text-emerald-400 uppercase tracking-wider mb-0.5">
                      Viên thuốc hành vi vi mô:
                    </div>
                    <div className="text-xs text-slate-300 font-mono bg-slate-900/80 p-2 rounded border border-slate-800 line-clamp-2">
                      {pendingActionItem.actionPlan.microVersion}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-800">
              {actionError && (
                <div className="mb-2 p-2 rounded-lg bg-rose-950/70 border border-rose-500/40 text-[11px] text-rose-300">
                  {actionError}
                </div>
              )}
              {microActionDone ? (
                <div className="flex items-center space-x-2 text-emerald-400 text-xs font-semibold py-1">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Tuyệt vời! Đã ghi nhận thực hành hôm nay.</span>
                </div>
              ) : (
                <div className="space-y-2">
                  {showReflectionInput && (
                    <input
                      type="text"
                      placeholder="Ghi chú nhanh kết quả hoặc cảm nhận (tùy chọn)..."
                      value={reflectionInput}
                      onChange={(e) => setReflectionInput(e.target.value)}
                      className="w-full text-xs px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                    />
                  )}
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={handleMarkActionDone}
                      disabled={isSubmittingAction || microActionDone}
                      className="flex-1 flex items-center justify-center space-x-1.5 py-2 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 text-xs font-bold transition-all shadow-md shadow-emerald-500/20 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{isSubmittingAction ? 'Đang lưu...' : 'Đã làm ngay trong 2 phút'}</span>
                    </button>
                    {!showReflectionInput && (
                      <button
                        onClick={() => setShowReflectionInput(true)}
                        className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer"
                        title="Thêm ghi chú suy ngẫm"
                      >
                        + Note
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-900/60 border border-dashed border-slate-800 p-5 flex flex-col justify-between text-center space-y-3">
            <Zap className="w-8 h-8 text-slate-600 mx-auto mt-4" />
            <div className="space-y-1">
              <div className="text-xs font-bold text-slate-300">Chưa có hành động nào chờ thực hiện</div>
              <p className="text-[11px] text-slate-500">Mở tài liệu hoặc Kho kỹ năng để lên kế hoạch hành động vi mô.</p>
            </div>
            <button
              onClick={onOpenActions}
              className="mt-2 py-1.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-emerald-300 cursor-pointer"
            >
              Mở Kho Kỹ Năng →
            </button>
          </div>
        )}

        {/* 3. Một câu hỏi phản tư cần tự trả lời (Active Recall) (DC-04) */}
        {todayQuestionCard ? (
          <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 shadow-lg flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold mb-3">
                <span className="flex items-center space-x-1.5 text-sky-400">
                  <HelpCircle className="w-4 h-4" />
                  <span>Câu Hỏi Phản Tư Hôm Nay</span>
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-500/10 text-sky-300 border border-sky-500/20">
                  Active Recall
                </span>
              </div>

              <div className="text-xs text-slate-400 mb-2 truncate">
                Chủ đề: <strong className="text-slate-300">{todayQuestionCard.itemTitle}</strong>
              </div>

              <h4 className="text-sm font-semibold text-slate-100 leading-snug line-clamp-3">
                {todayQuestionCard.question}
              </h4>

              {todayQuestionCard.guidanceHint && (
                <p className="text-xs text-slate-400 mt-2 italic line-clamp-2">
                  Gợi ý định hướng: {todayQuestionCard.guidanceHint}
                </p>
              )}

              {showAnswer ? (
                <div className="mt-3 p-3 rounded-xl bg-slate-950 border border-sky-500/30 text-xs text-sky-200 animate-fadeIn">
                  <span className="font-bold text-sky-400 block mb-1">Bản chất cần nắm:</span>
                  {todayQuestionCard.expectedAnswer}
                </div>
              ) : (
                <button
                  onClick={() => setShowAnswer(true)}
                  className="mt-3 text-xs font-medium text-sky-400 hover:text-sky-300 underline underline-offset-4 cursor-pointer"
                >
                  Nhấp để đối chiếu câu trả lời của bạn
                </button>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-400 text-[11px]">Tự vấn não bộ</span>
              <button
                onClick={onStartReview}
                className="text-amber-400 hover:text-amber-300 font-semibold flex items-center space-x-1 cursor-pointer"
              >
                <span>Vào phiên ôn</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-900/60 border border-dashed border-slate-800 p-5 flex flex-col justify-between text-center space-y-3">
            <HelpCircle className="w-8 h-8 text-slate-600 mx-auto mt-4" />
            <div className="space-y-1">
              <div className="text-xs font-bold text-slate-300">Chưa có câu hỏi phản tư</div>
              <p className="text-[11px] text-slate-500">Thẻ ôn tập Active Recall sẽ tự động tạo khi bạn nạp tài liệu.</p>
            </div>
            <button
              onClick={onStartReview}
              className="mt-2 py-1.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-sky-300 cursor-pointer"
            >
              Mở Bộ Thẻ Ôn Tập
            </button>
          </div>
        )}

        {/* 4. Một liên kết tri thức đáng chú ý */}
        {todayLink ? (
          <div
            onClick={onOpenGraph}
            className="group rounded-2xl bg-slate-900/90 border border-slate-800 p-5 hover:border-purple-500/50 transition-all cursor-pointer shadow-lg flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between text-xs font-semibold mb-3">
                <span className="flex items-center space-x-1.5 text-purple-400">
                  <Network className="w-4 h-4" />
                  <span>Liên Kết Tri Thức Liên Ngành</span>
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20">
                  {todayLink.relationshipType}
                </span>
              </div>

              <div className="flex items-center space-x-2 text-xs font-bold text-slate-200">
                <span className="text-purple-300 truncate max-w-[45%]">{todayLink.conceptA}</span>
                <span className="text-slate-500">↔</span>
                <span className="text-purple-300 truncate max-w-[45%]">{todayLink.conceptB}</span>
              </div>

              <p className="text-xs text-slate-300 mt-2.5 leading-relaxed line-clamp-3">
                {todayLink.commonality}
              </p>

              {todayLink.whyUseful && (
                <div className="mt-3 p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 text-[11px] text-slate-400 line-clamp-2">
                  <span className="text-purple-400 font-medium">Vì sao hữu ích:</span> {todayLink.whyUseful}
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-purple-400 group-hover:text-purple-300">
              <span>Xem trên Bản đồ Tri thức</span>
              <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-900/60 border border-dashed border-slate-800 p-5 flex flex-col justify-between text-center space-y-3">
            <Network className="w-8 h-8 text-slate-600 mx-auto mt-4" />
            <div className="space-y-1">
              <div className="text-xs font-bold text-slate-300">Chưa có liên kết tri thức</div>
              <p className="text-[11px] text-slate-500">Kết nối các khái niệm trong Bản đồ tri thức để mở rộng góc nhìn.</p>
            </div>
            <button
              onClick={onOpenGraph}
              className="mt-2 py-1.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-purple-300 cursor-pointer"
            >
              Mở Bản Đồ Tri Thức →
            </button>
          </div>
        )}

        {/* 5. Trạng thái Ôn tập đến hạn (DC-04) */}
        <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold mb-3">
              <span className="flex items-center space-x-1.5 text-rose-400">
                <RotateCcw className="w-4 h-4" />
                <span>Thẻ Ôn Đến Hạn</span>
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-500/10 text-rose-300 border border-rose-500/20">
                Spaced Repetition
              </span>
            </div>

            <div className="flex items-baseline space-x-2 mt-2">
              <span className={`text-4xl font-extrabold font-mono ${dueCardCount > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                {dueCardCount}
              </span>
              <span className="text-xs text-slate-400">thẻ cần nhớ lại hôm nay</span>
            </div>

            <p className="text-xs text-slate-400 mt-2 leading-relaxed">
              {dueCardCount > 0
                ? 'Thời gian dự kiến: chỉ mất 2–4 phút. Ôn ngắt quãng giúp bảo vệ kiến thức khỏi đường cong lãng quên Ebbinghaus.'
                : 'Trí nhớ đang ở trạng thái tốt! Bạn không có thẻ nào bị dồn đọng hôm nay. Có thể ôn tự do hoặc tập trung thực hành.'}
            </p>

            <div className="mt-3 flex items-center space-x-3 text-xs text-slate-400">
              <div className="flex items-center space-x-1">
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>{dueCardCount > 0 ? '2-4 phút' : '0 phút'}</span>
              </div>
              <span>•</span>
              <span>Tổng: {allCards.length} thẻ</span>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800">
            <button
              onClick={onStartReview}
              className="w-full flex items-center justify-center space-x-2 py-2 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold transition-all border border-slate-700 cursor-pointer"
            >
              <span>{dueCardCount > 0 ? 'Bắt đầu phiên ôn tập' : 'Xem toàn bộ bộ thẻ'}</span>
              <ArrowRight className="w-4 h-4 text-amber-400" />
            </button>
          </div>
        </div>

        {/* 6. Chỉ số sức khỏe nhận thức cá nhân */}
        <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-5 shadow-lg flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs font-semibold mb-3 text-slate-300">
              <span>Sức Khỏe Nhận Thức</span>
              <span className="text-amber-400 font-mono">{metrics.practiceRatio}% Thực hành</span>
            </div>

            <div className="space-y-3 mt-2 text-xs">
              <div>
                <div className="flex justify-between text-slate-400 mb-1">
                  <span>Tỷ lệ chuyển hóa thành hành động</span>
                  <span className="text-slate-200 font-mono">
                    {metrics.practicedCount}/{metrics.totalItems} mục
                  </span>
                </div>
                <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden border border-slate-800">
                  <div
                    className="bg-gradient-to-r from-amber-500 to-emerald-500 h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, metrics.practiceRatio)}%` }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800/80 text-center">
                  <div className="text-base font-extrabold text-white font-mono">{metrics.totalItems}</div>
                  <div className="text-[10px] text-slate-400">Tài liệu đã lưu</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800/80 text-center">
                  <div className="text-base font-extrabold text-emerald-400 font-mono">{metrics.practicedCount}</div>
                  <div className="text-[10px] text-slate-400">Nguyên tắc đã thử</div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800 flex justify-between items-center text-xs text-slate-400">
            <span>Nguyên tắc: Ít hơn nhưng sâu hơn</span>
            <button
              onClick={onOpenActions}
              className="text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
            >
              Kho kỹ năng →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

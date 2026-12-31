import React, { useState, useMemo } from 'react';
import {
  RotateCcw,
  Sparkles,
  CheckCircle2,
  HelpCircle,
  Eye,
  EyeOff,
  Clock,
  Brain,
  ThumbsUp,
  AlertCircle,
  Award,
  ArrowRight,
  BookOpen,
  Filter
} from 'lucide-react';
import { KnowledgeItem, RecallCard } from '../types/index.ts';
import { calculateNextReview, isCardDueToday, RecallRating } from '../utils/spacedRepetition.ts';
import { StorageMutationResult } from '../storage/types.ts';

interface SpacedRepetitionDeckProps {
  items: KnowledgeItem[];
  onUpdateItem: (
    updated: KnowledgeItem
  ) => Promise<StorageMutationResult<KnowledgeItem> | boolean | void>;
  onOpenItem: (item: KnowledgeItem) => void;
}

export const SpacedRepetitionDeck: React.FC<SpacedRepetitionDeckProps> = ({
  items,
  onUpdateItem,
  onOpenItem,
}) => {
  // Stable collection of all cards and due cards from current items
  const allCards = useMemo(() => items.flatMap((i) => i.recallCards || []), [items]);
  const dueCards = useMemo(() => allCards.filter(isCardDueToday), [allCards]);

  // Review mode: 'due' (only cards due today) or 'all' (free recall across all cards)
  const [reviewMode, setReviewMode] = useState<'due' | 'all'>(() => {
    const initialDue = items.flatMap((i) => i.recallCards || []).filter(isCardDueToday);
    return initialDue.length > 0 ? 'due' : 'all';
  });

  // Snapshot of cards actively being reviewed in this session (frozen to avoid mid-session array shifting)
  const [sessionCardList, setSessionCardList] = useState<RecallCard[]>(() => {
    const initialAll = items.flatMap((i) => i.recallCards || []);
    const initialDue = initialAll.filter(isCardDueToday);
    return initialDue.length > 0 ? initialDue : initialAll;
  });

  const [currentIndex, setCurrentIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const [userDraftAnswer, setUserDraftAnswer] = useState('');
  const [reviewedCountInSession, setReviewedCountInSession] = useState(0);
  const [sessionCompleted, setSessionCompleted] = useState(false);
  const [isSavingRating, setIsSavingRating] = useState(false);
  const [ratingError, setRatingError] = useState<string | null>(null);

  // Active card from the active session list
  const activeCard = sessionCardList[currentIndex];

  const handleRateCard = async (rating: RecallRating) => {
    if (!activeCard || isSavingRating) return;

    // Find parent item in current items state
    const parentItem = items.find((i) => i.id === activeCard.itemId);
    if (!parentItem) return;

    setIsSavingRating(true);
    setRatingError(null);

    const nextState = calculateNextReview(activeCard, rating);
    const updatedCards = parentItem.recallCards.map((c) => {
      if (c.id === activeCard.id) {
        return {
          ...c,
          ...nextState,
          lastReviewed: new Date().toISOString().split('T')[0],
        };
      }
      return c;
    });

    const updatedItem: KnowledgeItem = {
      ...parentItem,
      recallCards: updatedCards,
      understandingStatus:
        parentItem.understandingStatus === 'Chưa xem' || parentItem.understandingStatus === 'Đã đọc tóm tắt'
          ? 'Đã ôn lại'
          : parentItem.understandingStatus,
    };

    try {
      const result = await onUpdateItem(updatedItem);
      const failed =
        result === false ||
        (typeof result === 'object' && result !== null && !result.success);
      if (failed) {
        const msg =
          typeof result === 'object' && result !== null && result.error
            ? result.error
            : 'Không thể lưu lịch ôn tập thẻ vào IndexedDB. Thẻ hiện tại vẫn được giữ nguyên.';
        setRatingError(msg);
        return;
      }

      setReviewedCountInSession((prev) => prev + 1);
      setShowAnswer(false);
      setUserDraftAnswer('');
      setRatingError(null);

      // Advance index strictly based on the session's active list
      if (currentIndex + 1 < sessionCardList.length) {
        setCurrentIndex((prev) => prev + 1);
      } else {
        setSessionCompleted(true);
      }
    } catch (err: any) {
      setRatingError(err?.message || 'Lỗi khi lưu kết quả ôn tập thẻ.');
    } finally {
      setIsSavingRating(false);
    }
  };

  const startSession = (mode: 'due' | 'all') => {
    const targetList = mode === 'due' ? (dueCards.length > 0 ? dueCards : allCards) : allCards;
    setReviewMode(mode);
    setSessionCardList(targetList);
    setCurrentIndex(0);
    setShowAnswer(false);
    setUserDraftAnswer('');
    setReviewedCountInSession(0);
    setSessionCompleted(false);
  };

  // Card type label
  const getCardTypeBadge = (type: string) => {
    switch (type) {
      case 'main_idea':
        return { label: 'Luận điểm cốt lõi', color: 'bg-amber-500/10 text-amber-300 border-amber-500/20' };
      case 'principle':
        return { label: 'Nguyên lý & Cơ chế', color: 'bg-sky-500/10 text-sky-300 border-sky-500/20' };
      case 'scenario':
        return { label: 'Tình huống thực tế', color: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20' };
      case 'critical':
        return { label: 'Tư duy phản biện & Giới hạn', color: 'bg-rose-500/10 text-rose-300 border-rose-500/20' };
      default:
        return { label: 'Nhớ lại chủ động', color: 'bg-purple-500/10 text-purple-300 border-purple-500/20' };
    }
  };

  // If no cards exist in entire library, show clean Empty State
  if (allCards.length === 0) {
    return (
      <div className="space-y-6 max-w-4xl mx-auto pb-16">
        <div className="flex items-center space-x-2 border-b border-slate-800 pb-4">
          <RotateCcw className="w-5 h-5 text-amber-400" />
          <h1 className="text-xl sm:text-2xl font-extrabold text-white">
            Ôn Tập Chủ Động (Active Recall)
          </h1>
        </div>
        <div className="p-8 sm:p-12 rounded-3xl bg-slate-900 border border-slate-800 text-center space-y-4 shadow-xl">
          <div className="w-14 h-14 rounded-2xl bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
            <BookOpen className="w-7 h-7" />
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white">
            Chưa có thẻ nhớ lại nào trong kho tri thức
          </h2>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            Hệ thống sẽ tự động tạo các thẻ Active Recall (luận điểm, nguyên lý, tình huống, phản biện) mỗi khi bạn tiếp nhận một bài viết hoặc ghi chú mới.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="flex items-center space-x-2">
            <RotateCcw className="w-5 h-5 text-amber-400" />
            <h1 className="text-xl sm:text-2xl font-extrabold text-white">
              Ôn Tập Chủ Động (Active Recall)
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Tự truy xuất kiến thức từ trong não bộ mà không xem trước đáp án — Phương pháp duy nhất tạo liên kết thần kinh dài hạn.
          </p>
        </div>

        <div className="flex items-center space-x-2 text-xs">
          <button
            onClick={() => startSession('due')}
            className={`px-3 py-1.5 rounded-xl border transition-all ${
              reviewMode === 'due' && !sessionCompleted
                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 font-bold'
                : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white'
            }`}
          >
            Đến hạn hôm nay: <span className="font-bold text-rose-400 font-mono ml-1">{dueCards.length}</span>
          </button>
          <button
            onClick={() => startSession('all')}
            className={`px-3 py-1.5 rounded-xl border transition-all ${
              reviewMode === 'all' && !sessionCompleted
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 font-bold'
                : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white'
            }`}
          >
            Toàn bộ kho: <span className="font-bold text-amber-400 font-mono ml-1">{allCards.length}</span>
          </button>
        </div>
      </div>

      {/* Main Flashcard Arena */}
      {sessionCompleted || sessionCardList.length === 0 ? (
        <div className="p-8 sm:p-12 rounded-3xl bg-slate-900 border border-slate-800 text-center space-y-5 shadow-2xl animate-scaleUp">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-amber-500 to-emerald-500 flex items-center justify-center mx-auto shadow-xl shadow-amber-500/20">
            <Award className="w-8 h-8 text-slate-950" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white">
              {reviewMode === 'due'
                ? 'Tuyệt Vời! Đã Hoàn Thành Toàn Bộ Thẻ Đến Hạn Hôm Nay'
                : 'Đã Hoàn Thành Phiên Ôn Tập Tự Do'}
            </h2>
            <p className="text-xs text-slate-400 max-w-md mx-auto mt-2 leading-relaxed">
              Bạn đã hoàn thành {reviewedCountInSession} lượt nhớ lại. Lịch ngắt quãng đã được tự động cập nhật theo phản hồi của bạn.
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              onClick={() => startSession('all')}
              className="flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700"
            >
              <RotateCcw className="w-4 h-4 text-amber-400" />
              <span>Ôn tập lại tự do ({allCards.length} thẻ)</span>
            </button>
            {dueCards.length > 0 && reviewMode !== 'due' && (
              <button
                onClick={() => startSession('due')}
                className="flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-xs font-semibold border border-rose-500/30"
              >
                <span>Ôn các thẻ đến hạn ({dueCards.length} thẻ)</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        activeCard && (
          <div className="space-y-4">
            {/* Progress bar */}
            <div className="flex items-center justify-between text-xs text-slate-400 font-mono">
              <span>
                Thẻ {currentIndex + 1} / {sessionCardList.length} ({reviewMode === 'due' ? 'Thẻ đến hạn' : 'Ôn tự do'})
              </span>
              <span>Phiên 2–4 phút</span>
            </div>
            <div className="w-full bg-slate-900 h-1.5 rounded-full overflow-hidden border border-slate-800">
              <div
                className="bg-amber-500 h-full rounded-full transition-all duration-300"
                style={{
                  width: `${((currentIndex + 1) / sessionCardList.length) * 100}%`,
                }}
              />
            </div>

            {/* The Flashcard itself */}
            <div className="rounded-3xl bg-slate-900 border border-slate-800 p-6 sm:p-8 shadow-2xl space-y-6 relative overflow-hidden">
              <div className="flex items-center justify-between">
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                    getCardTypeBadge(activeCard.type).color
                  }`}
                >
                  {getCardTypeBadge(activeCard.type).label}
                </span>

                <div className="flex items-center space-x-2">
                  <span className="text-xs text-slate-400 font-medium">Từ tài liệu:</span>
                  <button
                    onClick={() => {
                      const p = items.find((i) => i.id === activeCard.itemId);
                      if (p) onOpenItem(p);
                    }}
                    className="text-xs text-amber-400 hover:underline font-bold truncate max-w-[200px]"
                  >
                    {activeCard.itemTitle}
                  </button>
                </div>
              </div>

              {/* Question */}
              <div className="space-y-2">
                <div className="text-xs text-slate-400 font-semibold uppercase tracking-wider flex items-center space-x-1.5">
                  <Brain className="w-4 h-4 text-amber-400" />
                  <span>Câu hỏi truy xuất:</span>
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-white leading-relaxed">
                  {activeCard.question}
                </h3>
              </div>

              {/* Guidance Hint */}
              {activeCard.guidanceHint && (
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-400 italic">
                  💡 Gợi ý định hướng: {activeCard.guidanceHint}
                </div>
              )}

              {/* Feynman Free Draft Area (Active Recall in Own Words) */}
              <div className="space-y-1">
                <label className="text-[11px] text-slate-400 flex items-center justify-between">
                  <span>Tự giải thích bằng ngôn ngữ của chính bạn trước khi lật đáp án (Feynman):</span>
                  <span className="text-[10px] text-slate-500 font-mono">Tùy chọn</span>
                </label>
                <textarea
                  rows={3}
                  value={userDraftAnswer}
                  onChange={(e) => setUserDraftAnswer(e.target.value)}
                  placeholder="Gõ hoặc nói thử suy nghĩ của bạn vào đây trước khi bấm xem đáp án..."
                  className="w-full text-xs p-3 bg-slate-950 border border-slate-800 rounded-xl text-slate-200 placeholder-slate-600 focus:outline-none focus:border-amber-500"
                />
              </div>

              {/* Answer reveal section */}
              {showAnswer ? (
                <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-950 to-slate-900 border border-emerald-500/30 space-y-3 animate-fadeIn">
                  <div className="flex items-center justify-between text-xs font-bold text-emerald-400 uppercase tracking-wider">
                    <span className="flex items-center space-x-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      <span>Bản chất kiến thức chuẩn:</span>
                    </span>
                    <button
                      onClick={() => setShowAnswer(false)}
                      className="text-slate-400 hover:text-slate-200 flex items-center space-x-1 font-normal lowercase"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Ẩn đáp án</span>
                    </button>
                  </div>
                  <p className="text-sm text-slate-100 leading-relaxed font-normal">
                    {activeCard.expectedAnswer}
                  </p>
                </div>
              ) : (
                <div className="flex justify-center pt-2">
                  <button
                    onClick={() => setShowAnswer(true)}
                    className="flex items-center space-x-2 px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold text-xs border border-slate-700 transition-all shadow-md active:scale-95"
                  >
                    <Eye className="w-4 h-4" />
                    <span>Lật đáp án đối chiếu</span>
                  </button>
                </div>
              )}

              {/* Spaced Repetition Rating Buttons */}
              {showAnswer && (
                <div className="space-y-2 pt-2 border-t border-slate-800 animate-fadeIn">
                  <div className="text-center text-xs text-slate-400">
                    Bạn nhớ lại được mức độ nào? (Không phán xét, hệ thống tự điều chỉnh lịch tối ưu):
                  </div>
                  {ratingError && (
                    <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-start space-x-2">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>{ratingError}</span>
                    </div>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <button
                      type="button"
                      disabled={isSavingRating}
                      onClick={() => handleRateCard('forgot')}
                      className="p-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-bold transition-all text-center disabled:opacity-50 cursor-pointer"
                    >
                      <div>Quên rồi</div>
                      <div className="text-[10px] text-rose-400 font-mono mt-0.5">Ôn lại ngày mai (1d)</div>
                    </button>

                    <button
                      type="button"
                      disabled={isSavingRating}
                      onClick={() => handleRateCard('hard')}
                      className="p-3 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold transition-all text-center disabled:opacity-50 cursor-pointer"
                    >
                      <div>Hơi khó</div>
                      <div className="text-[10px] text-amber-400 font-mono mt-0.5">Sau 2–3 ngày</div>
                    </button>

                    <button
                      type="button"
                      disabled={isSavingRating}
                      onClick={() => handleRateCard('good')}
                      className="p-3 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30 text-xs font-bold transition-all text-center disabled:opacity-50 cursor-pointer"
                    >
                      <div>Nhớ tốt</div>
                      <div className="text-[10px] text-sky-400 font-mono mt-0.5">Sau 5–7 ngày</div>
                    </button>

                    <button
                      type="button"
                      disabled={isSavingRating}
                      onClick={() => handleRateCard('mastered')}
                      className="p-3 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold transition-all text-center disabled:opacity-50 cursor-pointer"
                    >
                      <div>Thành thạo</div>
                      <div className="text-[10px] text-emerald-400 font-mono mt-0.5">Sau 14–30 ngày</div>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      )}
    </div>
  );
};

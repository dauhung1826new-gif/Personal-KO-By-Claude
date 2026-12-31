import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  X,
  Loader2,
  AlertCircle,
  RotateCcw,
  CheckCircle2,
  ShieldCheck,
  BookOpen,
  Layers,
  Compass,
  Lightbulb,
  Zap,
  Brain,
  Quote,
} from 'lucide-react';
import { KnowledgeItem } from '../types/index.ts';
import {
  AI_ANALYSIS_CHAR_LIMIT,
  buildDefaultEnrichmentChoices,
  detectMissingAiSections,
  EnrichmentAppendMode,
  EnrichmentMergeChoices,
  EnrichmentSectionMode,
  EnrichmentUiStatus,
  NormalizedEnrichmentResult,
  SectionCoverage,
} from '../utils/aiEnrichment.ts';

interface AiEnrichmentModalProps {
  isOpen: boolean;
  item: KnowledgeItem;
  status: EnrichmentUiStatus;
  errorMessage: string | null;
  isRetryable?: boolean;
  proposal: NormalizedEnrichmentResult | null;
  isSaving: boolean;
  saveError: string | null;
  onRetry: () => void;
  onCancel: () => void;
  onConfirmApply: (
    choices: EnrichmentMergeChoices,
    updateUnderstandingStatus: boolean
  ) => Promise<void>;
}

function renderCoverageBadge(coverage: SectionCoverage) {
  if (coverage.isEmpty) {
    return (
      <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold">
        Đang trống
      </span>
    );
  }
  if (coverage.isPartial) {
    return (
      <span className="text-[10px] px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-semibold">
        Thiếu một phần
      </span>
    );
  }
  return (
    <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
      Đã có nội dung
    </span>
  );
}

export const AiEnrichmentModal: React.FC<AiEnrichmentModalProps> = ({
  isOpen,
  item,
  status,
  errorMessage,
  isRetryable = true,
  proposal,
  isSaving,
  saveError,
  onRetry,
  onCancel,
  onConfirmApply,
}) => {
  const [choices, setChoices] = useState<EnrichmentMergeChoices>({
    level1: 'fill_missing',
    level2: 'fill_missing',
    level3: 'fill_missing',
    actionPlan: 'fill_missing',
    recallCards: 'append',
    quotesAndTags: 'append',
  });
  const [updateUnderstandingStatus, setUpdateUnderstandingStatus] = useState(true);

  useEffect(() => {
    if (isOpen && proposal) {
      setChoices(buildDefaultEnrichmentChoices(item, proposal));
      setUpdateUnderstandingStatus(item.understandingStatus === 'Chưa xem');
    }
  }, [isOpen, proposal, item]);

  if (!isOpen) return null;

  const missingReport = detectMissingAiSections(item);

  const hasAnyChangeSelected =
    choices.level1 !== 'keep' ||
    choices.level2 !== 'keep' ||
    choices.level3 !== 'keep' ||
    choices.actionPlan !== 'keep' ||
    choices.recallCards !== 'keep' ||
    choices.quotesAndTags !== 'keep';

  const handleSelectAllEmpty = () => {
    if (!proposal) return;
    setChoices({
      level1: missingReport.level1.isComplete ? 'keep' : 'fill_missing',
      level2: missingReport.level2.isComplete ? 'keep' : 'fill_missing',
      level3: missingReport.level3.isComplete ? 'keep' : 'fill_missing',
      actionPlan: missingReport.actionPlan.isComplete ? 'keep' : 'fill_missing',
      recallCards: proposal.recallCards.length > 0 ? 'append' : 'keep',
      quotesAndTags:
        proposal.provenanceQuotes.length > 0 || proposal.tags.length > 0
          ? 'append'
          : 'keep',
    });
  };

  const handleKeepAll = () => {
    setChoices({
      level1: 'keep',
      level2: 'keep',
      level3: 'keep',
      actionPlan: 'keep',
      recallCards: 'keep',
      quotesAndTags: 'keep',
    });
  };

  const setSectionMode = (
    key: 'level1' | 'level2' | 'level3' | 'actionPlan',
    mode: EnrichmentSectionMode
  ) => {
    setChoices((prev) => ({ ...prev, [key]: mode }));
  };

  const setAppendMode = (
    key: 'recallCards' | 'quotesAndTags',
    mode: EnrichmentAppendMode
  ) => {
    setChoices((prev) => ({ ...prev, [key]: mode }));
  };

  const statusBadge =
    status === 'analyzing'
      ? {
          label: 'Đang phân tích',
          cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        }
      : status === 'ready_for_confirmation'
      ? {
          label: 'Đã có kết quả chờ xác nhận',
          cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        }
      : status === 'error'
      ? {
          label: 'Phân tích thất bại',
          cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        }
      : {
          label: 'Chưa phân tích',
          cls: 'bg-slate-800 text-slate-300 border-slate-700',
        };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-enrichment-modal-title"
    >
      <div className="relative w-full max-w-4xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl p-5 sm:p-6 space-y-5 my-6 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-start space-x-3">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="ai-enrichment-modal-title"
                  className="text-base sm:text-lg font-bold text-white"
                >
                  Phân Tích & Bổ Sung Tri Thức Bằng AI
                </h2>
                <span
                  className={`text-[11px] px-2.5 py-0.5 rounded-full border font-semibold ${statusBadge.cls}`}
                >
                  {statusBadge.label}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Tài liệu: <strong className="text-slate-200">{item.title}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            aria-label="Đóng cửa sổ bổ sung AI"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ANALYZING STATE */}
        {status === 'analyzing' && (
          <div className="py-10 px-4 text-center space-y-4">
            <Loader2 className="w-9 h-9 text-amber-400 animate-spin mx-auto" />
            <div className="space-y-1.5">
              <p className="text-sm font-bold text-white">
                Đang phân tích dựa trên nội dung gốc (rawContent)...
              </p>
              <p className="text-xs text-slate-400 max-w-lg mx-auto leading-relaxed">
                Hệ thống đang trích xuất 3 cấp độ đọc, trích dẫn nguồn, hành động vi mô và thẻ ôn tập SRS. Dữ liệu hiện tại trong IndexedDB chưa hề thay đổi.
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Hủy bỏ chờ
              </button>
            </div>
          </div>
        )}

        {/* ERROR STATE */}
        {status === 'error' && (
          <div className="space-y-4">
            <div
              role="alert"
              className="p-4 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-xs space-y-2"
            >
              <div className="flex items-start space-x-2.5">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <div className="font-bold text-rose-300">
                    Không thể hoàn tất phân tích AI
                  </div>
                  <p className="leading-relaxed">
                    {errorMessage || 'Đã xảy ra lỗi khi gọi dịch vụ AI.'}
                  </p>
                  <p className="text-[11px] text-amber-300/90">
                    Nội dung gốc, metadata và toàn bộ dữ liệu hiện tại của tài liệu vẫn được bảo toàn nguyên vẹn 100%.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Đóng
              </button>
              {isRetryable && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Thử lại</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* PREVIEW & CONFIRMATION STATE */}
        {status === 'ready_for_confirmation' && proposal && (
          <div className="space-y-5">
            {/* Source grounding & Protected fields notice */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-sky-950/40 border border-sky-500/30 text-sky-200 space-y-1">
                <div className="flex items-center space-x-1.5 font-bold text-sky-300">
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>Phân biệt nguồn gốc & AI suy luận</span>
                </div>
                <p className="text-[11px] leading-relaxed text-sky-200/90">
                  {(item.rawContent || '').trim().length > AI_ANALYSIS_CHAR_LIMIT ? (
                    <>
                      AI đã phân tích{' '}
                      <strong className="text-white">
                        {AI_ANALYSIS_CHAR_LIMIT.toLocaleString('vi-VN')} ký tự đầu tiên
                      </strong>{' '}
                      trong tổng số{' '}
                      <strong className="text-white">
                        {(item.rawContent?.length || 0).toLocaleString('vi-VN')} ký tự
                      </strong>{' '}
                      của Nội dung gốc (toàn bộ nội dung gốc vẫn được giữ nguyên). Các đề xuất bên dưới chưa ghi vào IndexedDB cho đến khi bạn xác nhận.
                    </>
                  ) : (
                    <>
                      Phân tích được tạo từ <strong className="text-white">Nội dung gốc ({item.rawContent?.length || 0} ký tự)</strong>. Các nhận định/tóm tắt bên dưới là đề xuất của AI và chưa ghi vào IndexedDB cho đến khi bạn xác nhận.
                    </>
                  )}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-emerald-200 space-y-1">
                <div className="flex items-center space-x-1.5 font-bold text-emerald-300">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Các trường được bảo vệ tuyệt đối</span>
                </div>
                <p className="text-[11px] leading-relaxed text-emerald-200/90">
                  Giữ nguyên 100%: <strong>Tiêu đề, Tác giả, Lĩnh vực, Nội dung gốc, Ngày nạp, Trạng thái thực hành, Nhật ký thực hành, Thẻ SRS cũ &amp; Liên kết tri thức</strong>.
                </p>
              </div>
            </div>

            {/* Bulk Quick Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs">
              <span className="text-slate-300 font-medium">
                Chọn nhanh cách hợp nhất cho các phần còn trống:
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSelectAllEmpty}
                  disabled={isSaving}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-semibold cursor-pointer disabled:opacity-50"
                >
                  Chấp nhận toàn bộ trường còn trống
                </button>
                <button
                  type="button"
                  onClick={handleKeepAll}
                  disabled={isSaving}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-semibold cursor-pointer disabled:opacity-50"
                >
                  Chỉ giữ nguyên tất cả
                </button>
              </div>
            </div>

            {/* Section 1: Level 1 */}
            <div
              data-testid="enrich-section-level1"
              className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <Layers className="w-4 h-4 text-amber-400" />
                  <span className="text-xs font-bold text-white">
                    1. Cấp 1: Nắm bắt cốt lõi
                  </span>
                  {renderCoverageBadge(missingReport.level1)}
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {(
                    [
                      ['keep', 'Giữ nguyên hiện tại'],
                      ['fill_missing', 'Chỉ điền trường trống'],
                      ['replace', 'Thay thế bằng AI'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={isSaving}
                      onClick={() => setSectionMode('level1', mode)}
                      className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors ${
                        choices.level1 === mode
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800/80 space-y-1">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">
                    Hiện tại (Được bảo vệ nếu chọn Giữ nguyên / Điền trống)
                  </div>
                  <div className="text-slate-300">
                    <span className="text-slate-500">Điểm cốt lõi: </span>
                    {item.level1.singleTakeaway || <em className="text-slate-500">(Trống)</em>}
                  </div>
                  <div className="text-slate-300">
                    <span className="text-slate-500">Luận điểm chính: </span>
                    {item.level1.mainThesis || <em className="text-slate-500">(Trống)</em>}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900 border border-amber-500/20 space-y-1">
                  <div className="text-[10px] font-bold text-amber-400 uppercase">
                    [AI đề xuất] Cấp 1
                  </div>
                  <div className="text-slate-200">
                    <span className="text-amber-300/80">Điểm cốt lõi: </span>
                    {proposal.level1.singleTakeaway || '(Không có)'}
                  </div>
                  <div className="text-slate-200">
                    <span className="text-amber-300/80">Luận điểm chính: </span>
                    {proposal.level1.mainThesis || '(Không có)'}
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: Level 2 */}
            <div
              data-testid="enrich-section-level2"
              className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <Compass className="w-4 h-4 text-amber-400" />
                  <span className="text-xs font-bold text-white">
                    2. Cấp 2: Tóm tắt &amp; Luận điểm then chốt
                  </span>
                  {renderCoverageBadge(missingReport.level2)}
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {(
                    [
                      ['keep', 'Giữ nguyên hiện tại'],
                      ['fill_missing', 'Chỉ điền trường trống'],
                      ['replace', 'Thay thế bằng AI'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={isSaving}
                      onClick={() => setSectionMode('level2', mode)}
                      className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors ${
                        choices.level2 === mode
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 space-y-1">
                <div className="text-[10px] font-bold text-amber-400 uppercase">
                  [AI đề xuất] {proposal.level2.keyPoints.length} luận điểm, {proposal.level2.conceptsAndPrinciples.length} khái niệm
                </div>
                <p className="line-clamp-2 text-slate-200">
                  {proposal.level2.coreSummary || '(Chưa có tóm tắt cốt lõi)'}
                </p>
              </div>
            </div>

            {/* Section 3: Level 3 */}
            <div
              data-testid="enrich-section-level3"
              className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <Lightbulb className="w-4 h-4 text-sky-400" />
                  <span className="text-xs font-bold text-white">
                    3. Cấp 3: Phân tích lập luận &amp; Nhận thức (Facts vs Suy luận AI)
                  </span>
                  {renderCoverageBadge(missingReport.level3)}
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {(
                    [
                      ['keep', 'Giữ nguyên hiện tại'],
                      ['fill_missing', 'Chỉ điền trường trống'],
                      ['replace', 'Thay thế bằng AI'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={isSaving}
                      onClick={() => setSectionMode('level3', mode)}
                      className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors ${
                        choices.level3 === mode
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 space-y-1.5">
                <p className="line-clamp-2 text-slate-200">
                  {proposal.level3.argumentAnalysis || '(Chưa có phân tích lập luận)'}
                </p>
                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-300 border border-blue-500/20">
                    Dữ kiện nguồn: {proposal.level3.epistemicDistinctions.facts.length}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                    Giả thuyết / Quan điểm AI: {proposal.level3.epistemicDistinctions.opinions.length + proposal.level3.epistemicDistinctions.hypotheses.length}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                    Suy luận AI: {proposal.level3.epistemicDistinctions.inferences.length}
                  </span>
                </div>
              </div>
            </div>

            {/* Section 4: Action Plan */}
            <div
              data-testid="enrich-section-actionPlan"
              className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <Zap className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-bold text-white">
                    4. Từ Đọc Đến Làm (Action Plan)
                  </span>
                  {renderCoverageBadge(missingReport.actionPlan)}
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {(
                    [
                      ['keep', 'Giữ nguyên hiện tại'],
                      ['fill_missing', 'Chỉ điền trường trống'],
                      ['replace', 'Thay thế bằng AI'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={isSaving}
                      onClick={() => setSectionMode('actionPlan', mode)}
                      className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors ${
                        choices.actionPlan === mode
                          ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 space-y-1">
                <div>
                  <span className="text-emerald-400 font-semibold">[AI đề xuất] Hành động: </span>
                  {proposal.actionPlan.concreteAction || '(Không có)'}
                </div>
                <div>
                  <span className="text-sky-400 font-semibold">Bản vi mô: </span>
                  {proposal.actionPlan.microVersion || '(Không có)'}
                </div>
                <div className="text-[11px] text-slate-400 pt-0.5">
                  Trạng thái thực hành hiện tại (<strong>{item.actionPlan.practiceStatus}</strong>) và {item.actionPlan.practiceLogs.length} nhật ký thực hành luôn được giữ nguyên.
                </div>
              </div>
            </div>

            {/* Section 5: Recall Cards */}
            <div
              data-testid="enrich-section-recallCards"
              className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <Brain className="w-4 h-4 text-purple-400" />
                  <span className="text-xs font-bold text-white">
                    5. Thẻ ôn tập SRS (Recall Cards)
                  </span>
                  {renderCoverageBadge(missingReport.recallCards)}
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setAppendMode('recallCards', 'keep')}
                    className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors ${
                      choices.recallCards === 'keep'
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    Giữ nguyên hiện tại ({item.recallCards.length} thẻ)
                  </button>
                  <button
                    type="button"
                    disabled={isSaving || proposal.recallCards.length === 0}
                    onClick={() => setAppendMode('recallCards', 'append')}
                    className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors disabled:opacity-50 ${
                      choices.recallCards === 'append'
                        ? 'bg-purple-500 text-white border-purple-400'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    Thêm thẻ mới không trùng (+{proposal.recallCards.length})
                  </button>
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-300 space-y-1">
                <div>
                  Hiện có <strong>{item.recallCards.length}</strong> thẻ cũ (được bảo toàn nguyên vẹn tiến trình SRS). AI đề xuất thêm <strong>{proposal.recallCards.length}</strong> thẻ mới.
                  {proposal.filteredDuplicateCardCount > 0 && (
                    <span className="text-amber-300 ml-1">
                      (Đã tự động loại bỏ {proposal.filteredDuplicateCardCount} thẻ trùng với thẻ hiện có)
                    </span>
                  )}
                </div>
                {proposal.recallCards.slice(0, 3).map((rc, idx) => (
                  <div key={rc.id} className="text-[11px] text-slate-400 truncate">
                    • [Mới #{idx + 1}] {rc.question}
                  </div>
                ))}
              </div>
            </div>

            {/* Section 6: Provenance Quotes & Tags */}
            <div
              data-testid="enrich-section-quotesAndTags"
              className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <Quote className="w-4 h-4 text-sky-400" />
                  <span className="text-xs font-bold text-white">
                    6. Trích dẫn nguyên văn từ nguồn &amp; Từ khóa
                  </span>
                  {renderCoverageBadge(missingReport.quotesAndTags)}
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setAppendMode('quotesAndTags', 'keep')}
                    className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors ${
                      choices.quotesAndTags === 'keep'
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    Giữ nguyên hiện tại
                  </button>
                  <button
                    type="button"
                    disabled={
                      isSaving ||
                      (proposal.provenanceQuotes.length === 0 && proposal.tags.length === 0)
                    }
                    onClick={() => setAppendMode('quotesAndTags', 'append')}
                    className={`px-2.5 py-1 rounded-lg border font-semibold cursor-pointer transition-colors disabled:opacity-50 ${
                      choices.quotesAndTags === 'append'
                        ? 'bg-sky-500 text-slate-950 border-sky-400'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    Bổ sung ({proposal.provenanceQuotes.length} trích dẫn, {proposal.tags.length} thẻ)
                  </button>
                </div>
              </div>
            </div>

            {/* Optional UnderstandingStatus transition when originally 'Chưa xem' */}
            {item.understandingStatus === 'Chưa xem' && (
              <label className="flex items-center space-x-2.5 p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateUnderstandingStatus}
                  onChange={(e) => setUpdateUnderstandingStatus(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-900 text-amber-500 focus:ring-amber-500"
                />
                <span>
                  Chuyển Trạng thái hiểu biết từ <strong className="text-slate-200">'Chưa xem'</strong> sang{' '}
                  <strong className="text-amber-300">'Đã đọc tóm tắt'</strong> nếu có bổ sung Cấp 1–3
                </span>
              </label>
            )}

            {saveError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-xs flex items-start space-x-2"
              >
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{saveError}</span>
              </div>
            )}

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={onCancel}
                disabled={isSaving}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Hủy / Không lưu
              </button>
              <button
                type="button"
                onClick={() => onConfirmApply(choices, updateUnderstandingStatus)}
                disabled={isSaving || !hasAnyChangeSelected}
                className="flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/20 disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang lưu bổ sung...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Xác nhận lưu vào kho tri thức</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

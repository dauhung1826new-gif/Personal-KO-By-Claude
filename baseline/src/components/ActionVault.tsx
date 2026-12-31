import React, { useState, useEffect } from 'react';
import {
  Zap,
  CheckCircle2,
  Clock,
  Filter,
  Plus,
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  History,
  Info,
  Flame,
  Calendar,
  AlertCircle
} from 'lucide-react';
import { KnowledgeItem, PracticeStatus } from '../types/index.ts';
import { StorageMutationResult } from '../storage/types.ts';

interface ActionVaultProps {
  items: KnowledgeItem[];
  onOpenItem: (item: KnowledgeItem) => void;
  onUpdateItem: (
    updated: KnowledgeItem
  ) => Promise<StorageMutationResult<KnowledgeItem> | boolean | void>;
}

export const ActionVault: React.FC<ActionVaultProps> = ({
  items,
  onOpenItem,
  onUpdateItem,
}) => {
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [selectedItemForLog, setSelectedItemForLog] = useState<KnowledgeItem | null>(null);
  const [logText, setLogText] = useState('');
  const [logSuccess, setLogSuccess] = useState<'Tốt' | 'Cần cải thiện' | 'Khó khăn'>('Tốt');
  const [isSavingLog, setIsSavingLog] = useState(false);
  const [logError, setLogError] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Focus Timer for Micro-Action (3 minutes = 180 seconds)
  const [timerItem, setTimerItem] = useState<KnowledgeItem | null>(null);
  const [timeLeft, setTimeLeft] = useState(180);
  const [isTimerRunning, setIsTimerRunning] = useState(false);

  useEffect(() => {
    let interval: any;
    if (isTimerRunning && timeLeft > 0) {
      interval = setInterval(() => setTimeLeft((prev) => prev - 1), 1000);
    } else if (timeLeft === 0 && isTimerRunning) {
      setIsTimerRunning(false);
    }
    return () => clearInterval(interval);
  }, [isTimerRunning, timeLeft]);

  const startTimer = (item: KnowledgeItem) => {
    setTimerItem(item);
    setTimeLeft(180);
    setIsTimerRunning(true);
  };

  const filteredItems = items.filter((item) => {
    if (filterStatus === 'all') return true;
    return item.actionPlan.practiceStatus === filterStatus;
  });

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItemForLog || !logText.trim() || isSavingLog) return;

    setIsSavingLog(true);
    setLogError(null);

    const newLog = {
      id: `log-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      note: logText.trim(),
      successLevel: logSuccess,
    };

    const nextStatus: PracticeStatus =
      selectedItemForLog.actionPlan.practiceStatus === 'Chưa thử'
        ? 'Đã thử một lần'
        : selectedItemForLog.actionPlan.practiceStatus === 'Đã thử một lần'
        ? 'Đang hình thành thói quen'
        : selectedItemForLog.actionPlan.practiceStatus;

    const updated: KnowledgeItem = {
      ...selectedItemForLog,
      actionPlan: {
        ...selectedItemForLog.actionPlan,
        practiceStatus: nextStatus,
        practiceLogs: [newLog, ...selectedItemForLog.actionPlan.practiceLogs],
      },
      understandingStatus:
        selectedItemForLog.understandingStatus === 'Chưa xem' || selectedItemForLog.understandingStatus === 'Đã đọc tóm tắt'
          ? 'Đã áp dụng thực tế'
          : selectedItemForLog.understandingStatus,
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
            : 'Không thể lưu nhật ký thực hành vào IndexedDB. Ghi chú của bạn vẫn được giữ nguyên.';
        setLogError(msg);
        return;
      }
      setSelectedItemForLog(null);
      setLogText('');
      setLogError(null);
    } catch (err: any) {
      setLogError(err?.message || 'Lỗi khi lưu nhật ký thực hành.');
    } finally {
      setIsSavingLog(false);
    }
  };

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <div className="flex items-center space-x-2">
            <Zap className="w-5 h-5 text-amber-400" />
            <h1 className="text-xl sm:text-2xl font-extrabold text-white">
              Kho Nguyên Tắc Sống & Kỹ Năng
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            "Từ điều mình đọc đến điều mình làm" — Không tích lũy lý thuyết suông; biến tri thức thành thói quen thực tế.
          </p>
        </div>

        {/* Filter status */}
        <div className="flex items-center space-x-1.5 bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs">
          <Filter className="w-3.5 h-3.5 text-slate-400" />
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="bg-transparent text-slate-200 focus:outline-none cursor-pointer"
          >
            <option value="all">Tất cả trạng thái ({items.length})</option>
            <option value="Chưa thử">Chưa thử</option>
            <option value="Đã lên kế hoạch">Đã lên kế hoạch</option>
            <option value="Đã thử một lần">Đã thử một lần</option>
            <option value="Đang hình thành thói quen">Đang hình thành thói quen</option>
            <option value="Đã duy trì tương đối ổn định">Đã duy trì ổn định</option>
            <option value="Cần điều chỉnh">Cần điều chỉnh</option>
          </select>
        </div>
      </div>

      {/* 3-Minute Focus Timer Modal if active */}
      {timerItem && (
        <div className="p-5 rounded-2xl bg-gradient-to-r from-amber-500/20 via-slate-900 to-slate-900 border border-amber-500/40 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4 animate-scaleUp">
          <div className="space-y-1">
            <div className="flex items-center space-x-2 text-xs font-bold text-amber-400 uppercase tracking-wider">
              <Clock className="w-4 h-4 animate-spin text-amber-400" />
              <span>Phiên thực hành vi mô 3 phút: {timerItem.title}</span>
            </div>
            <p className="text-xs text-slate-200 font-mono bg-slate-950/70 p-2 rounded-lg border border-slate-800">
              ⚡ {timerItem.actionPlan.microVersion}
            </p>
          </div>

          <div className="flex items-center space-x-3 self-center sm:self-auto">
            <div className="text-3xl font-extrabold text-amber-400 font-mono tracking-wider">
              {formatTimer(timeLeft)}
            </div>
            <button
              onClick={() => setIsTimerRunning(!isTimerRunning)}
              className="p-2.5 rounded-xl bg-amber-500 text-slate-950 hover:bg-amber-400 font-bold"
            >
              {isTimerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>
            <button
              onClick={() => {
                setSelectedItemForLog(timerItem);
                setTimerItem(null);
                setIsTimerRunning(false);
              }}
              className="flex items-center space-x-1 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Hoàn thành & Ghi chú</span>
            </button>
            <button
              onClick={() => {
                setTimerItem(null);
                setIsTimerRunning(false);
              }}
              className="text-xs text-slate-500 hover:text-slate-300"
            >
              Đóng
            </button>
          </div>
        </div>
      )}

      {/* Grid of Action Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filteredItems.map((item) => {
          const plan = item.actionPlan;
          const isPracticed =
            plan.practiceStatus === 'Đã thử một lần' ||
            plan.practiceStatus === 'Đang hình thành thói quen' ||
            plan.practiceStatus === 'Đã duy trì tương đối ổn định';
          const isExpanded = expandedIds.has(item.id);
          const logCount = plan.practiceLogs?.length || 0;

          return (
            <div
              key={item.id}
              className={`rounded-2xl p-4 sm:p-5 border flex flex-col justify-between transition-all shadow-lg min-w-0 break-words ${
                isPracticed
                  ? 'bg-slate-900/90 border-slate-800'
                  : 'bg-slate-900 border-amber-500/30 shadow-amber-500/5'
              }`}
            >
              <div className="space-y-3">
                {/* Status and Domain badge */}
                <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
                  <div className="flex items-center space-x-2">
                    <span className="text-[11px] font-mono text-slate-400">{item.domain}</span>
                    {logCount > 0 && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 font-mono">
                        {logCount} lần làm
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold ${
                      plan.practiceStatus === 'Đã duy trì tương đối ổn định'
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : plan.practiceStatus === 'Đang hình thành thói quen'
                        ? 'bg-sky-500/20 text-sky-400 border border-sky-500/30'
                        : plan.practiceStatus === 'Đã thử một lần'
                        ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
                        : 'bg-amber-500/10 text-amber-300 border border-amber-500/30'
                    }`}
                  >
                    {plan.practiceStatus}
                  </span>
                </div>

                {/* 1. Tên hành động / Tiêu đề */}
                <div>
                  <h3
                    onClick={() => onOpenItem(item)}
                    className="text-sm sm:text-base font-bold text-white hover:text-amber-300 cursor-pointer transition-colors leading-snug"
                  >
                    {item.title}
                  </h3>
                </div>

                {/* 2, 3, 4: Hộp hiển thị 3 yếu tố hành động cốt lõi */}
                <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800/80 space-y-2.5 text-xs">
                  {/* Tình huống kích hoạt ngắn */}
                  <div>
                    <span className="text-amber-400 font-semibold block text-[11px] uppercase tracking-wider mb-0.5">
                      📍 Khi nào kích hoạt:
                    </span>
                    <p className="text-slate-200 line-clamp-2 leading-relaxed">
                      {plan.triggerSituation || 'Chưa đặt tình huống kích hoạt cụ thể.'}
                    </p>
                  </div>

                  {/* Hành động nhỏ có thể thực hiện ngay */}
                  <div className="pt-2 border-t border-slate-800/80">
                    <span className="text-emerald-400 font-semibold block text-[11px] uppercase tracking-wider mb-0.5">
                      ⚡ Hành động 1–3 phút:
                    </span>
                    <p className="text-slate-200 font-mono text-[11px] bg-slate-900/90 p-2 rounded-lg border border-slate-800 line-clamp-2">
                      {plan.microVersion || plan.concreteAction || 'Chưa thiết lập hành vi vi mô.'}
                    </p>
                  </div>

                  {/* Tiêu chí hoàn thành / Dấu hiệu thực hiện */}
                  <div className="pt-2 border-t border-slate-800/80">
                    <span className="text-sky-400 font-semibold block text-[11px] uppercase tracking-wider mb-0.5">
                      🎯 Tiêu chí hoàn thành:
                    </span>
                    <p className="text-slate-300 text-[11px] line-clamp-2">
                      {plan.verificationSign || 'Đã áp dụng trọn vẹn trong ngày.'}
                    </p>
                  </div>
                </div>

                {/* Vùng mở rộng / thu gọn chi tiết & lịch sử */}
                <button
                  type="button"
                  onClick={() => toggleExpand(item.id)}
                  className="w-full flex items-center justify-between py-1.5 px-3 rounded-xl bg-slate-950/50 hover:bg-slate-950 text-slate-400 hover:text-slate-200 text-[11px] font-medium border border-slate-800/60 transition-all cursor-pointer"
                >
                  <span className="flex items-center space-x-1.5">
                    <History className="w-3.5 h-3.5 text-amber-400" />
                    <span>{isExpanded ? 'Thu gọn chi tiết & lịch sử' : 'Xem quan điểm & lịch sử thực hành'}</span>
                  </span>
                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>

                {isExpanded && (
                  <div className="space-y-2.5 p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 text-xs animate-fadeIn">
                    {/* Quan điểm cốt lõi */}
                    {plan.corePerspective && (
                      <div>
                        <span className="text-slate-400 font-semibold block text-[11px] mb-0.5">
                          💡 Quan điểm cốt lõi:
                        </span>
                        <p className="text-slate-300 italic text-[11px] leading-relaxed">
                          "{plan.corePerspective}"
                        </p>
                      </div>
                    )}

                    {/* Ý nghĩa thực tế */}
                    {plan.practicalSignificance && (
                      <div className="pt-2 border-t border-slate-800/60">
                        <span className="text-slate-400 font-semibold block text-[11px] mb-0.5">
                          🔍 Ý nghĩa thực tế:
                        </span>
                        <p className="text-slate-300 text-[11px] leading-relaxed">
                          {plan.practicalSignificance}
                        </p>
                      </div>
                    )}

                    {/* Câu hỏi phản tư */}
                    {plan.reflectionPrompt && (
                      <div className="pt-2 border-t border-slate-800/60">
                        <span className="text-slate-400 font-semibold block text-[11px] mb-0.5">
                          ❓ Câu hỏi tự đánh giá sau khi làm:
                        </span>
                        <p className="text-amber-300/90 text-[11px] leading-relaxed">
                          {plan.reflectionPrompt}
                        </p>
                      </div>
                    )}

                    {/* Toàn bộ danh sách lịch sử thực hành */}
                    <div className="pt-2 border-t border-slate-800/60">
                      <span className="text-slate-400 font-semibold block text-[11px] mb-1.5">
                        📜 Nhật ký các lần thực hành ({logCount}):
                      </span>
                      {logCount === 0 ? (
                        <p className="text-[11px] text-slate-500 italic">Chưa có nhật ký nào. Hãy bấm "Chạy Timer" hoặc "Ghi nhận" bên dưới.</p>
                      ) : (
                        <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                          {plan.practiceLogs.map((log) => (
                            <div
                              key={log.id}
                              className="p-2 rounded-lg bg-slate-900 border border-slate-800/80 text-[11px] flex flex-col gap-0.5"
                            >
                              <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                                <span>{log.date}</span>
                                <span
                                  className={`px-1.5 py-0.2 rounded font-semibold ${
                                    log.successLevel === 'Tốt'
                                      ? 'text-emerald-400 bg-emerald-500/10'
                                      : log.successLevel === 'Cần cải thiện'
                                      ? 'text-amber-400 bg-amber-500/10'
                                      : 'text-rose-400 bg-rose-500/10'
                                  }`}
                                >
                                  {log.successLevel}
                                </span>
                              </div>
                              <p className="text-slate-200 mt-0.5">{log.note}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Actions footer */}
              <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => startTimer(item)}
                  className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-semibold cursor-pointer transition-all"
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Timer 3p</span>
                </button>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setSelectedItemForLog(item)}
                    className="flex items-center space-x-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 cursor-pointer transition-all"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Ghi nhận</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenItem(item)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer transition-all"
                    title="Xem chi tiết tài liệu"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal to add reflection log */}
      {selectedItemForLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="relative w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Ghi Nhận Thực Hành: {selectedItemForLog.title}</span>
            </h3>

            <form onSubmit={handleSaveLog} className="space-y-3 text-xs">
              {logError && (
                <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-rose-200 flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{logError}</span>
                </div>
              )}
              <div>
                <label className="text-slate-400 mb-1 block">
                  Bạn đã áp dụng ra sao? Cảm nhận và kết quả thực tế:
                </label>
                <textarea
                  rows={3}
                  value={logText}
                  onChange={(e) => setLogText(e.target.value)}
                  placeholder="Ví dụ: Đã để điện thoại ở phòng khác lúc 9h sáng, hoàn thành xong bài viết mà không bị ngắt quãng..."
                  className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-200 focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>

              <div>
                <label className="text-slate-400 mb-1 block">Tự đánh giá mức độ hiệu quả:</label>
                <div className="flex space-x-2">
                  {(['Tốt', 'Cần cải thiện', 'Khó khăn'] as const).map((lvl) => (
                    <button
                      type="button"
                      key={lvl}
                      disabled={isSavingLog}
                      onClick={() => setLogSuccess(lvl)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-medium disabled:opacity-50 ${
                        logSuccess === lvl
                          ? 'bg-emerald-500 text-slate-950 font-bold'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  disabled={isSavingLog}
                  onClick={() => {
                    setSelectedItemForLog(null);
                    setLogError(null);
                  }}
                  className="px-3 py-1.5 rounded-lg text-slate-400 hover:text-white disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSavingLog}
                  className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold disabled:opacity-50 cursor-pointer"
                >
                  {isSavingLog ? 'Đang lưu...' : 'Lưu Nhật Ký'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

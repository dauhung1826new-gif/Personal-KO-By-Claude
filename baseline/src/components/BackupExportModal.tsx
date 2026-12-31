import React, { useState, useRef } from 'react';
import {
  X,
  Download,
  Upload,
  FileCode,
  FileText,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Database,
  ShieldAlert,
  GitMerge,
  Trash2
} from 'lucide-react';
import {
  storageRepository,
  validateKnowledgeBackupStrict,
} from '../storage/index.ts';
import {
  downloadBackupBundleAsJson,
  downloadKnowledgeAsMarkdown,
} from '../utils/storage.ts';
import { INITIAL_KNOWLEDGE_ITEMS } from '../data/initialKnowledge.ts';
import { KnowledgeItem, KnowledgeLink } from '../types/index.ts';
import { ConfirmModal } from './ConfirmModal.tsx';

interface BackupExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDataReload: () => Promise<void> | void;
  itemCount: number;
  linkCount: number;
}

interface PendingBackupData {
  fileName: string;
  itemCount: number;
  linkCount: number;
  orphanLinkCount: number;
  data: {
    items: KnowledgeItem[];
    links: KnowledgeLink[];
  };
}

export const BackupExportModal: React.FC<BackupExportModalProps> = ({
  isOpen,
  onClose,
  onDataReload,
  itemCount,
  linkCount,
}) => {
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [pendingBackup, setPendingBackup] = useState<PendingBackupData | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleExportJson = async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    try {
      const res = await storageRepository.exportData();
      if (!res.success || !res.data) {
        setFeedback({
          type: 'error',
          text: res.error || 'Không thể xuất tệp sao lưu JSON từ IndexedDB.',
        });
        return;
      }
      downloadBackupBundleAsJson(res.data);
      setFeedback({
        type: 'success',
        text: `Đã xuất bản sao lưu JSON v1.0 (${res.data.itemCount} tài liệu, ${res.data.linkCount} liên kết).`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Lỗi khi xuất bản sao lưu JSON.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleExportMarkdown = async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    try {
      const res = await storageRepository.loadSnapshot();
      if (!res.success || !res.data) {
        setFeedback({
          type: 'error',
          text: res.error || 'Không thể đọc dữ liệu để xuất Markdown.',
        });
        return;
      }
      downloadKnowledgeAsMarkdown(res.data.items, res.data.links);
      setFeedback({
        type: 'success',
        text: `Đã xuất tài liệu Markdown (${res.data.items.length} tài liệu).`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Lỗi khi xuất tệp Markdown.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || isProcessing) return;

    // Reset input so the same file can be selected again if needed
    e.target.value = '';

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      const validation = validateKnowledgeBackupStrict(content, {
        allowOrphanLinks: true,
      });
      if (!validation.valid || !validation.data) {
        setFeedback({
          type: 'error',
          text: validation.error || 'Tệp sao lưu không đúng định dạng. Dữ liệu hiện tại không thay đổi.',
        });
        setPendingBackup(null);
        return;
      }

      // Valid structure: show explicit confirmation dialog first, do NOT write yet
      setPendingBackup({
        fileName: file.name,
        itemCount: validation.itemCount,
        linkCount: validation.linkCount,
        orphanLinkCount: validation.orphanLinkIds?.length ?? 0,
        data: validation.data,
      });
      setFeedback(null);
    };
    reader.onerror = () => {
      setFeedback({
        type: 'error',
        text: 'Lỗi khi đọc tệp từ thiết bị. Dữ liệu hiện tại không thay đổi.',
      });
    };
    reader.readAsText(file);
  };

  const handleConfirmOverwrite = async () => {
    if (!pendingBackup || isProcessing) return;
    setIsProcessing(true);
    try {
      const res = await storageRepository.replaceAll(
        pendingBackup.data.items,
        pendingBackup.data.links
      );
      if (res.success && res.data) {
        await onDataReload();
        setFeedback({
          type: 'success',
          text: `Đã khôi phục thành công ${res.data.itemsCount} tài liệu và ${res.data.linksCount} liên kết!`,
        });
        setPendingBackup(null);
      } else {
        setFeedback({
          type: 'error',
          text: res.error || 'Không thể ghi đè dữ liệu vào IndexedDB.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Lỗi khi ghi đè dữ liệu sao lưu.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmMerge = async () => {
    if (!pendingBackup || isProcessing) return;
    setIsProcessing(true);
    try {
      const res = await storageRepository.merge(
        pendingBackup.data.items,
        pendingBackup.data.links
      );
      if (res.success && res.data) {
        await onDataReload();
        const skippedNote =
          (res.data.skippedLinksCount ?? 0) > 0
            ? ` (Đã tự động bỏ qua ${res.data.skippedLinksCount} liên kết không hợp lệ/trùng lặp để tránh dữ liệu mồ côi.)`
            : '';
        setFeedback({
          type: 'success',
          text: `Đã gộp thành công ${res.data.addedItemsCount} tài liệu mới và ${res.data.addedLinksCount} liên kết mới! Dữ liệu cũ được giữ nguyên.${skippedNote}`,
        });
        setPendingBackup(null);
      } else {
        setFeedback({
          type: 'error',
          text: res.error || 'Không thể gộp dữ liệu vào IndexedDB.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Lỗi khi gộp dữ liệu sao lưu.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCancelImport = () => {
    if (isProcessing) return;
    setPendingBackup(null);
    setFeedback({
      type: 'info',
      text: 'Đã hủy thao tác nhập tệp. Toàn bộ dữ liệu hiện tại được giữ nguyên 100%.',
    });
  };

  const executeReset = async (backupExported: boolean) => {
    setIsProcessing(true);
    try {
      const res = await storageRepository.resetToInitial();
      if (!res.success) {
        setShowResetConfirm(false);
        setFeedback({
          type: 'error',
          text: res.error || 'Không thể khôi phục về dữ liệu mẫu ban đầu.',
        });
        return;
      }
      await onDataReload();
      setShowResetConfirm(false);
      setFeedback({
        type: 'success',
        text: backupExported
          ? 'Đã xuất tệp sao lưu JSON và khôi phục thành công về kho dữ liệu mẫu ban đầu!'
          : 'Đã khôi phục thành công về kho dữ liệu mẫu chuẩn ban đầu!',
      });
    } catch (err: any) {
      setShowResetConfirm(false);
      setFeedback({
        type: 'error',
        text: err?.message || 'Lỗi khi khôi phục dữ liệu mẫu.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleBackupThenReset = async () => {
    if (isProcessing) return;
    setIsProcessing(true);
    try {
      const exportRes = await storageRepository.exportData();
      if (!exportRes.success || !exportRes.data) {
        setShowResetConfirm(false);
        setFeedback({
          type: 'error',
          text:
            exportRes.error ||
            'Không thể xuất bản sao lưu JSON trước khi Reset. Thao tác Reset đã bị hủy để bảo vệ dữ liệu hiện tại.',
        });
        setIsProcessing(false);
        return;
      }
      downloadBackupBundleAsJson(exportRes.data);
    } catch (err: any) {
      setShowResetConfirm(false);
      setFeedback({
        type: 'error',
        text: `Không thể xuất tệp sao lưu JSON (${err?.message || 'lỗi trình duyệt'}). Thao tác Reset đã bị hủy để bảo vệ dữ liệu hiện tại.`,
      });
      setIsProcessing(false);
      return;
    }
    await executeReset(true);
  };

  const handleResetData = () => {
    if (isProcessing) return;
    setShowResetConfirm(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="relative w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 p-6 shadow-2xl space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center space-x-2">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Sao Lưu & Xuất Dữ Liệu</h3>
              <p className="text-xs text-slate-400">
                Toàn quyền sở hữu dữ liệu cá nhân — Lưu trữ cục bộ IndexedDB an toàn
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="p-1 rounded-lg text-slate-400 hover:text-white disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Current status summary */}
        <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
          <span className="text-slate-400">Kho lưu trữ IndexedDB:</span>
          <span className="font-mono text-amber-400 font-semibold">
            {itemCount} tài liệu • {linkCount} liên kết tri thức
          </span>
        </div>

        {/* Feedback message */}
        {feedback && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-center space-x-2 animate-fadeIn ${
              feedback.type === 'success'
                ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                : feedback.type === 'info'
                ? 'bg-sky-950/40 border-sky-500/30 text-sky-300'
                : 'bg-rose-950/40 border-rose-500/30 text-rose-300'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : feedback.type === 'info' ? (
              <AlertCircle className="w-4 h-4 text-sky-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Export Options */}
        <div className="space-y-3">
          <div className="text-xs font-bold text-slate-300 uppercase tracking-wider">
            1. Xuất dữ liệu ra máy tính:
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={isProcessing}
              onClick={handleExportJson}
              className="p-3.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/40 text-left space-y-1 transition-all group disabled:opacity-50 cursor-pointer"
            >
              <div className="flex items-center space-x-1.5 text-xs font-bold text-white group-hover:text-amber-400">
                <FileCode className="w-4 h-4 text-amber-400" />
                <span>Tệp JSON sao lưu</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-tight">
                Xuất trọn vẹn toàn bộ cấu trúc v1.0 để khôi phục sau này.
              </p>
            </button>

            <button
              type="button"
              disabled={isProcessing}
              onClick={handleExportMarkdown}
              className="p-3.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-sky-500/40 text-left space-y-1 transition-all group disabled:opacity-50 cursor-pointer"
            >
              <div className="flex items-center space-x-1.5 text-xs font-bold text-white group-hover:text-sky-400">
                <FileText className="w-4 h-4 text-sky-400" />
                <span>Tệp Markdown (.md)</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-tight">
                Tài liệu đọc hoàn chỉnh, tương thích Obsidian, Notion.
              </p>
            </button>
          </div>
        </div>

        {/* Import & Restore Section with Safe Confirmation */}
        <div className="space-y-3 pt-2 border-t border-slate-800">
          <div className="text-xs font-bold text-slate-300 uppercase tracking-wider">
            2. Khôi phục từ bản sao lưu JSON:
          </div>

          {pendingBackup ? (
            /* Explicit Confirmation Dialog before Writing */
            <div className="p-4 rounded-xl bg-slate-950 border border-amber-500/40 space-y-3 animate-fadeIn">
              <div className="flex items-start space-x-2.5 text-amber-300 text-xs">
                <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block text-sm text-white">Xác Nhận Nhập Dữ Liệu Sao Lưu</span>
                  <p className="text-slate-300 mt-0.5">
                    Tệp: <span className="font-mono text-amber-300">{pendingBackup.fileName}</span>
                  </p>
                </div>
              </div>

              {/* Data comparison */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-slate-400 block text-[11px]">Kho hiện tại:</span>
                  <span className="font-bold text-white font-mono">{itemCount} tài liệu</span>
                  <span className="text-slate-500 text-[11px] block">{linkCount} liên kết</span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                  <span className="text-amber-400 block text-[11px]">Trong tệp sao lưu:</span>
                  <span className="font-bold text-amber-300 font-mono">{pendingBackup.itemCount} tài liệu</span>
                  <span className="text-amber-400/80 text-[11px] block">{pendingBackup.linkCount} liên kết</span>
                </div>
              </div>

              {pendingBackup.orphanLinkCount > 0 && (
                <p className="text-[11px] text-amber-300/90 leading-relaxed">
                  Lưu ý: Có {pendingBackup.orphanLinkCount} liên kết tham chiếu tới tài liệu không nằm trong tệp sao lưu; cấu trúc gốc vẫn được bảo toàn.
                </p>
              )}

              <p className="text-[11px] text-slate-400 leading-relaxed">
                Hãy chọn phương thức xử lý an toàn bên dưới. Thao tác "Ghi đè" sẽ thay thế hoàn toàn các tài liệu hiện có trong trình duyệt.
              </p>

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleConfirmMerge}
                  className="flex-1 flex items-center justify-center space-x-1.5 py-2 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-all shadow-md disabled:opacity-50 cursor-pointer"
                  title="Giữ nguyên kho hiện có, chỉ thêm các tài liệu mới chưa có"
                >
                  <GitMerge className="w-3.5 h-3.5" />
                  <span>{isProcessing ? 'Đang xử lý...' : 'Gộp vào kho (An toàn)'}</span>
                </button>

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleConfirmOverwrite}
                  className="flex-1 flex items-center justify-center space-x-1.5 py-2 px-3 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 font-bold text-xs transition-all disabled:opacity-50 cursor-pointer"
                  title="Xóa dữ liệu hiện có và thay thế bằng nội dung tệp sao lưu"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isProcessing ? 'Đang xử lý...' : 'Ghi đè toàn bộ'}</span>
                </button>

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleCancelImport}
                  className="py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold disabled:opacity-50"
                >
                  Hủy
                </button>
              </div>
            </div>
          ) : (
            /* File Selector */
            <label
              className={`flex items-center justify-center space-x-2 p-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-dashed border-slate-700 hover:border-amber-500/50 cursor-pointer text-xs text-slate-300 transition-all ${
                isProcessing ? 'opacity-50 pointer-events-none' : ''
              }`}
            >
              <Upload className="w-4 h-4 text-amber-400" />
              <span>Chọn tệp sao lưu JSON (.json) để nhập</span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          )}
        </div>

        {/* Reset to initial seeds */}
        <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs">
          <span className="text-slate-500">Khôi phục về dữ liệu mẫu gốc:</span>
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleResetData}
            className="flex items-center space-x-1 text-rose-400 hover:text-rose-300 font-semibold p-1 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset dữ liệu mẫu</span>
          </button>
        </div>
      </div>

      <ConfirmModal
        isOpen={showResetConfirm}
        title="Xác nhận khôi phục dữ liệu mẫu"
        message={`Thao tác này sẽ thay thế toàn bộ ${itemCount} tài liệu và ${linkCount} liên kết hiện tại bằng bộ dữ liệu mẫu ban đầu (${INITIAL_KNOWLEDGE_ITEMS.length} tài liệu đa ngành).`}
        detail="Khuyến nghị xuất tệp sao lưu JSON trước khi Reset để tránh mất các tài liệu và ghi chú bạn đã tạo."
        variant="danger"
        confirmLabel="Bỏ qua sao lưu & Reset"
        cancelLabel="Hủy"
        isConfirming={isProcessing}
        secondaryAction={{
          label: 'Xuất Backup JSON rồi Reset',
          onClick: handleBackupThenReset,
          variant: 'primary',
          icon: <Download className="w-3.5 h-3.5" />,
        }}
        onConfirm={() => executeReset(false)}
        onCancel={() => {
          if (isProcessing) return;
          setShowResetConfirm(false);
          setFeedback({
            type: 'info',
            text: 'Đã hủy thao tác Reset. Toàn bộ dữ liệu hiện tại được giữ nguyên.',
          });
        }}
      />
    </div>
  );
};


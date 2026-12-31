import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { StorageStatusSnapshot } from '../storage/types.ts';
import { storageRepository } from '../storage/index.ts';
import { INITIAL_KNOWLEDGE_ITEMS } from '../data/initialKnowledge.ts';
import { downloadBackupBundleAsJson } from '../utils/storage.ts';
import { ConfirmModal } from './ConfirmModal.tsx';

export type StorageStartupPhase =
  | 'initializing'
  | 'migrating'
  | 'verifying'
  | 'ready'
  | 'recovery';

interface StorageRecoveryModalProps {
  phase: StorageStartupPhase;
  status: StorageStatusSnapshot | null;
  onRecovered: () => Promise<void>;
}

export const StorageRecoveryModal: React.FC<StorageRecoveryModalProps> = ({
  phase,
  status,
  onRecovered,
}) => {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (phase === 'ready') return null;

  // Startup Loading / Migration Gate
  if (phase === 'initializing' || phase === 'migrating' || phase === 'verifying') {
    const title =
      phase === 'initializing'
        ? 'Đang mở kho lưu trữ IndexedDB...'
        : phase === 'migrating'
        ? 'Đang chuyển đổi dữ liệu sang IndexedDB...'
        : 'Đang xác minh toàn vẹn dữ liệu (Checksum)...';

    const subtitle =
      phase === 'initializing'
        ? 'Kiểm tra kết nối và cấu trúc cơ sở dữ liệu cục bộ pkos_db_v1.'
        : phase === 'migrating'
        ? 'Đang sao chép an toàn tài liệu, liên kết, thẻ ôn tập và nhật ký thực hành.'
        : 'Đang đối chiếu số lượng bản ghi và mã kiểm tra SHA-256 trước khi kích hoạt ứng dụng.';

    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-7 shadow-2xl text-center space-y-5 animate-fadeIn">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 mx-auto flex items-center justify-center">
            <Loader2 className="w-7 h-7 animate-spin" />
          </div>
          <div className="space-y-2">
            <h1 className="text-base sm:text-lg font-bold text-white">{title}</h1>
            <p className="text-xs text-slate-400 leading-relaxed">{subtitle}</p>
          </div>
          <div className="text-[11px] text-slate-500 font-mono bg-slate-950 border border-slate-800 rounded-xl px-3 py-2">
            Personal Knowledge OS • Bảo vệ dữ liệu khởi động an toàn
          </div>
        </div>
      </div>
    );
  }

  // Safe Recovery Mode UI
  const handleRetryConnection = async () => {
    if (busyAction) return;
    setBusyAction('retry');
    setFeedback(null);
    try {
      const nextStatus = await storageRepository.reinitializeConnection();
      if (!nextStatus.recoveryMode) {
        await onRecovered();
      } else {
        setFeedback({
          type: 'error',
          text:
            nextStatus.recoveryReason ||
            'Vẫn chưa thể kết nối lại IndexedDB an toàn. Hãy thử xuất sao lưu JSON khẩn cấp.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Lỗi không xác định khi thử kết nối lại IndexedDB.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleEmergencyExport = async (): Promise<boolean> => {
    if (busyAction) return false;
    setBusyAction('export');
    setFeedback(null);
    try {
      const res = await storageRepository.exportEmergencyBackup();
      if (!res.success || !res.data) {
        setFeedback({
          type: 'error',
          text:
            res.error ||
            'Không thể đọc dữ liệu để xuất sao lưu khẩn cấp.',
        });
        return false;
      }

      downloadBackupBundleAsJson(
        res.data.bundle,
        'personal-knowledge-os-emergency-backup'
      );
      setFeedback({
        type: 'success',
        text:
          res.data.source === 'indexedDB'
            ? `Đã xuất bản sao lưu khẩn cấp (${res.data.bundle.itemCount} tài liệu, ${res.data.bundle.linkCount} liên kết) từ IndexedDB.`
            : `Đã xuất bản sao lưu khẩn cấp (${res.data.bundle.itemCount} tài liệu, ${res.data.bundle.linkCount} liên kết) từ bản chụp localStorage chỉ đọc.`,
      });
      return true;
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Không thể tải xuống tệp sao lưu khẩn cấp.',
      });
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || busyAction) return;

    setBusyAction('restore');
    setFeedback(null);

    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const jsonString = String(ev.target?.result ?? '');
        const res = await storageRepository.recoverFromBackupJson(jsonString);
        if (!res.success || !res.data) {
          setFeedback({
            type: 'error',
            text:
              res.error ||
              'Tệp sao lưu JSON không hợp lệ hoặc không thể ghi vào IndexedDB.',
          });
          return;
        }
        await onRecovered();
      } catch (err: any) {
        setFeedback({
          type: 'error',
          text: err?.message || 'Lỗi không xác định khi khôi phục từ tệp JSON.',
        });
      } finally {
        setBusyAction(null);
      }
    };
    reader.onerror = () => {
      setBusyAction(null);
      setFeedback({
        type: 'error',
        text: 'Không thể đọc tệp từ thiết bị.',
      });
    };
    reader.readAsText(file);
  };

  const executeReset = async () => {
    setBusyAction('reset');
    setFeedback(null);
    try {
      const res = await storageRepository.recoverResetToInitial();
      setShowResetConfirm(false);
      if (!res.success) {
        setFeedback({
          type: 'error',
          text: res.error || 'Không thể khôi phục dữ liệu mẫu vào IndexedDB.',
        });
        return;
      }
      await onRecovered();
    } catch (err: any) {
      setShowResetConfirm(false);
      setFeedback({
        type: 'error',
        text: err?.message || 'Lỗi khi khôi phục dữ liệu mẫu.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleBackupThenReset = async () => {
    const res = await storageRepository.exportEmergencyBackup();
    if (!res.success || !res.data) {
      setShowResetConfirm(false);
      setFeedback({
        type: 'error',
        text:
          res.error ||
          'Không thể xuất bản sao lưu khẩn cấp trước khi Reset. Thao tác Reset đã bị hủy để bảo vệ dữ liệu.',
      });
      return;
    }
    try {
      downloadBackupBundleAsJson(
        res.data.bundle,
        'personal-knowledge-os-emergency-backup'
      );
    } catch (err: any) {
      setShowResetConfirm(false);
      setFeedback({
        type: 'error',
        text: `Không thể tải tệp sao lưu JSON (${err?.message || 'lỗi trình duyệt'}). Thao tác Reset đã bị hủy.`,
      });
      return;
    }
    await executeReset();
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-2xl bg-slate-900 border border-rose-500/40 p-6 sm:p-7 shadow-2xl space-y-5 animate-fadeIn">
        <div className="flex items-start space-x-3 border-b border-slate-800 pb-4">
          <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 shrink-0">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base sm:text-lg font-extrabold text-white">
                Chế Độ Khôi Phục An Toàn (Safe Recovery Mode)
              </h1>
              {status?.recoveryErrorCode && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-rose-950 border border-rose-500/30 text-rose-300">
                  {status.recoveryErrorCode}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Ứng dụng tạm khóa ghi dữ liệu mới để ngăn phân kỳ hoặc mất mát tri thức. Hệ thống{' '}
              <strong className="text-amber-300">không tự động ghi ngược vào localStorage</strong>{' '}
              và không ghi đè dữ liệu hiện có.
            </p>
          </div>
        </div>

        {/* Technical error reason */}
        <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-xs">
          <div className="font-bold text-rose-300 flex items-center space-x-1.5">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>Nguyên nhân phát hiện:</span>
          </div>
          <p className="text-slate-300 leading-relaxed">
            {status?.recoveryReason ||
              'Không thể truy cập hoặc xác minh cơ sở dữ liệu IndexedDB.'}
          </p>
          <div className="flex flex-wrap gap-3 pt-1 text-[11px] font-mono text-slate-400 border-t border-slate-800/80">
            <span>Authority: {status?.authorityMarker || 'chưa chuyển'}</span>
            <span>•</span>
            <span>IDB khả dụng: {status?.idbAvailable ? 'Có' : 'Không'}</span>
            <span>•</span>
            <span>
              Snapshot legacy: {status?.hasLegacyLocalStorageData ? 'Có sẵn (chỉ đọc)' : 'Không'}
            </span>
          </div>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-start space-x-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                : feedback.type === 'info'
                ? 'bg-sky-950/40 border-sky-500/30 text-sky-300'
                : 'bg-rose-950/40 border-rose-500/30 text-rose-300'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            )}
            <span className="leading-relaxed">{feedback.text}</span>
          </div>
        )}

        {/* Recovery Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleRetryConnection}
            className="flex items-center justify-center space-x-2 p-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition-all disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`w-4 h-4 ${busyAction === 'retry' ? 'animate-spin' : ''}`}
            />
            <span>
              {busyAction === 'retry' ? 'Đang thử lại...' : 'Thử kết nối lại IndexedDB'}
            </span>
          </button>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleEmergencyExport}
            className="flex items-center justify-center space-x-2 p-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-bold transition-all disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>
              {busyAction === 'export' ? 'Đang xuất JSON...' : 'Xuất Backup JSON khẩn cấp'}
            </span>
          </button>

          <label
            className={`flex items-center justify-center space-x-2 p-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 font-semibold transition-all cursor-pointer ${
              busyAction !== null ? 'opacity-50 pointer-events-none' : ''
            }`}
          >
            <Upload className="w-4 h-4 text-sky-400" />
            <span>
              {busyAction === 'restore' ? 'Đang khôi phục...' : 'Khôi phục từ tệp JSON v1.0'}
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={handleRestoreFileChange}
              className="hidden"
            />
          </label>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => setShowResetConfirm(true)}
            className="flex items-center justify-center space-x-2 p-3.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 font-semibold transition-all disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Khôi phục dữ liệu mẫu</span>
          </button>
        </div>

        <div className="flex items-center space-x-2 text-[11px] text-slate-400 pt-1 border-t border-slate-800">
          <Database className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span>
            Mẹo: Nếu bạn vừa mở nhiều tab hoặc chế độ riêng tư, hãy đóng bớt tab khác rồi bấm "Thử kết nối lại IndexedDB".
          </span>
        </div>
      </div>

      <ConfirmModal
        isOpen={showResetConfirm}
        title="Xác nhận khôi phục về dữ liệu mẫu"
        message={`Thao tác này sẽ ghi đè kho lưu trữ IndexedDB bằng bộ dữ liệu mẫu ban đầu (${INITIAL_KNOWLEDGE_ITEMS.length} tài liệu đa ngành).`}
        detail="Khuyến nghị xuất tệp Backup JSON khẩn cấp trước khi Reset để bảo toàn dữ liệu hiện có."
        variant="danger"
        confirmLabel="Bỏ qua sao lưu & Reset"
        cancelLabel="Hủy"
        isConfirming={busyAction === 'reset'}
        secondaryAction={{
          label: 'Xuất Backup JSON rồi Reset',
          onClick: handleBackupThenReset,
          variant: 'primary',
          icon: <Download className="w-3.5 h-3.5" />,
        }}
        onConfirm={executeReset}
        onCancel={() => setShowResetConfirm(false)}
      />
    </div>
  );
};

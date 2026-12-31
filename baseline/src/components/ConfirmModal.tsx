import React, { useEffect } from 'react';
import { AlertTriangle, Info, X } from 'lucide-react';

export interface ConfirmModalAction {
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  icon?: React.ReactNode;
}

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  detail?: string;
  variant?: 'danger' | 'warning' | 'info';
  confirmLabel?: string;
  cancelLabel?: string;
  isConfirming?: boolean;
  secondaryAction?: ConfirmModalAction;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  title,
  message,
  detail,
  variant = 'warning',
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Hủy',
  isConfirming = false,
  secondaryAction,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isConfirming) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isConfirming, onCancel]);

  if (!isOpen) return null;

  const iconStyles =
    variant === 'danger'
      ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
      : variant === 'warning'
      ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
      : 'bg-sky-500/10 text-sky-400 border-sky-500/30';

  const confirmBtnStyles =
    variant === 'danger'
      ? 'bg-rose-500 hover:bg-rose-400 text-white shadow-rose-500/20'
      : variant === 'warning'
      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-500/20'
      : 'bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-sky-500/20';

  const secondaryBtnStyles =
    secondaryAction?.variant === 'primary'
      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold'
      : secondaryAction?.variant === 'danger'
      ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 font-semibold'
      : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-semibold';

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={() => {
        if (!isConfirming) onCancel();
      }}
    >
      <div
        className="relative w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-5 sm:p-6 shadow-2xl space-y-4 animate-scaleUp"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start space-x-3">
            <div className={`p-2 rounded-xl border shrink-0 ${iconStyles}`}>
              {variant === 'info' ? (
                <Info className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 id="confirm-modal-title" className="text-sm sm:text-base font-bold text-white">
                {title}
              </h3>
              <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">{message}</p>
              {detail && (
                <p className="text-[11px] text-slate-400 mt-2 p-2.5 rounded-xl bg-slate-950 border border-slate-800 leading-relaxed">
                  {detail}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={isConfirming}
            onClick={onCancel}
            aria-label="Đóng hộp thoại xác nhận"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-end gap-2 pt-3 border-t border-slate-800">
          {secondaryAction && (
            <button
              type="button"
              disabled={isConfirming}
              onClick={secondaryAction.onClick}
              className={`flex items-center justify-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs transition-all cursor-pointer disabled:opacity-50 ${secondaryBtnStyles}`}
            >
              {secondaryAction.icon}
              <span>{secondaryAction.label}</span>
            </button>
          )}

          <button
            type="button"
            disabled={isConfirming}
            onClick={onCancel}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            disabled={isConfirming}
            onClick={onConfirm}
            className={`px-4 py-2 rounded-xl text-xs font-bold shadow-md transition-all cursor-pointer disabled:opacity-50 ${confirmBtnStyles}`}
          >
            {isConfirming ? 'Đang xử lý...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

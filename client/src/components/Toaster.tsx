import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface ToasterProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

export const Toaster: React.FC<ToasterProps> = ({ toasts, onDismiss }) => {
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom))] lg:bottom-5 right-0 lg:right-5 z-[100] flex flex-col gap-2.5 w-full max-w-sm pointer-events-none px-4 sm:px-0"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const isSuccess = toast.type === 'success';
          const isError = toast.type === 'error';

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              role="status"
              className={`pointer-events-auto rounded-xl px-4 py-3 shadow-[0_4px_16px_rgba(0,0,0,0.16)] border flex items-start gap-3 text-sm ${
                isError
                  ? 'bg-[#FCE8E6] border-[#F2B8B5] text-[#8C1D18]'
                  : isSuccess
                  ? 'bg-[#1F1F1F] border-[#303134] text-white'
                  : 'bg-[#E8F0FE] border-[#C2E7FF] text-[#001D35]'
              }`}
            >
              <span className="shrink-0 mt-0.5">
                {isError ? (
                  <AlertCircle className="h-4 w-4 text-[#B3261E]" />
                ) : isSuccess ? (
                  <CheckCircle2 className="h-4 w-4 text-[#34A853]" />
                ) : (
                  <Info className="h-4 w-4 text-[#0B57D0]" />
                )}
              </span>

              <span className="flex-1 min-w-0 break-words text-[13px] font-medium leading-snug">
                {toast.text}
              </span>

              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                className={`shrink-0 p-0.5 rounded-full transition-colors ${
                  isSuccess
                    ? 'text-white/70 hover:text-white hover:bg-white/10'
                    : 'text-[#444746] hover:text-[#1F1F1F] hover:bg-black/5'
                }`}
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};

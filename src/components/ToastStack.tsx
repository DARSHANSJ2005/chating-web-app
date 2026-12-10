import { AnimatePresence, motion } from 'motion/react';
import { Bell, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  senderName: string;
  summary: string;
  chatId: string;
}

interface ToastStackProps {
  toasts: ToastItem[];
  onSelect: (chatId: string, toastId: string) => void;
  onDismiss: (toastId: string) => void;
}

export function ToastStack({ toasts, onSelect, onDismiss }: ToastStackProps) {
  return (
    <div
      aria-live="polite"
      aria-label="Incoming message alerts"
      className="fixed top-4 right-4 z-40 flex flex-col gap-2.5 w-full max-w-xs pointer-events-none"
    >
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.96 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto bg-white/95 dark:bg-[#0D1726]/95 backdrop-blur-md border border-sky-200 dark:border-sky-800/70 rounded-2xl shadow-lg p-3.5 flex items-start gap-3"
          >
            <button
              type="button"
              onClick={() => onSelect(toast.chatId, toast.id)}
              className="flex-1 flex items-start gap-2.5 text-left min-w-0"
            >
              <div className="w-8 h-8 rounded-xl bg-sky-100 dark:bg-sky-950/70 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {toast.senderName}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                  {toast.summary}
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

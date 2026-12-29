import { CheckCircle2, AlertCircle, Info } from 'lucide-react';
import type { ToastItem } from '../types/portal';

interface ToastContainerProps {
  toasts: ToastItem[];
}

export function ToastContainer({ toasts }: ToastContainerProps) {
  if (!toasts.length) return null;

  return (
    <div className="no-print fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm pointer-events-none">
      {toasts.map((t) => {
        const tone =
          t.type === 'success'
            ? 'bg-[#1B6B3A] text-white border-[#14532D]'
            : t.type === 'error'
              ? 'bg-[#A62B22] text-white border-[#82211A]'
              : 'bg-[#223B38] text-white border-[#162E21]';
        const Icon =
          t.type === 'success' ? CheckCircle2 : t.type === 'error' ? AlertCircle : Info;
        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-xs sm:text-sm font-medium fade-in ${tone}`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            <span>{t.message}</span>
          </div>
        );
      })}
    </div>
  );
}

import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  wide?: boolean;
  maxWidth?: string;
  children: ReactNode;
}

export function Modal({ open, onClose, title, subtitle, wide = false, maxWidth, children }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-5 overflow-y-auto bg-[#162E21]/55 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`bg-white text-[#162E21] rounded-2xl w-full ${
          maxWidth || (wide ? 'max-w-3xl' : 'max-w-xl')
        } my-auto shadow-2xl border border-[#DFE3D5] overflow-hidden fade-in`}
      >
        {(title || subtitle) && (
          <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#DFE3D5] bg-[#FAF9F3]">
            <div>
              {title && <h3 className="text-base sm:text-lg font-bold text-[#162E21]">{title}</h3>}
              {subtitle && <p className="text-xs text-[#455B50] mt-0.5">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-1.5 rounded-lg text-[#455B50] hover:text-[#162E21] hover:bg-[#EFF5EA] transition cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        )}
        <div className="p-5 sm:p-6 max-h-[82vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

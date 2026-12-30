import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import type { Lang } from '../types/portal';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  lang: Lang;
  variant?: 'compact' | 'full';
}

export function PWAInstallButton({ lang, variant = 'compact' }: PWAInstallButtonProps) {
  const isTe = lang === 'te';
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const isCompact = variant === 'compact';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          install().catch(() => undefined);
        }}
        className={
          isCompact
            ? 'inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#D97724] text-[#B85D12] bg-white font-semibold hover:bg-[#D97724] hover:text-white transition cursor-pointer whitespace-nowrap text-[11px]'
            : 'inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs sm:text-sm font-semibold shadow-sm transition cursor-pointer'
        }
      >
        <Download className={isCompact ? 'w-3 h-3' : 'w-4 h-4'} />
        <span>{isTe ? 'యాప్ ఇన్‌స్టాల్' : 'Install App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            isCompact
              ? 'inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#D97724] text-[#B85D12] bg-white font-semibold hover:bg-[#FDEFE0] transition cursor-pointer whitespace-nowrap text-[11px]'
              : 'inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAF9F3] border border-[#DFE3D5] hover:border-[#1B6B3A] text-[#162E21] text-xs sm:text-sm font-semibold transition cursor-pointer'
          }
        >
          <Smartphone className={isCompact ? 'w-3 h-3' : 'w-4 h-4 text-[#1B6B3A]'} />
          <span>{isTe ? 'ఫోన్‌లో జోడించండి' : 'Install on iOS'}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-white border border-[#DFE3D5] p-6 shadow-xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-bold text-[#162E21]">
                  {isTe ? 'iPhone / iPad లో ఇన్‌స్టాల్ చేయండి' : 'Install on iPhone / iPad'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close"
                  className="p-1 rounded-lg hover:bg-[#EFF5EA] cursor-pointer"
                >
                  <X className="w-4 h-4 text-[#455B50]" />
                </button>
              </div>
              <ol className="text-xs sm:text-sm text-[#455B50] space-y-2 list-decimal list-inside leading-relaxed">
                <li>
                  {isTe
                    ? 'Safari బ్రౌజర్ దిగువన ఉన్న Share బటన్‌ను నొక్కండి.'
                    : 'Tap the Share button in the Safari toolbar.'}
                </li>
                <li>
                  {isTe
                    ? 'కిందికి స్క్రోల్ చేసి "Add to Home Screen" ఎంచుకోండి.'
                    : 'Scroll down and tap "Add to Home Screen".'}
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-lg bg-[#1B6B3A] text-white py-2 text-xs font-semibold cursor-pointer"
              >
                {isTe ? 'సరే' : 'Got It'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

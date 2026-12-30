import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import type { Lang } from '../types/portal';

interface OfflineIndicatorProps {
  lang: Lang;
}

export function OfflineIndicator({ lang }: OfflineIndicatorProps) {
  const isTe = lang === 'te';
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-20 md:bottom-4 left-4 z-40 flex items-center gap-2 rounded-xl bg-[#B85D12] px-3.5 py-2 text-xs font-semibold text-white shadow-lg border border-[#F4C44E]/40"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {isTe
          ? 'ఆఫ్‌లైన్ మోడ్ — సేవ్ చేసిన డేటా చూపబడుతోంది. వాయిస్ డ్రాఫ్ట్‌లు ఆన్‌లైన్ రాగానే పంపబడతాయి.'
          : 'Offline Mode — Showing cached village data. Voice drafts will sync when online.'}
      </span>
    </div>
  );
}

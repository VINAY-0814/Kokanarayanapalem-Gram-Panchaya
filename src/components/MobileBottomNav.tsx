import { useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Download,
  FileText,
  Home,
  Landmark,
  LayoutGrid,
  Lightbulb,
  Map,
  Mic,
  Settings,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import type { Lang, TabId } from '../types/portal';

interface MobileBottomNavProps {
  lang: Lang;
  tab: TabId;
  bigTileMode: boolean;
  onSwitchTab: (tab: TabId) => void;
  onOpenVoiceComplaint: () => void;
  onToggleBigTileMode: () => void;
}

export function MobileBottomNav({
  lang,
  tab,
  bigTileMode,
  onSwitchTab,
  onOpenVoiceComplaint,
  onToggleBigTileMode,
}: MobileBottomNavProps) {
  const isTe = lang === 'te';
  const [moreOpen, setMoreOpen] = useState(false);

  const navigate = (next: TabId) => {
    setMoreOpen(false);
    onSwitchTab(next);
  };

  const navItemClass = (active: boolean) =>
    `flex flex-col items-center justify-center gap-0.5 flex-1 min-h-[56px] text-[11px] font-bold transition-colors cursor-pointer ${
      active ? 'text-[#1B6B3A]' : 'text-[#5A6F64] hover:text-[#162E21]'
    }`;

  return (
    <>
      {/* More Quick-Sheet on Mobile */}
      {moreOpen && (
        <div
          className="no-print md:hidden fixed inset-0 z-40 bg-[#102017]/55 backdrop-blur-xs flex items-end"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full bg-[#FAF9F3] rounded-t-3xl border-t-2 border-[#D97724] p-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-1">
              <div className="text-sm font-extrabold text-[#162E21]">
                {isTe ? 'మరిన్ని సేవలు & పేజీలు' : 'More Services & Pages'}
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
                className="p-1.5 rounded-full bg-white border border-[#DFE3D5] text-[#162E21] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                onToggleBigTileMode();
                setMoreOpen(false);
                onSwitchTab('home');
              }}
              className={`w-full flex items-center justify-between px-4 py-3.5 rounded-2xl border text-left font-bold text-sm cursor-pointer ${
                bigTileMode
                  ? 'bg-[#223B38] text-[#F4C44E] border-[#223B38]'
                  : 'bg-[#EFF5EA] text-[#1B6B3A] border-[#CFE0C7]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Sparkles className="w-5 h-5" />
                <span>
                  {bigTileMode
                    ? isTe
                      ? 'సరళ పెద్ద-బటన్ మోడ్ ఆన్ లో ఉంది'
                      : 'Easy Big-Tile Mode is ON'
                    : isTe
                      ? 'సరళ పెద్ద-బటన్ మోడ్ ఆన్ చేయండి'
                      : 'Enable Easy Big-Tile Mode'}
                </span>
              </span>
              <span className="text-xs px-2 py-0.5 rounded-lg bg-white/20">
                {bigTileMode ? (isTe ? 'ఆపు' : 'OFF') : isTe ? 'ఆన్' : 'ON'}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              {[
                { id: 'scheme' as TabId, Icon: Wallet, te: '₹3,000 పథకం', en: '₹3,000 Scheme' },
                { id: 'services' as TabId, Icon: FileText, te: 'సర్టిఫికెట్లు & పన్నులు', en: 'Certificates & Tax' },
                { id: 'community' as TabId, Icon: Lightbulb, te: 'గ్రామ హబ్ & అత్యవసర', en: 'Community & SOS' },
                { id: 'temples' as TabId, Icon: Landmark, te: 'దేవాలయాలు', en: 'Temples' },
                { id: 'wards' as TabId, Icon: Map, te: '8 వార్డులు & పనులు', en: '8 Wards & Works' },
                { id: 'meetings' as TabId, Icon: Calendar, te: 'గ్రామ సభలు', en: 'Gram Sabha' },
                { id: 'dashboard' as TabId, Icon: LayoutGrid, te: 'డ్యాష్‌బోర్డ్', en: 'Dashboards' },
                { id: 'downloads' as TabId, Icon: Download, te: 'PDF & CSV నివేదికలు', en: 'Reports & CSV' },
                { id: 'settings' as TabId, Icon: Settings, te: 'సెట్టింగ్‌లు & భాష', en: 'Settings & Font' },
              ].map(({ id, Icon, te, en }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigate(id)}
                  className={`flex items-center gap-2.5 p-3.5 rounded-2xl border font-bold text-left cursor-pointer ${
                    tab === id
                      ? 'bg-[#1B6B3A] text-white border-[#1B6B3A]'
                      : 'bg-white text-[#162E21] border-[#DFE3D5]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{isTe ? te : en}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Sticky Thumb-Friendly Mobile Bottom Navigation */}
      <nav
        aria-label={isTe ? 'మొబైల్ ప్రధాన నావిగేషన్' : 'Mobile bottom navigation'}
        className="no-print md:hidden fixed bottom-0 inset-x-0 z-50 bg-[#FAF9F3]/98 backdrop-blur-md border-t border-[#DFE3D5] shadow-[0_-4px_16px_rgba(22,46,33,0.08)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="flex items-stretch justify-around px-1">
          <button
            type="button"
            onClick={() => navigate('home')}
            className={navItemClass(tab === 'home')}
          >
            <Home className="w-5 h-5" />
            <span>{isTe ? 'హోమ్' : 'Home'}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('funds')}
            className={navItemClass(tab === 'funds')}
          >
            <Wallet className="w-5 h-5" />
            <span>{isTe ? 'నిధులు' : 'Funds'}</span>
          </button>

          {/* Center Raised Telugu Voice Mic Button */}
          <div className="flex flex-col items-center justify-center flex-1 -mt-5">
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onOpenVoiceComplaint();
              }}
              aria-label={isTe ? 'మీ సమస్యను చెప్పండి' : 'Speak your problem'}
              className="w-14 h-14 rounded-full bg-[#D97724] hover:bg-[#B85D12] text-white shadow-lg border-4 border-[#FAF9F3] flex items-center justify-center active:scale-95 transition cursor-pointer"
            >
              <Mic className="w-6 h-6" />
            </button>
            <span className="text-[10px] font-extrabold text-[#B85D12] mt-0.5 leading-none">
              {isTe ? 'మాట్లాడండి' : 'Speak'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => navigate('problems')}
            className={navItemClass(tab === 'problems')}
          >
            <AlertCircle className="w-5 h-5" />
            <span>{isTe ? 'సమస్యలు' : 'Issues'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            className={navItemClass(
              moreOpen || ['scheme', 'services', 'community', 'temples', 'wards', 'meetings', 'dashboard', 'downloads', 'settings'].includes(tab)
            )}
          >
            <LayoutGrid className="w-5 h-5" />
            <span>{isTe ? 'మరిన్ని' : 'More'}</span>
          </button>
        </div>
      </nav>
    </>
  );
}

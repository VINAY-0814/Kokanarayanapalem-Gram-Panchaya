import { useState, type FormEvent } from 'react';
import { ArrowLeft, Search, LogOut, Menu, X, Sparkles } from 'lucide-react';
import type { Lang, SessionRole, TabId, TeFont, TextSize } from '../types/portal';
import { PANCHAYAT_LOGO_SRC } from '../utils/portalHelpers';
import type { ReactNode } from 'react';
import { PWAInstallButton } from './PWAInstallButton';

interface NavbarProps {
  lang: Lang;
  tab: TabId;
  sessionVerified: boolean;
  role: SessionRole;
  teFont: TeFont;
  textSize: TextSize;
  bigTileMode: boolean;
  t: (key: string) => string;
  onSwitchTab: (tab: TabId) => void;
  onToggleLang: () => void;
  onToggleBigTileMode: () => void;
  onChangeTeFont: (font: TeFont) => void;
  onCycleTextSize: () => void;
  onLogout: () => void;
  onGlobalSearch: (query: string) => void;
  notificationBell?: ReactNode;
  smartUserLabel?: string;
}

const NAV_ITEMS: Array<{ id: TabId; labelKey: string; shortTe: string; shortEn: string }> = [
  { id: 'home', labelKey: 'navHome', shortTe: 'హోమ్', shortEn: 'Home' },
  { id: 'funds', labelKey: 'navFunds', shortTe: 'నిధులు', shortEn: 'Funds' },
  { id: 'scheme', labelKey: 'navScheme', shortTe: '₹3,000', shortEn: '₹3,000' },
  { id: 'services', labelKey: 'navServices', shortTe: 'సేవలు', shortEn: 'Services' },
  { id: 'wards', labelKey: 'navWards', shortTe: 'వార్డులు', shortEn: 'Wards' },
  { id: 'problems', labelKey: 'navProblems', shortTe: 'సమస్యలు', shortEn: 'Problems' },
  { id: 'dashboard', labelKey: 'navDashboard', shortTe: 'డ్యాష్‌బోర్డ్', shortEn: 'Dashboard' },
  { id: 'meetings', labelKey: 'navMeetings', shortTe: 'సభలు', shortEn: 'Meetings' },
  { id: 'downloads', labelKey: 'navDownloads', shortTe: 'CSV', shortEn: 'Downloads' },
  { id: 'settings', labelKey: 'navSettings', shortTe: 'సెట్టింగ్‌లు', shortEn: 'Settings' },
];

export function Navbar({
  lang,
  tab,
  sessionVerified,
  role,
  teFont,
  textSize,
  bigTileMode,
  t,
  onSwitchTab,
  onToggleLang,
  onToggleBigTileMode,
  onChangeTeFont,
  onCycleTextSize,
  onLogout,
  onGlobalSearch,
  notificationBell,
  smartUserLabel,
}: NavbarProps) {
  const isTe = lang === 'te';
  const [searchValue, setSearchValue] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = searchValue.trim();
    if (!q) return;
    onGlobalSearch(q);
  };

  const innerBannerMeta: Record<string, { title: string; sub: string }> = {
    funds: { title: t('fundsTitle'), sub: t('fundsSub') },
    scheme: { title: t('schemeTitle'), sub: t('schemeSub') },
    services: {
      title: isTe ? 'సర్టిఫికెట్లు & పన్ను రసీదులు' : 'Certificates & Tax Receipts',
      sub: isTe
        ? 'ఆన్‌లైన్ ధృవీకరణ పత్రాల ట్రాకింగ్, ఇంటి/నీటి పన్ను రసీదులు & ప్రింటబుల్ రసీదులు'
        : 'Online certificate requests, tracking, house & water tax offline receipt logs, and printable bilingual receipts',
    },
    wards: { title: t('wardsTitle'), sub: t('wardsSub') },
    problems: { title: t('problemsTitle'), sub: t('problemsSub') },
    dashboard: {
      title: isTe ? 'స్మార్ట్ గ్రామ డ్యాష్‌బోర్డులు' : 'Smart Panchayat Dashboards',
      sub: isTe
        ? 'గ్రామాభివృద్ధి, వార్డు సభ్యుడు, సర్పంచ్ & అడ్మిన్ పర్యవేక్షణ'
        : 'Village development analytics, Ward Member, Sarpanch & Admin workspaces',
    },
    meetings: { title: t('meetingsTitle'), sub: t('meetingsSub') },
    downloads: { title: t('downloadsTitle'), sub: t('downloadsSub') },
    settings: {
      title: isTe ? 'సెట్టింగ్‌లు & ప్రకటనలు' : 'Settings & Announcements',
      sub: isTe
        ? 'భాష, ఫాంట్, ఖాతా, ప్రకటనలు & వెర్షన్'
        : 'Language, font, account, announcements & version',
    },
  };

  const isInnerTab = tab in innerBannerMeta;
  const activeRoleLabel =
    role.type === 'sarpanch'
      ? isTe
        ? `సర్పంచ్ · ${role.name}`
        : `Sarpanch · ${role.name}`
      : role.type === 'ward'
        ? isTe
          ? `వార్డు ${role.ward} సభ్యుడు · ${role.name}`
          : `Ward ${role.ward} Member · ${role.name}`
        : isTe
          ? `ప్రజలు · ${role.name}`
          : `Citizen · ${role.name}`;

  return (
    <>
      {/* Subtle Sunlit Utility Strip */}
      <div className="no-print bg-[#F5F1E5] border-b border-[#DFE3D5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-1.5 flex items-center justify-between gap-3 text-xs">
          <form onSubmit={handleSearch} className="flex items-center relative max-w-[220px] sm:max-w-[250px] w-full">
            <Search className="w-3.5 h-3.5 text-[#455B50] absolute left-2.5 pointer-events-none" />
            <input
              type="search"
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              placeholder={isTe ? 'ఇక్కడ వెతకండి' : 'Search portal'}
              aria-label={isTe ? 'ఇక్కడ వెతకండి' : 'Search portal'}
              className="w-full pl-8 pr-3 py-1 rounded-md border border-[#D4DAC9] bg-white/90 text-xs text-[#162E21] placeholder:text-[#667B70] focus:border-[#1B6B3A] outline-none transition"
            />
          </form>

          <div className="flex items-center gap-2 sm:gap-3 text-[#162E21] shrink-0">
            <a
              href="#main-content"
              className="hidden md:inline text-[#455B50] hover:text-[#1B6B3A] transition whitespace-nowrap"
            >
              {isTe ? 'ప్రధాన అంశానికి' : 'Skip to content'}
            </a>
            <button
              type="button"
              onClick={onCycleTextSize}
              title={isTe ? 'అక్షర పరిమాణం' : 'Text Size'}
              className="px-2 py-1 rounded-md border border-[#D4DAC9] bg-white text-[11px] font-semibold hover:border-[#1B6B3A] transition cursor-pointer whitespace-nowrap"
            >
              {textSize === 'sm' ? 'A-' : textSize === 'lg' ? 'A+' : 'A'}
            </button>
            <select
              value={teFont}
              onChange={(e) => onChangeTeFont(e.target.value as TeFont)}
              aria-label="Font style"
              className="px-2 py-1 rounded-md border border-[#D4DAC9] bg-white text-[11px] font-medium text-[#162E21] cursor-pointer"
            >
              <option value="royal">Ramabhadra</option>
              <option value="noto">Noto Clean</option>
              <option value="anek">Anek Modern</option>
            </select>
            <button
              type="button"
              onClick={() => {
                onToggleBigTileMode();
                if (!bigTileMode && tab !== 'home') onSwitchTab('home');
              }}
              title={isTe ? 'సరళ పెద్ద-బటన్ మోడ్' : 'Easy Big-Tile Mode'}
              className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                bigTileMode
                  ? 'bg-[#223B38] text-[#F4C44E] border-[#223B38]'
                  : 'bg-white text-[#1B6B3A] border-[#D4DAC9] hover:border-[#1B6B3A]'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>{isTe ? 'సరళ మోడ్' : 'Easy'}</span>
            </button>
            <PWAInstallButton lang={lang} variant="compact" />
            <button
              type="button"
              onClick={onToggleLang}
              className="px-2.5 py-1 rounded-md border border-[#1B6B3A] text-[#1B6B3A] bg-white font-semibold hover:bg-[#1B6B3A] hover:text-white transition cursor-pointer whitespace-nowrap"
            >
              {isTe ? 'English' : 'తెలుగు'}
            </button>
          </div>
        </div>
      </div>

      {/* Main Sticky Header — Clean 3-Zone Contract */}
      <header className="no-print sticky top-0 z-30 bg-[#FAF9F3]/95 backdrop-blur-md border-b border-[#DFE3D5]">
        <div className="tricolor-rule" aria-hidden="true" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 lg:gap-8">
          {/* Zone 1: Brand Mark + Single-Line Wordmark */}
          <button
            type="button"
            onClick={() => {
              onSwitchTab('home');
              setMobileMenuOpen(false);
            }}
            className="flex items-center gap-2.5 text-left cursor-pointer shrink-0 whitespace-nowrap"
          >
            <img
              src={PANCHAYAT_LOGO_SRC}
              alt="Kokanarayanapalem Gram Panchayat emblem"
              className="w-10 h-10 rounded-full object-cover border border-[#DFE3D5] bg-white shrink-0"
            />
            <span className="font-display text-sm sm:text-base lg:text-lg font-bold tracking-tight text-[#1B6B3A] whitespace-nowrap">
              {isTe ? 'కొకనారాయణపాలెం' : 'Kokanarayanapalem'}
            </span>
          </button>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav
            className="hidden lg:flex items-center gap-5 xl:gap-6 text-sm font-medium text-[#3E5549] overflow-x-auto no-scrollbar"
            aria-label="Primary navigation"
          >
            {NAV_ITEMS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSwitchTab(item.id)}
                  className={`relative py-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'text-[#1B6B3A] font-semibold'
                      : 'text-[#3E5549] hover:text-[#162E21]'
                  }`}
                >
                  {isTe ? item.shortTe : item.shortEn}
                  {active && (
                    <span
                      className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#D97724] rounded-full"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Notification Bell + Single Primary Action + Mobile Drawer Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            {notificationBell}
            {sessionVerified || smartUserLabel ? (
              <button
                type="button"
                onClick={onLogout}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#A62B22]/30 text-[#A62B22] bg-white hover:bg-[#FCEBE9] transition cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{isTe ? 'లాగ్ అవుట్' : 'Sign Out'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSwitchTab('login-public')}
                className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold text-white bg-[#1B6B3A] hover:bg-[#14532D] transition cursor-pointer whitespace-nowrap"
              >
                {isTe ? 'సైన్ ఇన్' : 'Sign In'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-2 rounded-lg border border-[#DFE3D5] bg-white text-[#162E21] hover:bg-[#EFF5EA] transition cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Menu */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[#DFE3D5] bg-[#FAF9F3] px-4 py-3 grid grid-cols-2 sm:grid-cols-4 gap-2 fade-in">
            {NAV_ITEMS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSwitchTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold text-left transition cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#1B6B3A] text-white'
                      : 'bg-white border border-[#DFE3D5] text-[#162E21] hover:border-[#1B6B3A]'
                  }`}
                >
                  {isTe ? item.shortTe : item.shortEn}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Active Role Banner (only when signed in) */}
      {sessionVerified && (
        <div className="no-print bg-[#E4F2DD] border-b border-[#C6DFBB] text-[#162E21]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold">
              {isTe ? 'యాక్టివ్ ఖాతా: ' : 'Active session: '}
              {activeRoleLabel}
            </span>
            <span className="text-[#3E5549]">
              {role.type === 'sarpanch'
                ? isTe
                  ? 'పూర్తి నిర్వహణ అధికారం'
                  : 'Full Panchayat Edit Access'
                : role.type === 'ward'
                  ? isTe
                    ? `వార్డు ${role.ward} అప్‌డేట్ & సభ ఇన్‌పుట్ అధికారం`
                    : `Ward ${role.ward} Update & Meeting Input Access`
                  : isTe
                    ? 'పారదర్శక వీక్షణ & సమస్య నమోదు'
                    : 'Public View & Photo Problem Reporting'}
            </span>
          </div>
        </div>
      )}

      {/* Inner Page Banner (rendered on non-home, non-login routes) */}
      {isInnerTab && (
        <section className="no-print paddy-band border-b-2 border-[#D97724]">
          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 text-white flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-3xl">
              <p className="text-xs font-medium text-[#F4C44E] mb-1">{t('villageName')}</p>
              <h2 className="text-2xl sm:text-3xl font-bold text-white leading-tight">
                {innerBannerMeta[tab].title}
              </h2>
              <p className="text-xs sm:text-sm text-white/90 mt-1.5 leading-relaxed">
                {innerBannerMeta[tab].sub}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSwitchTab('home')}
              className="flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/25 transition cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isTe ? 'హోమ్' : 'Home'}</span>
            </button>
          </div>
        </section>
      )}
    </>
  );
}

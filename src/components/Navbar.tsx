import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ChevronDown, Contrast, LogOut, Menu, Search, Sparkles, X } from 'lucide-react';
import type { Lang, SessionRole, TabId, TeFont, TextSize } from '../types/portal';
import { PANCHAYAT_LOGO_SRC } from '../utils/portalHelpers';
import type { ReactNode } from 'react';
import { PWAInstallButton } from './PWAInstallButton';
import type { SmartUserProfile } from '../lib/firestoreService';
import { getNavItem, getVisibleNavItems, isLoginRoute } from '../lib/navigation';
import { getRoleDisplayLabel } from '../lib/rbac';

interface NavbarProps {
  lang: Lang;
  tab: TabId;
  sessionVerified: boolean;
  role: SessionRole;
  smartUser: SmartUserProfile | null;
  teFont: TeFont;
  textSize: TextSize;
  bigTileMode: boolean;
  highContrast?: boolean;
  t: (key: string) => string;
  onSwitchTab: (tab: TabId) => void;
  onToggleLang: () => void;
  onToggleBigTileMode: () => void;
  onToggleHighContrast?: () => void;
  onChangeTeFont: (font: TeFont) => void;
  onCycleTextSize: () => void;
  onLogout: () => void;
  onGlobalSearch: (query: string) => void;
  notificationBell?: ReactNode;
  smartUserLabel?: string;
}

export function Navbar({
  lang,
  tab,
  sessionVerified,
  role,
  smartUser,
  teFont,
  textSize,
  bigTileMode,
  highContrast = false,
  t,
  onSwitchTab,
  onToggleLang,
  onToggleBigTileMode,
  onToggleHighContrast,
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
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const servicesNav = getVisibleNavItems('services', smartUser);
  const governanceNav = getVisibleNavItems('governance', smartUser);
  const workspaceNav = getVisibleNavItems('workspace', smartUser);
  const allPublicNav = [...servicesNav, ...governanceNav];

  // Primary single-row desktop links (short crisp labels; zero clutter)
  const PRIMARY_IDS: ReadonlyArray<TabId> = [
    'home',
    'funds',
    'scheme',
    'wards',
    'problems',
    'meetings',
    'temples',
  ];
  const primaryNav = PRIMARY_IDS.map((id) => allPublicNav.find((n) => n.id === id)).filter(
    (n): n is NonNullable<typeof n> => Boolean(n)
  );
  const moreNav = allPublicNav.filter((n) => !PRIMARY_IDS.includes(n.id));
  const isMoreActive = moreNav.some((n) => n.id === tab);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = searchValue.trim();
    if (!q) return;
    onGlobalSearch(q);
  };

  const innerBannerMeta: Record<string, { title: string; sub: string }> = {
    funds: { title: t('fundsTitle'), sub: t('fundsSub') },
    scheme: { title: t('schemeTitle'), sub: t('schemeSub') },
    community: {
      title: isTe ? 'గ్రామస్తుల హబ్, సూచనలు & అత్యవసర సేవలు' : 'Community Hub, Suggestions & Emergency Directory',
      sub: isTe
        ? 'వ్యక్తిగత డ్యాష్‌బోర్డ్, గ్రామ అభివృద్ధి సూచనల ఓటింగ్, ప్రజా ఆస్తుల రిజిస్టర్ & ధృవీకరించిన అత్యవసర నంబర్లు'
        : 'Personal dashboard, village suggestions with voting, public asset register, and verified emergency helplines',
    },
    temples: {
      title: isTe ? 'దేవాలయాల నిర్వహణ & పారదర్శకత' : 'Temple Management & Transparency',
      sub: isTe
        ? 'శివాలయం, శ్రీ రామాలయం & శ్రీ ఆంజనేయ స్వామి ఆలయాల విడి విడి ఆర్థిక లెక్కలు, విరాళాలు, నిర్వహణ & ఉత్సవాలు'
        : 'Independent finances, donations, expenses, maintenance & festivals for Shivalayam, Ramalayam & Sri Anjaneya Swamy Temple',
    },
    wards: { title: t('wardsTitle'), sub: t('wardsSub') },
    problems: { title: t('problemsTitle'), sub: t('problemsSub') },
    dashboard: {
      title: isTe ? 'గ్రామాభివృద్ధి అనలిటిక్స్' : 'Village Development Analytics',
      sub: isTe
        ? 'వార్డు వారీగా ఫిర్యాదులు, పరిష్కార రేటు & పారదర్శకత గణాంకాలు'
        : 'Public village-wide complaint metrics, resolution trends, and transparency overview',
    },
    ward: {
      title: isTe
        ? `వార్డు ${smartUser?.ward || ''} సభ్యుల కన్సోల్`
        : `Ward ${smartUser?.ward || ''} Member Console`,
      sub: isTe
        ? 'మీకు కేటాయించిన వార్డు ఫిర్యాదుల పరిశీలన, పురోగతి అప్‌డేట్, ఎస్కలేషన్ & నివేదికలు'
        : 'Review, update, escalate, and export reports strictly for your assigned ward',
    },
    sarpanch: {
      title: isTe ? 'సర్పంచ్ గ్రామ పర్యవేక్షణ కన్సోల్' : 'Sarpanch Village Monitoring Console',
      sub: isTe
        ? 'మొత్తం 8 వార్డుల ఫిర్యాదుల ఫిల్టర్, కేటాయింపు, పనితీరు పట్టిక & బ్రాడ్‌కాస్ట్ అలర్ట్‌లు'
        : 'Monitor all 8 wards, filter and reassign complaints, track Ward Member performance & broadcasts',
    },
    admin: {
      title: isTe ? 'సిస్టమ్ అడ్మినిస్ట్రేషన్ కన్సోల్' : 'System Administration Console',
      sub: isTe
        ? 'వినియోగదారుల పాత్రలు, ఖాతా నియంత్రణ, ప్రతినిధులు, CSV దిగుమతి, ఆడిట్ లాగ్‌లు & సిస్టమ్ ఆరోగ్యం'
        : 'User roles, account activation, representatives, CSV import, audit logs & system health',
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

  const isInnerTab = tab in innerBannerMeta && !isLoginRoute(tab);
  const activeNavMeta = getNavItem(tab);
  const activeRoleLabel = smartUser
    ? `${getRoleDisplayLabel(smartUser.role, lang, smartUser.ward)} · ${smartUser.displayName}`
    : role.type === 'ward'
      ? isTe
        ? `వార్డు ${role.ward} సభ్యుడు · ${role.name}`
        : `Ward ${role.ward} Member · ${role.name}`
      : `${getRoleDisplayLabel('citizen', lang)} · ${role.name}`;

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
            {onToggleHighContrast && (
              <button
                type="button"
                onClick={onToggleHighContrast}
                title={isTe ? 'హై-కాంట్రాస్ట్ మోడ్' : 'High-Contrast Mode'}
                aria-pressed={highContrast}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                  highContrast
                    ? 'bg-black text-white border-black'
                    : 'bg-white text-[#162E21] border-[#D4DAC9] hover:border-[#162E21]'
                }`}
              >
                <Contrast className="w-3 h-3" />
                <span className="hidden md:inline">{isTe ? 'కాంట్రాస్ట్' : 'Contrast'}</span>
              </button>
            )}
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

      {/* Main Sticky Header — Clean Brand Row + Two-Row Desktop Navigation */}
      <header className="no-print sticky top-0 z-30 bg-[#FAF9F3]/95 backdrop-blur-md border-b border-[#DFE3D5]">
        <div className="tricolor-rule" aria-hidden="true" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Zone 1: Brand Mark + Wordmark */}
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
              className="w-9 h-9 rounded-full object-cover border border-[#DFE3D5] bg-white shrink-0"
            />
            <div className="leading-tight">
              <span className="font-display text-sm sm:text-base lg:text-lg font-bold tracking-tight text-[#1B6B3A] block whitespace-nowrap">
                {isTe ? 'కొకనారాయణపాలెం గ్రామ పంచాయతీ' : 'Kokanarayanapalem Gram Panchayat'}
              </span>
              <span className="hidden sm:block text-[10px] font-medium text-[#556A5F]">
                {isTe ? 'గూడూరు మండలం · కృష్ణా జిల్లా' : 'Guduru Mandal · Krishna District, AP'}
              </span>
            </div>
          </button>

          {/* Zone 2: Notification Bell + Auth Action + Mobile Drawer Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            {smartUserLabel && (
              <span className="hidden md:inline-flex items-center px-2.5 py-1 rounded-lg bg-[#EFF5EA] border border-[#CFE0C7] text-[11px] font-semibold text-[#1B6B3A] whitespace-nowrap">
                {smartUserLabel}
              </span>
            )}
            {notificationBell}
            {sessionVerified || smartUserLabel ? (
              <button
                type="button"
                onClick={onLogout}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#A62B22]/30 text-[#A62B22] bg-white hover:bg-[#FCEBE9] transition cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{isTe ? 'లాగ్ అవుట్' : 'Sign Out'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSwitchTab('login-public')}
                className="px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-white bg-[#1B6B3A] hover:bg-[#14532D] transition cursor-pointer whitespace-nowrap"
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

        {/* Clean Single-Row Desktop Navigation Bar */}
        <nav
          className="hidden lg:block border-t border-[#E6E9DC] bg-[#F7F5EC]/95"
          aria-label="Primary navigation"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-11 flex items-center justify-between gap-4">
            <div className="flex items-center gap-1 xl:gap-2 min-w-0">
              {primaryNav.map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSwitchTab(item.id);
                      setMoreOpen(false);
                    }}
                    className={`relative px-2.5 xl:px-3 py-1.5 rounded-lg text-[13px] whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? 'text-[#1B6B3A] font-bold bg-[#EFF5EA]/90'
                        : 'text-[#334A3E] hover:text-[#162E21] hover:bg-white/80 font-medium'
                    }`}
                  >
                    {isTe ? item.shortTe : item.shortEn}
                    {active && (
                      <span
                        className="absolute bottom-0 left-2.5 right-2.5 h-0.5 bg-[#D97724] rounded-full"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}

              {/* Clean "More" dropdown for secondary pages */}
              {moreNav.length > 0 && (
                <div className="relative" ref={moreRef}>
                  <button
                    type="button"
                    aria-expanded={moreOpen}
                    onClick={() => setMoreOpen((v) => !v)}
                    className={`relative inline-flex items-center gap-1 px-2.5 xl:px-3 py-1.5 rounded-lg text-[13px] whitespace-nowrap cursor-pointer transition-colors ${
                      isMoreActive
                        ? 'text-[#1B6B3A] font-bold bg-[#EFF5EA]/90'
                        : 'text-[#334A3E] hover:text-[#162E21] hover:bg-white/80 font-medium'
                    }`}
                  >
                    <span>{isTe ? 'మరిన్ని' : 'More'}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${moreOpen ? 'rotate-180' : ''}`}
                    />
                    {isMoreActive && (
                      <span
                        className="absolute bottom-0 left-2.5 right-2.5 h-0.5 bg-[#D97724] rounded-full"
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  {moreOpen && (
                    <div className="absolute left-0 top-full mt-2 w-60 rounded-xl bg-white border border-[#DFE3D5] shadow-lg py-1.5 z-40">
                      {moreNav.map((item) => {
                        const active = tab === item.id;
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              onSwitchTab(item.id);
                              setMoreOpen(false);
                            }}
                            className={`w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-xs transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#EFF5EA] text-[#1B6B3A] font-bold'
                                : 'text-[#162E21] hover:bg-[#FAF9F3] font-medium'
                            }`}
                          >
                            <Icon className="w-4 h-4 shrink-0 text-[#1B6B3A]" />
                            <div className="min-w-0">
                              <div className="truncate">{isTe ? item.shortTe : item.shortEn}</div>
                              <div className="text-[10px] text-[#667B70] font-normal truncate">
                                {isTe ? item.labelTe : item.labelEn}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {workspaceNav.length > 0 && (
              <div className="flex items-center gap-1.5 shrink-0 pl-3 border-l border-[#DFE3D5]">
                {workspaceNav.map((item) => {
                  const active = tab === item.id;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSwitchTab(item.id);
                        setMoreOpen(false);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[12px] font-bold whitespace-nowrap cursor-pointer transition ${
                        active
                          ? 'bg-[#D97724] text-white shadow-xs'
                          : item.id === 'admin'
                            ? 'bg-[#FCEBE9] text-[#A62B22] border border-[#EAB8B3] hover:bg-[#F7D7D3]'
                            : 'bg-[#EFF5EA] text-[#1B6B3A] border border-[#CFE0C7] hover:bg-[#E1EDE0]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{isTe ? item.shortTe : item.shortEn}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </nav>

        {/* Organized Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[#DFE3D5] bg-[#FAF9F3] px-4 py-3.5 space-y-3.5 fade-in max-h-[75vh] overflow-y-auto">
            {workspaceNav.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#9A3412]">
                  {isTe ? 'నా వర్క్‌స్పేస్' : 'My Workspace'}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {workspaceNav.map((item) => {
                    const active = tab === item.id;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSwitchTab(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                          active
                            ? 'bg-[#D97724] text-white'
                            : 'bg-[#FFF6EC] border border-[#F0CFA6] text-[#9A3412]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{isTe ? item.shortTe : item.shortEn}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#667B70]">
                {isTe ? 'గ్రామ సేవలు' : 'Village Services'}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {servicesNav.map((item) => {
                  const active = tab === item.id;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSwitchTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
                        active
                          ? 'bg-[#1B6B3A] text-white'
                          : 'bg-white border border-[#DFE3D5] text-[#162E21] hover:border-[#1B6B3A]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{isTe ? item.shortTe : item.shortEn}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#667B70]">
                {isTe ? 'గ్రామ పాలన & నివేదికలు' : 'Governance & Reports'}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {governanceNav.map((item) => {
                  const active = tab === item.id;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSwitchTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
                        active
                          ? 'bg-[#1B6B3A] text-white'
                          : 'bg-white border border-[#DFE3D5] text-[#162E21] hover:border-[#1B6B3A]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{isTe ? item.shortTe : item.shortEn}</span>
                    </button>
                  );
                })}
              </div>
            </div>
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
              {smartUser?.role === 'admin'
                ? isTe
                  ? 'పూర్తి సిస్టమ్ అడ్మినిస్ట్రేషన్ అధికారం'
                  : 'Full System Administration Access'
                : smartUser?.role === 'sarpanch'
                  ? isTe
                    ? 'గ్రామ స్థాయి పర్యవేక్షణ & బ్రాడ్‌కాస్ట్ అధికారం'
                    : 'Village-wide Monitoring & Broadcast Access'
                  : smartUser?.role === 'secretary'
                    ? isTe
                      ? 'పంచాయతీ కార్యదర్శి రికార్డులు & నివేదికల అధికారం'
                      : 'Panchayat Secretary Records & Reporting Access'
                    : smartUser?.role === 'ward_member' && smartUser.ward >= 1
                      ? isTe
                        ? `వార్డు ${smartUser.ward} అప్‌డేట్ & సభ ఇన్‌పుట్ అధికారం`
                        : `Ward ${smartUser.ward} Update & Meeting Input Access`
                      : isTe
                        ? 'పారదర్శక వీక్షణ & సమస్య నమోదు'
                        : 'Public View & Complaint Reporting'}
            </span>
          </div>
        </div>
      )}

      {/* Inner Page Banner with Breadcrumb Trail */}
      {isInnerTab && (
        <section className="no-print paddy-band border-b-2 border-[#D97724]">
          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 text-white flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-3xl">
              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[11px] font-medium text-[#F4C44E] mb-1">
                <button
                  type="button"
                  onClick={() => onSwitchTab('home')}
                  className="hover:underline cursor-pointer"
                >
                  {isTe ? 'హోమ్' : 'Home'}
                </button>
                <span aria-hidden="true">/</span>
                {activeNavMeta?.group === 'workspace' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onSwitchTab('dashboard')}
                      className="hover:underline cursor-pointer"
                    >
                      {isTe ? 'అనలిటిక్స్' : 'Analytics'}
                    </button>
                    <span aria-hidden="true">/</span>
                  </>
                )}
                <span className="text-white/95">
                  {activeNavMeta ? (isTe ? activeNavMeta.labelTe : activeNavMeta.labelEn) : tab}
                </span>
              </nav>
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

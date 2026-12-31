import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ChevronRight,
  Pause,
  Play,
  Star,
  Download,
  Megaphone,
  Edit3,
  Camera,
  CheckCircle2,
  AlertTriangle,
  Mic,
  Volume2,
  Search,
  Wallet,
  LayoutGrid,
  Share2,
  Landmark,
} from 'lucide-react';
import type {
  DuplicateAuditResult,
  FinancialsSummary,
  Lang,
  OfficialRepresentative,
  PortalData,
  PushService,
  SessionRole,
  TabId,
} from '../types/portal';
import {
  VILLAGE_HERO_VIDEO_SRC,
  fmtINR,
  getWardColor,
} from '../utils/portalHelpers';
import { readAloudText } from '../lib/smartData';
import type { TempleEvent, TempleId, TempleProfile } from '../types/temple';
import { ServiceIcon } from './ServiceIcon';
import { VillageRepresentativesSection } from './VillageRepresentativesSection';
import { HomeTemplesSection } from './HomeTemplesSection';

interface HomePageProps {
  lang: Lang;
  data: PortalData;
  financials: FinancialsSummary;
  audit: DuplicateAuditResult;
  role: SessionRole;
  sessionVerified: boolean;
  t: (key: string) => string;
  onSwitchTab: (tab: TabId) => void;
  onOpenService: (service: PushService) => void;
  onOpenEditNotice: () => void;
  onOpenReportProblem: () => void;
  onOpenVoiceComplaint: () => void;
  onDownloadLedgerCSV: () => void;
  onSubmitReview: (name: string, stars: number, text: string) => void;
  bigTileMode: boolean;
  onToggleBigTileMode: () => void;
  onShareNotice: () => void;
  representatives?: OfficialRepresentative[];
  onSelectWard?: (wardNumber: number) => void;
  temples?: TempleProfile[];
  templeEvents?: TempleEvent[];
  onOpenTemple?: (templeId: TempleId) => void;
}

export function HomePage({
  lang,
  data,
  financials,
  audit,
  role,
  sessionVerified,
  t,
  onSwitchTab,
  onOpenService,
  onOpenEditNotice,
  onOpenReportProblem,
  onOpenVoiceComplaint,
  onDownloadLedgerCSV,
  onSubmitReview,
  bigTileMode,
  onToggleBigTileMode,
  onShareNotice,
  representatives,
  onSelectWard,
  temples,
  templeEvents,
  onOpenTemple,
}: HomePageProps) {
  const isTe = lang === 'te';
  const isSarpanch = sessionVerified && role.type === 'sarpanch';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [stars, setStars] = useState(5);
  const [revName, setRevName] = useState(role.name || '');
  const [revText, setRevText] = useState('');

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      video.pause();
      setIsPlaying(false);
    } else {
      video.play().catch(() => {
        setIsPlaying(false);
      });
    }
  }, []);

  const toggleVideoPlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
      setIsPlaying(true);
    } else {
      video.pause();
      setIsPlaying(false);
    }
  };

  const openProblems = data.problems.filter((p) => p.status !== 'Resolved').length;
  const activeWorks = data.works.filter((w) => w.progress < 100).length;

  const updatesList = [
    ...data.announcements.slice(0, 3).map((a) => ({
      id: a.id,
      label: isTe ? a.titleTe || a.title : a.title,
      action: () => onSwitchTab('settings'),
    })),
    {
      id: 'upd-problems',
      label: isTe
        ? `${openProblems} సమస్యలు పరిష్కారంలో ఉన్నాయి — ఫోటోతో తెలపండి`
        : `${openProblems} open citizen reports — track or submit with photo`,
      action: () => onSwitchTab('problems'),
    },
    {
      id: 'upd-works',
      label: isTe
        ? `${activeWorks} గ్రామ అభివృద్ధి పనులు కొనసాగుతున్నాయి`
        : `${activeWorks} village development works currently active`,
      action: () => onSwitchTab('wards'),
    },
  ].slice(0, 5);

  const avgStars = data.reviews.length
    ? (
        data.reviews.reduce((sum, r) => sum + Number(r.stars || 5), 0) /
        data.reviews.length
      ).toFixed(1)
    : '5.0';

  const handleReviewSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!revText.trim()) return;
    onSubmitReview(revName.trim(), stars, revText.trim());
    setRevText('');
    setStars(5);
  };

  const serviceAccentColors: Record<string, string> = {
    water: '#356E78',
    lights: '#C48A28',
    roads: '#8C3B2B',
    sanitation: '#4A993A',
    health: '#A62B22',
    ration: '#6A5B47',
    school: '#223B38',
    scheme: '#1B6B3A',
    emergency: '#D97724',
    report: '#14532D',
  };

  return (
    <div id="main-content" className="w-full">
      {/* HERO SECTION — FULL-BLEED CONTINUOUS LOOPING VILLAGE ILLUSTRATION VIDEO */}
      <section
        className="relative w-full overflow-hidden bg-[#FAF9F3]"
        aria-label={isTe ? 'కొకనారాయణపాలెం గ్రామ పంచాయతీ' : 'Kokanarayanapalem Gram Panchayat'}
      >
        <div className="relative w-full h-[54vw] min-h-[290px] sm:min-h-[400px] lg:min-h-[540px] max-h-[78vh]">
          <video
            ref={videoRef}
            src={VILLAGE_HERO_VIDEO_SRC}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            className="w-full h-full object-cover object-center block select-none"
          />

          {/* Subtle top/bottom watercolor paper edge feathers — keeps center illustration unobstructed */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-[#FAF9F3]/70 to-transparent"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-28 sm:h-36 bg-gradient-to-t from-[#FAF9F3] via-[#FAF9F3]/55 to-transparent"
            aria-hidden="true"
          />

          {/* Accessibility Play / Pause control */}
          <button
            type="button"
            onClick={toggleVideoPlayback}
            aria-label={isPlaying ? 'Pause background animation' : 'Play background animation'}
            title={isPlaying ? (isTe ? 'యానిమేషన్ ఆపండి' : 'Pause animation') : (isTe ? 'యానిమేషన్ ప్రారంభించండి' : 'Play animation')}
            className="no-print absolute top-3.5 right-3.5 sm:top-5 sm:right-5 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF9F3]/85 backdrop-blur-sm border border-[#DFE3D5] text-[#162E21] text-xs font-semibold hover:bg-white transition cursor-pointer shadow-xs"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">
              {isPlaying ? (isTe ? 'ఆపండి' : 'Pause') : (isTe ? 'ప్లే' : 'Play')}
            </span>
          </button>
        </div>

        {/* Clean Unobstructed Action Ribbon nestled cleanly beneath the video canvas */}
        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 -mt-8 sm:-mt-12 pb-6">
          <div className="bg-white/95 backdrop-blur-md border border-[#DFE3D5] rounded-2xl shadow-sm px-5 py-4 sm:px-6 sm:py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#455B50]">
                {isTe
                  ? 'నమస్కారం · అధికారిక గ్రామ పారదర్శకత పోర్టల్'
                  : 'Namaskaram · Official Village Transparency Portal'}
              </div>
              <h1 className="font-display text-lg sm:text-2xl font-bold text-[#1B6B3A] leading-snug mt-0.5">
                {t('villageName')}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3 sm:gap-5 text-xs sm:text-sm font-semibold">
              <button
                type="button"
                onClick={() => onSwitchTab('funds')}
                className="text-[#162E21] hover:text-[#1B6B3A] underline-offset-4 hover:underline transition cursor-pointer whitespace-nowrap"
              >
                {isTe ? 'నిధులు & బిల్లు CSV' : 'Funds & Bill CSVs'}
              </button>
              <button
                type="button"
                onClick={() => onSwitchTab('scheme')}
                className="text-[#162E21] hover:text-[#D97724] underline-offset-4 hover:underline transition cursor-pointer whitespace-nowrap"
              >
                {isTe ? '₹3,000 పథకం' : '₹3,000 Scheme'}
              </button>
              <button
                type="button"
                onClick={() => onSwitchTab('services')}
                className="text-[#162E21] hover:text-[#1B6B3A] underline-offset-4 hover:underline transition cursor-pointer whitespace-nowrap"
              >
                {isTe ? 'పత్రాలు & పన్నులు' : 'Certificates & Tax'}
              </button>
              <button
                type="button"
                onClick={() => onSwitchTab('wards')}
                className="text-[#162E21] hover:text-[#1B6B3A] underline-offset-4 hover:underline transition cursor-pointer whitespace-nowrap"
              >
                {isTe ? '8 వార్డులు' : '8 Wards'}
              </button>
              <button
                type="button"
                onClick={onOpenVoiceComplaint}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white font-bold transition cursor-pointer whitespace-nowrap shadow-sm"
              >
                <Mic className="w-4 h-4 text-[#F4C44E]" />
                <span>{isTe ? 'మీ సమస్యను చెప్పండి' : 'Speak Your Problem'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenReportProblem}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#D97724] hover:bg-[#B85D12] text-white font-semibold transition cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Camera className="w-4 h-4" />
                <span>{isTe ? 'ఫోటోతో సమస్య తెలపండి' : 'Report w/ Photo'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !bigTileMode;
                  onToggleBigTileMode();
                  if (next) {
                    readAloudText(
                      isTe
                        ? 'సరళ పెద్ద-బటన్ మోడ్ ప్రారంభమైంది. కావలసిన పెద్ద బటన్‌ను నొక్కండి.'
                        : 'Easy Big-Tile Mode enabled. Tap any large button below.',
                      lang
                    );
                  }
                }}
                className={`flex items-center gap-1.5 px-4 py-2.5 rounded-lg border font-bold transition cursor-pointer whitespace-nowrap ${
                  bigTileMode
                    ? 'bg-[#223B38] text-[#F4C44E] border-[#223B38]'
                    : 'bg-[#EFF5EA] text-[#1B6B3A] border-[#CFE0C7] hover:bg-[#DCEBD7]'
                }`}
              >
                <Volume2 className="w-4 h-4" />
                <span>{bigTileMode ? (isTe ? 'పూర్తి పోర్టల్' : 'Full Portal') : (isTe ? 'సరళ పెద్ద బటన్లు' : 'Easy Mode')}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* PERSISTENT EASY BIG-TILE TELUGU MODE (Rural & Elder Friendly) */}
      {bigTileMode ? (
        <section className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#162E21]">
                {isTe ? 'సరళ పెద్ద-బటన్ మోడ్ (ఒకే ట్యాప్)' : 'Easy Big-Tile Village Mode'}
              </h2>
              <p className="text-sm text-[#455B50] mt-1">
                {isTe
                  ? 'చిన్న అక్షరాలు చదవడం అవసరం లేదు — కావలసిన పెద్ద బటన్‌ను నొక్కండి.'
                  : 'Large touch targets and clear Telugu labels for effortless mobile access.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleBigTileMode}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-[#DFE3D5] text-xs font-bold text-[#162E21] cursor-pointer hover:border-[#1B6B3A]"
            >
              <LayoutGrid className="w-4 h-4 text-[#1B6B3A]" />
              <span>{isTe ? 'పూర్తి పోర్టల్‌కు వెళ్ళండి' : 'Switch to Full Portal'}</span>
            </button>
          </div>

          {/* Live Notice + Audio + WhatsApp Share Card */}
          <div className="rounded-3xl bg-[#F5EBD7] border-2 border-[#A62B22]/35 p-4 sm:p-5 space-y-3">
            <div className="flex items-start gap-2.5">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#A62B22] text-white text-[11px] font-bold shrink-0">
                <Megaphone className="w-3.5 h-3.5" />
                <span>{isTe ? 'ప్రకటన' : 'Notice'}</span>
              </span>
              <p className="text-sm sm:text-base font-bold text-[#162E21] leading-snug">
                {isTe ? data.noticeTe || data.notice : data.notice}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  readAloudText(
                    isTe ? `తాజా ప్రకటన: ${data.noticeTe || data.notice}` : `Latest notice: ${data.notice}`,
                    lang
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#223B38] text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                <Volume2 className="w-4 h-4 text-[#F4C44E]" />
                <span>{isTe ? 'ప్రకటన వినండి' : 'Read Aloud'}</span>
              </button>
              <button
                type="button"
                onClick={onShareNotice}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1FB658] text-[#0B3B1E] text-xs sm:text-sm font-extrabold cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>{isTe ? 'WhatsApp లో పంపండి' : 'Share on WhatsApp'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                key: 'speak',
                title: isTe ? 'సమస్య చెప్పండి' : 'Speak Problem',
                sub: isTe ? 'మైక్ నొక్కి తెలుగులో మాట్లాడండి' : 'Record your complaint by voice',
                bg: '#D97724',
                Icon: Mic,
                speech: isTe ? 'సమస్య చెప్పండి. మైక్ రికార్డర్ తెరుచుకుంటోంది.' : 'Opening voice complaint recorder.',
                onClick: onOpenVoiceComplaint,
              },
              {
                key: 'photo',
                title: isTe ? 'ఫోటోతో సమస్య' : 'Report w/ Photo',
                sub: isTe ? 'ఫోటో తీసి నేరుగా నమోదు చేయండి' : 'Snap a photo & report issue',
                bg: '#A62B22',
                Icon: Camera,
                speech: isTe ? 'ఫోటోతో సమస్య నమోదు పేజీ తెరుచుకుంటోంది.' : 'Opening photo complaint form.',
                onClick: onOpenReportProblem,
              },
              {
                key: 'status',
                title: isTe ? 'ఫిర్యాదు స్థితి' : 'Track Problems',
                sub: isTe ? 'మీ సమస్య ఏ దశలో ఉందో చూడండి' : 'See open & resolved complaints',
                bg: '#1B6B3A',
                Icon: Search,
                speech: isTe ? 'ఫిర్యాదు స్థితి పేజీ తెరుచుకుంటోంది.' : 'Opening complaint tracking page.',
                onClick: () => onSwitchTab('problems'),
              },
              {
                key: 'scheme',
                title: isTe ? '₹3,000 పథకం' : '₹3,000 Scheme',
                sub: isTe ? 'అర్హులు, దరఖాస్తులు & చెల్లింపులు' : 'Eligibility & monthly payouts',
                bg: '#356E78',
                Icon: Wallet,
                speech: isTe ? 'మూడు వేల రూపాయల సంక్షేమ పథకం పేజీ తెరుచుకుంటోంది.' : 'Opening the three thousand rupee welfare scheme page.',
                onClick: () => onSwitchTab('scheme'),
              },
              {
                key: 'funds',
                title: isTe ? 'గ్రామ నిధులు' : 'Village Funds',
                sub: isTe ? 'ఆదాయం, ఖర్చులు & బిల్లుల వివరాలు' : 'Income, expenses & bills',
                bg: '#14532D',
                Icon: Landmark,
                speech: isTe ? 'గ్రామ నిధుల లెడ్జర్ తెరుచుకుంటోంది.' : 'Opening village funds ledger.',
                onClick: () => onSwitchTab('funds'),
              },
              {
                key: 'meetings',
                title: isTe ? 'గ్రామ సభ & వార్డులు' : 'Meetings & Wards',
                sub: isTe ? 'సభ తేదీలు & వార్డు పనుల వివరాలు' : 'Schedules & village resolutions',
                bg: '#223B38',
                Icon: Megaphone,
                speech: isTe ? 'గ్రామ సభ సమావేశాల పేజీ తెరుచుకుంటోంది.' : 'Opening Gram Sabha meetings page.',
                onClick: () => onSwitchTab('meetings'),
              },
            ].map(({ key, title, sub, bg, Icon, speech, onClick }) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  readAloudText(speech, lang);
                  onClick();
                }}
                className="rounded-3xl p-6 sm:p-7 text-left text-white shadow-md hover:scale-[1.01] active:scale-[0.98] transition flex flex-col justify-between min-h-[168px] cursor-pointer"
                style={{ backgroundColor: bg }}
              >
                <div className="w-14 h-14 rounded-2xl bg-white/20 flex items-center justify-center">
                  <Icon className="w-8 h-8 text-white" />
                </div>
                <div className="mt-4">
                  <div className="text-xl sm:text-2xl font-extrabold leading-tight">{title}</div>
                  <div className="text-xs sm:text-sm text-white/90 mt-1 font-medium">{sub}</div>
                </div>
              </button>
            ))}
          </div>
        </section>
      ) : (
      <>

      {/* LIVE NOTICE RIBBON (Gram Sabha Notice) */}
      <div
        role="region"
        aria-label={isTe ? 'గ్రామ సభ అత్యవసర ప్రకటన' : 'Urgent Gram Sabha Notice'}
        className="notice-urgent-pulse bg-[#F5EBD7] border-y-2 border-[#A62B22]/45 relative overflow-hidden"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
          <div className="flex flex-wrap sm:flex-nowrap items-start sm:items-center gap-2.5 text-[#162E21] max-w-4xl">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#A62B22] text-white text-[11px] font-bold tracking-wide uppercase shrink-0 shadow-xs">
              <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                <span className="notice-dot-pulse absolute inline-flex h-full w-full rounded-full bg-[#F4C44E]" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#F4C44E]" />
              </span>
              <Megaphone className="w-3.5 h-3.5 shrink-0" />
              <span>{isTe ? 'అత్యవసరం' : 'Urgent'}</span>
            </span>
            <span className="leading-snug font-semibold text-[#162E21]">
              {isTe ? data.noticeTe || data.notice : data.notice}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onShareNotice}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1FB658] text-[#0B3B1E] text-xs font-extrabold transition cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{isTe ? 'WhatsApp షేర్' : 'Share'}</span>
            </button>
            {isSarpanch && (
              <button
                type="button"
                onClick={onOpenEditNotice}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#D4C3A3] text-[#162E21] text-xs font-semibold hover:border-[#A62B22] transition cursor-pointer whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{t('editNotice')}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* BAND 1: PADDY-GREEN CITIZEN SERVICES & SLATE CHALKBOARD LATEST UPDATES */}
      <section className="paddy-band py-12 sm:py-16 px-4 sm:px-6">
        <div className="relative z-10 max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left 8 cols: Village Citizen Services Grid */}
          <div className="lg:col-span-8 space-y-6">
            <div>
              <div className="text-xs sm:text-sm font-medium text-[#F4C44E]">
                {isTe ? 'ప్రతి ఇంటికి ఉపయోగపడే' : 'Everyday Village'}
              </div>
              <h2 className="text-2xl sm:text-4xl font-bold text-white leading-tight mt-0.5">
                {isTe ? 'పౌర సేవలు' : 'Citizen Services'}
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {data.pushServices.map((svc) => {
                const accent = serviceAccentColors[svc.key] || '#1B6B3A';
                return (
                  <button
                    key={svc.key}
                    type="button"
                    onClick={() => onOpenService(svc)}
                    className="group text-left bg-[#FAF9F3] hover:bg-white rounded-xl p-4 border border-white/25 transition duration-200 hover:-translate-y-0.5 shadow-sm flex items-start gap-3.5 cursor-pointer"
                  >
                    <div
                      className="w-10 h-10 rounded-lg flex items-center justify-center text-white shrink-0 mt-0.5"
                      style={{ backgroundColor: accent }}
                    >
                      <ServiceIcon serviceKey={svc.key} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-[#162E21] group-hover:text-[#1B6B3A] transition truncate">
                        {isTe ? svc.titleTe : svc.titleEn}
                      </div>
                      <div className="text-xs text-[#455B50] mt-0.5 leading-snug">
                        {isTe ? svc.statusTe : svc.statusEn}
                        <span aria-hidden="true"> · </span>
                        <span className="text-[#5C7065]">{isTe ? svc.timingTe : svc.timing}</span>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#6E8A87] group-hover:text-[#D97724] shrink-0 mt-1 transition" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right 4 cols: Deep Slate Chalkboard Latest Updates Card */}
          <div className="lg:col-span-4 space-y-6">
            <div>
              <div className="text-xs sm:text-sm font-medium text-[#F4C44E]">
                {isTe ? 'తాజా' : 'Latest'}
              </div>
              <h2 className="text-2xl sm:text-4xl font-bold text-white leading-tight mt-0.5">
                {isTe ? 'అప్‌డేట్లు' : 'Updates'}
              </h2>
            </div>

            <div className="chalk-panel rounded-2xl p-6 text-white shadow-lg border border-white/10 space-y-5">
              <ul className="space-y-4 text-xs sm:text-sm font-medium leading-relaxed">
                {updatesList.map((u) => (
                  <li key={u.id}>
                    <button
                      type="button"
                      onClick={u.action}
                      className="w-full text-left flex items-start gap-2.5 text-white/95 hover:text-[#F4C44E] transition cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4 text-[#F4C44E] mt-0.5 shrink-0" />
                      <span>{u.label}</span>
                    </button>
                  </li>
                ))}
              </ul>

              <div className="pt-4 border-t border-white/15 flex items-center justify-between gap-2 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => onSwitchTab('settings')}
                  className="text-[#F4C44E] hover:underline cursor-pointer whitespace-nowrap"
                >
                  {isTe ? 'అన్ని ప్రకటనలు →' : 'All Announcements →'}
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchTab('downloads')}
                  className="text-white/90 hover:text-white hover:underline cursor-pointer whitespace-nowrap"
                >
                  {isTe ? 'CSV డౌన్‌లోడ్లు' : 'Downloads'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* BAND 2: WATERCOLOR PARCHMENT — PANCHAYAT FUNDS AT A GLANCE */}
      <section className="watercolor-paper py-14 sm:py-20 px-4 sm:px-6 border-b border-[#DFE3D5]">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left intro */}
          <div className="lg:col-span-4 text-center lg:text-left space-y-2.5">
            <div className="text-sm font-medium text-[#455B50]">
              {isTe ? 'కొకనారాయణపాలెం' : 'Kokanarayanapalem'}
            </div>
            <h2 className="text-3xl sm:text-4xl font-bold leading-tight text-[#D97724]">
              {isTe ? 'నిధుల లెక్కలు' : 'Institutions & Funds'}
            </h2>
            <p className="text-sm text-[#3E5549] leading-relaxed pt-1 max-w-md mx-auto lg:mx-0">
              {isTe
                ? 'ప్రతి రూపాయి ఎందుకు వాడాము, ఎంత మిగిలింది మరియు డూప్లికేట్ లేని ₹3,000 పథకం వివరాలు ప్రత్యక్షంగా చూడండి.'
                : 'Every rupee received, exact reason spent, remaining balance, and duplicate-free ₹3,000 scheme verified openly.'}
            </p>
            <div className="pt-3 flex flex-wrap justify-center lg:justify-start gap-2.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => onSwitchTab('funds')}
                className="px-4 py-2.5 rounded-lg text-white bg-[#1B6B3A] hover:bg-[#14532D] transition cursor-pointer whitespace-nowrap"
              >
                {isTe ? 'బిల్లులు & CSV' : 'Bills & CSV'}
              </button>
              <button
                type="button"
                onClick={() => onSwitchTab('wards')}
                className="px-4 py-2.5 rounded-lg border border-[#1B6B3A] text-[#1B6B3A] bg-white hover:bg-[#E4F2DD] transition cursor-pointer whitespace-nowrap"
              >
                {isTe ? '8 వార్డులు' : '8 Wards'}
              </button>
            </div>
          </div>

          {/* Right giant tabular numbers in forest paddy ink */}
          <div className="lg:col-span-8 space-y-7">
            <div className="text-center pb-6 border-b border-[#DFE3D5]">
              <div className="text-3xl sm:text-5xl font-bold tabular-nums text-[#1B6B3A]">
                {fmtINR(financials.totalAvailable)}
              </div>
              <div className="text-xs sm:text-sm font-medium text-[#455B50] mt-2">
                {t('statReceived')} ({fmtINR(financials.opening)} + {fmtINR(financials.grantsIncome)})
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#DFE3D5] text-center">
              <div className="py-4 sm:py-1 px-4">
                <div className="text-2xl sm:text-4xl font-bold tabular-nums text-[#8C3B2B]">
                  {fmtINR(financials.totalSpent)}
                </div>
                <div className="text-xs sm:text-sm text-[#455B50] mt-1.5">{t('statSpent')}</div>
              </div>
              <div className="py-4 sm:py-1 px-4">
                <div className="text-2xl sm:text-4xl font-bold tabular-nums text-[#1B6B3A]">
                  {fmtINR(financials.remaining)}
                </div>
                <div className="text-xs sm:text-sm text-[#455B50] mt-1.5">{t('statBalance')}</div>
              </div>
              <div className="py-4 sm:py-1 px-4">
                <div className="text-2xl sm:text-4xl font-bold tabular-nums text-[#223B38]">
                  8 / {data.beneficiaries.length}
                </div>
                <div className="text-xs sm:text-sm text-[#455B50] mt-1.5">
                  {isTe ? 'వార్డులు / ₹3,000 కుటుంబాలు' : 'Wards / ₹3,000 Families'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs pt-2 text-[#3E5549]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#1B6B3A]">
                {audit.clean ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-[#A62B22]" />
                )}
                {audit.clean ? t('dupsVerified') : t('alertsFound')}
              </span>
              <span aria-hidden="true" className="text-[#BCC4B5]">·</span>
              <span className="font-semibold text-[#B85D12]">
                {t('statProblems')}: {openProblems}
              </span>
              <span aria-hidden="true" className="text-[#BCC4B5]">·</span>
              <button
                type="button"
                onClick={onDownloadLedgerCSV}
                className="inline-flex items-center gap-1 font-semibold text-[#1B6B3A] hover:underline cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t('downloadAllCSV')}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* OFFICIAL VILLAGE REPRESENTATIVES — Sarpanch & All 8 Ward Members */}
      <VillageRepresentativesSection
        lang={lang}
        representatives={representatives}
        wards={data.wards}
        onSelectWard={onSelectWard || (() => onSwitchTab('wards'))}
      />

      {/* OUR VILLAGE TEMPLES — Independent profiles & transparency overview */}
      <HomeTemplesSection
        lang={lang}
        temples={temples}
        events={templeEvents}
        onOpenTemple={(tid) => (onOpenTemple ? onOpenTemple(tid) : onSwitchTab('temples'))}
        onOpenAllTemples={() => onSwitchTab('temples')}
      />

      {/* BAND 3: QUICK ACCESS SECTION CARDS */}
      <section className="w-full py-12 px-4 sm:px-6 bg-white border-b border-[#DFE3D5]">
        <div className="max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              tab: 'funds' as TabId,
              title: t('navFunds'),
              sub: isTe ? 'ప్రతి బిల్లు కారణం & విడి CSV' : 'Every bill reason & CSV',
              bg: '#FAF9F3',
              accent: '#8C3B2B',
            },
            {
              tab: 'scheme' as TabId,
              title: t('navScheme'),
              sub: isTe
                ? `${data.beneficiaries.length} కుటుంబాలు · డూప్లికేట్ లాక్`
                : `${data.beneficiaries.length} families · Duplicate locked`,
              bg: '#EFF5EA',
              accent: '#1B6B3A',
            },
            {
              tab: 'wards' as TabId,
              title: t('navWards'),
              sub: isTe ? 'వార్డుపై నొక్కి పూర్తి వివరాలు చూడండి' : 'Click any ward for full panel',
              bg: '#EEF4F4',
              accent: '#356E78',
            },
            {
              tab: 'meetings' as TabId,
              title: t('navMeetings'),
              sub: isTe ? 'వార్డు సభ్యుల ఇన్‌పుట్ & తీర్మానాలు' : 'Member inputs & Gram Sabha',
              bg: '#FDEFE0',
              accent: '#D97724',
            },
          ].map((c) => (
            <button
              key={c.tab}
              type="button"
              onClick={() => onSwitchTab(c.tab)}
              className="group text-left rounded-xl p-5 border border-[#DFE3D5] hover:border-[#4A993A] transition duration-200 hover:-translate-y-0.5 cursor-pointer flex flex-col justify-between min-h-[128px]"
              style={{ backgroundColor: c.bg }}
            >
              <div>
                <div className="text-base font-bold" style={{ color: c.accent }}>
                  {c.title}
                </div>
                <div className="text-xs text-[#455B50] mt-1.5 leading-relaxed">{c.sub}</div>
              </div>
              <div
                className="inline-flex items-center gap-1 text-xs font-semibold mt-4 group-hover:translate-x-0.5 transition"
                style={{ color: c.accent }}
              >
                <span>{t('viewDetails')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* BAND 4: VILLAGE FEEDBACK / APP REVIEWS */}
      <section className="watercolor-paper py-14 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-[#D97724]">
                {isTe ? 'గ్రామస్తుల అభిప్రాయాలు' : 'Village Feedback'}
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#1B6B3A] mt-0.5">
                {isTe ? 'యాప్ సమీక్షలు' : 'App Reviews'}
              </h2>
            </div>

            <div className="flex items-center gap-3.5 rounded-xl bg-white border border-[#DFE3D5] px-5 py-3 shadow-xs">
              <div className="text-3xl font-bold tabular-nums text-[#1B6B3A]">{avgStars}</div>
              <div className="text-xs">
                <div className="flex items-center gap-0.5 text-[#D97724]">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star
                      key={n}
                      className="w-4 h-4"
                      fill={n <= Math.round(Number(avgStars)) ? '#D97724' : 'transparent'}
                    />
                  ))}
                </div>
                <div className="text-[#455B50] font-medium mt-0.5">
                  {data.reviews.length} {isTe ? 'సమీక్షలు' : 'reviews'}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Reviews list */}
            <div className="lg:col-span-7 space-y-3.5">
              {data.reviews.map((r, idx) => (
                <article
                  key={r.id}
                  className="bg-white border border-[#DFE3D5] rounded-xl p-5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-[#162E21]">
                      <span
                        className="font-bold text-sm"
                        style={{ color: getWardColor((idx % 4) + 1) }}
                      >
                        {r.name}
                      </span>
                      <span aria-hidden="true" className="text-[#BCC4B5]">·</span>
                      <span className="text-[#455B50] font-medium">{r.role}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-0.5 text-[#D97724]">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className="w-3.5 h-3.5"
                            fill={n <= Number(r.stars || 5) ? '#D97724' : 'transparent'}
                          />
                        ))}
                      </div>
                      <span className="text-[#667B70] tabular-nums">{r.date}</span>
                    </div>
                  </div>
                  <p className="text-sm text-[#2E4237] leading-relaxed">{r.text}</p>
                </article>
              ))}
            </div>

            {/* Submit Review Form — Chalkboard Card */}
            <form
              onSubmit={handleReviewSubmit}
              className="lg:col-span-5 chalk-panel rounded-2xl p-6 text-white shadow-md space-y-4 border border-white/10"
            >
              <h3 className="text-lg font-bold text-[#F4C44E]">
                {isTe ? 'మీ సమీక్షను రాయండి' : 'Share Your Review'}
              </h3>

              <div>
                <div className="text-xs text-white/80 mb-1.5">
                  {isTe ? 'మీ రేటింగ్ ఎంచుకోండి' : 'Select Rating'}
                </div>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setStars(n)}
                      aria-label={`Rate ${n} stars`}
                      className="p-1 cursor-pointer hover:scale-110 transition"
                    >
                      <Star
                        className="w-6 h-6"
                        color={n <= stars ? '#F4C44E' : '#8FA6A4'}
                        fill={n <= stars ? '#F4C44E' : 'transparent'}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="rev-name" className="block text-xs text-white/85 mb-1">
                  {isTe ? 'మీ పేరు' : 'Your Name'}
                </label>
                <input
                  id="rev-name"
                  type="text"
                  value={revName}
                  onChange={(e) => setRevName(e.target.value)}
                  placeholder={isTe ? 'మీ పేరు' : 'Your name'}
                  className="w-full px-3.5 py-2.5 rounded-lg text-sm text-[#162E21] bg-white border border-transparent focus:border-[#F4C44E]"
                />
              </div>

              <div>
                <label htmlFor="rev-text" className="block text-xs text-white/85 mb-1">
                  {isTe ? 'మీ అభిప్రాయం *' : 'Your Feedback *'}
                </label>
                <textarea
                  id="rev-text"
                  rows={3}
                  required
                  value={revText}
                  onChange={(e) => setRevText(e.target.value)}
                  placeholder={
                    isTe
                      ? 'ఈ యాప్ ఎలా ఉపయోగపడిందో రాయండి...'
                      : 'Share how this portal helps the village...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg text-sm text-[#162E21] bg-white border border-transparent focus:border-[#F4C44E]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-[#D97724] hover:bg-[#B85D12] text-white text-sm font-semibold transition cursor-pointer"
              >
                {isTe ? 'సమీక్ష పంపండి' : 'Submit Review'}
              </button>
            </form>
          </div>
        </div>
      </section>
      </>
      )}
    </div>
  );
}

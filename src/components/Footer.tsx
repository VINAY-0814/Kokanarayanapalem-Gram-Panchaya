import type { Lang, TabId } from '../types/portal';
import { PANCHAYAT_LOGO_SRC } from '../utils/portalHelpers';

interface FooterProps {
  lang: Lang;
  lastUpdated: string;
  onSwitchTab: (tab: TabId) => void;
  onDownloadLedger: () => void;
  canExportCsv?: boolean;
}

export function Footer({ lang, lastUpdated, onSwitchTab, onDownloadLedger, canExportCsv = false }: FooterProps) {
  const isTe = lang === 'te';

  return (
    <footer className="no-print chalk-panel text-white/85 border-t-[3px] border-[#4A993A] mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-xs">
        <div className="flex items-center gap-3.5">
          <img
            src={PANCHAYAT_LOGO_SRC}
            alt="Kokanarayanapalem Gram Panchayat logo"
            className="w-11 h-11 rounded-full bg-white object-cover shrink-0 border border-white/20"
          />
          <div className="max-w-xl leading-relaxed">
            <div className="font-semibold text-white text-sm">
              {isTe
                ? 'కొకనారాయణపాలెం గ్రామ పంచాయతీ పారదర్శకత పోర్టల్'
                : 'Kokanarayanapalem Gram Panchayat Transparency Portal'}
            </div>
            <div className="text-white/75 mt-0.5">
              {isTe
                ? `చివరి అప్‌డేట్: ${lastUpdated} · ప్రతి రూపాయి ఖర్చు కారణం, ₹3,000 పథకం మరియు గ్రామ సభ వివరాలు ప్రజలందరికీ అందుబాటులో ఉంటాయి.`
                : `Last updated: ${lastUpdated} · Every rupee spent, reason used, ₹3,000 welfare audit, and Gram Sabha records open to all villagers.`}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-white/85 font-medium">
          <button
            type="button"
            onClick={() => onSwitchTab('home')}
            className="hover:text-[#F4C44E] transition cursor-pointer whitespace-nowrap"
          >
            {isTe ? 'హోమ్' : 'Home'}
          </button>
          <button
            type="button"
            onClick={() => onSwitchTab('funds')}
            className="hover:text-[#F4C44E] transition cursor-pointer whitespace-nowrap"
          >
            {isTe ? 'నిధులు & బిల్లులు' : 'Funds & Bills'}
          </button>
          <button
            type="button"
            onClick={() => onSwitchTab('scheme')}
            className="hover:text-[#F4C44E] transition cursor-pointer whitespace-nowrap"
          >
            {isTe ? '₹3,000 పథకం' : '₹3,000 Scheme'}
          </button>
          <button
            type="button"
            onClick={() => onSwitchTab('community')}
            className="hover:text-[#F4C44E] transition cursor-pointer whitespace-nowrap"
          >
            {isTe ? 'గ్రామ హబ్ & అత్యవసర' : 'Community & SOS'}
          </button>
          <button
            type="button"
            onClick={() => onSwitchTab('temples')}
            className="hover:text-[#F4C44E] transition cursor-pointer whitespace-nowrap"
          >
            {isTe ? 'దేవాలయాలు' : 'Temples'}
          </button>
          {canExportCsv && (
            <button
              type="button"
              onClick={onDownloadLedger}
              className="hover:text-[#F4C44E] transition cursor-pointer whitespace-nowrap"
            >
              {isTe ? 'CSV డౌన్‌లోడ్' : 'Download CSV'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onSwitchTab('settings')}
            className="hover:text-[#F4C44E] transition cursor-pointer whitespace-nowrap"
          >
            {isTe ? 'సెట్టింగ్‌లు' : 'Settings'}
          </button>
        </div>
      </div>
    </footer>
  );
}

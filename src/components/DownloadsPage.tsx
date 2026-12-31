import { useEffect, useState } from 'react';
import { Calendar, Download, FileJson, FileSpreadsheet, FileText, Lock, QrCode, ShieldCheck } from 'lucide-react';
import type { FinancialsSummary, Lang, PortalData, SessionRole, TabId, TaxReceiptRecord } from '../types/portal';
import type { SmartComplaint, SmartUserProfile } from '../lib/firestoreService';
import { subscribeTaxReceipts } from '../lib/servicesStore';
import {
  downloadDisbursedCSV,
  downloadEligibilityCSV,
  downloadFullJSON,
  downloadLedgerCSV,
  downloadMeetingsCSV,
  downloadProblemsCSV,
  downloadWardsCSV,
  downloadWorksCSV,
} from '../utils/portalHelpers';
import { TransparencyReportModal } from './TransparencyReportModal';
import { MonthlySummaryModal } from './MonthlySummaryModal';
import { WardQRPostersModal } from './WardQRPostersModal';

interface DownloadsPageProps {
  lang: Lang;
  data: PortalData;
  financials: FinancialsSummary;
  complaints: SmartComplaint[];
  role: SessionRole;
  sessionVerified: boolean;
  smartUser: SmartUserProfile | null;
  onSwitchTab: (tab: TabId) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function DownloadsPage({
  lang,
  data,
  financials,
  complaints,
  role,
  sessionVerified,
  smartUser,
  onSwitchTab,
  onToast,
}: DownloadsPageProps) {
  const isTe = lang === 'te';
  const [showPdfReport, setShowPdfReport] = useState(false);
  const [showMonthlyPdf, setShowMonthlyPdf] = useState(false);
  const [showPosters, setShowPosters] = useState(false);
  const [taxReceipts, setTaxReceipts] = useState<TaxReceiptRecord[]>([]);

  const isAuthorizedOfficial =
    (sessionVerified && role.type === 'sarpanch') ||
    Boolean(smartUser && ['admin', 'sarpanch', 'secretary'].includes(smartUser.role));

  useEffect(() => {
    if (!isAuthorizedOfficial || !smartUser) {
      setTaxReceipts([]);
      return;
    }
    return subscribeTaxReceipts(smartUser, setTaxReceipts);
  }, [isAuthorizedOfficial, smartUser]);

  if (!isAuthorizedOfficial) {
    return (
      <div id="main-content" className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-5">
        <section className="bg-[#EFF5EA] border border-[#CFE0C7] rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-[#162E21] flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#1B6B3A]" />
              <span>
                {isTe
                  ? 'పబ్లిక్ ద్విభాషా పారదర్శకత నివేదిక (PDF)'
                  : 'Public Bilingual Transparency Report (PDF)'}
              </span>
            </h3>
            <p className="text-xs text-[#455B50] leading-relaxed">
              {isTe
                ? 'వ్యక్తిగత వివరాలు లేకుండా నిధుల నిల్వ, వార్డు బడ్జెట్లు, సంక్షేమ సంఖ్యలు మరియు ఫిర్యాదుల పరిష్కార శాతంతో కూడిన PDF నివేదిక.'
                : 'Privacy-safe summary PDF with funds balance, ward budgets, welfare counts, and complaint resolution rates (no personal IDs or phones).'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowPdfReport(true)}
              className="px-4 py-2.5 rounded-xl bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs sm:text-sm font-bold cursor-pointer flex items-center justify-center gap-1.5"
            >
              <FileText className="w-4 h-4" />
              <span>{isTe ? 'PDF నివేదిక' : 'Open PDF Report'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPosters(true)}
              className="px-4 py-2.5 rounded-xl border border-[#1B6B3A] bg-white text-[#1B6B3A] text-xs sm:text-sm font-bold cursor-pointer flex items-center justify-center gap-1.5"
            >
              <QrCode className="w-4 h-4" />
              <span>{isTe ? 'QR పోస్టర్లు' : 'QR Posters'}</span>
            </button>
          </div>
        </section>

        <section className="bg-white border-2 border-[#D97724]/30 rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FDEFE0] text-[#B85D12] flex items-center justify-center">
            <Lock className="w-7 h-7" />
          </div>
          <h3 className="text-xl font-bold text-[#162E21]">
            {isTe ? 'అధికారుల లాగిన్ మాత్రమే (CSV / JSON / పన్ను PDF)' : 'Official Sign-In Required (CSV / JSON / Tax Summary)'}
          </h3>
          <p className="text-sm text-[#455B50] leading-relaxed max-w-xl mx-auto">
            {isTe
              ? 'ప్రజల వ్యక్తిగత వివరాలు (ఫోన్ నంబర్లు, రేషన్ కార్డులు, ఆధార్ అంకెలు) మరియు పన్ను వసూళ్ల రికార్డులను రక్షించేందుకు అన్ని CSV/JSON బ్యాకప్‌లు మరియు నెలవారీ పన్ను PDF నివేదిక ధృవీకరించిన అధికారుల లాగిన్‌కు మాత్రమే పరిమితం చేయబడ్డాయి.'
              : 'To protect citizen privacy and tax roll records, CSV/JSON backups and the Monthly Panchayat & Tax Collection PDF summary are restricted to verified Sarpanch, Secretary, or Admin accounts.'}
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onSwitchTab('login-sarpanch')}
              className="px-5 py-2.5 rounded-xl bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs sm:text-sm font-semibold transition cursor-pointer"
            >
              {isTe ? 'సర్పంచ్ / అధికారుల లాగిన్' : 'Official Sign In'}
            </button>
            <button
              type="button"
              onClick={() => onSwitchTab('funds')}
              className="px-5 py-2.5 rounded-xl border border-[#DFE3D5] bg-[#FAF9F3] hover:border-[#1B6B3A] text-[#162E21] text-xs sm:text-sm font-semibold transition cursor-pointer"
            >
              {isTe ? 'పబ్లిక్ నిధులు చూడండి' : 'View Public Funds'}
            </button>
          </div>
        </section>

        {showPdfReport && (
          <TransparencyReportModal
            lang={lang}
            data={data}
            financials={financials}
            complaints={complaints}
            onClose={() => setShowPdfReport(false)}
          />
        )}
        <WardQRPostersModal
          open={showPosters}
          onClose={() => setShowPosters(false)}
          lang={lang}
          wards={data.wards}
        />
      </div>
    );
  }

  const items = [
    {
      title: isTe ? 'నిధుల లెడ్జర్ & బిల్లుల CSV' : 'Funds Ledger & Bills CSV',
      desc: isTe
        ? 'ప్రతి ఆదాయం, ప్రతి ఖర్చు బిల్లు కారణం మరియు ప్రజల ప్రయోజనం పూర్తి వివరాలు.'
        : 'All income grants, expense bills, exact reasons used, and community benefit.',
      count: `${data.ledger.length} rows`,
      action: () => {
        downloadLedgerCSV(data);
        onToast('Ledger CSV downloaded', 'success');
      },
    },
    {
      title: isTe ? '₹3,000 పథకం అర్హుల జాబితా CSV' : '₹3,000 Eligibility List CSV',
      desc: isTe
        ? 'అర్హులైన కుటుంబాలు, హౌస్ ID, రేషన్ కార్డ్ & ధృవీకరణ వివరాలు.'
        : 'Verified families with House ID, Ration Card, and Aadhaar last-4 audit fields.',
      count: `${data.beneficiaries.length} families`,
      action: () => {
        downloadEligibilityCSV(data.beneficiaries, false);
        onToast('Eligibility CSV downloaded', 'success');
      },
    },
    {
      title: isTe ? '₹3,000 నెలవారీ చెల్లింపుల CSV' : '₹3,000 Disbursements CSV',
      desc: isTe
        ? 'ప్రతి నెల చెల్లించిన DBT / నగదు రిఫరెన్స్ నంబర్ల జాబితా.'
        : 'Monthly payout records with DBT references and officer audit trails.',
      count: `${data.disbursements.length} payouts`,
      action: () => {
        downloadDisbursedCSV(data.disbursements, data.beneficiaries, 'all');
        onToast('Disbursements CSV downloaded', 'success');
      },
    },
    {
      title: isTe ? '8 వార్డుల సారాంశ CSV' : '8 Wards Summary CSV',
      desc: isTe
        ? 'వార్డు సభ్యుల సంప్రదింపు నంబర్లు, ఇళ్లు, బడ్జెట్ మరియు ఖర్చుల వివరాలు.'
        : 'Ward contacts, household counts, budgets, open issues, and total spend.',
      count: `${data.wards.length} wards`,
      action: () => {
        downloadWardsCSV(data);
        onToast('Wards CSV downloaded', 'success');
      },
    },
    {
      title: isTe ? 'అభివృద్ధి పనుల ట్రాకర్ CSV' : 'Development Works CSV',
      desc: isTe
        ? 'రోడ్లు, తాగునీరు, వీధి దీపాలు మరియు పాఠశాల పనుల పురోగతి.'
        : 'Active and completed village works, budgets, contractors, and target dates.',
      count: `${data.works.length} works`,
      action: () => {
        downloadWorksCSV(data.works);
        onToast('Works CSV downloaded', 'success');
      },
    },
    {
      title: isTe ? 'సమస్యల నివేదికల CSV' : 'Problem Reports CSV',
      desc: isTe
        ? 'ప్రజలు పంపిన ఫోటో సమస్యల ID, తేదీ, వార్డు మరియు పరిష్కార స్థితి.'
        : 'All reported citizen issues, landmarks, reporter details, and status notes.',
      count: `${data.problems.length} reports`,
      action: () => {
        downloadProblemsCSV(data.problems, false);
        onToast('Problems CSV downloaded', 'success');
      },
    },
    {
      title: isTe ? 'గ్రామ సభ & వార్డు సమావేశాల CSV' : 'Gram Sabha & Meetings CSV',
      desc: isTe
        ? 'ఎజెండా, తీర్మానాలు మరియు హాజరు రికార్డులు.'
        : 'Agendas, decisions, attendance counts, and schedules.',
      count: `${data.meetings.length} meetings`,
      action: () => {
        downloadMeetingsCSV(data.meetings);
        onToast('Meetings CSV downloaded', 'success');
      },
    },
  ];

  return (
    <div id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-medium border bg-[#EFF5EA] border-[#CFE0C7] text-[#1B6B3A]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            {isTe
              ? 'ధృవీకరించబడిన అధికారుల యాక్సెస్ యాక్టివ్‌గా ఉంది. PIN కోడ్‌లు JSON బ్యాకప్‌లో ఎప్పటికీ చేర్చబడవు.'
              : 'Verified official export session active. Legacy PIN credentials are always stripped from JSON backups.'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowMonthlyPdf(true)}
            className="px-3.5 py-2 rounded-lg bg-[#D97724] hover:bg-[#B85D12] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>{isTe ? 'నెలవారీ పన్ను & నిధుల PDF' : 'Monthly & Tax PDF'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPdfReport(true)}
            className="px-3.5 py-2 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{isTe ? 'పారదర్శకత PDF' : 'Transparency PDF'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPosters(true)}
            className="px-3.5 py-2 rounded-lg border border-[#1B6B3A] bg-white text-[#1B6B3A] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>{isTe ? 'అత్యవసర & వార్డు QR' : 'QR Posters'}</span>
          </button>
        </div>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.map((item) => (
          <div
            key={item.title}
            className="bg-white border border-[#DFE3D5] rounded-2xl p-5 flex flex-col justify-between gap-4"
          >
            <div>
              <div className="flex items-center justify-between gap-2 text-xs text-[#667B70]">
                <FileSpreadsheet className="w-5 h-5 text-[#1B6B3A]" />
                <span className="tabular-nums font-medium">{item.count}</span>
              </div>
              <h3 className="text-base font-bold text-[#162E21] mt-3">{item.title}</h3>
              <p className="text-xs text-[#455B50] mt-1.5 leading-relaxed">{item.desc}</p>
            </div>
            <button
              type="button"
              onClick={item.action}
              className="w-full flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#EFF5EA] hover:bg-[#1B6B3A] text-[#1B6B3A] hover:text-white border border-[#C9DEC1] text-xs font-semibold transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isTe ? 'CSV డౌన్‌లోడ్' : 'Download CSV'}</span>
            </button>
          </div>
        ))}

        {/* Full JSON Backup Card */}
        <div className="chalk-panel rounded-2xl p-5 text-white flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs text-[#F4C44E]">
              <FileJson className="w-5 h-5" />
              <span>JSON Backup</span>
            </div>
            <h3 className="text-base font-bold text-white mt-3">
              {isTe ? 'పూర్తి పోర్టల్ బ్యాకప్ (JSON)' : 'Full Portal Backup (JSON)'}
            </h3>
            <p className="text-xs text-white/80 mt-1.5 leading-relaxed">
              {isTe
                ? 'గ్రామ పంచాయతీ యొక్క అన్ని రికార్డులను ఒకే JSON ఫైల్‌గా భద్రపరుచుకోండి (PIN లు లేకుండా).'
                : 'Archive the sanitized portal dataset—ledger, scheme, wards, meetings, notices, and reviews (PINs removed).'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              downloadFullJSON(data);
              onToast('Full JSON backup downloaded', 'success');
            }}
            className="w-full flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#D97724] hover:bg-[#B85D12] text-white text-xs font-semibold transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isTe ? 'JSON డౌన్‌లోడ్' : 'Download JSON'}</span>
          </button>
        </div>
      </section>

      <section className="bg-[#FAF9F3] border border-[#DFE3D5] rounded-2xl p-5 flex items-start gap-3 text-xs text-[#455B50] leading-relaxed">
        <ShieldCheck className="w-5 h-5 text-[#1B6B3A] shrink-0 mt-0.5" />
        <div>
          <strong className="text-[#162E21]">
            {isTe ? 'UTF-8 CSV అనుకూలత: ' : 'UTF-8 CSV Compatibility: '}
          </strong>
          {isTe
            ? 'అన్ని CSV ఫైళ్లు Excel, Google Sheets మరియు LibreOffice లో తెలుగు అక్షరాలతో స్పష్టంగా తెరుచుకునేలా UTF-8 BOM తో రూపొందించబడ్డాయి.'
            : 'All CSV exports include a UTF-8 BOM so Telugu script and ₹ INR values open cleanly in Excel, Google Sheets, and LibreOffice.'}
        </div>
      </section>

      {showPdfReport && (
        <TransparencyReportModal
          lang={lang}
          data={data}
          financials={financials}
          complaints={complaints}
          onClose={() => setShowPdfReport(false)}
        />
      )}
      <MonthlySummaryModal
        open={showMonthlyPdf}
        onClose={() => setShowMonthlyPdf(false)}
        lang={lang}
        data={data}
        taxReceipts={taxReceipts}
      />
      <WardQRPostersModal
        open={showPosters}
        onClose={() => setShowPosters(false)}
        lang={lang}
        wards={data.wards}
      />
    </div>
  );
}

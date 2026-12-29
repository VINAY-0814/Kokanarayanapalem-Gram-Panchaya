import { Download, FileJson, FileSpreadsheet, ShieldCheck } from 'lucide-react';
import type { Lang, PortalData } from '../types/portal';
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

interface DownloadsPageProps {
  lang: Lang;
  data: PortalData;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function DownloadsPage({ lang, data, onToast }: DownloadsPageProps) {
  const isTe = lang === 'te';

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
        downloadEligibilityCSV(data.beneficiaries);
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
        downloadProblemsCSV(data.problems);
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
                ? 'గ్రామ పంచాయతీ యొక్క అన్ని రికార్డులను ఒకే JSON ఫైల్‌గా భద్రపరుచుకోండి.'
                : 'Archive the entire portal dataset—ledger, scheme, wards, meetings, notices, and reviews.'}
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
    </div>
  );
}

import { Printer, X, ShieldCheck } from 'lucide-react';
import type { FinancialsSummary, Lang, PortalData } from '../types/portal';
import type { SmartComplaint } from '../lib/firestoreService';
import {
  getRepresentativePhotoUrl,
  OFFICIAL_SARPANCH,
  VILLAGE_LOCATION,
} from '../data/officialRepresentatives';
import { PANCHAYAT_LOGO_SRC, getWardColor } from '../utils/portalHelpers';
import { RepresentativeAvatar } from './RepresentativeAvatar';

interface TransparencyReportModalProps {
  lang: Lang;
  data: PortalData;
  financials: FinancialsSummary;
  complaints: SmartComplaint[];
  onClose: () => void;
}

function formatINR(val: number): string {
  return `₹${Math.round(val || 0).toLocaleString('en-IN')}`;
}

export function TransparencyReportModal({
  lang,
  data,
  financials,
  complaints,
  onClose,
}: TransparencyReportModalProps) {
  const isTe = lang === 'te';
  const generatedDate = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const totalComplaints = complaints.length;
  const resolvedComplaints = complaints.filter((c) => c.status === 'Resolved').length;
  const resolutionRate = totalComplaints > 0 ? Math.round((resolvedComplaints / totalComplaints) * 100) : 0;
  const verifiedBeneficiaries = data.beneficiaries.filter((b) => b.status === 'Verified').length;
  const completedWorks = data.works.filter((w) => w.status === 'Completed' || w.progress >= 100).length;

  return (
    <div className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 print:p-0 print:bg-white print:static">
      <div className="max-w-4xl mx-auto bg-white rounded-2xl shadow-2xl border border-[#DFE3D5] overflow-hidden print:shadow-none print:border-0 print:rounded-none">
        {/* Controls (hidden when printing) */}
        <div className="px-5 py-3 bg-[#1B6B3A] text-white flex items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2 text-sm font-bold">
            <ShieldCheck className="w-4 h-4 text-[#F3D19C]" />
            <span>
              {isTe
                ? 'ద్విభాషా పారదర్శకత నివేదిక (PDF ప్రింట్ సిద్ధం)'
                : 'Bilingual Village Transparency Report (Print to PDF)'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-1.5 rounded-lg bg-[#D97724] hover:bg-[#B85D12] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isTe ? 'PDF గా సేవ్ / ప్రింట్' : 'Print / Save PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close report"
              className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Report Body */}
        <div className="p-6 sm:p-10 space-y-7 text-[#162E21]">
          <header className="flex items-center justify-between gap-4 border-b-2 border-[#1B6B3A] pb-5">
            <div className="flex items-center gap-4">
              <img
                src={PANCHAYAT_LOGO_SRC}
                alt="Panchayat Emblem"
                className="w-16 h-16 rounded-full border-2 border-[#1B6B3A] object-cover"
              />
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-[#1B6B3A]">
                  {VILLAGE_LOCATION.villageTe} గ్రామ పంచాయతీ · {VILLAGE_LOCATION.mandalTe}, {VILLAGE_LOCATION.districtTe}
                </div>
                <h1 className="text-2xl font-extrabold mt-0.5">
                  ప్రజా పారదర్శకత నివేదిక / Public Transparency Report
                </h1>
                <p className="text-xs text-[#455B50] mt-1">
                  తేదీ / Generated: {generatedDate} · సర్పంచ్ / Sarpanch: {OFFICIAL_SARPANCH.fullNameTe} ({OFFICIAL_SARPANCH.fullName})
                </p>
              </div>
            </div>
            <RepresentativeAvatar
              src={data.meta.sarpanch.photoURL || OFFICIAL_SARPANCH.photoURL}
              name={OFFICIAL_SARPANCH.fullName}
              size="lg"
              ringColor="#D97724"
              className="hidden sm:block"
            />
          </header>

          {/* Executive Financial & Service Summary */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-[#1B6B3A] border-b border-[#DFE3D5] pb-1">
              1. ఆర్థిక సారాంశం / Financial Summary
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl border border-[#DFE3D5] bg-[#FAF9F3] p-3">
                <div className="text-[#455B50]">మొత్తం అందుబాటులో ఉన్న నిధులు / Available</div>
                <div className="text-lg font-extrabold text-[#162E21] mt-1 tabular-nums">
                  {formatINR(financials.totalAvailable)}
                </div>
              </div>
              <div className="rounded-xl border border-[#DFE3D5] bg-[#FAF9F3] p-3">
                <div className="text-[#455B50]">మొత్తం ఖర్చులు / Total Spent</div>
                <div className="text-lg font-extrabold text-[#9A3412] mt-1 tabular-nums">
                  {formatINR(financials.totalSpent)}
                </div>
              </div>
              <div className="rounded-xl border border-[#DFE3D5] bg-[#EFF5EA] p-3">
                <div className="text-[#1B6B3A]">ప్రస్తుత నిల్వ / Remaining Balance</div>
                <div className="text-lg font-extrabold text-[#1B6B3A] mt-1 tabular-nums">
                  {formatINR(financials.remaining)}
                </div>
              </div>
              <div className="rounded-xl border border-[#DFE3D5] bg-[#FAF9F3] p-3">
                <div className="text-[#455B50]">₹3,000 సంక్షేమ ఖర్చు / Welfare Disbursed</div>
                <div className="text-lg font-extrabold text-[#162E21] mt-1 tabular-nums">
                  {formatINR(financials.welfareSpent)}
                </div>
              </div>
            </div>
          </section>

          {/* Welfare & Complaints Overview */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl border border-[#DFE3D5] p-4 space-y-1.5">
              <h2 className="font-bold text-sm text-[#1B6B3A]">
                2. ₹3,000 సంక్షేమ పథకం / Welfare Coverage
              </h2>
              <div className="flex justify-between">
                <span>మొత్తం నమోదిత కుటుంబాలు / Total Families</span>
                <strong className="tabular-nums">{data.beneficiaries.length}</strong>
              </div>
              <div className="flex justify-between">
                <span>ధృవీకరించబడినవి / Verified Families</span>
                <strong className="tabular-nums text-[#1B6B3A]">{verifiedBeneficiaries}</strong>
              </div>
              <div className="flex justify-between">
                <span>నెలవారీ చెల్లింపు రికార్డులు / Payout Entries</span>
                <strong className="tabular-nums">{data.disbursements.length}</strong>
              </div>
              <p className="text-[10px] text-[#667B70] pt-1">
                వ్యక్తిగత గోప్యత కోసం ఆధార్, రేషన్ కార్డ్, ఫోన్ నంబర్లు ఈ పబ్లిక్ నివేదికలో చూపబడవు.
              </p>
            </div>
            <div className="rounded-xl border border-[#DFE3D5] p-4 space-y-1.5">
              <h2 className="font-bold text-sm text-[#1B6B3A]">
                3. ప్రజా ఫిర్యాదులు & పనులు / Complaints & Works
              </h2>
              <div className="flex justify-between">
                <span>మొత్తం ఫిర్యాదులు / Total Complaints</span>
                <strong className="tabular-nums">{totalComplaints}</strong>
              </div>
              <div className="flex justify-between">
                <span>పరిష్కారమైనవి / Resolved</span>
                <strong className="tabular-nums text-[#1B6B3A]">
                  {resolvedComplaints} ({resolutionRate}%)
                </strong>
              </div>
              <div className="flex justify-between">
                <span>అభివృద్ధి పనులు / Development Works</span>
                <strong className="tabular-nums">
                  {completedWorks} / {data.works.length} పూర్తి
                </strong>
              </div>
              <div className="flex justify-between">
                <span>గ్రామ సభ సమావేశాలు / Meetings Logged</span>
                <strong className="tabular-nums">{data.meetings.length}</strong>
              </div>
            </div>
          </section>

          {/* Ward-Wise Breakdown */}
          <section className="space-y-2">
            <h2 className="text-base font-bold text-[#1B6B3A] border-b border-[#DFE3D5] pb-1">
              4. వార్డు వారీగా బడ్జెట్ & కుటుంబాలు / Ward-Wise Snapshot
            </h2>
            <table className="w-full text-left border-collapse text-xs border border-[#DFE3D5]">
              <thead className="bg-[#FAF9F3] border-b border-[#DFE3D5]">
                <tr>
                  <th className="p-2.5">వార్డు / Ward</th>
                  <th className="p-2.5">ప్రాతినిధ్యం / Member</th>
                  <th className="p-2.5 text-right">ఇళ్లు / Households</th>
                  <th className="p-2.5 text-right">బడ్జెట్ / Budget</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2E8]">
                {data.wards.map((w) => (
                  <tr key={w.id}>
                    <td className="p-2.5 font-semibold">
                      వార్డు {w.id} — {w.te} / {w.name}
                    </td>
                    <td className="p-2.5">
                      <div className="flex items-center gap-2">
                        <RepresentativeAvatar
                          src={w.photoURL || getRepresentativePhotoUrl(w.id)}
                          name={w.member}
                          size="xs"
                          ringColor={getWardColor(w.id)}
                        />
                        <span>{w.memberTe} / {w.member}</span>
                      </div>
                    </td>
                    <td className="p-2.5 text-right tabular-nums">{w.households}</td>
                    <td className="p-2.5 text-right tabular-nums font-bold">{formatINR(w.budget)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Recent Major Ledger Entries */}
          <section className="space-y-2">
            <h2 className="text-base font-bold text-[#1B6B3A] border-b border-[#DFE3D5] pb-1">
              5. ఇటీవలి ఆర్థిక లావాదేవీలు / Recent Ledger Entries (Latest 10)
            </h2>
            <table className="w-full text-left border-collapse text-[11px] border border-[#DFE3D5]">
              <thead className="bg-[#FAF9F3] border-b border-[#DFE3D5]">
                <tr>
                  <th className="p-2">తేదీ / Date</th>
                  <th className="p-2">వివరణ / Description</th>
                  <th className="p-2">వార్డు</th>
                  <th className="p-2 text-right">మొత్తం / Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2E8]">
                {data.ledger.slice(0, 10).map((entry) => (
                  <tr key={entry.id}>
                    <td className="p-2 whitespace-nowrap">{entry.date}</td>
                    <td className="p-2">
                      {entry.descTe || entry.desc} / {entry.desc}
                    </td>
                    <td className="p-2">{entry.ward > 0 ? `W${entry.ward}` : 'All'}</td>
                    <td
                      className={`p-2 text-right tabular-nums font-bold ${
                        entry.type === 'income' ? 'text-[#1B6B3A]' : 'text-[#9A3412]'
                      }`}
                    >
                      {entry.type === 'income' ? '+' : '-'}
                      {formatINR(entry.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <footer className="pt-6 border-t border-[#DFE3D5] flex items-end justify-between text-xs text-[#455B50]">
            <div>
              <div>కొకనారాయణపాలెం గ్రామ పంచాయతీ పోర్టల్</div>
              <div className="text-[11px]">Bilingual Public Transparency Record</div>
            </div>
            <div className="text-right">
              <div className="h-8" />
              <div className="border-t border-[#162E21] px-4 pt-1 font-semibold text-[#162E21]">
                {OFFICIAL_SARPANCH.fullNameTe} / {OFFICIAL_SARPANCH.fullName}
              </div>
              <div className="text-[11px] text-[#455B50]">
                సర్పంచ్ / Sarpanch · కొకనారాయణపాలెం గ్రామ పంచాయతీ
              </div>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}

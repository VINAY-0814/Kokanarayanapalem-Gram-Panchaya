import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Download,
  Plus,
  ShieldCheck,
  Search,
  Wallet,
} from 'lucide-react';
import type {
  Beneficiary,
  Disbursement,
  DuplicateAuditResult,
  Lang,
  PortalData,
  SessionRole,
} from '../types/portal';
import {
  downloadDisbursedCSV,
  downloadEligibilityCSV,
  fmtINR,
  getSchemeCategoryLabel,
  getWardColor,
} from '../utils/portalHelpers';
import { Modal } from './Modal';

interface SchemePageProps {
  lang: Lang;
  data: PortalData;
  audit: DuplicateAuditResult;
  role: SessionRole;
  sessionVerified: boolean;
  onAddBeneficiary: (b: Beneficiary) => void;
  onAddPayment: (d: Disbursement) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function SchemePage({
  lang,
  data,
  audit,
  role,
  sessionVerified,
  onAddBeneficiary,
  onAddPayment,
  onToast,
}: SchemePageProps) {
  const isTe = lang === 'te';
  const isSarpanch = sessionVerified && role.type === 'sarpanch';

  const [subTab, setSubTab] = useState<'eligibility' | 'disbursements'>('eligibility');
  const [wardFilter, setWardFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState('2026-12');
  const [showAudit, setShowAudit] = useState(false);
  const [showAddBen, setShowAddBen] = useState(false);
  const [showAddPay, setShowAddPay] = useState(false);

  // Add Beneficiary Form
  const [benName, setBenName] = useState('');
  const [benWard, setBenWard] = useState('1');
  const [benCat, setBenCat] = useState('elderly');
  const [benHouse, setBenHouse] = useState('');
  const [benRation, setBenRation] = useState('');
  const [benAadhaar4, setBenAadhaar4] = useState('');
  const [benAge, setBenAge] = useState('');
  const [benGuardian, setBenGuardian] = useState('');
  const [benPhone, setBenPhone] = useState('');

  // Record Payment Form
  const [payBenId, setPayBenId] = useState(data.beneficiaries[0]?.id || '');
  const [payMonth, setPayMonth] = useState('2026-12');
  const [payMethod, setPayMethod] = useState('DBT Bank');
  const [payTxn, setPayTxn] = useState('');

  const bMap = useMemo(
    () => new Map(data.beneficiaries.map((b) => [b.id, b])),
    [data.beneficiaries]
  );

  const months = useMemo(
    () => Array.from(new Set(data.disbursements.map((d) => d.month))).sort().reverse(),
    [data.disbursements]
  );

  const filteredBen = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.beneficiaries.filter((b) => {
      if (wardFilter !== 'all' && String(b.ward) !== wardFilter) return false;
      if (catFilter !== 'all' && b.category !== catFilter) return false;
      if (q) {
        const hay = `${b.id} ${b.name} ${b.nameTe} ${b.houseId} ${b.rationId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.beneficiaries, wardFilter, catFilter, search]);

  const filteredPay = useMemo(
    () =>
      data.disbursements.filter(
        (d) => monthFilter === 'all' || d.month === monthFilter
      ),
    [data.disbursements, monthFilter]
  );

  const monthTotal = useMemo(
    () => filteredPay.reduce((s, d) => s + Number(d.amount || 0), 0),
    [filteredPay]
  );

  // Live duplicate check inside Add Beneficiary modal
  const liveDupWarning = useMemo(() => {
    const h = benHouse.trim().toUpperCase();
    const r = benRation.trim().toUpperCase();
    const a = benAadhaar4.trim();
    const msgs: string[] = [];
    if (h && data.beneficiaries.some((b) => b.houseId.toUpperCase() === h)) {
      msgs.push(`House ID ${h} already registered`);
    }
    if (r && data.beneficiaries.some((b) => b.rationId.toUpperCase() === r)) {
      msgs.push(`Ration Card ${r} already registered`);
    }
    if (a.length === 4 && data.beneficiaries.some((b) => b.aadhaar4 === a)) {
      msgs.push(`Aadhaar last 4 digits ${a} already registered`);
    }
    return msgs;
  }, [benHouse, benRation, benAadhaar4, data.beneficiaries]);

  const payDupExists = useMemo(
    () =>
      data.disbursements.some(
        (d) => d.beneficiaryId === payBenId && d.month === payMonth
      ),
    [data.disbursements, payBenId, payMonth]
  );

  const handleAddBeneficiary = (e: FormEvent) => {
    e.preventDefault();
    if (liveDupWarning.length > 0) {
      onToast(
        isTe ? 'డూప్లికేట్ గుర్తించబడింది! నమోదు నిరోధించబడింది.' : 'Duplicate detected! Registration blocked.',
        'error'
      );
      return;
    }
    const nextId = `BEN-${String(data.beneficiaries.length + 1).padStart(3, '0')}`;
    onAddBeneficiary({
      id: nextId,
      name: benName.trim(),
      nameTe: benName.trim(),
      ward: Number(benWard),
      category: benCat,
      houseId: benHouse.trim().toUpperCase(),
      rationId: benRation.trim().toUpperCase(),
      aadhaar4: benAadhaar4.trim(),
      age: Number(benAge) || 0,
      guardian: benGuardian.trim() || 'Self',
      guardianTe: benGuardian.trim() || 'స్వయం',
      phone: benPhone.trim(),
      status: 'Active',
      verifiedBy: role.name || 'Sarpanch',
    });
    setShowAddBen(false);
    setBenName('');
    setBenHouse('');
    setBenRation('');
    setBenAadhaar4('');
    setBenAge('');
    setBenGuardian('');
    setBenPhone('');
    onToast(isTe ? `${nextId} అర్హుల జాబితాలో చేర్చబడింది!` : `${nextId} added cleanly!`, 'success');
  };

  const handleAddPayment = (e: FormEvent) => {
    e.preventDefault();
    if (payDupExists) {
      onToast(
        isTe ? 'ఈ నెలకు ఇప్పటికే ₹3,000 చెల్లించబడింది!' : 'Duplicate payment blocked for this month!',
        'error'
      );
      return;
    }
    const newPay: Disbursement = {
      id: `PAY-${Date.now().toString().slice(-5)}`,
      beneficiaryId: payBenId,
      month: payMonth,
      amount: 3000,
      date: new Date().toISOString().slice(0, 10),
      method: payMethod,
      txnId: payTxn.trim() || `DBT${Math.floor(100000 + Math.random() * 900000)}`,
      by: role.name || 'Sarpanch',
    };
    onAddPayment(newPay);
    setShowAddPay(false);
    setPayTxn('');
    onToast(
      isTe ? '₹3,000 చెల్లింపు నమోదైంది!' : '₹3,000 payment recorded!',
      'success'
    );
  };

  return (
    <div id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* KPI Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="print-card bg-white border border-[#DFE3D5] rounded-xl p-5">
          <div className="text-xs font-medium text-[#455B50]">
            {isTe ? 'అర్హులైన కుటుంబాలు' : 'Eligible Families'}
          </div>
          <div className="text-3xl font-bold tabular-nums text-[#1B6B3A] mt-1">
            {data.beneficiaries.length}
          </div>
          <div className="text-xs text-[#667B70] mt-1">
            {isTe ? 'ఒక్కో కుటుంబానికి నెలకు ₹3,000' : '₹3,000 per family every month'}
          </div>
        </div>
        <div className="print-card bg-white border border-[#DFE3D5] rounded-xl p-5">
          <div className="text-xs font-medium text-[#455B50]">
            {isTe ? 'నెలవారీ అవసరం' : 'Monthly Commitment'}
          </div>
          <div className="text-3xl font-bold tabular-nums text-[#D97724] mt-1">
            {fmtINR(data.beneficiaries.length * 3000)}
          </div>
          <div className="text-xs text-[#667B70] mt-1">
            {data.disbursements.length} {isTe ? 'చెల్లింపులు నమోదయ్యాయి' : 'payments recorded'}
          </div>
        </div>
        <div className="print-card bg-white border border-[#DFE3D5] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-[#455B50]">
              {isTe ? 'డూప్లికేట్ ఆడిట్ స్థితి' : 'Duplicate Audit Status'}
            </div>
            <div
              className={`inline-flex items-center gap-1.5 text-lg font-bold mt-1 ${
                audit.clean ? 'text-[#1B6B3A]' : 'text-[#A62B22]'
              }`}
            >
              {audit.clean ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
              <span>{audit.clean ? (isTe ? '100% స్వచ్ఛం' : '0 Duplicates') : (isTe ? 'హెచ్చరిక' : 'Alert Found')}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowAudit(true)}
            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#1B6B3A] hover:underline cursor-pointer w-fit"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{isTe ? 'ఆడిట్ నివేదిక చూడండి →' : 'View Audit Report →'}</span>
          </button>
        </div>
      </section>

      {/* Sub-navigation & Actions */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-white border border-[#DFE3D5] rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('eligibility')}
            className={`px-4 py-2 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
              subTab === 'eligibility'
                ? 'bg-[#1B6B3A] text-white'
                : 'text-[#455B50] hover:text-[#162E21]'
            }`}
          >
            {isTe ? 'అర్హుల జాబితా' : 'Eligibility List'} ({data.beneficiaries.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('disbursements')}
            className={`px-4 py-2 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
              subTab === 'disbursements'
                ? 'bg-[#1B6B3A] text-white'
                : 'text-[#455B50] hover:text-[#162E21]'
            }`}
          >
            {isTe ? 'నెలవారీ చెల్లింపులు' : 'Disbursements'} ({data.disbursements.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              subTab === 'eligibility'
                ? downloadEligibilityCSV(data.beneficiaries)
                : downloadDisbursedCSV(data.disbursements, data.beneficiaries, monthFilter)
            }
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#DFE3D5] text-[#162E21] hover:border-[#1B6B3A] text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isTe ? 'CSV డౌన్‌లోడ్' : 'Export CSV'}</span>
          </button>
          {isSarpanch && (
            <>
              <button
                type="button"
                onClick={() => setShowAddBen(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E4F2DD] border border-[#B8D7AD] text-[#14532D] text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isTe ? 'కొత్త కుటుంబం' : 'Add Family'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAddPay(true)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D97724] hover:bg-[#B85D12] text-white text-xs font-semibold cursor-pointer"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>{isTe ? '₹3,000 చెల్లింపు' : 'Record ₹3,000'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Sub-view 1: Eligibility */}
      {subTab === 'eligibility' && (
        <section className="print-card bg-white border border-[#DFE3D5] rounded-2xl overflow-hidden">
          <div className="no-print p-4 bg-[#FAF9F3] border-b border-[#DFE3D5] flex flex-wrap items-center gap-2.5">
            <select
              value={wardFilter}
              onChange={(e) => setWardFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs font-medium"
            >
              <option value="all">{isTe ? 'అన్ని వార్డులు' : 'All Wards'}</option>
              {data.wards.map((w) => (
                <option key={w.id} value={String(w.id)}>
                  {isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}
                </option>
              ))}
            </select>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs font-medium"
            >
              <option value="all">{isTe ? 'అన్ని వర్గాలు' : 'All Categories'}</option>
              <option value="orphan">{getSchemeCategoryLabel('orphan', isTe)}</option>
              <option value="single_parent">{getSchemeCategoryLabel('single_parent', isTe)}</option>
              <option value="elderly">{getSchemeCategoryLabel('elderly', isTe)}</option>
              <option value="widow">{getSchemeCategoryLabel('widow', isTe)}</option>
            </select>
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-[#667B70] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isTe ? 'పేరు / హౌస్ ID / రేషన్ కార్డ్' : 'Search name / house ID / ration card'}
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs focus:border-[#1B6B3A] outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#F5F1E5] border-b border-[#DFE3D5] text-[#3E5549] text-xs font-semibold">
                  <th className="py-3 px-4">{isTe ? 'పేరు & ID' : 'Beneficiary & ID'}</th>
                  <th className="py-3 px-4">{isTe ? 'వార్డు' : 'Ward'}</th>
                  <th className="py-3 px-4">{isTe ? 'వర్గం' : 'Category'}</th>
                  <th className="py-3 px-4">{isTe ? 'హౌస్ / రేషన్ / ఆధార్' : 'House / Ration / Aadhaar'}</th>
                  <th className="py-3 px-4">{isTe ? 'స్థితి' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBEEE4]">
                {filteredBen.map((b) => (
                  <tr key={b.id} className="hover:bg-[#FAF9F3]">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#162E21]">
                        {isTe ? b.nameTe || b.name : b.name}
                      </div>
                      <div className="text-[11px] text-[#667B70] font-mono">
                        {b.id} · {isTe ? `వయస్సు ${b.age}` : `Age ${b.age}`}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-semibold" style={{ color: getWardColor(b.ward) }}>
                      {isTe ? `వార్డు ${b.ward}` : `Ward ${b.ward}`}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#3E5549]">
                      {getSchemeCategoryLabel(b.category, isTe)}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-[#455B50] whitespace-nowrap">
                      {b.houseId} · {b.rationId} · XXXX-{b.aadhaar4}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-[#1B6B3A]">
                      {b.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Sub-view 2: Disbursements */}
      {subTab === 'disbursements' && (
        <section className="print-card bg-white border border-[#DFE3D5] rounded-2xl overflow-hidden">
          <div className="no-print p-4 bg-[#FAF9F3] border-b border-[#DFE3D5] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-[#455B50]">{isTe ? 'నెల:' : 'Month:'}</span>
              <select
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white font-semibold"
              >
                <option value="all">{isTe ? 'అన్ని నెలలు' : 'All Months'}</option>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="text-xs sm:text-sm font-bold tabular-nums text-[#1B6B3A]">
              {isTe ? 'మొత్తం చెల్లింపు: ' : 'Total Disbursed: '}
              {fmtINR(monthTotal)} ({filteredPay.length})
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#F5F1E5] border-b border-[#DFE3D5] text-[#3E5549] text-xs font-semibold">
                  <th className="py-3 px-4">{isTe ? 'నెల / తేదీ' : 'Month / Date'}</th>
                  <th className="py-3 px-4">{isTe ? 'లబ్ధిదారు' : 'Beneficiary'}</th>
                  <th className="py-3 px-4">{isTe ? 'విధానం & Ref' : 'Method & Ref'}</th>
                  <th className="py-3 px-4 text-right">{isTe ? 'మొత్తం' : 'Amount'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBEEE4]">
                {filteredPay.map((d) => {
                  const b = bMap.get(d.beneficiaryId);
                  return (
                    <tr key={d.id} className="hover:bg-[#FAF9F3]">
                      <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                        <div className="font-semibold text-[#162E21]">{d.month}</div>
                        <div className="text-[11px] text-[#667B70]">{d.date}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#162E21]">
                          {b ? (isTe ? b.nameTe || b.name : b.name) : d.beneficiaryId}
                        </div>
                        <div className="text-[11px] text-[#667B70]">
                          {b ? (isTe ? `వార్డు ${b.ward}` : `Ward ${b.ward}`) : ''} · {d.beneficiaryId}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#455B50] font-mono">
                        {d.method} · {d.txnId}
                      </td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums text-[#1B6B3A]">
                        {fmtINR(d.amount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Duplicate Audit Modal */}
      <Modal
        open={showAudit}
        onClose={() => setShowAudit(false)}
        title={isTe ? 'డూప్లికేట్ ఆడిట్ నివేదిక' : 'Duplicate Prevention Audit'}
      >
        <div className="space-y-3 text-sm">
          {[
            { label: isTe ? 'హౌస్ ID డూప్లికేట్లు' : 'Duplicate House IDs', count: audit.houseDupes.length },
            { label: isTe ? 'రేషన్ కార్డ్ డూప్లికేట్లు' : 'Duplicate Ration Cards', count: audit.rationDupes.length },
            { label: isTe ? 'ఆధార్ చివరి 4 అంకెలు' : 'Duplicate Aadhaar Last-4', count: audit.aadhaarDupes.length },
            { label: isTe ? 'ఒకే నెలలో డబుల్ చెల్లింపులు' : 'Duplicate Same-Month Payouts', count: audit.payDupes.length },
          ].map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between p-3.5 rounded-xl bg-[#FAF9F3] border border-[#DFE3D5]"
            >
              <span className="font-medium text-[#162E21]">{row.label}</span>
              <span className={`font-bold tabular-nums ${row.count === 0 ? 'text-[#1B6B3A]' : 'text-[#A62B22]'}`}>
                {row.count}
              </span>
            </div>
          ))}
        </div>
      </Modal>

      {/* Add Beneficiary Modal */}
      <Modal
        open={showAddBen}
        onClose={() => setShowAddBen(false)}
        title={isTe ? 'కొత్త ₹3,000 లబ్ధిదారు చేర్చడం' : 'Add Eligible Family (₹3,000)'}
      >
        <form onSubmit={handleAddBeneficiary} className="space-y-3.5 text-xs sm:text-sm">
          {liveDupWarning.length > 0 && (
            <div className="p-3 rounded-lg bg-[#FCEBE9] border border-[#E5B8B3] text-[#A62B22] text-xs font-semibold">
              {liveDupWarning.join(' · ')}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input required placeholder={isTe ? 'పూర్తి పేరు *' : 'Full Name *'} value={benName} onChange={(e) => setBenName(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <select value={benWard} onChange={(e) => setBenWard(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]">
              {data.wards.map((w) => <option key={w.id} value={String(w.id)}>{isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}</option>)}
            </select>
            <select value={benCat} onChange={(e) => setBenCat(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]">
              <option value="elderly">{getSchemeCategoryLabel('elderly', isTe)}</option>
              <option value="orphan">{getSchemeCategoryLabel('orphan', isTe)}</option>
              <option value="single_parent">{getSchemeCategoryLabel('single_parent', isTe)}</option>
              <option value="widow">{getSchemeCategoryLabel('widow', isTe)}</option>
            </select>
            <input type="number" placeholder={isTe ? 'వయస్సు' : 'Age'} value={benAge} onChange={(e) => setBenAge(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <input required placeholder="House ID (e.g. H-125) *" value={benHouse} onChange={(e) => setBenHouse(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <input required placeholder="Ration Card ID *" value={benRation} onChange={(e) => setBenRation(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <input required maxLength={4} pattern="\d{4}" placeholder="Aadhaar Last 4 Digits *" value={benAadhaar4} onChange={(e) => setBenAadhaar4(e.target.value.replace(/\D/g, '').slice(0, 4))} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <input placeholder={isTe ? 'ఫోన్ నంబర్' : 'Phone Number'} value={benPhone} onChange={(e) => setBenPhone(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          </div>
          <input placeholder={isTe ? 'సంరక్షకుడు' : 'Guardian'} value={benGuardian} onChange={(e) => setBenGuardian(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAddBen(false)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
            <button type="submit" disabled={liveDupWarning.length > 0} className="px-4 py-2 rounded-lg bg-[#1B6B3A] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer">{isTe ? 'చేర్చండి' : 'Save Family'}</button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={showAddPay}
        onClose={() => setShowAddPay(false)}
        title={isTe ? '₹3,000 నెలవారీ చెల్లింపు నమోదు' : 'Record ₹3,000 Monthly Payment'}
      >
        <form onSubmit={handleAddPayment} className="space-y-3.5 text-xs sm:text-sm">
          {payDupExists && (
            <div className="p-3 rounded-lg bg-[#FCEBE9] border border-[#E5B8B3] text-[#A62B22] text-xs font-semibold">
              {isTe ? 'ఈ కుటుంబానికి ఈ నెలకు ఇప్పటికే చెల్లించబడింది!' : 'Duplicate blocked: Already paid for this month!'}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-[#455B50] mb-1">{isTe ? 'లబ్ధిదారు' : 'Beneficiary'}</label>
            <select value={payBenId} onChange={(e) => setPayBenId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]">
              {data.beneficiaries.map((b) => (
                <option key={b.id} value={b.id}>{b.id} — {isTe ? b.nameTe || b.name : b.name} (W{b.ward})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#455B50] mb-1">{isTe ? 'నెల' : 'Month'}</label>
              <input type="month" required value={payMonth} onChange={(e) => setPayMonth(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#455B50] mb-1">{isTe ? 'విధానం' : 'Method'}</label>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]">
                <option value="DBT Bank">DBT Bank</option>
                <option value="Cash Handover">Cash Handover</option>
                <option value="UPI Verified">UPI Verified</option>
              </select>
            </div>
          </div>
          <input placeholder={isTe ? 'లావాదేవీ నంబర్ (Txn Ref)' : 'Transaction Reference'} value={payTxn} onChange={(e) => setPayTxn(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAddPay(false)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
            <button type="submit" disabled={payDupExists} className="px-4 py-2 rounded-lg bg-[#D97724] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer">{isTe ? '₹3,000 నమోదు' : 'Confirm Payout'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

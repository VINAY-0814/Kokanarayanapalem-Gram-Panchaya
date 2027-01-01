import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Download,
  Plus,
  Search,
  Eye,
  Printer,
  FileSpreadsheet,
  ZoomIn,
  Share2,
} from 'lucide-react';
import type {
  FinancialsSummary,
  Lang,
  LedgerEntry,
  PortalData,
  SessionRole,
} from '../types/portal';
import {
  downloadLedgerCSV,
  downloadSingleBillCSV,
  fmtINR,
  getBillPhotos,
  getWardColor,
  getWardLabel,
} from '../utils/portalHelpers';
import { uploadMediaFile } from '../lib/smartApi';
import { Modal } from './Modal';

interface FundsPageProps {
  lang: Lang;
  data: PortalData;
  financials: FinancialsSummary;
  role: SessionRole;
  sessionVerified: boolean;
  initialSearch?: string;
  t: (key: string) => string;
  onAddLedger: (entry: LedgerEntry) => void;
  onZoomPhoto: (src: string, caption: string) => void;
  onShareFundsSummary?: () => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
  canExportCsv?: boolean;
}

export function FundsPage({
  lang,
  data,
  financials,
  role,
  sessionVerified,
  initialSearch = '',
  t,
  onAddLedger,
  onZoomPhoto,
  onShareFundsSummary,
  onToast,
  canExportCsv = false,
}: FundsPageProps) {
  const isTe = lang === 'te';
  const isSarpanch = sessionVerified && role.type === 'sarpanch';

  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [wardFilter, setWardFilter] = useState<string>('all');
  const [search, setSearch] = useState(initialSearch);
  const [selectedBill, setSelectedBill] = useState<LedgerEntry | null>(null);
  const [addMode, setAddMode] = useState<'income' | 'expense' | null>(null);

  useEffect(() => {
    setSearch(initialSearch);
  }, [initialSearch]);

  // Add entry form state
  const [formDate, setFormDate] = useState(new Date().toISOString().slice(0, 10));
  const [formCategory, setFormCategory] = useState('Roads & Drains');
  const [formWard, setFormWard] = useState('1');
  const [formAmount, setFormAmount] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formReason, setFormReason] = useState('');
  const [formBenefit, setFormBenefit] = useState('');
  const [formParty, setFormParty] = useState('');
  const [formProbPhoto, setFormProbPhoto] = useState<string | null>(null);
  const [formWorkPhoto, setFormWorkPhoto] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.ledger.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (wardFilter !== 'all' && String(tx.ward) !== wardFilter) return false;
      if (q) {
        const hay = `${tx.id} ${tx.desc} ${tx.descTe} ${tx.category} ${tx.catTe} ${tx.reason} ${tx.reasonTe} ${tx.party} ${tx.partyTe}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data.ledger, typeFilter, wardFilter, search]);

  const catEntries = useMemo(
    () => Object.entries(financials.byCategory).sort((a, b) => b[1] - a[1]),
    [financials.byCategory]
  );

  const maxCat = Math.max(1, ...catEntries.map(([, v]) => v));

  const monthlyTrend = useMemo(() => {
    const map = new Map<string, { month: string; income: number; expense: number }>();
    for (const tx of data.ledger) {
      const m = (tx.date || '').slice(0, 7);
      if (!m || m.length !== 7) continue;
      const cur = map.get(m) || { month: m, income: 0, expense: 0 };
      if (tx.type === 'income') cur.income += Number(tx.amount || 0);
      else cur.expense += Number(tx.amount || 0);
      map.set(m, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-6);
  }, [data.ledger]);

  const maxMonthlyVal = Math.max(
    1,
    ...monthlyTrend.flatMap((m) => [m.income, m.expense])
  );

  const openAddModal = (mode: 'income' | 'expense') => {
    setAddMode(mode);
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormCategory(mode === 'income' ? 'State Panchayat Grant' : 'Roads & Drains');
    setFormWard(mode === 'income' ? '0' : '1');
    setFormAmount('');
    setFormDesc('');
    setFormReason('');
    setFormBenefit('');
    setFormParty('');
    setFormProbPhoto(null);
    setFormWorkPhoto(null);
  };

  const handlePhotoUpload = async (file: File | undefined, target: 'prob' | 'work') => {
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadMediaFile(file, file.name || `bill_${target}.jpg`, 'image');
      if (target === 'prob') setFormProbPhoto(uploaded.url);
      else setFormWorkPhoto(uploaded.url);
      onToast(isTe ? 'బిల్లు ఫోటో స్టోరేజ్‌లో సేవ్ అయింది!' : 'Bill photo uploaded to Storage!', 'success');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : isTe ? 'ఫోటో అప్‌లోడ్ లోపం' : 'Failed to upload photo',
        'error'
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const submitEntry = (e: FormEvent) => {
    e.preventDefault();
    if (!addMode) return;
    const amt = Number(formAmount);
    if (!amt || amt <= 0 || !formDesc.trim() || !formReason.trim()) {
      onToast(
        isTe ? 'దయచేసి మొత్తం, వివరణ మరియు కారణం నమోదు చేయండి' : 'Please fill amount, description, and reason',
        'error'
      );
      return;
    }
    const prefix = addMode === 'income' ? 'INC' : 'EXP';
    const nextNum = data.ledger.filter((x) => x.type === addMode).length + 1;
    const newEntry: LedgerEntry = {
      id: `${prefix}-2026-${String(nextNum).padStart(3, '0')}`,
      date: formDate,
      type: addMode,
      category: formCategory,
      catTe: formCategory,
      desc: formDesc.trim(),
      descTe: formDesc.trim(),
      reason: formReason.trim(),
      reasonTe: formReason.trim(),
      benefit: formBenefit.trim() || (isTe ? 'గ్రామ ప్రజల ప్రయోజనం కోసం' : 'For village public benefit'),
      benefitTe: formBenefit.trim() || (isTe ? 'గ్రామ ప్రజల ప్రయోజనం కోసం' : 'For village public benefit'),
      ward: Number(formWard),
      party: formParty.trim() || (addMode === 'income' ? 'Government Treasury' : 'Local Vendor'),
      partyTe: formParty.trim() || (addMode === 'income' ? 'ప్రభుత్వ ఖజానా' : 'స్థానిక సరఫరాదారు'),
      amount: amt,
      by: role.name || 'Sarpanch',
      receipt: null,
      problemPhoto: formProbPhoto,
      workPhoto: formWorkPhoto,
    };
    onAddLedger(newEntry);
    setAddMode(null);
    onToast(
      isTe ? `${newEntry.id} నమోదు చేయబడింది!` : `${newEntry.id} recorded successfully!`,
      'success'
    );
  };

  return (
    <div id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Calculation Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="print-card bg-white border border-[#DFE3D5] rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#455B50]">{t('statReceived')}</div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums text-[#1B6B3A] mt-1">
            {fmtINR(financials.totalAvailable)}
          </div>
          <div className="text-[11px] text-[#667B70] mt-1 tabular-nums">
            {isTe ? 'ప్రారంభం' : 'Opening'} {fmtINR(financials.opening)} + {fmtINR(financials.grantsIncome)}
          </div>
        </div>
        <div className="print-card bg-white border border-[#DFE3D5] rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#455B50]">{t('statSpent')}</div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums text-[#8C3B2B] mt-1">
            {fmtINR(financials.totalSpent)}
          </div>
          <div className="text-[11px] text-[#667B70] mt-1">
            {data.ledger.filter((x) => x.type === 'expense').length} {isTe ? 'బిల్లులు' : 'bills'}
          </div>
        </div>
        <div className="print-card bg-white border border-[#DFE3D5] rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#455B50]">{t('statBalance')}</div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums text-[#1B6B3A] mt-1">
            {fmtINR(financials.remaining)}
          </div>
          <div className="text-[11px] text-[#667B70] mt-1">
            {Math.round((financials.remaining / Math.max(1, financials.totalAvailable)) * 100)}%{' '}
            {isTe ? 'నిల్వ ఉంది' : 'available'}
          </div>
        </div>
        <div className="print-card bg-white border border-[#DFE3D5] rounded-xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#455B50]">
            {isTe ? '₹3,000 సంక్షేమ ఖర్చు' : '₹3,000 Welfare Spent'}
          </div>
          <div className="text-xl sm:text-2xl font-bold tabular-nums text-[#D97724] mt-1">
            {fmtINR(financials.welfareSpent)}
          </div>
          <div className="text-[11px] text-[#667B70] mt-1">
            {data.beneficiaries.length} {isTe ? 'కుటుంబాలు' : 'families'}
          </div>
        </div>
      </section>

      {/* Action Bar */}
      <section className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {canExportCsv && (
            <button
              type="button"
              onClick={() => downloadLedgerCSV(data)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('downloadAllCSV')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#DFE3D5] text-[#162E21] hover:border-[#1B6B3A] text-xs font-semibold transition cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isTe ? 'ప్రింట్' : 'Print'}</span>
          </button>
          {onShareFundsSummary && (
            <button
              type="button"
              onClick={onShareFundsSummary}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#25D366] hover:bg-[#1FB658] text-[#0B3B1E] text-xs font-extrabold transition cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{isTe ? 'WhatsApp షేర్' : 'Share Summary'}</span>
            </button>
          )}
        </div>

        {isSarpanch && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openAddModal('income')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E4F2DD] border border-[#B8D7AD] text-[#14532D] text-xs font-semibold hover:bg-[#D5EACC] transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isTe ? 'ఆదాయం జోడించండి' : 'Add Income'}</span>
            </button>
            <button
              type="button"
              onClick={() => openAddModal('expense')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D97724] hover:bg-[#B85D12] text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isTe ? 'కొత్త బిల్లు నమోదు' : 'Add Bill / Expense'}</span>
            </button>
          </div>
        )}
      </section>

      {/* Month-over-Month Income vs Expense Trend Chart */}
      {monthlyTrend.length > 0 && (
        <section className="print-card bg-white border border-[#DFE3D5] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#162E21]">
                {isTe ? 'నెలవారీ ఆదాయం & ఖర్చుల ధోరణి' : 'Month-over-Month Fund Trend'}
              </h3>
              <p className="text-[11px] text-[#667B70] mt-0.5">
                {isTe
                  ? 'గ్రాంట్ల ఆదాయం మరియు ఖర్చు బిల్లుల నెలవారీ పోలిక'
                  : 'Monthly comparison of incoming grants vs. recorded bill expenses'}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-[#1B6B3A]">
                <span className="w-3 h-3 rounded-sm bg-[#1B6B3A]" />
                {isTe ? 'ఆదాయం' : 'Income'}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#8C3B2B]">
                <span className="w-3 h-3 rounded-sm bg-[#8C3B2B]" />
                {isTe ? 'ఖర్చు' : 'Expense'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 pt-2 items-end">
            {monthlyTrend.map((m) => {
              const incH = Math.max(m.income > 0 ? 8 : 0, Math.round((m.income / maxMonthlyVal) * 140));
              const expH = Math.max(m.expense > 0 ? 8 : 0, Math.round((m.expense / maxMonthlyVal) * 140));
              const net = m.income - m.expense;
              return (
                <div
                  key={m.month}
                  className="bg-[#FAF9F3] border border-[#EBEEE4] rounded-xl p-3 flex flex-col items-center gap-2"
                >
                  <div className="h-[144px] w-full flex items-end justify-center gap-2 border-b border-[#DFE3D5] pb-1">
                    <div
                      title={`${isTe ? 'ఆదాయం' : 'Income'}: ${fmtINR(m.income)}`}
                      className="w-5 sm:w-6 rounded-t-md bg-[#1B6B3A] transition-all"
                      style={{ height: `${incH}px` }}
                    />
                    <div
                      title={`${isTe ? 'ఖర్చు' : 'Expense'}: ${fmtINR(m.expense)}`}
                      className="w-5 sm:w-6 rounded-t-md bg-[#8C3B2B] transition-all"
                      style={{ height: `${expH}px` }}
                    />
                  </div>
                  <div className="text-center leading-tight">
                    <div className="text-xs font-bold text-[#162E21] tabular-nums">{m.month}</div>
                    <div className={`text-[10px] font-semibold tabular-nums mt-0.5 ${net >= 0 ? 'text-[#1B6B3A]' : 'text-[#A62B22]'}`}>
                      {net >= 0 ? '+' : '−'}{fmtINR(Math.abs(net))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Spending Breakdown Bars */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="print-card bg-white border border-[#DFE3D5] rounded-2xl p-5 space-y-3.5">
          <h3 className="text-base font-bold text-[#162E21]">
            {isTe ? 'విభాగాల వారీగా ఖర్చు' : 'Spending by Category'}
          </h3>
          <div className="space-y-3">
            {catEntries.map(([cat, amt]) => (
              <div key={cat} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#162E21]">{cat}</span>
                  <span className="font-semibold tabular-nums text-[#8C3B2B]">{fmtINR(amt)}</span>
                </div>
                <div className="h-2.5 rounded-full bg-[#EFF5EA] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#1B6B3A]"
                    style={{ width: `${Math.max(4, Math.round((amt / maxCat) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="print-card bg-white border border-[#DFE3D5] rounded-2xl p-5 space-y-3.5">
          <h3 className="text-base font-bold text-[#162E21]">
            {isTe ? 'వార్డుల వారీగా ఖర్చు' : 'Spending by Ward'}
          </h3>
          <div className="space-y-2.5">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((wId) => {
              const amt = financials.byWard[wId] || 0;
              if (amt === 0) return null;
              const pct = Math.max(4, Math.round((amt / Math.max(1, financials.totalSpent)) * 100));
              return (
                <div key={wId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#162E21]">
                      {getWardLabel(data.wards, wId, isTe)}
                    </span>
                    <span className="font-semibold tabular-nums text-[#223B38]">{fmtINR(amt)}</span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F5F1E5] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: getWardColor(wId) }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Filters + Ledger Table */}
      <section className="print-card bg-white border border-[#DFE3D5] rounded-2xl overflow-hidden">
        <div className="no-print p-4 sm:p-5 border-b border-[#DFE3D5] bg-[#FAF9F3] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-white border border-[#DFE3D5] rounded-lg">
            {(['all', 'income', 'expense'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTypeFilter(k)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer whitespace-nowrap ${
                  typeFilter === k
                    ? 'bg-[#1B6B3A] text-white'
                    : 'text-[#455B50] hover:text-[#162E21]'
                }`}
              >
                {k === 'all'
                  ? isTe ? 'అన్నీ' : 'All'
                  : k === 'income'
                    ? isTe ? 'ఆదాయం' : 'Income'
                    : isTe ? 'ఖర్చులు / బిల్లులు' : 'Expenses'}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={wardFilter}
              onChange={(e) => setWardFilter(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs font-medium text-[#162E21]"
            >
              <option value="all">{isTe ? 'అన్ని వార్డులు' : 'All Wards'}</option>
              <option value="0">{isTe ? 'సాధారణ గ్రామం' : 'Common Village'}</option>
              {data.wards.map((w) => (
                <option key={w.id} value={String(w.id)}>
                  {isTe ? `వార్డు ${w.id} — ${w.te}` : `Ward ${w.id} — ${w.name}`}
                </option>
              ))}
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#667B70] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isTe ? 'బిల్లు / కారణం వెతకండి' : 'Search bill / reason'}
                className="pl-8 pr-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs w-48 focus:border-[#1B6B3A] outline-none"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-[#F5F1E5] border-b border-[#DFE3D5] text-[#3E5549] text-xs font-semibold">
                <th className="py-3 px-4">{isTe ? 'తేదీ / ID' : 'Date / ID'}</th>
                <th className="py-3 px-4">{isTe ? 'వివరణ & ఎందుకు వాడాము' : 'Description & Reason'}</th>
                <th className="py-3 px-4">{isTe ? 'వార్డు' : 'Ward'}</th>
                <th className="py-3 px-4 text-right">{isTe ? 'మొత్తం' : 'Amount'}</th>
                <th className="py-3 px-4 text-right no-print">{isTe ? 'చర్యలు' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBEEE4]">
              {filtered.map((tx) => (
                <tr key={tx.id} className="hover:bg-[#FAF9F3] transition">
                  <td className="py-3.5 px-4 whitespace-nowrap align-top">
                    <div className="font-semibold tabular-nums text-[#162E21]">{tx.date}</div>
                    <div className="text-[11px] font-mono text-[#667B70] mt-0.5">{tx.id}</div>
                  </td>
                  <td className="py-3.5 px-4 align-top max-w-md">
                    <div className="font-semibold text-[#162E21]">
                      {isTe ? tx.descTe || tx.desc : tx.desc}
                    </div>
                    <div className="text-xs text-[#455B50] mt-0.5 leading-relaxed">
                      {isTe ? tx.reasonTe || tx.reason : tx.reason}
                    </div>
                    <div className="text-[11px] text-[#667B70] mt-1">
                      {isTe ? tx.catTe || tx.category : tx.category} · {isTe ? tx.partyTe || tx.party : tx.party}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap align-top text-xs">
                    <span className="font-semibold" style={{ color: getWardColor(tx.ward) }}>
                      {tx.ward === 0
                        ? isTe ? 'సాధారణ గ్రామం' : 'Common'
                        : isTe ? `వార్డు ${tx.ward}` : `Ward ${tx.ward}`}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap align-top text-right tabular-nums font-bold">
                    <span className={tx.type === 'income' ? 'text-[#1B6B3A]' : 'text-[#8C3B2B]'}>
                      {tx.type === 'income' ? '+' : '−'}
                      {fmtINR(tx.amount)}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 whitespace-nowrap align-top text-right no-print">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedBill(tx)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#DFE3D5] bg-white hover:border-[#1B6B3A] text-xs font-semibold text-[#162E21] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isTe ? 'వివరాలు' : 'Details'}</span>
                      </button>
                      {canExportCsv && (
                        <button
                          type="button"
                          onClick={() => {
                            downloadSingleBillCSV(tx);
                            onToast(`${tx.id} CSV downloaded`, 'success');
                          }}
                          title="Download Bill CSV"
                          className="p-1.5 rounded-md border border-[#DFE3D5] bg-white hover:border-[#D97724] text-[#D97724] cursor-pointer"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-[#667B70]">
                    {isTe ? 'రికార్డులు ఏవీ దొరకలేదు.' : 'No ledger entries match your filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bill Detail Modal */}
      <Modal
        open={!!selectedBill}
        onClose={() => setSelectedBill(null)}
        title={selectedBill ? `${selectedBill.id} · ${selectedBill.type === 'income' ? (isTe ? 'ఆదాయ రశీదు' : 'Income Entry') : (isTe ? 'ఖర్చు బిల్లు' : 'Expense Bill')}` : ''}
        subtitle={selectedBill ? `${selectedBill.date} · ${getWardLabel(data.wards, selectedBill.ward, isTe)}` : ''}
        wide
      >
        {selectedBill && (() => {
          const photos = getBillPhotos(selectedBill);
          return (
            <div className="space-y-5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#DFE3D5]">
                <div>
                  <div className="text-xs text-[#455B50]">{isTe ? selectedBill.catTe : selectedBill.category}</div>
                  <div className="text-lg font-bold text-[#162E21] mt-0.5">
                    {isTe ? selectedBill.descTe || selectedBill.desc : selectedBill.desc}
                  </div>
                </div>
                <div
                  className={`text-2xl font-bold tabular-nums ${
                    selectedBill.type === 'income' ? 'text-[#1B6B3A]' : 'text-[#8C3B2B]'
                  }`}
                >
                  {selectedBill.type === 'income' ? '+' : '−'}
                  {fmtINR(selectedBill.amount)}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs sm:text-sm">
                <div className="bg-[#FAF9F3] border border-[#DFE3D5] rounded-xl p-4 space-y-1">
                  <div className="text-xs font-semibold text-[#1B6B3A]">
                    {isTe ? 'ఎందుకు ఉపయోగించాము (Reason Used)' : 'Reason Used'}
                  </div>
                  <p className="text-[#162E21] leading-relaxed">
                    {isTe ? selectedBill.reasonTe || selectedBill.reason : selectedBill.reason}
                  </p>
                </div>
                <div className="bg-[#EFF5EA] border border-[#D4E3CD] rounded-xl p-4 space-y-1">
                  <div className="text-xs font-semibold text-[#1B6B3A]">
                    {isTe ? 'ప్రజల ప్రయోజనం (Community Benefit)' : 'Community Benefit'}
                  </div>
                  <p className="text-[#162E21] leading-relaxed">
                    {isTe ? selectedBill.benefitTe || selectedBill.benefit : selectedBill.benefit}
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs bg-white border border-[#DFE3D5] rounded-xl p-4">
                <div>
                  <dt className="text-[#667B70]">{isTe ? 'సరఫరాదారు / శాఖ' : 'Vendor / Party'}</dt>
                  <dd className="font-semibold text-[#162E21] mt-0.5">
                    {isTe ? selectedBill.partyTe || selectedBill.party : selectedBill.party}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#667B70]">{isTe ? 'నమోదు చేసినవారు' : 'Entered By'}</dt>
                  <dd className="font-semibold text-[#162E21] mt-0.5">{selectedBill.by}</dd>
                </div>
              </dl>

              {photos.work && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {photos.prob && (
                    <button
                      type="button"
                      onClick={() =>
                        onZoomPhoto(photos.prob!, `${selectedBill.id} — Before / Problem`)
                      }
                      className="group relative rounded-xl overflow-hidden border border-[#DFE3D5] text-left cursor-pointer"
                    >
                      <img
                        src={photos.prob}
                        alt="Before condition"
                        className="w-full h-44 object-cover group-hover:scale-105 transition"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3 py-2 flex items-center justify-between text-xs text-white font-medium">
                        <span>{isTe ? 'సమస్య ఫోటో (ముందు)' : 'Problem Photo (Before)'}</span>
                        <ZoomIn className="w-3.5 h-3.5" />
                      </div>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onZoomPhoto(photos.work!, `${selectedBill.id} — Completed Work`)
                    }
                    className="group relative rounded-xl overflow-hidden border border-[#DFE3D5] text-left cursor-pointer"
                  >
                    <img
                      src={photos.work}
                      alt="Completed work"
                      className="w-full h-44 object-cover group-hover:scale-105 transition"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3 py-2 flex items-center justify-between text-xs text-white font-medium">
                      <span>{isTe ? 'పని ఫోటో (తర్వాత)' : 'Work Proof (After)'}</span>
                      <ZoomIn className="w-3.5 h-3.5" />
                    </div>
                  </button>
                </div>
              )}

              {canExportCsv && (
                <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[#DFE3D5]">
                  <button
                    type="button"
                    onClick={() => {
                      downloadSingleBillCSV(selectedBill);
                      onToast(`${selectedBill.id} CSV downloaded`, 'success');
                    }}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isTe ? 'ఈ బిల్లు CSV డౌన్‌లోడ్' : 'Download Bill CSV'}</span>
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Add Income / Expense Modal */}
      <Modal
        open={addMode !== null}
        onClose={() => setAddMode(null)}
        title={
          addMode === 'income'
            ? isTe ? 'కొత్త ఆదాయం నమోదు' : 'Add Income / Grant'
            : isTe ? 'కొత్త బిల్లు / ఖర్చు నమోదు' : 'Add Expense Bill'
        }
        wide
      >
        <form onSubmit={submitEntry} className="space-y-4 text-xs sm:text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#455B50] mb-1">
                {isTe ? 'తేదీ' : 'Date'}
              </label>
              <input
                type="date"
                required
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#455B50] mb-1">
                {isTe ? 'వార్డు' : 'Ward'}
              </label>
              <select
                value={formWard}
                onChange={(e) => setFormWard(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
              >
                <option value="0">{isTe ? 'సాధారణ గ్రామం' : 'Common Village'}</option>
                {data.wards.map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#455B50] mb-1">
                {isTe ? 'మొత్తం (₹) *' : 'Amount (₹) *'}
              </label>
              <input
                type="number"
                min="1"
                required
                value={formAmount}
                onChange={(e) => setFormAmount(e.target.value)}
                placeholder="25000"
                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#455B50] mb-1">
                {isTe ? 'విభాగం' : 'Category'}
              </label>
              <input
                type="text"
                required
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#455B50] mb-1">
                {isTe ? 'సరఫరాదారు / శాఖ' : 'Vendor / Source'}
              </label>
              <input
                type="text"
                value={formParty}
                onChange={(e) => setFormParty(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#455B50] mb-1">
              {isTe ? 'వివరణ *' : 'Description *'}
            </label>
            <input
              type="text"
              required
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#455B50] mb-1">
              {isTe ? 'ఎందుకు ఖర్చు చేసాము (Reason Used) *' : 'Exact Reason Used *'}
            </label>
            <textarea
              rows={2}
              required
              value={formReason}
              onChange={(e) => setFormReason(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#455B50] mb-1">
              {isTe ? 'ప్రజల ప్రయోజనం' : 'Community Benefit'}
            </label>
            <input
              type="text"
              value={formBenefit}
              onChange={(e) => setFormBenefit(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
            />
          </div>

          {addMode === 'expense' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="block text-xs border border-dashed border-[#C7D0BD] rounded-lg p-3 cursor-pointer hover:bg-[#FAF9F3]">
                <span className="font-semibold text-[#162E21] block mb-1">
                  {isTe ? 'సమస్య ఫోటో (ఐచ్ఛికం)' : 'Problem Photo (Optional)'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handlePhotoUpload(e.target.files?.[0], 'prob')}
                  className="text-xs w-full"
                />
                {formProbPhoto && (
                  <img src={formProbPhoto} alt="preview" className="mt-2 h-20 rounded-md object-cover" />
                )}
              </label>
              <label className="block text-xs border border-dashed border-[#C7D0BD] rounded-lg p-3 cursor-pointer hover:bg-[#FAF9F3]">
                <span className="font-semibold text-[#162E21] block mb-1">
                  {isTe ? 'పని ఫోటో (ఐచ్ఛికం)' : 'Completed Work Photo (Optional)'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handlePhotoUpload(e.target.files?.[0], 'work')}
                  className="text-xs w-full"
                />
                {formWorkPhoto && (
                  <img src={formWorkPhoto} alt="preview" className="mt-2 h-20 rounded-md object-cover" />
                )}
              </label>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-[#DFE3D5]">
            <button
              type="button"
              onClick={() => setAddMode(null)}
              className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold text-[#455B50] cursor-pointer"
            >
              {isTe ? 'రద్దు' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={uploadingPhoto}
              className="px-4 py-2 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {uploadingPhoto ? (isTe ? 'ఫోటో అప్‌లోడ్...' : 'Uploading...') : (isTe ? 'నమోదు చేయండి' : 'Save Entry')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

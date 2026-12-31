import { useMemo, useState } from 'react';
import { Calendar, FileText, Printer, X } from 'lucide-react';
import type { Lang, PortalData, TaxReceiptRecord } from '../types/portal';
import { fmtINR } from '../utils/portalHelpers';

interface MonthlySummaryModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  data: PortalData;
  taxReceipts: TaxReceiptRecord[];
}

export function MonthlySummaryModal({
  open,
  onClose,
  lang,
  data,
  taxReceipts,
}: MonthlySummaryModalProps) {
  const isTe = lang === 'te';
  const defaultMonth = new Date().toISOString().slice(0, 7);
  const [month, setMonth] = useState(defaultMonth);

  const summary = useMemo(() => {
    const ledgerInMonth = data.ledger.filter((l) => (l.date || '').startsWith(month));
    const income = ledgerInMonth
      .filter((l) => l.type === 'income')
      .reduce((s, l) => s + Number(l.amount || 0), 0);
    const expenses = ledgerInMonth
      .filter((l) => l.type === 'expense')
      .reduce((s, l) => s + Number(l.amount || 0), 0);

    const welfareInMonth = data.disbursements.filter(
      (d) => d.month === month || (d.date || '').startsWith(month)
    );
    const welfareTotal = welfareInMonth.reduce((s, d) => s + Number(d.amount || 0), 0);

    const paidTaxesInMonth = taxReceipts.filter(
      (t) => t.status === 'Paid' && (t.paidDate || '').startsWith(month)
    );
    const paidTaxAmount = paidTaxesInMonth.reduce((s, t) => s + Number(t.amount || 0), 0);
    const pendingTaxesAll = taxReceipts.filter((t) => t.status === 'Pending');
    const pendingTaxAmount = pendingTaxesAll.reduce((s, t) => s + Number(t.amount || 0), 0);

    const byWardExpenses: Record<number, number> = {};
    for (const l of ledgerInMonth) {
      if (l.type === 'expense' && l.ward >= 1 && l.ward <= 8) {
        byWardExpenses[l.ward] = (byWardExpenses[l.ward] || 0) + Number(l.amount || 0);
      }
    }

    const byWardTaxPaid: Record<number, number> = {};
    for (const tx of paidTaxesInMonth) {
      if (tx.ward >= 1 && tx.ward <= 8) {
        byWardTaxPaid[tx.ward] = (byWardTaxPaid[tx.ward] || 0) + Number(tx.amount || 0);
      }
    }

    return {
      ledgerInMonth,
      income,
      expenses,
      net: income - expenses,
      welfareCount: welfareInMonth.length,
      welfareTotal,
      paidTaxCount: paidTaxesInMonth.length,
      paidTaxAmount,
      pendingTaxCount: pendingTaxesAll.length,
      pendingTaxAmount,
      byWardExpenses,
      byWardTaxPaid,
    };
  }, [data.ledger, data.disbursements, taxReceipts, month]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] bg-[#102017]/80 flex items-center justify-center p-2 sm:p-6 overflow-y-auto print:static print:bg-white print:p-0">
      <div className="bg-white rounded-2xl border border-[#DFE3D5] shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden print:max-w-none print:max-h-none print:border-0 print:shadow-none print:rounded-none">
        {/* Toolbar */}
        <div className="no-print px-5 py-3.5 bg-[#FAF9F3] border-b border-[#DFE3D5] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#1B6B3A]" />
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#162E21]">
                {isTe
                  ? 'నెలవారీ పంచాయతీ & పన్ను వసూళ్ల PDF సారాంశం'
                  : 'Monthly Panchayat & Tax Collection Summary (PDF)'}
              </h2>
              <p className="text-[11px] text-[#455B50]">
                {isTe
                  ? 'ఎంచుకున్న నెలలో వాస్తవ ఆదాయం, ఖర్చులు, ₹3,000 సంక్షేమం మరియు పన్ను వసూళ్లు మాత్రమే.'
                  : 'Live totals pulled directly from ledger, disbursements, and Firestore tax receipts.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#162E21]">
              <Calendar className="w-3.5 h-3.5 text-[#1B6B3A]" />
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white text-xs font-semibold"
              />
            </label>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-bold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isTe ? 'ప్రింట్ / PDF సేవ్' : 'Print / Save PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 rounded-lg border border-[#DFE3D5] bg-white text-[#455B50] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Sheet */}
        <div className="p-6 sm:p-8 overflow-y-auto space-y-6 text-[#162E21] print:p-4">
          <div className="border-b-2 border-[#1B6B3A] pb-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold text-[#1B6B3A] uppercase tracking-wider">
                కొకనారాయణపాలెం గ్రామ పంచాయతీ · Kokanarayanapalem Gram Panchayat
              </p>
              <h3 className="text-xl font-extrabold mt-1">
                నెలవారీ ఆర్థిక & పన్ను వసూళ్ల నివేదిక / Monthly Financial &amp; Tax Summary
              </h3>
              <p className="text-xs text-[#455B50] mt-1">
                {data.meta.sarpanch.nameTe} ({data.meta.sarpanch.name}) · గూడూరు మండలం, కృష్ణా జిల్లా
              </p>
            </div>
            <div className="text-right text-xs">
              <div className="font-bold text-[#1B6B3A] text-sm font-mono">{month}</div>
              <div className="text-[#667B70]">
                {isTe ? 'ముద్రించిన తేదీ:' : 'Generated:'} {new Date().toISOString().slice(0, 10)}
              </div>
            </div>
          </div>

          {/* Primary KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-xl border border-[#CFE0C7] bg-[#EFF5EA] p-3.5">
              <div className="text-[#455B50] font-semibold">ఆదాయం / Income</div>
              <div className="text-lg font-extrabold text-[#1B6B3A] tabular-nums mt-1">
                {fmtINR(summary.income)}
              </div>
            </div>
            <div className="rounded-xl border border-[#E5C9C5] bg-[#FCEBE9] p-3.5">
              <div className="text-[#455B50] font-semibold">ఖర్చులు / Expenses</div>
              <div className="text-lg font-extrabold text-[#A62B22] tabular-nums mt-1">
                {fmtINR(summary.expenses)}
              </div>
            </div>
            <div className="rounded-xl border border-[#F0CFA6] bg-[#FFF6EC] p-3.5">
              <div className="text-[#455B50] font-semibold">₹3,000 సంక్షేమం</div>
              <div className="text-lg font-extrabold text-[#B85D12] tabular-nums mt-1">
                {fmtINR(summary.welfareTotal)}
              </div>
              <div className="text-[10px] text-[#667B70]">
                {summary.welfareCount} {isTe ? 'చెల్లింపులు' : 'payouts'}
              </div>
            </div>
            <div className="rounded-xl border border-[#B9D6DC] bg-[#EBF4F6] p-3.5">
              <div className="text-[#455B50] font-semibold">పన్ను వసూళ్లు / Tax Paid</div>
              <div className="text-lg font-extrabold text-[#1F5660] tabular-nums mt-1">
                {fmtINR(summary.paidTaxAmount)}
              </div>
              <div className="text-[10px] text-[#667B70]">
                {summary.paidTaxCount} {isTe ? 'రసీదులు' : 'receipts'} ·{' '}
                {isTe ? 'పెండింగ్:' : 'Pending:'} {fmtINR(summary.pendingTaxAmount)} ({summary.pendingTaxCount})
              </div>
            </div>
          </div>

          {/* Ward-wise Breakdown */}
          <div className="space-y-2">
            <h4 className="text-sm font-bold text-[#162E21]">
              {isTe ? 'వార్డుల వారీ నెలవారీ ఖర్చు & పన్ను వసూళ్లు' : 'Ward-wise Monthly Spend & Tax Collection'}
            </h4>
            <table className="w-full text-left border-collapse text-xs border border-[#DFE3D5]">
              <thead>
                <tr className="bg-[#F5F1E5] border-b border-[#DFE3D5]">
                  <th className="py-2 px-3">వార్డు / Ward</th>
                  <th className="py-2 px-3">వార్డు సభ్యుడు / Member</th>
                  <th className="py-2 px-3 text-right">నెలవారీ ఖర్చు / Spend</th>
                  <th className="py-2 px-3 text-right">పన్ను వసూలు / Tax Paid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBEEE4]">
                {data.wards.map((w) => (
                  <tr key={w.id}>
                    <td className="py-2 px-3 font-bold">W{w.id} · {w.te}</td>
                    <td className="py-2 px-3 text-[#455B50]">{w.memberTe || w.member}</td>
                    <td className="py-2 px-3 text-right tabular-nums">
                      {fmtINR(summary.byWardExpenses[w.id] || 0)}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#1B6B3A]">
                      {fmtINR(summary.byWardTaxPaid[w.id] || 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Ledger Entries for Month */}
          <div className="space-y-2">
            <h4 className="text-sm font-bold text-[#162E21]">
              {isTe
                ? `${month} లెడ్జర్ నమోదులు (${summary.ledgerInMonth.length})`
                : `Ledger Entries in ${month} (${summary.ledgerInMonth.length})`}
            </h4>
            {summary.ledgerInMonth.length === 0 ? (
              <div className="rounded-xl border border-[#DFE3D5] bg-[#FAF9F3] p-4 text-xs text-[#667B70] text-center">
                {isTe
                  ? 'ఈ నెలకు ఇంకా ఆర్థిక లెడ్జర్ నమోదులు లేవు.'
                  : 'No ledger transactions recorded for this month yet.'}
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs border border-[#DFE3D5]">
                <thead>
                  <tr className="bg-[#F5F1E5] border-b border-[#DFE3D5]">
                    <th className="py-2 px-3">తేదీ / Date</th>
                    <th className="py-2 px-3">రకం / Type</th>
                    <th className="py-2 px-3">వివరణ / Description</th>
                    <th className="py-2 px-3 text-right">మొత్తం / Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBEEE4]">
                  {summary.ledgerInMonth.map((entry) => (
                    <tr key={entry.id}>
                      <td className="py-2 px-3 font-mono whitespace-nowrap">{entry.date}</td>
                      <td className="py-2 px-3 capitalize">{entry.type}</td>
                      <td className="py-2 px-3">{isTe ? entry.descTe || entry.desc : entry.desc}</td>
                      <td
                        className={`py-2 px-3 text-right tabular-nums font-bold ${
                          entry.type === 'income' ? 'text-[#1B6B3A]' : 'text-[#A62B22]'
                        }`}
                      >
                        {fmtINR(entry.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="pt-4 border-t border-[#DFE3D5] flex flex-wrap justify-between gap-2 text-[10px] text-[#667B70]">
            <span>Kokanarayanapalem Gram Panchayat Official Digital Summary · Zero fictional values.</span>
            <span>Net Monthly Flow: {fmtINR(summary.net)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import type { Lang } from '../types/portal';
import type {
  TempleDonation,
  TempleEvent,
  TempleExpense,
  TempleFinancialSummary,
  TempleMaintenanceRequest,
  TempleProfile,
} from '../types/temple';
import { fmtINR } from '../utils/portalHelpers';
import {
  downloadTempleCSV,
  exportTempleDonationsCSV,
  exportTempleExpensesCSV,
  exportTempleMaintenanceCSV,
} from '../utils/templeFinance';
import { Modal } from './Modal';

interface TempleReportsModalProps {
  open: boolean;
  lang: Lang;
  temple: TempleProfile;
  summary: TempleFinancialSummary;
  donations: TempleDonation[];
  expenses: TempleExpense[];
  maintenance: TempleMaintenanceRequest[];
  events: TempleEvent[];
  canExportCsv?: boolean;
  onClose: () => void;
}

export function TempleReportsModal({
  open,
  lang,
  temple,
  summary,
  donations,
  expenses,
  maintenance,
  events,
  canExportCsv = false,
  onClose,
}: TempleReportsModalProps) {
  const isTe = lang === 'te';
  const today = new Date().toISOString().slice(0, 10);
  const [dateFilter, setDateFilter] = useState(today);
  const [monthFilter, setMonthFilter] = useState(today.slice(0, 7));
  const [yearFilter, setYearFilter] = useState(today.slice(0, 4));

  const exportFestivalCSV = () => {
    downloadTempleCSV(
      `${temple.id}_festivals_${today}.csv`,
      ['Event ID', 'Temple', 'Event Name', 'Date', 'Type', 'Status', 'Estimated Budget', 'Actual Expenditure', 'Donations Collected'],
      events
        .filter((e) => e.templeId === temple.id)
        .map((e) => [
          e.id,
          temple.name,
          e.name,
          e.date,
          e.type,
          e.status,
          e.estimatedBudget,
          e.actualExpenditure,
          e.donationsCollected,
        ])
    );
  };

  const exportBalanceCSV = () => {
    downloadTempleCSV(
      `${temple.id}_financial_balance_${today}.csv`,
      ['Temple', 'Opening Balance', 'Total Donations', 'Other Income', 'Total Income', 'Approved Expenses', 'Pending Expenses', 'Closing Available Balance', 'Accounting Note'],
      [[
        temple.name,
        summary.openingBalance,
        summary.totalDonations,
        summary.totalOtherIncome,
        summary.totalIncome,
        summary.totalExpenses,
        summary.pendingExpenses,
        summary.availableBalance,
        'Independent temple account - separate from Gram Panchayat funds',
      ]]
    );
  };

  const exportCompleteHistoryCSV = () => {
    const dRows = donations
      .filter((d) => d.templeId === temple.id)
      .map((d) => [d.date, 'Income', d.id, d.category, d.amount, d.paymentMethod, d.verified ? 'Verified' : 'Pending', d.receiptNumber, d.remarks]);
    const eRows = expenses
      .filter((e) => e.templeId === temple.id)
      .map((e) => [e.date, 'Expense', e.id, e.category, e.amount, e.vendorName, e.approvalStatus, e.description, e.remarks]);
    downloadTempleCSV(
      `${temple.id}_complete_history_${today}.csv`,
      ['Date', 'Type', 'ID', 'Category', 'Amount (INR)', 'Method / Vendor', 'Status', 'Ref / Description', 'Remarks'],
      [...dRows, ...eRows].sort((a, b) => String(b[0]).localeCompare(String(a[0])))
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isTe ? `${temple.nameTe} — నివేదికలు & ఎగుమతులు` : `${temple.name} — Reports & Exports`}
      subtitle={
        canExportCsv
          ? isTe ? 'ప్రత్యేక ఆలయ ఖాతా నివేదికలు (CSV & PDF)' : 'Independent temple accounting reports (CSV & PDF)'
          : isTe ? 'ప్రత్యేక ఆలయ ఖాతా నివేదిక (PDF ప్రింట్)' : 'Independent temple accounting summary (PDF Print)'
      }
      maxWidth="max-w-2xl"
    >
      <div className="space-y-5">
        {/* Printable Financial Summary Snapshot */}
        <div className="print-card bg-[#FAF9F3] border border-[#DFE3D5] rounded-xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFE3D5] pb-2">
            <div>
              <div className="font-bold text-sm text-[#1B6B3A]">{temple.nameTe} · {temple.name}</div>
              <div className="text-[#5C7065]">
                {isTe ? 'పంచాయతీ నిధుల నుండి వేరైన స్వతంత్ర ఖాతా' : 'Independent account separate from Gram Panchayat funds'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#223B38] text-white font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isTe ? 'PDF ప్రింట్' : 'Print / PDF'}</span>
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
            <div>
              <div className="text-[#5C7065]">{isTe ? 'ప్రారంభ నిల్వ' : 'Opening'}</div>
              <div className="font-bold text-[#162E21]">{fmtINR(summary.openingBalance)}</div>
            </div>
            <div>
              <div className="text-[#5C7065]">{isTe ? 'మొత్తం ఆదాయం' : 'Total Income'}</div>
              <div className="font-bold text-[#1B6B3A]">{fmtINR(summary.totalIncome)}</div>
            </div>
            <div>
              <div className="text-[#5C7065]">{isTe ? 'ఆమోదించిన ఖర్చులు' : 'Approved Expense'}</div>
              <div className="font-bold text-[#8C3B2B]">{fmtINR(summary.totalExpenses)}</div>
            </div>
            <div>
              <div className="text-[#5C7065]">{isTe ? 'మిగులు నిల్వ' : 'Closing Balance'}</div>
              <div className="font-bold text-[#356E78]">{fmtINR(summary.availableBalance)}</div>
            </div>
          </div>
        </div>

        {canExportCsv && (
          <>
            {/* Date / Month / Year Donation Reports */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-white border border-[#DFE3D5] rounded-lg p-3 space-y-2">
                <div className="font-semibold text-[#162E21]">{isTe ? 'రోజువారీ విరాళాలు' : 'Daily Donations'}</div>
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#DFE3D5] bg-[#FAF9F3]"
                />
                <button
                  type="button"
                  onClick={() => exportTempleDonationsCSV(temple, donations, 'daily', dateFilter)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-[#1B6B3A] text-white font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
              </div>
              <div className="bg-white border border-[#DFE3D5] rounded-lg p-3 space-y-2">
                <div className="font-semibold text-[#162E21]">{isTe ? 'నెలవారీ విరాళాలు' : 'Monthly Donations'}</div>
                <input
                  type="month"
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#DFE3D5] bg-[#FAF9F3]"
                />
                <button
                  type="button"
                  onClick={() => exportTempleDonationsCSV(temple, donations, 'monthly', monthFilter)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-[#1B6B3A] text-white font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
              </div>
              <div className="bg-white border border-[#DFE3D5] rounded-lg p-3 space-y-2">
                <div className="font-semibold text-[#162E21]">{isTe ? 'వార్షిక విరాళాలు' : 'Annual Donations'}</div>
                <input
                  type="text"
                  maxLength={4}
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="w-full px-2.5 py-1.5 rounded-md border border-[#DFE3D5] bg-[#FAF9F3] tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => exportTempleDonationsCSV(temple, donations, 'annual', yearFilter)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-[#1B6B3A] text-white font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
              </div>
            </div>

            {/* Remaining Standard Reports */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {[
                { label: isTe ? 'ఖర్చుల నివేదిక (CSV)' : 'Expense Report (CSV)', onClick: () => exportTempleExpensesCSV(temple, expenses) },
                { label: isTe ? 'మరమ్మతుల నివేదిక (CSV)' : 'Maintenance Report (CSV)', onClick: () => exportTempleMaintenanceCSV(temple, maintenance) },
                { label: isTe ? 'పండుగ ఖర్చుల నివేదిక (CSV)' : 'Festival Expenditure Report (CSV)', onClick: exportFestivalCSV },
                { label: isTe ? 'నిధుల నిల్వ నివేదిక (CSV)' : 'Financial Balance Report (CSV)', onClick: exportBalanceCSV },
                { label: isTe ? 'పూర్తి లావాదేవీ చరిత్ర (CSV)' : 'Complete Transaction History (CSV)', onClick: exportCompleteHistoryCSV },
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={btn.onClick}
                  className="inline-flex items-center justify-between gap-2 px-4 py-2.5 rounded-lg border border-[#DFE3D5] bg-white hover:border-[#1B6B3A] text-[#162E21] font-semibold cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-[#1B6B3A]" />
                    <span>{btn.label}</span>
                  </span>
                  <Download className="w-3.5 h-3.5 text-[#5C7065]" />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

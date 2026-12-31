import { CheckCircle2, Download, Printer, ShieldAlert } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { Lang } from '../types/portal';
import type { TempleProfile, TempleReceipt } from '../types/temple';
import { fmtINR } from '../utils/portalHelpers';
import { Modal } from './Modal';

interface TempleReceiptModalProps {
  open: boolean;
  lang: Lang;
  receipt: TempleReceipt | null;
  temple?: TempleProfile | null;
  onClose: () => void;
}

export function TempleReceiptModal({
  open,
  lang,
  receipt,
  temple,
  onClose,
}: TempleReceiptModalProps) {
  const isTe = lang === 'te';
  if (!receipt) return null;

  const verifyUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?tab=temples&verifyReceipt=${encodeURIComponent(receipt.receiptNumber)}`
      : receipt.receiptNumber;

  const handlePrint = () => {
    window.print();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isTe ? 'ఆలయ విరాళ రసీదు' : 'Temple Donation Receipt'}
      subtitle={receipt.receiptNumber}
      maxWidth="max-w-xl"
    >
      <div className="space-y-4">
        <div
          id="printable-temple-receipt"
          className="print-card bg-[#FAF9F3] border border-[#C9C2B0] rounded-xl p-6 space-y-5 text-[#162E21]"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#DFE3D5]">
            <div className="flex items-center gap-3.5 min-w-0">
              {temple?.photoURL && (
                <img
                  src={temple.photoURL}
                  alt={receipt.templeName}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-lg object-cover border border-[#DFE3D5] shrink-0"
                />
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#D97724]">
                  {isTe ? 'కొకనారాయణపాలెం గ్రామం' : 'Kokanarayanapalem Village'}
                </div>
                <h3 className="text-lg font-bold text-[#1B6B3A] leading-tight">
                  {receipt.templeNameTe}
                </h3>
                <div className="text-xs text-[#455B50]">{receipt.templeName}</div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[11px] text-[#5C7065]">
                {isTe ? 'రసీదు నంబర్' : 'Receipt No.'}
              </div>
              <div className="text-xs font-mono font-bold text-[#162E21] tabular-nums">
                {receipt.receiptNumber}
              </div>
              <div className="text-[11px] text-[#5C7065] mt-1 tabular-nums">{receipt.date}</div>
            </div>
          </div>

          {/* Core Amount Row */}
          <div className="flex items-center justify-between gap-4 bg-white border border-[#DFE3D5] rounded-lg px-4 py-3">
            <div>
              <div className="text-xs text-[#5C7065]">
                {isTe ? 'విరాళ మొత్తం' : 'Donation Amount'}
              </div>
              <div className="text-2xl font-bold text-[#1B6B3A] tabular-nums">
                {fmtINR(receipt.amount)}
              </div>
            </div>
            <div className="text-right text-xs text-[#455B50]">
              <div className="font-semibold text-[#162E21]">{receipt.paymentMethod}</div>
              <div>{receipt.purpose}</div>
            </div>
          </div>

          {/* Details Grid */}
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
            <div>
              <dt className="text-[#5C7065]">{isTe ? 'దాత పేరు' : 'Donor Name'}</dt>
              <dd className="font-semibold text-[#162E21] mt-0.5">{receipt.donorPublicLabel}</dd>
            </div>
            <div>
              <dt className="text-[#5C7065]">{isTe ? 'నమోదు చేసిన వారు' : 'Recorded By'}</dt>
              <dd className="font-semibold text-[#162E21] mt-0.5">{receipt.recordedByName}</dd>
            </div>
            <div>
              <dt className="text-[#5C7065]">{isTe ? 'లావాదేవీ ID' : 'Transaction ID'}</dt>
              <dd className="font-mono text-[#162E21] mt-0.5 break-all">{receipt.donationId}</dd>
            </div>
            <div>
              <dt className="text-[#5C7065]">{isTe ? 'స్థితి' : 'Verification Status'}</dt>
              <dd className="inline-flex items-center gap-1 font-semibold text-[#1B6B3A] mt-0.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {receipt.verified
                  ? isTe
                    ? 'ధృవీకరించబడింది'
                    : 'Verified Entry'
                  : isTe
                    ? 'పరిశీలనలో ఉంది'
                    : 'Pending Review'}
              </dd>
            </div>
          </dl>

          {/* QR Verification & Disclaimer */}
          <div className="pt-4 border-t border-[#DFE3D5] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-2.5 text-[11px] text-[#455B50] leading-relaxed max-w-sm">
              <ShieldAlert className="w-4 h-4 text-[#B85D12] shrink-0 mt-0.5" />
              <span>
                {receipt.taxExemptionVerified
                  ? receipt.taxExemptionNote
                  : isTe
                    ? 'ఇది కేవలం ఆలయ విరాళ స్వీకరణ రసీదు మాత్రమే. చట్టపరమైన నమోదు ధృవీకరించే వరకు ఇది పన్ను మినహాయింపు (80G) సర్టిఫికెట్ కాదు.'
                    : receipt.taxExemptionNote ||
                      'This receipt acknowledges your temple contribution only and is NOT a tax-exemption / 80G certificate unless legal registration is verified.'}
              </span>
            </div>
            <div className="bg-white p-2 rounded-lg border border-[#DFE3D5] shrink-0 text-center">
              <QRCodeSVG value={verifyUrl} size={76} level="M" />
              <div className="text-[10px] text-[#5C7065] mt-1">
                {isTe ? 'స్కాన్ చేసి తనిఖీ' : 'Scan to verify'}
              </div>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="no-print flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#DFE3D5] bg-white hover:border-[#1B6B3A] text-xs font-semibold text-[#162E21] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isTe ? 'ప్రింట్ చేయండి' : 'Print Receipt'}</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isTe ? 'PDF గా సేవ్ చేయండి' : 'Download / Save PDF'}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}

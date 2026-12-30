import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  FileText,
  Home,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Search,
  Settings2,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type {
  CertificateRequest,
  CertificateStatus,
  CertificateType,
  Lang,
  PaymentMode,
  SessionRole,
  TaxReceiptRecord,
  TaxStatus,
  TaxType,
  Ward,
} from '../types/portal';
import { fmtINR, getWardColor } from '../utils/portalHelpers';
import { Modal } from './Modal';

interface ServicesReceiptsPageProps {
  lang: Lang;
  wards: Ward[];
  role: SessionRole;
  sessionVerified: boolean;
  isDemoSandbox?: boolean;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

const CERT_CACHE_KEY = 'knp_certificate_requests_cache_v1';
const TAX_CACHE_KEY = 'knp_tax_receipts_cache_v1';
const UPI_CONFIG_KEY = 'knp_official_upi_config_v1';

interface OfficialUpiConfig {
  upiId: string;
  payeeName: string;
}

const CERT_TYPES: Array<{ key: CertificateType; te: string; en: string; fee: number }> = [
  { key: 'Birth', te: 'జనన ధృవీకరణ పత్రం', en: 'Birth Certificate', fee: 20 },
  { key: 'Death', te: 'మరణ ధృవీకరణ పత్రం', en: 'Death Certificate', fee: 20 },
  { key: 'Residence', te: 'నివాస ధృవీకరణ పత్రం', en: 'Residence Certificate', fee: 35 },
  { key: 'Income', te: 'ఆదాయ ధృవీకరణ పత్రం', en: 'Income Certificate', fee: 35 },
  { key: 'Trade/NOC', te: 'వ్యాపార లైసెన్స్ / NOC', en: 'Trade License / NOC', fee: 100 },
];

const CERT_STATUS_STEPS: CertificateStatus[] = [
  'Submitted',
  'Under Review',
  'Ready for Pickup',
  'Issued',
];

const INITIAL_CERT_SAMPLES: CertificateRequest[] = [
  {
    id: 'CERT-2026-001',
    type: 'Residence',
    applicantName: 'K. Venkateswara Rao',
    applicantNameTe: 'కె. వెంకటేశ్వర రావు',
    ward: 2,
    houseId: 'H-2-••4',
    phoneMasked: '••••••4120',
    purpose: 'College admission verification',
    feeAmount: 35,
    feeReceiptRef: 'CASH-2026-114',
    status: 'Ready for Pickup',
    officialNote: 'Verified by Ward 2 member. Collect signed copy at Panchayat office.',
    reviewedBy: 'Panchayat Secretary',
    submittedAt: '2026-12-18',
    updatedAt: '2026-12-22',
  },
  {
    id: 'CERT-2026-002',
    type: 'Birth',
    applicantName: 'P. Lakshmi Devi',
    applicantNameTe: 'పి. లక్ష్మీ దేవి',
    ward: 4,
    houseId: 'H-4-••8',
    phoneMasked: '••••••7803',
    purpose: 'Anganwadi & school enrollment',
    feeAmount: 20,
    status: 'Under Review',
    officialNote: 'Hospital register check in progress.',
    submittedAt: '2026-12-24',
    updatedAt: '2026-12-26',
  },
];

const INITIAL_TAX_SAMPLES: TaxReceiptRecord[] = [
  {
    id: 'TAX-2026-101',
    houseId: 'H-1-012',
    ownerName: 'M. Subba Rao',
    ownerNameTe: 'ఎం. సుబ్బా రావు',
    ward: 1,
    taxType: 'House Tax',
    assessmentYear: '2026-27',
    amount: 450,
    status: 'Paid',
    paymentMode: 'Cash',
    receiptRef: 'GP-RC-2026-084',
    paidDate: '2026-11-12',
    recordedBy: 'Panchayat Secretary',
  },
  {
    id: 'TAX-2026-102',
    houseId: 'H-1-012',
    ownerName: 'M. Subba Rao',
    ownerNameTe: 'ఎం. సుబ్బా రావు',
    ward: 1,
    taxType: 'Water Tax',
    assessmentYear: '2026-27',
    amount: 240,
    status: 'Pending',
  },
  {
    id: 'TAX-2026-103',
    houseId: 'H-3-045',
    ownerName: 'S. Padmavathi',
    ownerNameTe: 'ఎస్. పద్మావతి',
    ward: 3,
    taxType: 'House Tax',
    assessmentYear: '2026-27',
    amount: 500,
    status: 'Paid',
    paymentMode: 'UPI Ref',
    receiptRef: 'UPI-634912084512',
    paidDate: '2026-12-03',
    recordedBy: 'Panchayat Secretary',
  },
  {
    id: 'TAX-2026-104',
    houseId: 'H-5-019',
    ownerName: 'G. Narasimha',
    ownerNameTe: 'జి. నరసింహ',
    ward: 5,
    taxType: 'Water Tax',
    assessmentYear: '2026-27',
    amount: 240,
    status: 'Pending',
  },
];

function maskPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  return `••••••${digits.slice(-4)}`;
}

function loadCached<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function certTypeLabel(type: CertificateType, isTe: boolean): string {
  const found = CERT_TYPES.find((c) => c.key === type);
  return found ? (isTe ? found.te : found.en) : type;
}

function certStatusLabel(status: CertificateStatus, isTe: boolean): string {
  const map: Record<CertificateStatus, { te: string; en: string }> = {
    Submitted: { te: 'దరఖాస్తు అందింది', en: 'Submitted' },
    'Under Review': { te: 'పరిశీలనలో ఉంది', en: 'Under Review' },
    'Ready for Pickup': { te: 'తీసుకోవడానికి సిద్ధం', en: 'Ready for Pickup' },
    Issued: { te: 'జారీ చేయబడింది', en: 'Issued' },
    Rejected: { te: 'తిరస్కరించబడింది', en: 'Rejected' },
  };
  return isTe ? map[status].te : map[status].en;
}

function certStatusBadgeClass(status: CertificateStatus): string {
  if (status === 'Issued' || status === 'Ready for Pickup') {
    return 'bg-[#EFF5EA] text-[#1B6B3A] border-[#CFE0C7]';
  }
  if (status === 'Rejected') return 'bg-red-50 text-red-700 border-red-200';
  return 'bg-[#FFF6EC] text-[#9A3412] border-[#F0CFA6]';
}

function isValidUpiId(upi: string): boolean {
  return /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$/.test(upi.trim());
}

export function ServicesReceiptsPage({
  lang,
  wards,
  role,
  sessionVerified,
  isDemoSandbox = false,
  onToast,
}: ServicesReceiptsPageProps) {
  const isTe = lang === 'te';
  const [subTab, setSubTab] = useState<'certificates' | 'taxes'>('certificates');

  const canManage = (sessionVerified || isDemoSandbox) && (role.type === 'sarpanch' || role.type === 'ward');
  const isSarpanchManager = (sessionVerified || isDemoSandbox) && role.type === 'sarpanch';

  // Local offline cache state
  const [certs, setCerts] = useState<CertificateRequest[]>(() =>
    loadCached(CERT_CACHE_KEY, INITIAL_CERT_SAMPLES)
  );
  const [taxes, setTaxes] = useState<TaxReceiptRecord[]>(() =>
    loadCached(TAX_CACHE_KEY, INITIAL_TAX_SAMPLES)
  );
  const [upiConfig, setUpiConfig] = useState<OfficialUpiConfig>(() =>
    loadCached(UPI_CONFIG_KEY, { upiId: '', payeeName: '' })
  );

  useEffect(() => {
    try {
      localStorage.setItem(CERT_CACHE_KEY, JSON.stringify(certs));
    } catch {
      // ignore quota
    }
  }, [certs]);

  useEffect(() => {
    try {
      localStorage.setItem(TAX_CACHE_KEY, JSON.stringify(taxes));
    } catch {
      // ignore quota
    }
  }, [taxes]);

  useEffect(() => {
    try {
      localStorage.setItem(UPI_CONFIG_KEY, JSON.stringify(upiConfig));
    } catch {
      // ignore quota
    }
  }, [upiConfig]);

  // Certificate filters & modals
  const [certQuery, setCertQuery] = useState('');
  const [certWardFilter, setCertWardFilter] = useState('all');
  const [showCertApply, setShowCertApply] = useState(false);
  const [reviewCert, setReviewCert] = useState<CertificateRequest | null>(null);
  const [printCert, setPrintCert] = useState<CertificateRequest | null>(null);

  // Apply cert form
  const [cType, setCType] = useState<CertificateType>('Residence');
  const [cName, setCName] = useState('');
  const [cWard, setCWard] = useState(role.ward ? String(role.ward) : '1');
  const [cHouseId, setCHouseId] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cPurpose, setCPurpose] = useState('');

  // Review cert form
  const [rcStatus, setRcStatus] = useState<CertificateStatus>('Under Review');
  const [rcFeeRef, setRcFeeRef] = useState('');
  const [rcNote, setRcNote] = useState('');

  // Tax filters & modals
  const [taxQuery, setTaxQuery] = useState('');
  const [taxWardFilter, setTaxWardFilter] = useState('all');
  const [taxStatusFilter, setTaxStatusFilter] = useState<'all' | TaxStatus>('all');
  const [showAddTax, setShowAddTax] = useState(false);
  const [payTax, setPayTax] = useState<TaxReceiptRecord | null>(null);
  const [printTax, setPrintTax] = useState<TaxReceiptRecord | null>(null);
  const [showUpiSetup, setShowUpiSetup] = useState(false);

  // Add tax form
  const [tHouseId, setTHouseId] = useState('');
  const [tOwner, setTOwner] = useState('');
  const [tWard, setTWard] = useState('1');
  const [tType, setTType] = useState<TaxType>('House Tax');
  const [tYear, setTYear] = useState('2026-27');
  const [tAmount, setTAmount] = useState('');

  // Record offline payment form
  const [pMode, setPMode] = useState<PaymentMode>('Cash');
  const [pRef, setPRef] = useState('');
  const [pDate, setPDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Manual UPI setup form
  const [draftUpiId, setDraftUpiId] = useState(upiConfig.upiId);
  const [draftPayee, setDraftPayee] = useState(upiConfig.payeeName);

  const filteredCerts = useMemo(() => {
    const q = certQuery.trim().toLowerCase();
    return certs.filter((c) => {
      if (certWardFilter !== 'all' && String(c.ward) !== certWardFilter) return false;
      if (
        q &&
        !c.id.toLowerCase().includes(q) &&
        !c.applicantName.toLowerCase().includes(q) &&
        !(c.applicantNameTe || '').toLowerCase().includes(q) &&
        !c.houseId.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [certs, certQuery, certWardFilter]);

  const filteredTaxes = useMemo(() => {
    const q = taxQuery.trim().toLowerCase();
    return taxes.filter((tx) => {
      if (taxWardFilter !== 'all' && String(tx.ward) !== taxWardFilter) return false;
      if (taxStatusFilter !== 'all' && tx.status !== taxStatusFilter) return false;
      if (
        q &&
        !tx.id.toLowerCase().includes(q) &&
        !tx.houseId.toLowerCase().includes(q) &&
        !tx.ownerName.toLowerCase().includes(q) &&
        !(tx.receiptRef || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [taxes, taxQuery, taxWardFilter, taxStatusFilter]);

  const taxStats = useMemo(() => {
    const total = taxes.reduce((s, x) => s + Number(x.amount || 0), 0);
    const paid = taxes.filter((x) => x.status === 'Paid').reduce((s, x) => s + Number(x.amount || 0), 0);
    const pending = total - paid;
    const paidCount = taxes.filter((x) => x.status === 'Paid').length;
    return { total, paid, pending, paidCount };
  }, [taxes]);

  const handleApplyCert = (e: FormEvent) => {
    e.preventDefault();
    if (!cName.trim() || !cHouseId.trim() || !cPurpose.trim()) return;
    const typeMeta = CERT_TYPES.find((x) => x.key === cType);
    const nextNum = String(certs.length + 1).padStart(3, '0');
    const nowDate = new Date().toISOString().slice(0, 10);
    const newReq: CertificateRequest = {
      id: `CERT-2026-${nextNum}`,
      type: cType,
      applicantName: cName.trim().slice(0, 120),
      ward: Math.min(8, Math.max(1, Number(cWard) || 1)),
      houseId: cHouseId.trim().toUpperCase().slice(0, 32),
      phoneMasked: maskPhone(cPhone),
      purpose: cPurpose.trim().slice(0, 240),
      feeAmount: typeMeta?.fee ?? 25,
      status: 'Submitted',
      submittedAt: nowDate,
      updatedAt: nowDate,
    };
    setCerts((prev) => [newReq, ...prev]);
    setShowCertApply(false);
    setCName('');
    setCHouseId('');
    setCPhone('');
    setCPurpose('');
    setPrintCert(newReq);
    onToast(
      isTe
        ? `ధృవీకరణ పత్ర దరఖాస్తు నమోదైంది! ID: ${newReq.id}`
        : `Certificate request submitted! Tracking ID: ${newReq.id}`,
      'success'
    );
  };

  const handleSaveCertReview = (e: FormEvent) => {
    e.preventDefault();
    if (!reviewCert) return;
    const nowDate = new Date().toISOString().slice(0, 10);
    setCerts((prev) =>
      prev.map((c) =>
        c.id === reviewCert.id
          ? {
              ...c,
              status: rcStatus,
              feeReceiptRef: rcFeeRef.trim().slice(0, 64) || c.feeReceiptRef,
              officialNote: rcNote.trim().slice(0, 300) || c.officialNote,
              reviewedBy: role.name || 'Gram Panchayat Office',
              updatedAt: nowDate,
            }
          : c
      )
    );
    setReviewCert(null);
    onToast(
      isTe ? `${reviewCert.id} స్థితి అప్‌డేట్ చేయబడింది!` : `${reviewCert.id} status updated!`,
      'success'
    );
  };

  const handleAddTaxRecord = (e: FormEvent) => {
    e.preventDefault();
    const amt = Number(tAmount);
    if (!tHouseId.trim() || !tOwner.trim() || !amt || amt <= 0) return;
    const nextId = `TAX-2026-${String(taxes.length + 101)}`;
    const record: TaxReceiptRecord = {
      id: nextId,
      houseId: tHouseId.trim().toUpperCase().slice(0, 32),
      ownerName: tOwner.trim().slice(0, 120),
      ward: Math.min(8, Math.max(1, Number(tWard) || 1)),
      taxType: tType,
      assessmentYear: tYear.trim().slice(0, 16) || '2026-27',
      amount: Math.round(amt),
      status: 'Pending',
    };
    setTaxes((prev) => [record, ...prev]);
    setShowAddTax(false);
    setTHouseId('');
    setTOwner('');
    setTAmount('');
    onToast(isTe ? `${nextId} పన్ను బిల్లు జోడించబడింది.` : `Tax record ${nextId} added.`, 'success');
  };

  const handleRecordOfflinePayment = (e: FormEvent) => {
    e.preventDefault();
    if (!payTax) return;
    if (!pRef.trim()) {
      onToast(
        isTe
          ? 'రసీదు / UPI రిఫరెన్స్ నంబర్ తప్పనిసరిగా నమోదు చేయండి.'
          : 'Enter the offline cash receipt or UPI reference number.',
        'error'
      );
      return;
    }
    const updated: TaxReceiptRecord = {
      ...payTax,
      status: 'Paid',
      paymentMode: pMode,
      receiptRef: pRef.trim().toUpperCase().slice(0, 64),
      paidDate: pDate || new Date().toISOString().slice(0, 10),
      recordedBy: role.name || 'Panchayat Secretary',
    };
    setTaxes((prev) => prev.map((tx) => (tx.id === payTax.id ? updated : tx)));
    setPayTax(null);
    setPRef('');
    setPrintTax(updated);
    onToast(
      isTe
        ? `${updated.houseId} చెల్లింపు నమోదు అయింది (${updated.receiptRef}).`
        : `Offline payment recorded for ${updated.houseId} (${updated.receiptRef}).`,
      'success'
    );
  };

  const handleSaveUpiConfig = (e: FormEvent) => {
    e.preventDefault();
    const cleanId = draftUpiId.trim();
    if (cleanId && !isValidUpiId(cleanId)) {
      onToast(
        isTe
          ? 'సరైన UPI ID నమోదు చేయండి (ఉదా: name@bank).'
          : 'Enter a valid UPI ID format (e.g. panchayat@bank).',
        'error'
      );
      return;
    }
    setUpiConfig({
      upiId: cleanId,
      payeeName: draftPayee.trim().slice(0, 80) || 'Kokanarayanapalem Gram Panchayat',
    });
    setShowUpiSetup(false);
    onToast(
      cleanId
        ? isTe
          ? 'అధికారిక మాన్యువల్ UPI QR సేవ్ చేయబడింది.'
          : 'Official manual UPI QR saved locally.'
        : isTe
          ? 'UPI QR డిస్ప్లే ఆఫ్ చేయబడింది.'
          : 'Manual UPI QR cleared.',
      'success'
    );
  };

  const upiUri = useMemo(() => {
    if (!upiConfig.upiId || !isValidUpiId(upiConfig.upiId)) return '';
    const pn = encodeURIComponent(upiConfig.payeeName || 'Kokanarayanapalem GP');
    return `upi://pay?pa=${encodeURIComponent(upiConfig.upiId)}&pn=${pn}&cu=INR`;
  }, [upiConfig]);

  return (
    <div id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Notice Banner: Offline Cache & Manual Payment Policy */}
      <div className="no-print rounded-2xl bg-[#EFF5EA] border border-[#CFE0C7] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#162E21]">
        <div className="space-y-0.5">
          <div className="font-bold">
            {isTe
              ? 'ఆన్‌లైన్ ధృవీకరణ పత్రాలు & ఇంటి/నీటి పన్ను రసీదుల కేంద్రం'
              : 'Citizen Certificates & House / Water Tax Receipts Hub'}
          </div>
          <p className="text-[#3E5549]">
            {isTe
              ? 'గమనిక: ఆన్‌లైన్ పేమెంట్ గేట్‌వే లేకుండానే ఆఫ్‌లైన్ నగదు / UPI రసీదు నంబర్లు నమోదు చేయబడతాయి. ఈ డేటా మీ బ్రౌజర్‌లో ఆఫ్‌లైన్ క్యాష్‌గా సురక్షితంగా సేవ్ అవుతుంది.'
              : 'Offline receipt tracking only (no live payment gateway). Requests and tax receipts are cached locally in this browser for offline viewing and printable bilingual slips.'}
          </p>
        </div>
        {isDemoSandbox && (
          <span className="px-2.5 py-1 rounded-lg bg-[#FFF6EC] border border-[#F0CFA6] text-[#6B3A10] font-bold shrink-0">
            {isTe ? 'డెమో సాండ్‌బాక్స్ (లోకల్)' : 'Demo Sandbox Active'}
          </span>
        )}
      </div>

      {/* Sub-Tabs */}
      <div className="no-print flex flex-wrap items-center gap-2 border-b border-[#DFE3D5] pb-3">
        <button
          type="button"
          onClick={() => setSubTab('certificates')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer border transition ${
            subTab === 'certificates'
              ? 'bg-[#1B6B3A] text-white border-[#1B6B3A]'
              : 'bg-white text-[#162E21] border-[#DFE3D5] hover:bg-[#EFF5EA]'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>{isTe ? 'ధృవీకరణ పత్రాలు & ట్రాకింగ్' : 'Certificate Requests'}</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('taxes')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold cursor-pointer border transition ${
            subTab === 'taxes'
              ? 'bg-[#1B6B3A] text-white border-[#1B6B3A]'
              : 'bg-white text-[#162E21] border-[#DFE3D5] hover:bg-[#EFF5EA]'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>{isTe ? 'ఇంటి & నీటి పన్ను రసీదులు' : 'House & Water Tax Receipts'}</span>
        </button>
      </div>

      {/* ============================================================ */}
      {/* TAB 1: CERTIFICATE REQUESTS & TRACKING                       */}
      {/* ============================================================ */}
      {subTab === 'certificates' && (
        <div className="space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { te: 'మొత్తం దరఖాస్తులు', en: 'Total Requests', val: certs.length, color: '#162E21' },
              {
                te: 'పరిశీలనలో',
                en: 'Submitted / Review',
                val: certs.filter((c) => c.status === 'Submitted' || c.status === 'Under Review').length,
                color: '#D97724',
              },
              {
                te: 'సిద్ధం / జారీ',
                en: 'Ready / Issued',
                val: certs.filter((c) => c.status === 'Ready for Pickup' || c.status === 'Issued').length,
                color: '#1B6B3A',
              },
              {
                te: 'ఆఫ్‌లైన్ ఫీజు రసీదులు',
                en: 'Fee Refs Logged',
                val: certs.filter((c) => Boolean(c.feeReceiptRef)).length,
                color: '#356E78',
              },
            ].map((k) => (
              <div key={k.en} className="bg-white border border-[#DFE3D5] rounded-2xl p-4">
                <div className="text-[11px] font-semibold text-[#667B70]">{isTe ? k.te : k.en}</div>
                <div className="text-2xl font-extrabold mt-1 tabular-nums" style={{ color: k.color }}>
                  {k.val}
                </div>
              </div>
            ))}
          </div>

          {/* Toolbar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-[#667B70] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={certQuery}
                  onChange={(e) => setCertQuery(e.target.value)}
                  placeholder={isTe ? 'ID, పేరు లేదా ఇంటి నంబర్...' : 'Search ID, name or house ID...'}
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs"
                />
              </div>
              <select
                value={certWardFilter}
                onChange={(e) => setCertWardFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs font-medium"
              >
                <option value="all">{isTe ? 'అన్ని వార్డులు' : 'All Wards'}</option>
                {wards.map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => setShowCertApply(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D97724] hover:bg-[#B85D12] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isTe ? 'కొత్త సర్టిఫికేట్ దరఖాస్తు' : 'Request Certificate'}</span>
            </button>
          </div>

          {/* Requests Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredCerts.map((c) => {
              const stepIdx = CERT_STATUS_STEPS.indexOf(c.status);
              return (
                <article
                  key={c.id}
                  className="bg-white border border-[#DFE3D5] rounded-2xl p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#1B6B3A]">{c.id}</span>
                        <span className="font-semibold" style={{ color: getWardColor(c.ward) }}>
                          {isTe ? `వార్డు ${c.ward}` : `Ward ${c.ward}`}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#162E21] mt-0.5">
                        {certTypeLabel(c.type, isTe)}
                      </h3>
                      <div className="text-xs text-[#455B50]">
                        {isTe ? c.applicantNameTe || c.applicantName : c.applicantName} · {c.houseId} ·{' '}
                        {c.phoneMasked}
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${certStatusBadgeClass(
                        c.status
                      )}`}
                    >
                      {certStatusLabel(c.status, isTe)}
                    </span>
                  </div>

                  {/* Step Tracker */}
                  {c.status !== 'Rejected' && (
                    <div className="grid grid-cols-4 gap-1.5 pt-1">
                      {CERT_STATUS_STEPS.map((st, idx) => {
                        const done = idx <= stepIdx;
                        return (
                          <div key={st} className="space-y-1">
                            <div
                              className={`h-1.5 rounded-full ${
                                done ? 'bg-[#1B6B3A]' : 'bg-[#E5EAE0]'
                              }`}
                            />
                            <div
                              className={`text-[10px] font-semibold truncate ${
                                done ? 'text-[#1B6B3A]' : 'text-[#667B70]'
                              }`}
                            >
                              {certStatusLabel(st, isTe)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="text-xs text-[#3E5549] bg-[#FAF9F3] rounded-xl p-3 border border-[#EBEEE4] space-y-1">
                    <div>
                      <span className="font-semibold">{isTe ? 'ఉద్దేశ్యం:' : 'Purpose:'}</span> {c.purpose}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#455B50]">
                      <span>
                        {isTe ? 'ఫీజు:' : 'Fee:'} <strong className="tabular-nums">{fmtINR(c.feeAmount)}</strong>{' '}
                        ({isTe ? 'ఆఫ్‌లైన్' : 'Offline'})
                      </span>
                      {c.feeReceiptRef && (
                        <span>
                          {isTe ? 'రసీదు Ref:' : 'Receipt Ref:'}{' '}
                          <strong className="font-mono text-[#1B6B3A]">{c.feeReceiptRef}</strong>
                        </span>
                      )}
                      <span>
                        {isTe ? 'తేదీ:' : 'Applied:'} {c.submittedAt}
                      </span>
                    </div>
                    {c.officialNote && (
                      <div className="text-[11px] text-[#1B6B3A] font-medium pt-0.5">
                        {isTe ? 'కార్యాలయ గమనిక:' : 'Office note:'} {c.officialNote}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setPrintCert(c)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFE3D5] bg-white hover:border-[#1B6B3A] text-xs font-semibold text-[#162E21] cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{isTe ? 'ద్విభాషా రసీదు ప్రింట్' : 'Printable Receipt'}</span>
                    </button>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => {
                          setReviewCert(c);
                          setRcStatus(c.status);
                          setRcFeeRef(c.feeReceiptRef || '');
                          setRcNote(c.officialNote || '');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isTe ? 'స్థితి అప్‌డేట్' : 'Update Status'}</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
            {filteredCerts.length === 0 && (
              <div className="col-span-full text-center py-8 text-xs text-[#667B70] bg-white rounded-2xl border border-[#DFE3D5]">
                {isTe ? 'దరఖాస్తులు ఏవీ కనుగొనబడలేదు.' : 'No certificate requests match your filter.'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* TAB 2: HOUSE & WATER TAX RECEIPT TRACKER                     */}
      {/* ============================================================ */}
      {subTab === 'taxes' && (
        <div className="space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { te: 'మొత్తం పన్ను', en: 'Total Assessed', val: fmtINR(taxStats.total), color: '#162E21' },
              { te: 'చెల్లించిన మొత్తం', en: 'Paid Amount', val: fmtINR(taxStats.paid), color: '#1B6B3A' },
              { te: 'పెండింగ్ మొత్తం', en: 'Pending Dues', val: fmtINR(taxStats.pending), color: '#A62B22' },
              {
                te: 'చెల్లించిన రసీదులు',
                en: 'Paid Receipts',
                val: `${taxStats.paidCount}/${taxes.length}`,
                color: '#356E78',
              },
            ].map((k) => (
              <div key={k.en} className="bg-white border border-[#DFE3D5] rounded-2xl p-4">
                <div className="text-[11px] font-semibold text-[#667B70]">{isTe ? k.te : k.en}</div>
                <div className="text-xl sm:text-2xl font-extrabold mt-1 tabular-nums" style={{ color: k.color }}>
                  {k.val}
                </div>
              </div>
            ))}
          </div>

          {/* Optional Manual Panchayat UPI QR Card (Zero hardcoded UPI IDs!) */}
          <div className="bg-white border border-[#DFE3D5] rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <div className="flex items-center gap-2 font-bold text-sm text-[#162E21]">
                <QrCode className="w-4 h-4 text-[#1B6B3A]" />
                <span>
                  {isTe
                    ? 'మాన్యువల్ గ్రామ పంచాయతీ UPI QR (ఐచ్ఛికం)'
                    : 'Manual Panchayat UPI QR Display (Optional)'}
                </span>
              </div>
              {upiUri ? (
                <p className="text-xs text-[#455B50]">
                  {isTe
                    ? `అధికారిక UPI ID: ${upiConfig.upiId} (${upiConfig.payeeName}). చెల్లించిన తర్వాత మీ UTR / రసీదు నంబర్‌ను కార్యాలయంలో చూపించి రసీదు పొందండి.`
                    : `Official UPI ID: ${upiConfig.upiId} (${upiConfig.payeeName}). After paying manually, show your UTR / reference number at the Panchayat office for an official receipt.`}
                </p>
              ) : (
                <p className="text-xs text-[#667B70]">
                  {isTe
                    ? 'అధికారిక పంచాయతీ UPI ID ఇంకా నమోదు చేయలేదు. సర్పంచ్ సెటప్ చేసిన తర్వాత మాత్రమే QR కనిపిస్తుంది. నగదు / చెక్కు రసీదులను నేరుగా నమోదు చేయవచ్చు.'
                    : 'No official Panchayat UPI ID is configured yet (manual cash/UPI reference logging works right away). Sarpanch can set an official UPI ID here to display a payment QR.'}
                </p>
              )}
            </div>

            <div className="flex items-center gap-4 shrink-0">
              {upiUri && (
                <div className="p-2.5 bg-white border border-[#DFE3D5] rounded-xl text-center">
                  <QRCodeSVG value={upiUri} size={84} />
                  <div className="text-[9px] font-mono text-[#455B50] mt-1">{upiConfig.upiId}</div>
                </div>
              )}
              {isSarpanchManager && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftUpiId(upiConfig.upiId);
                    setDraftPayee(upiConfig.payeeName);
                    setShowUpiSetup(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#1B6B3A] text-[#1B6B3A] hover:bg-[#EFF5EA] text-xs font-bold cursor-pointer"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>{upiUri ? (isTe ? 'UPI QR మార్చు' : 'Edit UPI QR') : (isTe ? 'UPI QR సెట్ చేయండి' : 'Set Official UPI')}</span>
                </button>
              )}
            </div>
          </div>

          {/* Toolbar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-[#667B70] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={taxQuery}
                  onChange={(e) => setTaxQuery(e.target.value)}
                  placeholder={isTe ? 'ఇంటి నంబర్, పేరు లేదా రసీదు...' : 'Search House ID, owner or receipt...'}
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs"
                />
              </div>
              <select
                value={taxWardFilter}
                onChange={(e) => setTaxWardFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs font-medium"
              >
                <option value="all">{isTe ? 'అన్ని వార్డులు' : 'All Wards'}</option>
                {wards.map((w) => (
                  <option key={w.id} value={String(w.id)}>
                    {isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}
                  </option>
                ))}
              </select>
              <select
                value={taxStatusFilter}
                onChange={(e) => setTaxStatusFilter(e.target.value as 'all' | TaxStatus)}
                className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs font-medium"
              >
                <option value="all">{isTe ? 'అన్ని స్థితులు' : 'All Statuses'}</option>
                <option value="Pending">{isTe ? 'పెండింగ్' : 'Pending'}</option>
                <option value="Paid">{isTe ? 'చెల్లించబడింది' : 'Paid'}</option>
              </select>
            </div>

            {canManage && (
              <button
                type="button"
                onClick={() => setShowAddTax(true)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isTe ? 'కొత్త పన్ను బిల్లు' : 'Add Tax Record'}</span>
              </button>
            )}
          </div>

          {/* Tax Records Table */}
          <div className="bg-white border border-[#DFE3D5] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-[#F5F1E5] border-b border-[#DFE3D5] text-[#3E5549] text-xs font-semibold">
                    <th className="py-3 px-4">{isTe ? 'ఇంటి ID / యజమాని' : 'House ID / Owner'}</th>
                    <th className="py-3 px-4">{isTe ? 'వార్డు / రకం' : 'Ward / Tax Type'}</th>
                    <th className="py-3 px-4">{isTe ? 'సంవత్సరం / మొత్తం' : 'Year / Amount'}</th>
                    <th className="py-3 px-4">{isTe ? 'స్థితి & రసీదు Ref' : 'Status & Receipt Ref'}</th>
                    <th className="py-3 px-4 text-right no-print">{isTe ? 'చర్యలు' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBEEE4]">
                  {filteredTaxes.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#FAF9F3]">
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-[#162E21] flex items-center gap-1.5">
                          <Home className="w-3.5 h-3.5 text-[#1B6B3A]" />
                          {tx.houseId}
                        </div>
                        <div className="text-xs text-[#455B50]">
                          {isTe ? tx.ownerNameTe || tx.ownerName : tx.ownerName}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold" style={{ color: getWardColor(tx.ward) }}>
                          {isTe ? `వార్డు ${tx.ward}` : `Ward ${tx.ward}`}
                        </div>
                        <div className="text-xs text-[#455B50]">
                          {tx.taxType === 'House Tax'
                            ? isTe ? 'ఇంటి పన్ను' : 'House Tax'
                            : isTe ? 'నీటి పన్ను' : 'Water Tax'}
                        </div>
                      </td>
                      <td className="py-3 px-4 tabular-nums">
                        <div className="font-bold text-[#162E21]">{fmtINR(tx.amount)}</div>
                        <div className="text-[11px] text-[#667B70]">{tx.assessmentYear}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-bold ${
                            tx.status === 'Paid'
                              ? 'bg-[#EFF5EA] text-[#1B6B3A] border-[#CFE0C7]'
                              : 'bg-[#FFF6EC] text-[#9A3412] border-[#F0CFA6]'
                          }`}
                        >
                          {tx.status === 'Paid' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          <span>{tx.status === 'Paid' ? (isTe ? 'చెల్లించబడింది' : 'Paid') : (isTe ? 'పెండింగ్' : 'Pending')}</span>
                        </span>
                        {tx.receiptRef && (
                          <div className="text-[11px] font-mono text-[#455B50] mt-1">
                            {tx.paymentMode}: {tx.receiptRef}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap no-print">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPrintTax(tx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white hover:border-[#1B6B3A] text-xs font-semibold text-[#162E21] cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            <span>{isTe ? 'రసీదు' : 'Slip'}</span>
                          </button>
                          {canManage && tx.status === 'Pending' && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayTax(tx);
                                setPMode('Cash');
                                setPRef('');
                                setPDate(new Date().toISOString().slice(0, 10));
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#D97724] hover:bg-[#B85D12] text-white text-xs font-bold cursor-pointer"
                            >
                              {isTe ? 'చెల్లింపు నమోదు' : 'Log Receipt'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredTaxes.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-[#667B70]">
                        {isTe ? 'పన్ను రికార్డులు కనుగొనబడలేదు.' : 'No tax records match your search.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODALS ================= */}

      {/* Apply Certificate Modal */}
      <Modal
        open={showCertApply}
        onClose={() => setShowCertApply(false)}
        title={isTe ? 'కొత్త ధృవీకరణ పత్ర దరఖాస్తు' : 'Submit Certificate Request'}
      >
        <form onSubmit={handleApplyCert} className="space-y-3.5 text-xs sm:text-sm">
          <div>
            <label className="block text-xs font-semibold text-[#455B50] mb-1">
              {isTe ? 'పత్రం రకం' : 'Certificate Type'}
            </label>
            <select
              value={cType}
              onChange={(e) => setCType(e.target.value as CertificateType)}
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
            >
              {CERT_TYPES.map((ct) => (
                <option key={ct.key} value={ct.key}>
                  {isTe ? `${ct.te} (ఫీజు ${fmtINR(ct.fee)})` : `${ct.en} (Fee ${fmtINR(ct.fee)})`}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              placeholder={isTe ? 'దరఖాస్తుదారు పూర్తి పేరు *' : 'Applicant Full Name *'}
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#DFE3D5]"
            />
            <select
              value={cWard}
              onChange={(e) => setCWard(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#DFE3D5]"
            >
              {wards.map((w) => (
                <option key={w.id} value={String(w.id)}>
                  {isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              placeholder={isTe ? 'ఇంటి నంబర్ (ఉదా: H-2-014) *' : 'House ID (e.g. H-2-014) *'}
              value={cHouseId}
              onChange={(e) => setCHouseId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#DFE3D5]"
            />
            <input
              placeholder={isTe ? 'ఫోన్ నంబర్ (మాస్క్ చేయబడుతుంది)' : 'Phone (stored masked)'}
              value={cPhone}
              onChange={(e) => setCPhone(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#DFE3D5]"
            />
          </div>
          <textarea
            required
            rows={2}
            placeholder={isTe ? 'ఉద్దేశ్యం (ఉదా: పాఠశాల / బ్యాంకు / పెన్షన్)... *' : 'Purpose (e.g. School / Bank / Pension)... *'}
            value={cPurpose}
            onChange={(e) => setCPurpose(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowCertApply(false)}
              className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer"
            >
              {isTe ? 'రద్దు' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#D97724] text-white text-xs font-bold cursor-pointer"
            >
              {isTe ? 'దరఖాస్తు పంపండి' : 'Submit & Get Receipt'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Review Certificate Status Modal */}
      <Modal
        open={!!reviewCert}
        onClose={() => setReviewCert(null)}
        title={reviewCert ? `${reviewCert.id} · ${isTe ? 'స్థితి నవీకరణ' : 'Update Request Status'}` : ''}
      >
        <form onSubmit={handleSaveCertReview} className="space-y-3.5 text-xs sm:text-sm">
          <select
            value={rcStatus}
            onChange={(e) => setRcStatus(e.target.value as CertificateStatus)}
            className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
          >
            <option value="Submitted">{certStatusLabel('Submitted', isTe)}</option>
            <option value="Under Review">{certStatusLabel('Under Review', isTe)}</option>
            <option value="Ready for Pickup">{certStatusLabel('Ready for Pickup', isTe)}</option>
            <option value="Issued">{certStatusLabel('Issued', isTe)}</option>
            <option value="Rejected">{certStatusLabel('Rejected', isTe)}</option>
          </select>
          <input
            placeholder={isTe ? 'ఆఫ్‌లైన్ ఫీజు రసీదు / UPI Ref నంబర్' : 'Offline Cash / UPI Fee Receipt Ref (optional)'}
            value={rcFeeRef}
            onChange={(e) => setRcFeeRef(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
          />
          <textarea
            rows={2}
            placeholder={isTe ? 'కార్యాలయ గమనిక...' : 'Official note / pickup instructions...'}
            value={rcNote}
            onChange={(e) => setRcNote(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReviewCert(null)}
              className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer"
            >
              {isTe ? 'రద్దు' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
            >
              {isTe ? 'సేవ్ చేయండి' : 'Save Status'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable Bilingual Certificate Receipt Modal */}
      <Modal
        open={!!printCert}
        onClose={() => setPrintCert(null)}
        title={isTe ? 'ద్విభాషా ధృవీకరణ దరఖాస్తు రసీదు' : 'Bilingual Certificate Receipt'}
      >
        {printCert && (
          <div className="space-y-4 text-xs sm:text-sm">
            <div className="border-2 border-[#1B6B3A] rounded-2xl p-5 bg-[#FAF9F3] space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-[#DFE3D5] pb-3">
                <div>
                  <div className="text-xs font-bold text-[#1B6B3A]">
                    కొకనారాయణపాలెం గ్రామ పంచాయతీ · Kokanarayanapalem GP
                  </div>
                  <h4 className="text-base font-extrabold text-[#162E21] mt-0.5">
                    {certTypeLabel(printCert.type, true)} / {certTypeLabel(printCert.type, false)}
                  </h4>
                  <div className="font-mono text-xs text-[#455B50] mt-0.5">
                    Tracking ID: <strong>{printCert.id}</strong>
                  </div>
                </div>
                <div className="p-2 bg-white border border-[#DFE3D5] rounded-xl shrink-0">
                  <QRCodeSVG
                    value={`KNP-CERT|${printCert.id}|${printCert.type}|W${printCert.ward}|${printCert.status}`}
                    size={72}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs">
                <div>
                  <span className="text-[#667B70] block">దరఖాస్తుదారు / Applicant</span>
                  <strong>{printCert.applicantName}</strong>
                </div>
                <div>
                  <span className="text-[#667B70] block">వార్డు & ఇల్లు / Ward & House</span>
                  <strong>
                    W{printCert.ward} · {printCert.houseId}
                  </strong>
                </div>
                <div>
                  <span className="text-[#667B70] block">స్థితి / Status</span>
                  <strong className="text-[#1B6B3A]">
                    {certStatusLabel(printCert.status, true)} ({printCert.status})
                  </strong>
                </div>
                <div>
                  <span className="text-[#667B70] block">ఫీజు / Fee (Offline)</span>
                  <strong>
                    {fmtINR(printCert.feeAmount)}{' '}
                    {printCert.feeReceiptRef ? `(${printCert.feeReceiptRef})` : '(Pay at office)'}
                  </strong>
                </div>
                <div className="col-span-2">
                  <span className="text-[#667B70] block">ఉద్దేశ్యం / Purpose</span>
                  <span>{printCert.purpose}</span>
                </div>
                {printCert.officialNote && (
                  <div className="col-span-2">
                    <span className="text-[#667B70] block">కార్యాలయ గమనిక / Office Note</span>
                    <span>{printCert.officialNote}</span>
                  </div>
                )}
              </div>
              <div className="text-[10px] text-[#667B70] border-t border-[#DFE3D5] pt-2">
                Applied: {printCert.submittedAt} · Updated: {printCert.updatedAt} · Offline Panchayat slip (no online payment gateway charged).
              </div>
            </div>

            <div className="no-print flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPrintCert(null)}
                className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer"
              >
                {isTe ? 'మూసివేయండి' : 'Close'}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isTe ? 'ప్రింట్ / PDF సేవ్' : 'Print / Save PDF'}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Tax Assessment Modal */}
      <Modal
        open={showAddTax}
        onClose={() => setShowAddTax(false)}
        title={isTe ? 'కొత్త ఇంటి / నీటి పన్ను బిల్లు నమోదు' : 'Add House / Water Tax Assessment'}
      >
        <form onSubmit={handleAddTaxRecord} className="space-y-3.5 text-xs sm:text-sm">
          <div className="grid grid-cols-2 gap-3">
            <input
              required
              placeholder={isTe ? 'ఇంటి ID (ఉదా: H-3-021) *' : 'House ID (e.g. H-3-021) *'}
              value={tHouseId}
              onChange={(e) => setTHouseId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#DFE3D5]"
            />
            <select
              value={tWard}
              onChange={(e) => setTWard(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#DFE3D5]"
            >
              {wards.map((w) => (
                <option key={w.id} value={String(w.id)}>
                  {isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}
                </option>
              ))}
            </select>
          </div>
          <input
            required
            placeholder={isTe ? 'యజమాని పేరు *' : 'House Owner Name *'}
            value={tOwner}
            onChange={(e) => setTOwner(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
          />
          <div className="grid grid-cols-3 gap-3">
            <select
              value={tType}
              onChange={(e) => setTType(e.target.value as TaxType)}
              className="px-3 py-2 rounded-lg border border-[#DFE3D5]"
            >
              <option value="House Tax">{isTe ? 'ఇంటి పన్ను' : 'House Tax'}</option>
              <option value="Water Tax">{isTe ? 'నీటి పన్ను' : 'Water Tax'}</option>
            </select>
            <input
              value={tYear}
              onChange={(e) => setTYear(e.target.value)}
              placeholder="2026-27"
              className="px-3 py-2 rounded-lg border border-[#DFE3D5]"
            />
            <input
              required
              type="number"
              min="1"
              placeholder={isTe ? 'మొత్తం ₹ *' : 'Amount ₹ *'}
              value={tAmount}
              onChange={(e) => setTAmount(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#DFE3D5]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddTax(false)}
              className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer"
            >
              {isTe ? 'రద్దు' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
            >
              {isTe ? 'సేవ్ చేయండి' : 'Save Tax Bill'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Offline Tax Payment Modal */}
      <Modal
        open={!!payTax}
        onClose={() => setPayTax(null)}
        title={payTax ? `${payTax.houseId} · ${isTe ? 'ఆఫ్‌లైన్ రసీదు నమోదు' : 'Log Offline Payment Receipt'}` : ''}
      >
        {payTax && (
          <form onSubmit={handleRecordOfflinePayment} className="space-y-3.5 text-xs sm:text-sm">
            <div className="rounded-xl bg-[#FAF9F3] border border-[#DFE3D5] p-3 text-xs">
              <strong>{payTax.ownerName}</strong> · {payTax.taxType} ({payTax.assessmentYear}) ·{' '}
              <strong className="text-[#1B6B3A]">{fmtINR(payTax.amount)}</strong>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#455B50] mb-1">
                  {isTe ? 'చెల్లింపు విధానం' : 'Payment Mode'}
                </label>
                <select
                  value={pMode}
                  onChange={(e) => setPMode(e.target.value as PaymentMode)}
                  className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
                >
                  <option value="Cash">{isTe ? 'నగదు రసీదు (Cash)' : 'Cash Receipt'}</option>
                  <option value="UPI Ref">{isTe ? 'UPI రిఫరెన్స్ / UTR' : 'UPI Reference / UTR'}</option>
                  <option value="Cheque/DD">{isTe ? 'చెక్కు / DD' : 'Cheque / DD'}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#455B50] mb-1">
                  {isTe ? 'చెల్లించిన తేదీ' : 'Payment Date'}
                </label>
                <input
                  type="date"
                  value={pDate}
                  onChange={(e) => setPDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#455B50] mb-1">
                {isTe ? 'రసీదు / UPI Ref నంబర్ *' : 'Receipt / UPI Reference Number *'}
              </label>
              <input
                required
                placeholder={isTe ? 'ఉదా: GP-RC-2026-109 లేదా UTR...' : 'e.g. GP-RC-2026-109 or UTR...'}
                value={pRef}
                onChange={(e) => setPRef(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayTax(null)}
                className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer"
              >
                {isTe ? 'రద్దు' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#D97724] text-white text-xs font-bold cursor-pointer"
              >
                {isTe ? 'చెల్లింపు సేవ్ & ప్రింట్' : 'Save Paid Receipt'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Printable Bilingual Tax Receipt Modal */}
      <Modal
        open={!!printTax}
        onClose={() => setPrintTax(null)}
        title={isTe ? 'ద్విభాషా ఇంటి / నీటి పన్ను రసీదు' : 'Bilingual Tax Receipt Slip'}
      >
        {printTax && (
          <div className="space-y-4 text-xs sm:text-sm">
            <div className="border-2 border-[#1B6B3A] rounded-2xl p-5 bg-[#FAF9F3] space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-[#DFE3D5] pb-3">
                <div>
                  <div className="text-xs font-bold text-[#1B6B3A]">
                    కొకనారాయణపాలెం గ్రామ పంచాయతీ · Kokanarayanapalem GP
                  </div>
                  <h4 className="text-base font-extrabold text-[#162E21] mt-0.5">
                    {printTax.taxType === 'House Tax'
                      ? 'ఇంటి పన్ను రసీదు / House Tax Receipt'
                      : 'నీటి పన్ను రసీదు / Water Tax Receipt'}
                  </h4>
                  <div className="font-mono text-xs text-[#455B50] mt-0.5">
                    Bill ID: <strong>{printTax.id}</strong>
                  </div>
                </div>
                <div className="p-2 bg-white border border-[#DFE3D5] rounded-xl shrink-0">
                  <QRCodeSVG
                    value={`KNP-TAX|${printTax.id}|${printTax.houseId}|${printTax.status}|${printTax.receiptRef || 'UNPAID'}`}
                    size={72}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs">
                <div>
                  <span className="text-[#667B70] block">యజమాని / Owner</span>
                  <strong>{printTax.ownerName}</strong>
                </div>
                <div>
                  <span className="text-[#667B70] block">వార్డు & ఇంటి నంబర్ / Ward & House</span>
                  <strong>
                    W{printTax.ward} · {printTax.houseId}
                  </strong>
                </div>
                <div>
                  <span className="text-[#667B70] block">సంవత్సరం & మొత్తం / Year & Amount</span>
                  <strong>
                    {printTax.assessmentYear} · {fmtINR(printTax.amount)}
                  </strong>
                </div>
                <div>
                  <span className="text-[#667B70] block">స్థితి / Payment Status</span>
                  <strong
                    className={printTax.status === 'Paid' ? 'text-[#1B6B3A]' : 'text-[#A62B22]'}
                  >
                    {printTax.status === 'Paid' ? 'చెల్లించబడింది / PAID' : 'పెండింగ్ / PENDING'}
                  </strong>
                </div>
                {printTax.receiptRef && (
                  <div className="col-span-2">
                    <span className="text-[#667B70] block">రసీదు / UPI Ref</span>
                    <strong className="font-mono">
                      {printTax.paymentMode} · {printTax.receiptRef} ({printTax.paidDate})
                    </strong>
                  </div>
                )}
              </div>
              <div className="text-[10px] text-[#667B70] border-t border-[#DFE3D5] pt-2">
                Manual offline Panchayat receipt record. No live payment gateway used.
              </div>
            </div>

            <div className="no-print flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPrintTax(null)}
                className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer"
              >
                {isTe ? 'మూసివేయండి' : 'Close'}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isTe ? 'ప్రింట్ / PDF సేవ్' : 'Print / Save PDF'}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Official Manual UPI QR Setup Modal (Sarpanch only) */}
      <Modal
        open={showUpiSetup}
        onClose={() => setShowUpiSetup(false)}
        title={isTe ? 'అధికారిక పంచాయతీ UPI QR సెటప్' : 'Configure Official Manual UPI QR'}
      >
        <form onSubmit={handleSaveUpiConfig} className="space-y-3.5 text-xs sm:text-sm">
          <p className="text-xs text-[#455B50]">
            {isTe
              ? 'మీ గ్రామ పంచాయతీ అసలు బ్యాంకు UPI ID ను మాత్రమే నమోదు చేయండి. ఖాళీగా ఉంచి సేవ్ చేస్తే QR డిస్ప్లే దాచబడుతుంది.'
              : 'Enter only your verified Gram Panchayat bank UPI ID (never a personal or placeholder ID). Leave blank to hide the QR code.'}
          </p>
          <input
            placeholder={isTe ? 'UPI ID (ఉదా: panchayat@bank)' : 'UPI ID (e.g. panchayat@bank)'}
            value={draftUpiId}
            onChange={(e) => setDraftUpiId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
          />
          <input
            placeholder={isTe ? 'పేయీ పేరు (ఉదా: Kokanarayanapalem GP)' : 'Payee Name (e.g. Kokanarayanapalem GP)'}
            value={draftPayee}
            onChange={(e) => setDraftPayee(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowUpiSetup(false)}
              className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer"
            >
              {isTe ? 'రద్దు' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
            >
              {isTe ? 'సేవ్ చేయండి' : 'Save UPI QR'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

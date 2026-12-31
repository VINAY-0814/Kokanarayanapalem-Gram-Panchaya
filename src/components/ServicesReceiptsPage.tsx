import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  FileText,
  Home,
  Link2,
  Lock,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Search,
  Settings2,
  Share2,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type {
  CertificateRequest,
  CertificateStatus,
  CertificateType,
  Lang,
  PaymentMode,
  SessionRole,
  TabId,
  TaxClaim,
  TaxReceiptRecord,
  TaxStatus,
  TaxType,
  Ward,
} from '../types/portal';
import type { SmartUserProfile } from '../lib/firestoreService';
import {
  createCertificateRequestInFirestore,
  createTaxClaimInFirestore,
  createTaxReceiptInFirestore,
  linkTaxReceiptOwnerInFirestore,
  logTaxPaymentInFirestore,
  lookupCitizenByContact,
  reviewTaxClaimInFirestore,
  saveOfficialUpiConfig,
  subscribeCertificateRequests,
  subscribeOfficialUpiConfig,
  subscribeTaxClaims,
  subscribeTaxReceipts,
  updateCertificateStatusInFirestore,
  type OfficialUpiConfig,
} from '../lib/servicesStore';
import { fmtINR, getWardColor } from '../utils/portalHelpers';
import { Modal } from './Modal';
import { ReadAloudButton } from './ReadAloudButton';

interface ServicesReceiptsPageProps {
  lang: Lang;
  wards: Ward[];
  role: SessionRole;
  smartUser: SmartUserProfile | null;
  sessionVerified: boolean;
  onSwitchTab: (tab: TabId) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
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

function maskPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  return `••••••${digits.slice(-4)}`;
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
  smartUser,
  onSwitchTab,
  onToast,
}: ServicesReceiptsPageProps) {
  const isTe = lang === 'te';
  const [subTab, setSubTab] = useState<'certificates' | 'taxes'>('certificates');

  const isOfficial = Boolean(
    smartUser && ['admin', 'sarpanch', 'secretary'].includes(smartUser.role)
  );
  const canManage = isOfficial || Boolean(smartUser?.role === 'ward_member');
  const isSarpanchManager = Boolean(
    smartUser && ['admin', 'sarpanch'].includes(smartUser.role)
  );

  // Live owner-only Firestore state (localStorage used purely as offline read cache inside servicesStore)
  const [certs, setCerts] = useState<CertificateRequest[]>([]);
  const [taxes, setTaxes] = useState<TaxReceiptRecord[]>([]);
  const [claims, setClaims] = useState<TaxClaim[]>([]);
  const [upiConfig, setUpiConfig] = useState<OfficialUpiConfig>({ upiId: '', payeeName: '' });

  useEffect(() => {
    const unsubCerts = subscribeCertificateRequests(smartUser, setCerts);
    const unsubTaxes = subscribeTaxReceipts(smartUser, setTaxes);
    const unsubClaims = subscribeTaxClaims(smartUser, setClaims);
    const unsubUpi = subscribeOfficialUpiConfig(setUpiConfig);
    return () => {
      unsubCerts();
      unsubTaxes();
      unsubClaims();
      unsubUpi();
    };
  }, [smartUser]);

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
  const [tCitizenContact, setTCitizenContact] = useState('');
  const [tLinkedMatch, setTLinkedMatch] = useState<{ uid: string; label: string; matchedBy: 'email' | 'phone' } | null>(null);
  const [tLookupBusy, setTLookupBusy] = useState(false);
  const [tLookupMsg, setTLookupMsg] = useState('');

  // Link existing tax bill to a citizen account
  const [linkTax, setLinkTax] = useState<TaxReceiptRecord | null>(null);
  const [linkContact, setLinkContact] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);

  // House ID self-claim state (citizen submits, official approves/rejects)
  const [showClaimModal, setShowClaimModal] = useState(false);
  const [clHouseId, setClHouseId] = useState('');
  const [clWard, setClWard] = useState(role.ward ? String(role.ward) : '1');
  const [clOwnerName, setClOwnerName] = useState('');
  const [clPhone, setClPhone] = useState('');
  const [clNote, setClNote] = useState('');
  const [clBusy, setClBusy] = useState(false);
  const [reviewClaim, setReviewClaim] = useState<TaxClaim | null>(null);
  const [reviewClaimNote, setReviewClaimNote] = useState('');
  const [reviewClaimBusy, setReviewClaimBusy] = useState(false);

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

  const handleApplyCert = async (e: FormEvent) => {
    e.preventDefault();
    if (!smartUser) {
      onToast(
        isTe ? 'దరఖాస్తు చేయడానికి ముందుగా సైన్ ఇన్ చేయండి.' : 'Please sign in first to submit a request.',
        'info'
      );
      onSwitchTab('login-public');
      return;
    }
    if (!cName.trim() || !cHouseId.trim() || !cPurpose.trim()) return;
    const typeMeta = CERT_TYPES.find((x) => x.key === cType);
    try {
      const created = await createCertificateRequestInFirestore(
        {
          type: cType,
          applicantName: cName.trim().slice(0, 120),
          ward: Math.min(8, Math.max(1, Number(cWard) || 1)),
          houseId: cHouseId.trim().toUpperCase().slice(0, 32),
          phoneMasked: maskPhone(cPhone),
          purpose: cPurpose.trim().slice(0, 240),
          feeAmount: typeMeta?.fee ?? 25,
        },
        smartUser
      );
      setShowCertApply(false);
      setCName('');
      setCHouseId('');
      setCPhone('');
      setCPurpose('');
      setPrintCert(created);
      onToast(
        isTe
          ? `ధృవీకరణ పత్ర దరఖాస్తు Firestore లో నమోదైంది! ID: ${created.id}`
          : `Certificate request submitted! Tracking ID: ${created.id}`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to submit request.', 'error');
    }
  };

  const handleSaveCertReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewCert || !smartUser) return;
    try {
      await updateCertificateStatusInFirestore(
        reviewCert,
        rcStatus,
        rcFeeRef,
        rcNote,
        smartUser
      );
      setReviewCert(null);
      onToast(
        isTe
          ? `${reviewCert.id} స్థితి అప్‌డేట్ చేయబడింది & దరఖాస్తుదారుకు అలర్ట్ పంపబడింది!`
          : `${reviewCert.id} updated & applicant notified!`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update status.', 'error');
    }
  };

  const handleLookupCitizenForTax = async () => {
    const queryStr = tCitizenContact.trim();
    if (!queryStr) {
      setTLinkedMatch(null);
      setTLookupMsg('');
      return;
    }
    setTLookupBusy(true);
    setTLookupMsg('');
    try {
      const hit = await lookupCitizenByContact(queryStr);
      if (hit) {
        setTLinkedMatch(hit);
        setTLookupMsg(
          isTe
            ? `ఖాతా కనుగొనబడింది (${hit.label}). ఈ బిల్లు పౌరుడికి కనిపిస్తుంది.`
            : `Linked to verified citizen (${hit.label}).`
        );
      } else {
        setTLinkedMatch(null);
        setTLookupMsg(
          isTe
            ? 'ఈ ఫోన్/ఇమెయిల్‌తో ధృవీకరించిన ఖాతా ఇంకా లేదు. తర్వాత లింక్ చేయవచ్చు.'
            : 'No verified citizen account found yet. You can link it later.'
        );
      }
    } finally {
      setTLookupBusy(false);
    }
  };

  const handleAddTaxRecord = async (e: FormEvent) => {
    e.preventDefault();
    const amt = Number(tAmount);
    if (!tHouseId.trim() || !tOwner.trim() || !amt || amt <= 0) return;
    try {
      let resolvedUid = tLinkedMatch?.uid;
      if (!resolvedUid && tCitizenContact.trim()) {
        const hit = await lookupCitizenByContact(tCitizenContact.trim());
        resolvedUid = hit?.uid;
      }
      const record = await createTaxReceiptInFirestore({
        houseId: tHouseId.trim().toUpperCase().slice(0, 32),
        ownerName: tOwner.trim().slice(0, 120),
        ...(resolvedUid ? { ownerUid: resolvedUid } : {}),
        ward: Math.min(8, Math.max(1, Number(tWard) || 1)),
        taxType: tType,
        assessmentYear: tYear.trim().slice(0, 16) || '2026-27',
        amount: Math.round(amt),
      });
      setShowAddTax(false);
      setTHouseId('');
      setTOwner('');
      setTAmount('');
      setTCitizenContact('');
      setTLinkedMatch(null);
      setTLookupMsg('');
      onToast(
        isTe
          ? `${record.id} పన్ను బిల్లు జోడించబడింది${resolvedUid ? ' & పౌరుడి ఖాతాకు లింక్ చేయబడింది!' : '.'}`
          : `Tax record ${record.id} added${resolvedUid ? ' & linked to citizen account!' : '.'}`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to add tax record.', 'error');
    }
  };

  const handleLinkExistingTax = async (e: FormEvent) => {
    e.preventDefault();
    if (!linkTax || !linkContact.trim()) return;
    setLinkBusy(true);
    try {
      const hit = await lookupCitizenByContact(linkContact.trim());
      if (!hit) {
        onToast(
          isTe
            ? 'ఈ ఫోన్ నంబర్ లేదా ఇమెయిల్‌తో ధృవీకరించిన పౌర ఖాతా కనుగొనబడలేదు.'
            : 'No verified citizen account found for that phone or email.',
          'error'
        );
        return;
      }
      await linkTaxReceiptOwnerInFirestore(linkTax.id, hit.uid);
      setLinkTax(null);
      setLinkContact('');
      onToast(
        isTe
          ? `${linkTax.houseId} పన్ను రసీదు పౌర ఖాతాకు (${hit.label}) లింక్ చేయబడింది!`
          : `Linked ${linkTax.houseId} to citizen account (${hit.label})!`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to link account.', 'error');
    } finally {
      setLinkBusy(false);
    }
  };

  const handleRecordOfflinePayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!payTax || !smartUser) return;
    if (!pRef.trim()) {
      onToast(
        isTe
          ? 'రసీదు / UPI రిఫరెన్స్ నంబర్ తప్పనిసరిగా నమోదు చేయండి.'
          : 'Enter the offline cash receipt or UPI reference number.',
        'error'
      );
      return;
    }
    try {
      const updated = await logTaxPaymentInFirestore(payTax, pMode, pRef, pDate, smartUser);
      setPayTax(null);
      setPRef('');
      setPrintTax(updated);
      onToast(
        isTe
          ? `${updated.houseId} చెల్లింపు నమోదు అయింది (${updated.receiptRef}).`
          : `Offline payment recorded for ${updated.houseId} (${updated.receiptRef}).`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to record receipt.', 'error');
    }
  };

  const handleSaveUpiConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!smartUser) return;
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
    try {
      await saveOfficialUpiConfig(cleanId, draftPayee, smartUser);
      setShowUpiSetup(false);
      onToast(
        cleanId
          ? isTe
            ? 'అధికారిక మాన్యువల్ UPI QR Firestore లో సేవ్ చేయబడింది.'
            : 'Official manual UPI QR saved.'
          : isTe
            ? 'UPI QR డిస్ప్లే ఆఫ్ చేయబడింది.'
            : 'Manual UPI QR cleared.',
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save UPI QR.', 'error');
    }
  };

  const handleSubmitHouseClaim = async (e: FormEvent) => {
    e.preventDefault();
    if (!smartUser) {
      onToast(isTe ? 'ముందుగా సైన్ ఇన్ చేయండి.' : 'Please sign in first.', 'info');
      onSwitchTab('login-public');
      return;
    }
    if (!clHouseId.trim() || !clOwnerName.trim()) return;
    setClBusy(true);
    try {
      const created = await createTaxClaimInFirestore(
        {
          houseId: clHouseId.trim().toUpperCase(),
          ward: Math.min(8, Math.max(1, Number(clWard) || 1)),
          ownerNameOnBill: clOwnerName.trim(),
          phoneMasked: maskPhone(clPhone),
          note: clNote.trim(),
        },
        smartUser
      );
      setShowClaimModal(false);
      setClHouseId('');
      setClOwnerName('');
      setClPhone('');
      setClNote('');
      onToast(
        isTe
          ? `ఇంటి ID ${created.houseId} క్లెయిమ్ నమోదైంది. పంచాయతీ ఆమోదం తర్వాత రసీదులు కనిపిస్తాయి.`
          : `Claim ${created.id} submitted! Once verified, matching bills will link to your account.`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to submit claim.', 'error');
    } finally {
      setClBusy(false);
    }
  };

  const handleReviewHouseClaim = async (decision: 'Approved' | 'Rejected') => {
    if (!reviewClaim || !smartUser) return;
    setReviewClaimBusy(true);
    try {
      const res = await reviewTaxClaimInFirestore(reviewClaim, decision, reviewClaimNote, smartUser);
      setReviewClaim(null);
      setReviewClaimNote('');
      onToast(
        decision === 'Approved'
          ? isTe
            ? `క్లెయిమ్ ఆమోదించబడింది! ${res.matchedCount} పన్ను బిల్లు(లు) లింక్ చేయబడ్డాయి.`
            : `Claim approved! Linked ${res.matchedCount} tax bill(s) to citizen account.`
          : isTe
            ? 'క్లెయిమ్ తిరస్కరించబడింది.'
            : 'Claim rejected.',
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update claim.', 'error');
    } finally {
      setReviewClaimBusy(false);
    }
  };

  const buildCertShareHref = (c: CertificateRequest): string => {
    const text = isTe
      ? `*కొకనారాయణపాలెం గ్రామ పంచాయతీ*\nధృవీకరణ పత్ర రసీదు\nID: ${c.id}\nరకం: ${certTypeLabel(c.type, true)}\nపేరు: ${c.applicantName}\nవార్డు: ${c.ward} · ఇల్లు: ${c.houseId}\nస్థితి: ${certStatusLabel(c.status, true)}\nఫీజు: ${fmtINR(c.feeAmount)}${c.feeReceiptRef ? ` (${c.feeReceiptRef})` : ''}`
      : `*Kokanarayanapalem Gram Panchayat*\nCertificate Request Slip\nID: ${c.id}\nType: ${certTypeLabel(c.type, false)}\nApplicant: ${c.applicantName}\nWard: ${c.ward} · House: ${c.houseId}\nStatus: ${c.status}\nFee: ${fmtINR(c.feeAmount)}${c.feeReceiptRef ? ` (${c.feeReceiptRef})` : ''}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  };

  const buildTaxShareHref = (tx: TaxReceiptRecord): string => {
    const kindTe = tx.taxType === 'House Tax' ? 'ఇంటి పన్ను' : 'నీటి పన్ను';
    const text = isTe
      ? `*కొకనారాయణపాలెం గ్రామ పంచాయతీ*\n${kindTe} రసీదు\nబిల్లు ID: ${tx.id}\nఇంటి ID: ${tx.houseId} (వార్డు ${tx.ward})\nయజమాని: ${tx.ownerNameTe || tx.ownerName}\nసంవత్సరం: ${tx.assessmentYear} · మొత్తం: ${fmtINR(tx.amount)}\nస్థితి: ${tx.status === 'Paid' ? 'చెల్లించబడింది' : 'పెండింగ్'}${tx.receiptRef ? `\nరసీదు Ref: ${tx.paymentMode} ${tx.receiptRef}` : ''}`
      : `*Kokanarayanapalem Gram Panchayat*\n${tx.taxType} Receipt\nBill ID: ${tx.id}\nHouse ID: ${tx.houseId} (Ward ${tx.ward})\nOwner: ${tx.ownerName}\nYear: ${tx.assessmentYear} · Amount: ${fmtINR(tx.amount)}\nStatus: ${tx.status.toUpperCase()}${tx.receiptRef ? `\nRef: ${tx.paymentMode} ${tx.receiptRef}` : ''}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  };

  const buildCertReadText = (c: CertificateRequest): string =>
    isTe
      ? `${certTypeLabel(c.type, true)}. దరఖాస్తు సంఖ్య ${c.id}. దరఖాస్తుదారు ${c.applicantName}, వార్డు ${c.ward}, ఇంటి నంబర్ ${c.houseId}. ప్రస్తుత స్థితి ${certStatusLabel(c.status, true)}. ఫీజు ${c.feeAmount} రూపాయలు.`
      : `${certTypeLabel(c.type, false)}. Tracking ID ${c.id}. Applicant ${c.applicantName}, Ward ${c.ward}, House ${c.houseId}. Status: ${c.status}. Fee ${c.feeAmount} rupees.`;

  const buildTaxReadText = (tx: TaxReceiptRecord): string => {
    const kindTe = tx.taxType === 'House Tax' ? 'ఇంటి పన్ను' : 'నీటి పన్ను';
    return isTe
      ? `${kindTe} రసీదు. ఇంటి నంబర్ ${tx.houseId}, వార్డు ${tx.ward}. యజమాని ${tx.ownerNameTe || tx.ownerName}. సంవత్సరం ${tx.assessmentYear}. మొత్తం ${tx.amount} రూపాయలు. స్థితి: ${tx.status === 'Paid' ? 'చెల్లించబడింది' : 'పెండింగ్'}.`
      : `${tx.taxType} receipt. House ${tx.houseId}, Ward ${tx.ward}. Owner ${tx.ownerName}. Year ${tx.assessmentYear}. Amount ${tx.amount} rupees. Status: ${tx.status}.`;
  };

  const upiUri = useMemo(() => {
    if (!upiConfig.upiId || !isValidUpiId(upiConfig.upiId)) return '';
    const pn = encodeURIComponent(upiConfig.payeeName || 'Kokanarayanapalem GP');
    return `upi://pay?pa=${encodeURIComponent(upiConfig.upiId)}&pn=${pn}&cu=INR`;
  }, [upiConfig]);

  const pendingClaimsCount = useMemo(
    () => claims.filter((cl) => cl.status === 'Pending').length,
    [claims]
  );

  return (
    <div id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Notice Banner: Owner-Only Live Firestore + Offline Receipt Policy */}
      <div className="no-print rounded-2xl bg-[#EFF5EA] border border-[#CFE0C7] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#162E21]">
        <div className="space-y-0.5">
          <div className="font-bold">
            {isTe
              ? 'ఆన్‌లైన్ ధృవీకరణ పత్రాలు & ఇంటి/నీటి పన్ను రసీదుల కేంద్రం'
              : 'Citizen Certificates & House / Water Tax Receipts Hub'}
          </div>
          <p className="text-[#3E5549]">
            {isTe
              ? 'గోప్యతా రక్షణ: సైన్ ఇన్ చేసిన తర్వాత పౌరులకు కేవలం వారి స్వంత దరఖాస్తులు & రసీదులు మాత్రమే కనిపిస్తాయి. ఆఫ్‌లైన్ నగదు / UPI రసీదు నంబర్లు నమోదు చేయబడతాయి.'
              : 'Owner-only privacy: Signed-in citizens see only their own requests and linked tax receipts. Offline cash/UPI reference tracking with printable bilingual slips.'}
          </p>
        </div>
        <ReadAloudButton
          lang={lang}
          text={
            isTe
              ? 'ఇది కొకనారాయణపాలెం గ్రామ పంచాయతీ ధృవీకరణ పత్రాలు మరియు ఇంటి, నీటి పన్ను రసీదుల కేంద్రం. మీ దరఖాస్తులు మరియు రసీదులు చూడటానికి దయచేసి సైన్ ఇన్ చేయండి.'
              : 'Welcome to the Kokanarayanapalem Gram Panchayat Certificates and House and Water Tax Receipts Hub. Sign in to view your private applications and linked tax receipts.'
          }
          labelTe="సూచన వినండి"
          labelEn="Listen"
        />
      </div>

      {!smartUser && (
        <div className="no-print rounded-2xl bg-[#FFF6EC] border border-[#F0CFA6] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#FDEFE0] text-[#B85D12] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#162E21]">
                {isTe
                  ? 'మీ దరఖాస్తులు & పన్ను రసీదుల కోసం సైన్ ఇన్ చేయండి'
                  : 'Sign In to View Your Private Requests & Tax Receipts'}
              </h3>
              <p className="text-xs text-[#6B3A10] mt-0.5">
                {isTe
                  ? 'ప్రజల వ్యక్తిగత వివరాలు రక్షించేందుకు సర్టిఫికెట్ దరఖాస్తులు మరియు పన్ను రికార్డులు లాగిన్ అయిన ఖాతా యజమానికి మాత్రమే చూపబడతాయి.'
                  : 'To protect citizen privacy, certificate requests and house/water tax receipts are strictly private to the logged-in owner and authorized Panchayat officials.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSwitchTab('login-public')}
            className="px-4 py-2.5 rounded-xl bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-bold cursor-pointer shrink-0"
          >
            {isTe ? 'సైన్ ఇన్ చేయండి' : 'Sign In'}
          </button>
        </div>
      )}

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
                    <ReadAloudButton
                      lang={lang}
                      text={buildCertReadText(c)}
                      labelTe="వినండి"
                      labelEn="Listen"
                    />
                    <a
                      href={buildCertShareHref(c)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1FB658] text-[#0B3B1E] text-xs font-bold transition"
                    >
                      <Share2 className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setPrintCert(c)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFE3D5] bg-white hover:border-[#1B6B3A] text-xs font-semibold text-[#162E21] cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{isTe ? 'రసీదు ప్రింట్' : 'Slip'}</span>
                    </button>
                    {canManage && (isOfficial || (c.status !== 'Issued' && c.status !== 'Rejected')) && (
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

            <div className="flex flex-wrap items-center gap-2">
              {smartUser && !isOfficial && (
                <button
                  type="button"
                  onClick={() => {
                    setClWard(smartUser.ward >= 1 && smartUser.ward <= 8 ? String(smartUser.ward) : '1');
                    setClOwnerName(smartUser.displayName || '');
                    setShowClaimModal(true);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#1B6B3A] bg-[#EFF5EA] hover:bg-[#DCEBD7] text-[#1B6B3A] text-xs font-bold cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>{isTe ? 'నా ఇంటి బిల్లు క్లెయిమ్' : 'Claim My House ID'}</span>
                </button>
              )}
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
          </div>

          {/* House ID Self-Claims Panel (Citizens see own claims; Officials review pending) */}
          {smartUser && (claims.length > 0 || !isOfficial) && (
            <div className="no-print bg-white border border-[#DFE3D5] rounded-2xl overflow-hidden">
              <div className="px-4 py-3 bg-[#FAF9F3] border-b border-[#DFE3D5] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#162E21]">
                  <Link2 className="w-4 h-4 text-[#D97724]" />
                  <span>
                    {isOfficial
                      ? isTe
                        ? `ఇంటి ID క్లెయిమ్ అభ్యర్థనలు (${pendingClaimsCount} పెండింగ్)`
                        : `House ID Self-Claim Requests (${pendingClaimsCount} pending)`
                      : isTe
                        ? `నా ఇంటి ID క్లెయిమ్‌లు (${claims.length})`
                        : `My House ID Claims (${claims.length})`}
                  </span>
                </div>
                {!isOfficial && (
                  <button
                    type="button"
                    onClick={() => {
                      setClWard(smartUser.ward >= 1 && smartUser.ward <= 8 ? String(smartUser.ward) : '1');
                      setClOwnerName(smartUser.displayName || '');
                      setShowClaimModal(true);
                    }}
                    className="text-xs font-bold text-[#1B6B3A] hover:underline cursor-pointer"
                  >
                    + {isTe ? 'ఇంటి నంబర్ జోడించండి' : 'Request Link'}
                  </button>
                )}
              </div>
              {claims.length > 0 ? (
                <div className="divide-y divide-[#EEF2E8]">
                  {claims.slice(0, 12).map((cl) => (
                    <div
                      key={cl.id}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <div className="font-bold text-[#162E21]">
                          <span className="font-mono text-[#1B6B3A] mr-2">{cl.houseId}</span>
                          W{cl.ward} · {cl.ownerNameOnBill}
                        </div>
                        <div className="text-[11px] text-[#667B70]">
                          {cl.claimantName} · {cl.phoneMasked} · {cl.createdAt}
                          {cl.reviewNote ? ` · ${cl.reviewNote}` : ''}
                          {cl.status === 'Approved' && typeof cl.matchedCount === 'number'
                            ? isTe
                              ? ` · ${cl.matchedCount} బిల్లు(లు) లింక్ అయ్యాయి`
                              : ` · ${cl.matchedCount} bill(s) linked`
                            : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-bold ${
                            cl.status === 'Approved'
                              ? 'bg-[#EFF5EA] text-[#1B6B3A] border-[#CFE0C7]'
                              : cl.status === 'Rejected'
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : 'bg-[#FFF6EC] text-[#9A3412] border-[#F0CFA6]'
                          }`}
                        >
                          {cl.status === 'Approved'
                            ? isTe ? 'ఆమోదించబడింది' : 'Approved'
                            : cl.status === 'Rejected'
                              ? isTe ? 'తిరస్కరించబడింది' : 'Rejected'
                              : isTe ? 'పెండింగ్' : 'Pending'}
                        </span>
                        {isOfficial && cl.status === 'Pending' && (
                          <button
                            type="button"
                            onClick={() => {
                              setReviewClaim(cl);
                              setReviewClaimNote('');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#D97724] hover:bg-[#B85D12] text-white text-[11px] font-bold cursor-pointer"
                          >
                            {isTe ? 'పరిశీలించండి' : 'Review'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-4 py-3 text-xs text-[#667B70]">
                  {isTe
                    ? 'మీ ఇంటి పన్ను బిల్లు ఇంకా కనిపించకపోతే, "నా ఇంటి బిల్లు క్లెయిమ్" నొక్కి ఇంటి ID మరియు వార్డును సమర్పించండి.'
                    : 'Don’t see your House or Water tax bill yet? Submit your House ID and Ward to link your household bills after Panchayat verification.'}
                </div>
              )}
            </div>
          )}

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
                          {isOfficial && !tx.ownerUid && (
                            <button
                              type="button"
                              onClick={() => {
                                setLinkTax(tx);
                                setLinkContact('');
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-[#CFE0C7] bg-[#EFF5EA] hover:bg-[#E2EFE0] text-[#1B6B3A] text-xs font-semibold cursor-pointer"
                            >
                              {isTe ? 'ఖాతా లింక్' : 'Link Citizen'}
                            </button>
                          )}
                          {isOfficial && tx.status === 'Pending' && (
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
            {isOfficial && <option value="Issued">{certStatusLabel('Issued', isTe)}</option>}
            {isOfficial && <option value="Rejected">{certStatusLabel('Rejected', isTe)}</option>}
          </select>
          {isOfficial ? (
            <input
              placeholder={isTe ? 'ఆఫ్‌లైన్ ఫీజు రసీదు / UPI Ref నంబర్' : 'Offline Cash / UPI Fee Receipt Ref (optional)'}
              value={rcFeeRef}
              onChange={(e) => setRcFeeRef(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
            />
          ) : (
            <div className="rounded-lg bg-[#FFF6EC] border border-[#F0CFA6] px-3 py-2 text-[11px] text-[#6B3A10]">
              {isTe
                ? 'తుది జారీ (Issued), తిరస్కరణ (Rejected) మరియు ఫీజు రసీదు నమోదు సర్పంచ్ / కార్యదర్శి / అడ్మిన్ మాత్రమే చేయగలరు.'
                : 'Final Issuing, Rejection, and Fee Receipt recording are restricted to Sarpanch, Secretary, or Admin.'}
            </div>
          )}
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

            <div className="no-print flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <ReadAloudButton
                  lang={lang}
                  size="sm"
                  text={buildCertReadText(printCert)}
                  labelTe="వినండి"
                  labelEn="Listen"
                />
                <a
                  href={buildCertShareHref(printCert)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1FB658] text-[#0B3B1E] text-xs font-bold"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{isTe ? 'WhatsApp లో షేర్' : 'Share on WhatsApp'}</span>
                </a>
              </div>
              <div className="flex items-center gap-2">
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
          <div className="rounded-xl bg-[#FAF9F3] border border-[#DFE3D5] p-3 space-y-2">
            <label className="block text-[11px] font-semibold text-[#455B50]">
              {isTe
                ? 'పౌరుడి ఖాతా లింక్ చేయండి (ఫోన్ నంబర్ లేదా ఇమెయిల్)'
                : 'Link Citizen Account (Phone or Email so villager sees this bill)'}
            </label>
            <div className="flex gap-2">
              <input
                placeholder={isTe ? 'ఉదా: 9848001122 లేదా name@gmail.com' : 'e.g. 9848001122 or name@gmail.com'}
                value={tCitizenContact}
                onChange={(e) => {
                  setTCitizenContact(e.target.value);
                  setTLinkedMatch(null);
                  setTLookupMsg('');
                }}
                className="flex-1 px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs"
              />
              <button
                type="button"
                disabled={tLookupBusy || !tCitizenContact.trim()}
                onClick={handleLookupCitizenForTax}
                className="px-3 py-2 rounded-lg bg-[#EFF5EA] border border-[#CFE0C7] text-[#1B6B3A] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {tLookupBusy ? '...' : isTe ? 'చెక్ చేయి' : 'Verify'}
              </button>
            </div>
            {tLookupMsg && (
              <div
                className={`text-[11px] font-medium ${
                  tLinkedMatch ? 'text-[#1B6B3A]' : 'text-[#9A3412]'
                }`}
              >
                {tLookupMsg}
              </div>
            )}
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

      {/* Link Existing Tax Record to Citizen Account Modal */}
      <Modal
        open={!!linkTax}
        onClose={() => setLinkTax(null)}
        title={linkTax ? `${linkTax.houseId} · ${isTe ? 'పౌర ఖాతా లింక్' : 'Link Citizen Account'}` : ''}
      >
        {linkTax && (
          <form onSubmit={handleLinkExistingTax} className="space-y-3.5 text-xs sm:text-sm">
            <p className="text-xs text-[#455B50] leading-relaxed">
              {isTe
                ? `యజమాని "${linkTax.ownerName}" కోసం ధృవీకరించిన ఫోన్ నంబర్ లేదా ఇమెయిల్ నమోదు చేయండి. లింక్ చేసిన తర్వాత వారికి ఈ పన్ను రసీదు కనిపిస్తుంది.`
                : `Enter the verified phone number or email for "${linkTax.ownerName}" so they can view and print this bill after signing in.`}
            </p>
            <input
              required
              placeholder={isTe ? '9848001122 లేదా name@gmail.com' : '9848001122 or name@gmail.com'}
              value={linkContact}
              onChange={(e) => setLinkContact(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLinkTax(null)}
                className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer"
              >
                {isTe ? 'రద్దు' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={linkBusy}
                className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {linkBusy ? '...' : isTe ? 'లింక్ చేయండి' : 'Link Account'}
              </button>
            </div>
          </form>
        )}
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

            <div className="no-print flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <ReadAloudButton
                  lang={lang}
                  size="sm"
                  text={buildTaxReadText(printTax)}
                  labelTe="వినండి"
                  labelEn="Listen"
                />
                <a
                  href={buildTaxShareHref(printTax)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1FB658] text-[#0B3B1E] text-xs font-bold"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{isTe ? 'WhatsApp లో షేర్' : 'Share on WhatsApp'}</span>
                </a>
              </div>
              <div className="flex items-center gap-2">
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
          </div>
        )}
      </Modal>

      {/* Citizen House ID Self-Claim Modal */}
      <Modal
        open={showClaimModal}
        onClose={() => setShowClaimModal(false)}
        title={isTe ? 'నా ఇంటి పన్ను బిల్లును క్లెయిమ్ చేయండి' : 'Claim My House ID Tax Bills'}
      >
        <form onSubmit={handleSubmitHouseClaim} className="space-y-3.5 text-xs sm:text-sm">
          <p className="text-xs text-[#455B50] leading-relaxed">
            {isTe
              ? 'మీ ఇంటి ID మరియు వార్డును నమోదు చేయండి. పంచాయతీ కార్యదర్శి / సర్పంచ్ పరిశీలించి ఆమోదించిన తర్వాత మీ ఇంటి మరియు నీటి పన్ను రసీదులు ఈ ఖాతాలో కనిపిస్తాయి.'
              : 'Enter the House ID and Ward shown on your Panchayat demand slip. Once verified by an official, matching unlinked tax bills will appear in your account.'}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <input
              required
              placeholder={isTe ? 'ఇంటి ID (ఉదా: H-2-014) *' : 'House ID (e.g. H-2-014) *'}
              value={clHouseId}
              onChange={(e) => setClHouseId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#DFE3D5]"
            />
            <select
              value={clWard}
              onChange={(e) => setClWard(e.target.value)}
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
            placeholder={isTe ? 'బిల్లుపై ఉన్న యజమాని పేరు *' : 'Owner Name on Tax Bill *'}
            value={clOwnerName}
            onChange={(e) => setClOwnerName(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
          />
          <input
            placeholder={isTe ? 'ఫోన్ నంబర్ (మాస్క్ చేయబడుతుంది)' : 'Contact phone (stored masked)'}
            value={clPhone}
            onChange={(e) => setClPhone(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
          />
          <textarea
            rows={2}
            placeholder={isTe ? 'గుర్తింపు గమనిక / పాత రసీదు Ref (ఐచ్ఛికం)' : 'Old receipt ref or relationship note (optional)'}
            value={clNote}
            onChange={(e) => setClNote(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowClaimModal(false)}
              className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer"
            >
              {isTe ? 'రద్దు' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={clBusy}
              className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {clBusy ? '...' : isTe ? 'అభ్యర్థన పంపండి' : 'Submit Claim'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Official Review House ID Claim Modal */}
      <Modal
        open={!!reviewClaim}
        onClose={() => setReviewClaim(null)}
        title={reviewClaim ? `${reviewClaim.houseId} · ${isTe ? 'క్లెయిమ్ పరిశీలన' : 'Review House Claim'}` : ''}
      >
        {reviewClaim && (
          <div className="space-y-3.5 text-xs sm:text-sm">
            <div className="rounded-xl bg-[#FAF9F3] border border-[#DFE3D5] p-3 space-y-1 text-xs">
              <div>
                <strong>{isTe ? 'దరఖాస్తుదారు:' : 'Citizen:'}</strong> {reviewClaim.claimantName} ({reviewClaim.phoneMasked})
              </div>
              <div>
                <strong>{isTe ? 'బిల్లుపై పేరు:' : 'Bill Owner Name:'}</strong> {reviewClaim.ownerNameOnBill}
              </div>
              <div>
                <strong>{isTe ? 'వార్డు & ఇంటి ID:' : 'Ward & House ID:'}</strong> W{reviewClaim.ward} ·{' '}
                <span className="font-mono font-bold">{reviewClaim.houseId}</span>
              </div>
              {reviewClaim.note && (
                <div>
                  <strong>{isTe ? 'గమనిక:' : 'Note:'}</strong> {reviewClaim.note}
                </div>
              )}
            </div>
            <p className="text-[11px] text-[#455B50]">
              {isTe
                ? 'ఆమోదిస్తే, ఈ ఇంటి ID మరియు వార్డుకు సరిపోలే లింక్ చేయని అన్ని పన్ను బిల్లులు ఆటోమేటిక్‌గా ఈ పౌర ఖాతాకు లింక్ అవుతాయి.'
                : 'Approving will automatically link all unlinked tax bills matching this House ID and Ward to this citizen’s account.'}
            </p>
            <textarea
              rows={2}
              placeholder={isTe ? 'కార్యాలయ గమనిక / తిరస్కరణ కారణం...' : 'Official note or rejection reason...'}
              value={reviewClaimNote}
              onChange={(e) => setReviewClaimNote(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={reviewClaimBusy}
                onClick={() => void handleReviewHouseClaim('Rejected')}
                className="px-4 py-2 rounded-lg border border-[#A62B22] text-[#A62B22] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {isTe ? 'తిరస్కరించండి' : 'Reject'}
              </button>
              <button
                type="button"
                disabled={reviewClaimBusy}
                onClick={() => void handleReviewHouseClaim('Approved')}
                className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {reviewClaimBusy ? '...' : isTe ? 'ఆమోదించి లింక్ చేయండి' : 'Approve & Link Bills'}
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

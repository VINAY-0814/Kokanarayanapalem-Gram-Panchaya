import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Download,
  Plus,
  ShieldCheck,
  Search,
  Wallet,
  FileText,
  Clock,
  XCircle,
} from 'lucide-react';
import type {
  Beneficiary,
  Disbursement,
  DuplicateAuditResult,
  Lang,
  PortalData,
  SchemeApplication,
  SchemeApplicationStatus,
  SessionRole,
} from '../types/portal';
import {
  downloadDisbursedCSV,
  downloadEligibilityCSV,
  fmtINR,
  getSchemeCategoryLabel,
  getWardColor,
} from '../utils/portalHelpers';
import { uploadMediaFile } from '../lib/smartApi';
import { Modal } from './Modal';
import {
  maskPhoneNumber,
  maskRationId,
  type SmartUserProfile,
} from '../lib/firestoreService';
import {
  fetchAllBeneficiariesPrivate,
  fetchAllSchemeApplicationsPrivate,
  fetchSchemeApplicationPrivate,
  type PrivateWelfarePii,
} from '../lib/villageStore';

interface SchemePageProps {
  lang: Lang;
  data: PortalData;
  audit: DuplicateAuditResult;
  role: SessionRole;
  sessionVerified: boolean;
  isDemoSandbox?: boolean;
  smartUser?: SmartUserProfile | null;
  schemeApplications: SchemeApplication[];
  onAddBeneficiary: (b: Beneficiary) => void;
  onAddPayment: (d: Disbursement) => void;
  onSubmitApplication: (app: SchemeApplication) => Promise<void>;
  onReviewApplication: (
    app: SchemeApplication,
    status: SchemeApplicationStatus,
    note: string
  ) => Promise<void>;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function SchemePage({
  lang,
  data,
  audit,
  role,
  sessionVerified,
  isDemoSandbox = false,
  smartUser,
  schemeApplications,
  onAddBeneficiary,
  onAddPayment,
  onSubmitApplication,
  onReviewApplication,
  onToast,
}: SchemePageProps) {
  const isTe = lang === 'te';
  const isAuthorizedOfficial =
    (sessionVerified && role.type === 'sarpanch') ||
    Boolean(smartUser && ['admin', 'sarpanch', 'secretary'].includes(smartUser.role));
  // Demo Sandbox unlocks interactive welfare forms locally while keeping citizen PII strictly masked
  const isSarpanch = isAuthorizedOfficial || (isDemoSandbox && role.type === 'sarpanch');

  const [subTab, setSubTab] = useState<'eligibility' | 'disbursements' | 'applications'>('eligibility');
  const [wardFilter, setWardFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState('2026-12');
  const [showAudit, setShowAudit] = useState(false);
  const [showAddBen, setShowAddBen] = useState(false);
  const [showAddPay, setShowAddPay] = useState(false);
  const [showApply, setShowApply] = useState(false);
  const [appSearch, setAppSearch] = useState('');
  const [reviewTarget, setReviewTarget] = useState<SchemeApplication | null>(null);
  const [reviewStatus, setReviewStatus] = useState<SchemeApplicationStatus>('Under Review');
  const [reviewNote, setReviewNote] = useState('');

  // Citizen Application Form
  const [aName, setAName] = useState(smartUser?.displayName || '');
  const [aWard, setAWard] = useState(
    smartUser && smartUser.ward >= 1 && smartUser.ward <= 8 ? String(smartUser.ward) : '1'
  );
  const [aCat, setACat] = useState('elderly');
  const [aHouse, setAHouse] = useState('');
  const [aRation, setARation] = useState('');
  const [aAadhaar4, setAAadhaar4] = useState('');
  const [aAge, setAAge] = useState('');
  const [aGuardian, setAGuardian] = useState('');
  const [aPhone, setAPhone] = useState(role.phone || '');
  const [aNote, setANote] = useState('');
  const [aDocUrl, setADocUrl] = useState<string | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [submittingApp, setSubmittingApp] = useState(false);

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

  const [privateBenMap, setPrivateBenMap] = useState<Map<string, PrivateWelfarePii>>(new Map());
  const [privateAppMap, setPrivateAppMap] = useState<Map<string, PrivateWelfarePii>>(new Map());

  useEffect(() => {
    let active = true;
    if (isAuthorizedOfficial) {
      fetchAllBeneficiariesPrivate().then((m) => {
        if (active) setPrivateBenMap(m);
      });
      fetchAllSchemeApplicationsPrivate().then((m) => {
        if (active) setPrivateAppMap(m);
      });
    } else if (smartUser) {
      setPrivateBenMap(new Map());
      const ownApps = schemeApplications.filter((ap) => ap.applicantUid === smartUser.uid);
      if (ownApps.length > 0) {
        Promise.all(
          ownApps.map(async (ap) => [ap.id, await fetchSchemeApplicationPrivate(ap.id)] as const)
        ).then((entries) => {
          if (!active) return;
          const m = new Map<string, PrivateWelfarePii>();
          for (const [id, val] of entries) {
            if (val) m.set(id, val);
          }
          setPrivateAppMap(m);
        });
      }
    } else {
      setPrivateBenMap(new Map());
      setPrivateAppMap(new Map());
    }
    return () => {
      active = false;
    };
  }, [isAuthorizedOfficial, smartUser, schemeApplications]);

  const effectiveBeneficiaries = useMemo(() => {
    if (!isAuthorizedOfficial || privateBenMap.size === 0) return data.beneficiaries;
    return data.beneficiaries.map((b) => {
      const priv = privateBenMap.get(b.id);
      if (!priv) return b;
      return {
        ...b,
        houseId: priv.houseId || b.houseId,
        rationId: priv.rationId || b.rationId,
        aadhaar4: priv.aadhaar4 || b.aadhaar4,
        phone: priv.phone || b.phone,
        guardian: priv.guardian || b.guardian,
      };
    });
  }, [data.beneficiaries, isAuthorizedOfficial, privateBenMap]);

  const effectiveApplications = useMemo(() => {
    if (privateAppMap.size === 0) return schemeApplications;
    return schemeApplications.map((ap) => {
      const priv = privateAppMap.get(ap.id);
      if (!priv) return ap;
      return {
        ...ap,
        houseId: priv.houseId || ap.houseId,
        rationId: priv.rationId || ap.rationId,
        aadhaar4: priv.aadhaar4 || ap.aadhaar4,
        phone: priv.phone || ap.phone,
        guardian: priv.guardian || ap.guardian,
      };
    });
  }, [schemeApplications, privateAppMap]);

  const bMap = useMemo(
    () => new Map(effectiveBeneficiaries.map((b) => [b.id, b])),
    [effectiveBeneficiaries]
  );

  const months = useMemo(
    () => Array.from(new Set(data.disbursements.map((d) => d.month))).sort().reverse(),
    [data.disbursements]
  );

  const filteredBen = useMemo(() => {
    const q = search.trim().toLowerCase();
    return effectiveBeneficiaries.filter((b) => {
      if (wardFilter !== 'all' && String(b.ward) !== wardFilter) return false;
      if (catFilter !== 'all' && b.category !== catFilter) return false;
      if (q) {
        const hay = `${b.id} ${b.name} ${b.nameTe} ${b.houseId} ${b.rationId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [effectiveBeneficiaries, wardFilter, catFilter, search]);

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
    if (h && effectiveBeneficiaries.some((b) => b.houseId.toUpperCase() === h)) {
      msgs.push(`House ID ${h} already registered`);
    }
    if (r && effectiveBeneficiaries.some((b) => b.rationId.toUpperCase() === r)) {
      msgs.push(`Ration Card ${r} already registered`);
    }
    if (a.length === 4 && effectiveBeneficiaries.some((b) => b.aadhaar4 === a)) {
      msgs.push(`Aadhaar last 4 digits ${a} already registered`);
    }
    return msgs;
  }, [benHouse, benRation, benAadhaar4, effectiveBeneficiaries]);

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

  const appDupWarning = useMemo(() => {
    const h = aHouse.trim().toUpperCase();
    const r = aRation.trim().toUpperCase();
    const a = aAadhaar4.trim();
    const msgs: string[] = [];
    if (
      h &&
      (effectiveBeneficiaries.some((b) => b.houseId.toUpperCase() === h) ||
        effectiveApplications.some((ap) => ap.status !== 'Rejected' && ap.houseId.toUpperCase() === h))
    ) {
      msgs.push(`House ID ${h} already registered or pending`);
    }
    if (
      r &&
      (effectiveBeneficiaries.some((b) => b.rationId.toUpperCase() === r) ||
        effectiveApplications.some((ap) => ap.status !== 'Rejected' && ap.rationId.toUpperCase() === r))
    ) {
      msgs.push(`Ration Card ${r} already registered or pending`);
    }
    if (
      a.length === 4 &&
      (effectiveBeneficiaries.some((b) => b.aadhaar4 === a) ||
        effectiveApplications.some((ap) => ap.status !== 'Rejected' && ap.aadhaar4 === a))
    ) {
      msgs.push(`Aadhaar last 4 digits ${a} already registered or pending`);
    }
    return msgs;
  }, [aHouse, aRation, aAadhaar4, effectiveBeneficiaries, effectiveApplications]);

  const filteredApps = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    return effectiveApplications.filter((ap) => {
      if (!q) return true;
      return `${ap.id} ${ap.name} ${ap.houseId} ${ap.status}`.toLowerCase().includes(q);
    });
  }, [effectiveApplications, appSearch]);

  const handleUploadAppDoc = async (file: File | undefined) => {
    if (!file) return;
    setUploadingDoc(true);
    try {
      const up = await uploadMediaFile(file, file.name || 'scheme_doc.jpg', 'image');
      setADocUrl(up.url);
      onToast(isTe ? 'ధృవీకరణ ఫోటో అప్‌లోడ్ అయింది!' : 'Document photo uploaded!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleSubmitCitizenApp = async (e: FormEvent) => {
    e.preventDefault();
    if (!smartUser) {
      onToast(
        isTe ? 'దరఖాస్తు చేయడానికి ముందుగా Google లేదా ఫోన్ OTP తో సైన్ ఇన్ చేయండి.' : 'Please sign in with Google or Phone OTP first.',
        'info'
      );
      return;
    }
    if (appDupWarning.length > 0) {
      onToast(isTe ? 'డూప్లికేట్ దరఖాస్తు గుర్తించబడింది!' : 'Duplicate application blocked!', 'error');
      return;
    }
    setSubmittingApp(true);
    try {
      const effectiveWard =
        smartUser.role === 'citizen' && smartUser.ward >= 1 && smartUser.ward <= 8
          ? smartUser.ward
          : Number(aWard);
      const id = `APP-2026-${String(Date.now()).slice(-5)}`;
      const appRecord: SchemeApplication = {
        id,
        applicantUid: smartUser.uid,
        name: aName.trim(),
        nameTe: aName.trim(),
        ward: effectiveWard,
        category: aCat,
        houseId: aHouse.trim().toUpperCase(),
        rationId: aRation.trim().toUpperCase(),
        aadhaar4: aAadhaar4.trim(),
        age: Number(aAge) || 0,
        guardian: aGuardian.trim() || 'Self',
        phone: aPhone.trim(),
        note: aNote.trim(),
        docPhotoUrl: aDocUrl,
        status: 'Submitted',
        date: new Date().toISOString().slice(0, 10),
      };
      await onSubmitApplication(appRecord);
      setShowApply(false);
      setSubTab('applications');
      setAHouse('');
      setARation('');
      setAAadhaar4('');
      setAAge('');
      setAGuardian('');
      setANote('');
      setADocUrl(null);
      onToast(
        isTe ? `మీ దరఖాస్తు నమోదైంది! ట్రాకింగ్ ID: ${id}` : `Application submitted! Tracking ID: ${id}`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to submit application', 'error');
    } finally {
      setSubmittingApp(false);
    }
  };

  const handleConfirmReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    try {
      await onReviewApplication(reviewTarget, reviewStatus, reviewNote.trim());
      setReviewTarget(null);
      setReviewNote('');
      onToast(
        isTe ? `దరఖాస్తు స్థితి "${reviewStatus}" గా నవీకరించబడింది!` : `Application marked ${reviewStatus}!`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update application', 'error');
    }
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
        <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#DFE3D5] rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('eligibility')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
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
            className={`px-3.5 py-2 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
              subTab === 'disbursements'
                ? 'bg-[#1B6B3A] text-white'
                : 'text-[#455B50] hover:text-[#162E21]'
            }`}
          >
            {isTe ? 'నెలవారీ చెల్లింపులు' : 'Disbursements'} ({data.disbursements.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('applications')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
              subTab === 'applications'
                ? 'bg-[#1B6B3A] text-white'
                : 'text-[#455B50] hover:text-[#162E21]'
            }`}
          >
            {isTe ? 'దరఖాస్తులు & స్థితి' : 'Applications'} ({schemeApplications.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!smartUser) {
                onToast(
                  isTe ? 'దరఖాస్తు చేయడానికి ముందుగా Google/OTP తో సైన్ ఇన్ చేయండి.' : 'Sign in with Google or Phone OTP to apply.',
                  'info'
                );
                return;
              }
              setAName(smartUser.displayName || '');
              setAWard(smartUser.ward >= 1 && smartUser.ward <= 8 ? String(smartUser.ward) : '1');
              setShowApply(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{isTe ? '₹3,000 దరఖాస్తు' : 'Apply Now'}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              subTab === 'eligibility'
                ? downloadEligibilityCSV(effectiveBeneficiaries, !isAuthorizedOfficial)
                : downloadDisbursedCSV(data.disbursements, effectiveBeneficiaries, monthFilter)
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
                  <th className="py-3 px-4">{isTe ? 'హౌస్ / రేషన్ / ఆధార్ / ఫోన్' : 'House / Ration / Aadhaar / Phone'}</th>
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
                      {b.houseId} · {isAuthorizedOfficial ? b.rationId : maskRationId(b.rationId)} · XXXX-{isAuthorizedOfficial ? b.aadhaar4 : 'XXXX'} · {isAuthorizedOfficial ? b.phone : maskPhoneNumber(b.phone)}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold text-[#1B6B3A]">
                      {b.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!isAuthorizedOfficial && (
            <div className="px-4 py-2.5 bg-[#EFF5EA] border-t border-[#CFE0C7] text-[11px] text-[#1B6B3A] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isTe
                  ? 'గోప్యత రక్షణ: ప్రజల కోసం రేషన్ కార్డ్, ఆధార్ మరియు ఫోన్ నంబర్లు మాస్క్ చేయబడ్డాయి. పూర్తి వివరాలు అధికారిక లాగిన్‌లో మాత్రమే కనిపిస్తాయి.'
                  : 'Privacy protected: Ration card, Aadhaar, and phone numbers are masked for public visitors and visible only to authorized officials.'}
              </span>
            </div>
          )}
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

      {/* Sub-view 3: Citizen Applications & Status Tracker */}
      {subTab === 'applications' && (
        <section className="print-card bg-white border border-[#DFE3D5] rounded-2xl overflow-hidden">
          <div className="no-print p-4 bg-[#FAF9F3] border-b border-[#DFE3D5] flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-3.5 h-3.5 text-[#667B70] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={appSearch}
                onChange={(e) => setAppSearch(e.target.value)}
                placeholder={isTe ? 'ట్రాకింగ్ ID (APP-2026-...) లేదా పేరు వెతకండి' : 'Track by ID (APP-2026-...) or name'}
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs focus:border-[#1B6B3A] outline-none"
              />
            </div>
            <div className="text-xs text-[#455B50]">
              {filteredApps.length} {isTe ? 'దరఖాస్తులు' : 'application(s)'}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#F5F1E5] border-b border-[#DFE3D5] text-[#3E5549] text-xs font-semibold">
                  <th className="py-3 px-4">{isTe ? 'ట్రాకింగ్ ID / తేదీ' : 'Tracking ID / Date'}</th>
                  <th className="py-3 px-4">{isTe ? 'దరఖాస్తుదారు' : 'Applicant'}</th>
                  <th className="py-3 px-4">{isTe ? 'వర్గం & వార్డు' : 'Category & Ward'}</th>
                  <th className="py-3 px-4">{isTe ? 'గుర్తింపు వివరాలు' : 'House / Ration / Phone'}</th>
                  <th className="py-3 px-4">{isTe ? 'స్థితి' : 'Status'}</th>
                  {isSarpanch && <th className="py-3 px-4 text-right">{isTe ? 'చర్య' : 'Review'}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBEEE4]">
                {filteredApps.map((ap) => {
                  const isOwner = Boolean(smartUser && smartUser.uid === ap.applicantUid);
                  const canViewPii = isAuthorizedOfficial || isOwner;
                  return (
                    <tr key={ap.id} className="hover:bg-[#FAF9F3]">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-[#162E21]">{ap.id}</div>
                        <div className="text-[11px] text-[#667B70]">{ap.date}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#162E21]">
                          {canViewPii ? ap.name : `${ap.name.slice(0, 2)}***`}
                        </div>
                        {ap.reviewerNote && (
                          <div className="text-[11px] text-[#455B50] mt-0.5">{ap.reviewerNote}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span className="font-semibold" style={{ color: getWardColor(ap.ward) }}>
                          {isTe ? `వార్డు ${ap.ward}` : `Ward ${ap.ward}`}
                        </span>
                        <div className="text-[#455B50]">{getSchemeCategoryLabel(ap.category, isTe)}</div>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[#455B50] whitespace-nowrap">
                        {ap.houseId} · {canViewPii ? ap.rationId : maskRationId(ap.rationId)} · {canViewPii ? ap.phone : maskPhoneNumber(ap.phone)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                            ap.status === 'Approved'
                              ? 'bg-[#E4F2DD] text-[#14532D]'
                              : ap.status === 'Rejected'
                                ? 'bg-[#FCEBE9] text-[#A62B22]'
                                : ap.status === 'Under Review'
                                  ? 'bg-[#FDEFE0] text-[#B85D12]'
                                  : 'bg-[#EFF5EA] text-[#1B6B3A]'
                          }`}
                        >
                          {ap.status === 'Approved' ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : ap.status === 'Rejected' ? (
                            <XCircle className="w-3 h-3" />
                          ) : (
                            <Clock className="w-3 h-3" />
                          )}
                          {ap.status}
                        </span>
                      </td>
                      {isSarpanch && (
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {ap.status !== 'Approved' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewTarget(ap);
                                setReviewStatus(ap.status === 'Submitted' ? 'Under Review' : ap.status);
                                setReviewNote(ap.reviewerNote || '');
                              }}
                              className="px-3 py-1.5 rounded-lg border border-[#1B6B3A] text-[#1B6B3A] hover:bg-[#1B6B3A] hover:text-white text-xs font-semibold cursor-pointer"
                            >
                              {isTe ? 'సమీక్షించండి' : 'Review'}
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#1B6B3A] font-semibold">
                              {isTe ? 'జాబితాలో చేర్చబడింది' : 'Enrolled'}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
                {filteredApps.length === 0 && (
                  <tr>
                    <td colSpan={isSarpanch ? 6 : 5} className="py-10 text-center text-xs sm:text-sm text-[#667B70]">
                      {isTe
                        ? 'ప్రస్తుతం దరఖాస్తులు ఏవీ నమోదు కాలేదు. "₹3,000 దరఖాస్తు" బటన్‌తో కొత్త దరఖాస్తు పంపండి.'
                        : 'No applications found yet. Tap "Apply Now" to submit a new ₹3,000 welfare application.'}
                    </td>
                  </tr>
                )}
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

      {/* Citizen Apply for ₹3,000 Scheme Modal */}
      <Modal
        open={showApply}
        onClose={() => setShowApply(false)}
        title={isTe ? '₹3,000 సంక్షేమ పథకం దరఖాస్తు' : 'Apply for ₹3,000 Welfare Scheme'}
        wide
      >
        <form onSubmit={(e) => { handleSubmitCitizenApp(e).catch(() => undefined); }} className="space-y-3.5 text-xs sm:text-sm">
          {appDupWarning.length > 0 && (
            <div className="p-3 rounded-lg bg-[#FCEBE9] border border-[#E5B8B3] text-[#A62B22] text-xs font-semibold">
              {appDupWarning.join(' · ')}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input required placeholder={isTe ? 'పూర్తి పేరు *' : 'Full Name *'} value={aName} onChange={(e) => setAName(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <select
              value={aWard}
              disabled={Boolean(smartUser && smartUser.role === 'citizen' && smartUser.ward >= 1 && smartUser.ward <= 8)}
              onChange={(e) => setAWard(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[#DFE3D5] disabled:bg-[#EFF5EA]"
            >
              {data.wards.map((w) => (
                <option key={w.id} value={String(w.id)}>{isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}</option>
              ))}
            </select>
            <select value={aCat} onChange={(e) => setACat(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]">
              <option value="elderly">{getSchemeCategoryLabel('elderly', isTe)}</option>
              <option value="orphan">{getSchemeCategoryLabel('orphan', isTe)}</option>
              <option value="single_parent">{getSchemeCategoryLabel('single_parent', isTe)}</option>
              <option value="widow">{getSchemeCategoryLabel('widow', isTe)}</option>
            </select>
            <input type="number" placeholder={isTe ? 'వయస్సు' : 'Age'} value={aAge} onChange={(e) => setAAge(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <input required placeholder="House ID (e.g. H-214) *" value={aHouse} onChange={(e) => setAHouse(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <input required placeholder="Ration Card ID *" value={aRation} onChange={(e) => setARation(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <input required maxLength={4} pattern="\d{4}" placeholder="Aadhaar Last 4 Digits *" value={aAadhaar4} onChange={(e) => setAAadhaar4(e.target.value.replace(/\D/g, '').slice(0, 4))} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <input required placeholder={isTe ? 'ఫోన్ నంబర్ *' : 'Phone Number *'} value={aPhone} onChange={(e) => setAPhone(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          </div>
          <input placeholder={isTe ? 'సంరక్షకుడు / కుటుంబ పెద్ద' : 'Guardian / Head of Household'} value={aGuardian} onChange={(e) => setAGuardian(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <textarea rows={2} placeholder={isTe ? 'కుటుంబ పరిస్థితి / కారణం (ఐచ్ఛికం)' : 'Brief reason / family situation (optional)'} value={aNote} onChange={(e) => setANote(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <label className="block p-3 rounded-xl border border-dashed border-[#BFC9B4] bg-[#FAF9F3] text-xs cursor-pointer">
            <span className="font-semibold text-[#162E21] block mb-1">
              {isTe ? 'రేషన్ కార్డ్ / గుర్తింపు ఫోటో (ఐచ్ఛికం)' : 'Supporting Card Photo (Optional)'}
            </span>
            <input type="file" accept="image/*" onChange={(e) => { handleUploadAppDoc(e.target.files?.[0]).catch(() => undefined); }} />
            {aDocUrl && <img src={aDocUrl} alt="document preview" className="mt-2 h-20 rounded-md object-cover border border-[#DFE3D5]" />}
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowApply(false)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
            <button type="submit" disabled={appDupWarning.length > 0 || uploadingDoc || submittingApp} className="px-4 py-2 rounded-lg bg-[#1B6B3A] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer">
              {submittingApp ? (isTe ? 'పంపబడుతోంది...' : 'Submitting...') : uploadingDoc ? (isTe ? 'అప్‌లోడ్...' : 'Uploading...') : (isTe ? 'దరఖాస్తు పంపండి' : 'Submit Application')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Official Review Application Modal */}
      <Modal
        open={!!reviewTarget}
        onClose={() => setReviewTarget(null)}
        title={reviewTarget ? `${reviewTarget.id} · ${isTe ? 'దరఖాస్తు సమీక్ష' : 'Review Application'}` : ''}
      >
        {reviewTarget && (
          <form onSubmit={(e) => { handleConfirmReview(e).catch(() => undefined); }} className="space-y-3.5 text-xs sm:text-sm">
            <div className="bg-[#FAF9F3] border border-[#DFE3D5] rounded-xl p-3 space-y-1 text-xs">
              <div className="font-bold text-[#162E21]">{reviewTarget.name} · Ward {reviewTarget.ward}</div>
              <div className="text-[#455B50] font-mono">
                {reviewTarget.houseId} · {reviewTarget.rationId} · XXXX-{reviewTarget.aadhaar4} · {reviewTarget.phone}
              </div>
              {reviewTarget.note && <div className="text-[#455B50]">{reviewTarget.note}</div>}
              {reviewTarget.docPhotoUrl && (
                <a href={reviewTarget.docPhotoUrl} target="_blank" rel="noreferrer" className="text-[#1B6B3A] font-semibold underline inline-block pt-1">
                  {isTe ? 'అప్‌లోడ్ చేసిన పత్రం చూడండి →' : 'View uploaded document →'}
                </a>
              )}
            </div>
            <select value={reviewStatus} onChange={(e) => setReviewStatus(e.target.value as SchemeApplicationStatus)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]">
              <option value="Under Review">{isTe ? 'పరిశీలనలో ఉంది (Under Review)' : 'Under Review'}</option>
              <option value="Approved">{isTe ? 'ఆమోదించబడింది (అర్హుల జాబితాలో చేరుతుంది)' : 'Approved (Auto-enroll Beneficiary)'}</option>
              <option value="Rejected">{isTe ? 'తిరస్కరించబడింది (Rejected)' : 'Rejected'}</option>
            </select>
            <textarea rows={2} placeholder={isTe ? 'అధికారి గమనిక...' : 'Official review remark...'} value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReviewTarget(null)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-semibold cursor-pointer">{isTe ? 'నిర్ధారించండి' : 'Save Decision'}</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

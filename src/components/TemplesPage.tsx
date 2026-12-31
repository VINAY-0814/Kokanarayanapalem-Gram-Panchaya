import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  Edit3,
  FileText,
  IndianRupee,
  Lock,
  Package,
  Plus,
  Receipt,
  Search,
  ShieldCheck,
  Upload,
  Users,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { Lang } from '../types/portal';
import type {
  CommitteeDesignation,
  DonationCategory,
  MaintenancePriority,
  MaintenanceStatus,
  TempleAuditLog,
  TempleCommitteeMember,
  TempleDonation,
  TempleEvent,
  TempleEventStatus,
  TempleEventType,
  TempleExpense,
  TempleExpenseCategory,
  TempleId,
  TempleMaintenanceRequest,
  TemplePaymentMethod,
  TemplePermissions,
  TempleProfile,
  TempleReceipt,
} from '../types/temple';
import type { SmartUserProfile } from '../lib/firestoreService';
import {
  COMMITTEE_DESIGNATIONS,
  DEFAULT_COMMITTEE_PERMISSIONS,
  DONATION_CATEGORIES,
  EVENT_TYPES,
  EXPENSE_CATEGORIES,
  MAINTENANCE_STATUSES,
  OFFICIAL_TEMPLES,
  PAYMENT_METHODS,
} from '../data/officialTemples';
import {
  createTempleMaintenanceRequest,
  decideTempleExpenseTx,
  fetchTempleAuditLogs,
  initializeOfficialTemplesInFirestore,
  recordTempleDonationTx,
  saveTempleCommitteeMember,
  saveTempleEvent,
  submitTempleExpenseTx,
  subscribeTempleNotifications,
  subscribeTempleCommittee,
  subscribeTempleDonations,
  subscribeTempleEvents,
  subscribeTempleExpenses,
  subscribeTempleMaintenance,
  subscribeTemples,
  updateTempleMaintenanceStatus,
  updateTempleProfileTx,
  uploadTempleAsset,
  verifyReceiptByNumber,
} from '../lib/templeStore';
import { computeTempleFinancialSummary } from '../utils/templeFinance';
import { fmtINR } from '../utils/portalHelpers';
import { Modal } from './Modal';
import { TempleCharts } from './TempleCharts';
import { TempleReceiptModal } from './TempleReceiptModal';
import { TempleReportsModal } from './TempleReportsModal';
import { TempleInventoryPanel } from './TempleInventoryPanel';

type TempleSubTab = 'overview' | 'finance' | 'maintenance' | 'inventory' | 'committee' | 'events' | 'audit';

interface TemplesPageProps {
  lang: Lang;
  smartUser: SmartUserProfile | null;
  sessionVerified: boolean;
  initialTempleId?: TempleId | null;
  onConsumeInitialTemple?: () => void;
  initialVerifyReceipt?: string | null;
  onConsumeVerifyReceipt?: () => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function TemplesPage({
  lang,
  smartUser,
  initialTempleId,
  onConsumeInitialTemple,
  initialVerifyReceipt,
  onConsumeVerifyReceipt,
  onToast,
}: TemplesPageProps) {
  const isTe = lang === 'te';

  // Live Firestore state
  const [temples, setTemples] = useState<TempleProfile[]>(OFFICIAL_TEMPLES);
  const [donations, setDonations] = useState<TempleDonation[]>([]);
  const [expenses, setExpenses] = useState<TempleExpense[]>([]);
  const [maintenance, setMaintenance] = useState<TempleMaintenanceRequest[]>([]);
  const [committee, setCommittee] = useState<TempleCommitteeMember[]>([]);
  const [events, setEvents] = useState<TempleEvent[]>([]);
  const [auditLogs, setAuditLogs] = useState<TempleAuditLog[]>([]);
  const [templeNotifs, setTempleNotifs] = useState<
    Array<{ id: string; templeId: string; titleTe: string; titleEn: string; bodyTe: string; bodyEn: string; createdAt: string; confidential: boolean }>
  >([]);

  // Navigation
  const [selectedTempleId, setSelectedTempleId] = useState<TempleId | null>(initialTempleId || null);
  const [subTab, setSubTab] = useState<TempleSubTab>('overview');
  const [chartGranularity, setChartGranularity] = useState<'monthly' | 'quarterly' | 'yearly'>('monthly');
  const [verifyQuery, setVerifyQuery] = useState('');
  const [verifiedReceipt, setVerifiedReceipt] = useState<TempleReceipt | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [reportsModalOpen, setReportsModalOpen] = useState(false);

  // Modals / Forms
  const [donationOpen, setDonationOpen] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [maintenanceOpen, setMaintenanceOpen] = useState(false);
  const [eventOpen, setEventOpen] = useState(false);
  const [committeeOpen, setCommitteeOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [maintUpdateTarget, setMaintUpdateTarget] = useState<TempleMaintenanceRequest | null>(null);
  const [busy, setBusy] = useState(false);

  // Sync initial deep-link temple
  useEffect(() => {
    if (initialTempleId) {
      setSelectedTempleId(initialTempleId);
      setSubTab('overview');
      onConsumeInitialTemple?.();
    }
  }, [initialTempleId, onConsumeInitialTemple]);

  // Sync QR verifyReceipt deep-link
  useEffect(() => {
    const code = initialVerifyReceipt?.trim().toUpperCase();
    if (!code) return;
    setVerifyQuery(code);
    onConsumeVerifyReceipt?.();
    (async () => {
      const found = await verifyReceiptByNumber(code);
      if (found) {
        setVerifiedReceipt(found);
        setReceiptModalOpen(true);
      } else {
        onToast(isTe ? 'ధృవీకరించబడిన రసీదు కనుగొనబడలేదు.' : 'No verified receipt found with that number.', 'error');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialVerifyReceipt]);

  // Effective actor & role permissions
  const isRealAdmin = smartUser?.role === 'admin';
  const isRealSarpanch = smartUser?.role === 'sarpanch';
  const isAdminEffective = isRealAdmin;
  const isSarpanchEffective = isRealSarpanch;

  const activeTemples = temples;
  const activeDonations = donations;
  const activeExpenses = expenses;
  const activeMaintenance = maintenance;
  const activeCommittee = committee;
  const activeEvents = events;
  const activeAuditLogs = auditLogs;

  // Determine user's explicit temple committee permissions (never auto-granted to Sarpanch/Ward Members!)
  const getPermissionsFor = (tid: TempleId) => {
    if (isAdminEffective) {
      return {
        canViewFinance: true,
        canRecordDonations: true,
        canSubmitExpenses: true,
        canApproveExpenses: true,
        canManageMaintenance: true,
        canManageEvents: true,
        canEditProfile: true,
        canManageCommittee: true,
      };
    }
    const mine = smartUser
      ? activeCommittee.find(
          (m) => m.templeId === tid && m.linkedUid === smartUser.uid && m.isActive && m.verified
        )
      : undefined;
    return {
      canViewFinance: isSarpanchEffective || Boolean(mine?.permissions?.canViewFinance),
      canRecordDonations: Boolean(mine?.permissions?.canRecordDonations),
      canSubmitExpenses: Boolean(mine?.permissions?.canSubmitExpenses),
      canApproveExpenses: Boolean(mine?.permissions?.canApproveExpenses),
      canManageMaintenance: Boolean(mine?.permissions?.canManageMaintenance),
      canManageEvents: Boolean(mine?.permissions?.canManageEvents),
      canEditProfile: false,
      canManageCommittee: false,
    };
  };

  // Subscribe to live Firestore collections
  useEffect(() => {
    const unsubs = [
      subscribeTemples(setTemples),
      subscribeTempleDonations('all', setDonations),
      subscribeTempleExpenses('all', isRealAdmin || isRealSarpanch, setExpenses),
      subscribeTempleMaintenance('all', setMaintenance),
      subscribeTempleCommittee(isRealAdmin || isRealSarpanch, setCommittee),
      subscribeTempleEvents('all', setEvents),
    ];
    return () => unsubs.forEach((u) => u());
  }, [isRealAdmin, isRealSarpanch]);

  // Load audit logs & notifications when opening a temple
  useEffect(() => {
    if (!selectedTempleId) return;
    const perms = getPermissionsFor(selectedTempleId);
    if (perms.canViewFinance && smartUser) {
      fetchTempleAuditLogs(selectedTempleId)
        .then(setAuditLogs)
        .catch(() => setAuditLogs([]));
    }
    const unsubNotifs = subscribeTempleNotifications(
      selectedTempleId,
      Boolean(isRealAdmin || isRealSarpanch || perms.canViewFinance),
      setTempleNotifs
    );
    return () => {
      unsubNotifs();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTempleId, smartUser?.uid, isRealAdmin, isRealSarpanch]);

  const selectedTemple = useMemo(
    () => (selectedTempleId ? activeTemples.find((t) => t.id === selectedTempleId) || null : null),
    [activeTemples, selectedTempleId]
  );

  const perTempleSummaries = useMemo(() => {
    return activeTemples.map((temple) => ({
      temple,
      summary: computeTempleFinancialSummary(temple, activeDonations, activeExpenses, activeEvents),
    }));
  }, [activeTemples, activeDonations, activeExpenses, activeEvents]);

  const selectedSummary = useMemo(() => {
    if (!selectedTemple) return null;
    return computeTempleFinancialSummary(selectedTemple, activeDonations, activeExpenses, activeEvents);
  }, [selectedTemple, activeDonations, activeExpenses, activeEvents]);

  const perms = selectedTemple ? getPermissionsFor(selectedTemple.id) : null;

  // ========================================================================
  // Form states
  // ========================================================================
  const [donAmount, setDonAmount] = useState('');
  const [donCategory, setDonCategory] = useState<DonationCategory>('Devotee Donation');
  const [donDate, setDonDate] = useState(new Date().toISOString().slice(0, 10));
  const [donMethod, setDonMethod] = useState<TemplePaymentMethod>('Cash');
  const [donName, setDonName] = useState('');
  const [donContact, setDonContact] = useState('');
  const [donConsent, setDonConsent] = useState(false);
  const [donRef, setDonRef] = useState('');
  const [donFestivalId, setDonFestivalId] = useState('');
  const [donRemarks, setDonRemarks] = useState('');

  const [expCategory, setExpCategory] = useState<TempleExpenseCategory>('Daily Temple Maintenance');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(new Date().toISOString().slice(0, 10));
  const [expDesc, setExpDesc] = useState('');
  const [expVendor, setExpVendor] = useState('');
  const [expFestivalId, setExpFestivalId] = useState('');
  const [expRemarks, setExpRemarks] = useState('');
  const [expBillFile, setExpBillFile] = useState<File | null>(null);

  const [mntTitle, setMntTitle] = useState('');
  const [mntDesc, setMntDesc] = useState('');
  const [mntPriority, setMntPriority] = useState<MaintenancePriority>('Medium');
  const [mntEstCost, setMntEstCost] = useState('');
  const [mntFile, setMntFile] = useState<File | null>(null);

  const [mntUpdStatus, setMntUpdStatus] = useState<MaintenanceStatus>('In Progress');
  const [mntUpdPerson, setMntUpdPerson] = useState('');
  const [mntUpdCost, setMntUpdCost] = useState('');
  const [mntUpdRemarks, setMntUpdRemarks] = useState('');
  const [mntUpdFile, setMntUpdFile] = useState<File | null>(null);

  const [evtName, setEvtName] = useState('');
  const [evtNameTe, setEvtNameTe] = useState('');
  const [evtType, setEvtType] = useState<TempleEventType>('Temple Festival');
  const [evtDate, setEvtDate] = useState(new Date().toISOString().slice(0, 10));
  const [evtStart, setEvtStart] = useState('');
  const [evtEnd, setEvtEnd] = useState('');
  const [evtDesc, setEvtDesc] = useState('');
  const [evtDescTe, setEvtDescTe] = useState('');
  const [evtBudget, setEvtBudget] = useState('');
  const [evtActual, setEvtActual] = useState('');
  const [evtDonations, setEvtDonations] = useState('');
  const [evtCommittee, setEvtCommittee] = useState('');
  const [evtStatus, setEvtStatus] = useState<TempleEventStatus>('Upcoming');
  const [evtNotify, setEvtNotify] = useState(true);
  const [evtPosterFile, setEvtPosterFile] = useState<File | null>(null);

  const [comName, setComName] = useState('');
  const [comNameTe, setComNameTe] = useState('');
  const [comDesig, setComDesig] = useState<CommitteeDesignation>('Committee Member');
  const [comResp, setComResp] = useState('');
  const [comPhone, setComPhone] = useState('');
  const [comEmail, setComEmail] = useState('');
  const [comUid, setComUid] = useState('');
  const [comPublic, setComPublic] = useState(true);
  const [comPerms, setComPerms] = useState<TemplePermissions>({ ...DEFAULT_COMMITTEE_PERMISSIONS });

  const [profLocation, setProfLocation] = useState('');
  const [profLocationTe, setProfLocationTe] = useState('');
  const [profDesc, setProfDesc] = useState('');
  const [profDescTe, setProfDescTe] = useState('');
  const [profTimings, setProfTimings] = useState('');
  const [profTimingsTe, setProfTimingsTe] = useState('');
  const [profContact, setProfContact] = useState('');
  const [profMaintInfo, setProfMaintInfo] = useState('');
  const [profOpening, setProfOpening] = useState('0');
  const [profLowThreshold, setProfLowThreshold] = useState('0');
  const [profTaxVerified, setProfTaxVerified] = useState(false);
  const [profTaxRef, setProfTaxRef] = useState('');
  const [profPhotoFile, setProfPhotoFile] = useState<File | null>(null);

  const openEditProfile = () => {
    if (!selectedTemple) return;
    setProfLocation(selectedTemple.location || '');
    setProfLocationTe(selectedTemple.locationTe || '');
    setProfDesc(selectedTemple.description || '');
    setProfDescTe(selectedTemple.descriptionTe || '');
    setProfTimings(selectedTemple.timings || '');
    setProfTimingsTe(selectedTemple.timingsTe || '');
    setProfContact(selectedTemple.contactVerified || '');
    setProfMaintInfo(selectedTemple.maintenanceInfo || '');
    setProfOpening(String(selectedTemple.openingBalance || 0));
    setProfLowThreshold(String(selectedTemple.lowBalanceAlertThreshold || 0));
    setProfTaxVerified(Boolean(selectedTemple.taxExemptionVerified));
    setProfTaxRef(selectedTemple.taxExemptionRef || '');
    setProfPhotoFile(null);
    setProfileOpen(true);
  };

  // ========================================================================
  // Action Handlers
  // ========================================================================
  const handleVerifyReceipt = async (e: FormEvent) => {
    e.preventDefault();
    const q = verifyQuery.trim().toUpperCase();
    if (!q) return;
    const found = await verifyReceiptByNumber(q);
    if (!found) {
      onToast(isTe ? 'ధృవీకరించబడిన రసీదు కనుగొనబడలేదు.' : 'No verified receipt found with that number.', 'error');
      return;
    }
    setVerifiedReceipt(found);
    setReceiptModalOpen(true);
  };

  const handleInitTemplesFirestore = async () => {
    if (!smartUser || !isRealAdmin) return;
    setBusy(true);
    try {
      await initializeOfficialTemplesInFirestore(smartUser);
      onToast(
        isTe ? 'మూడు ఆలయాల అధికారిక ప్రొఫైళ్లు Firestore లో సిద్ధమయ్యాయి.' : 'All 3 official temple profiles initialized in Firestore.',
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Init failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTemple) return;
    if (!smartUser) {
      onToast(isTe ? 'దయచేసి ముందుగా సైన్ ఇన్ చేయండి.' : 'Please sign in to update temple profile.', 'error');
      return;
    }
    setBusy(true);
    try {
      let photoURL = selectedTemple.photoURL;
      let isIllustrativePhoto = selectedTemple.isIllustrativePhoto;
      if (profPhotoFile) {
        const uploaded = await uploadTempleAsset(selectedTemple.id, profPhotoFile, 'public');
        photoURL = uploaded.url;
        isIllustrativePhoto = false;
      }
      const patch: Partial<TempleProfile> = {
        location: profLocation.trim(),
        locationTe: profLocationTe.trim(),
        description: profDesc.trim(),
        descriptionTe: profDescTe.trim(),
        timings: profTimings.trim(),
        timingsTe: profTimingsTe.trim(),
        contactVerified: profContact.trim(),
        maintenanceInfo: profMaintInfo.trim(),
        openingBalance: Math.max(0, Number(profOpening) || 0),
        lowBalanceAlertThreshold: Math.max(0, Number(profLowThreshold) || 0),
        taxExemptionVerified: profTaxVerified,
        taxExemptionRef: profTaxRef.trim(),
        photoURL,
        isIllustrativePhoto,
      };
      await updateTempleProfileTx(selectedTemple.id, patch, smartUser);
      setProfileOpen(false);
      onToast(isTe ? 'ఆలయ వివరాలు సేవ్ చేయబడ్డాయి!' : 'Temple profile updated!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordDonation = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTemple) return;
    if (!smartUser) {
      onToast(isTe ? 'విరాళం నమోదు చేయడానికి సైన్ ఇన్ చేయండి.' : 'Please sign in to record a donation.', 'error');
      return;
    }
    const amt = Number(donAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      onToast(isTe ? 'సరైన మొత్తాన్ని నమోదు చేయండి.' : 'Enter a valid donation amount > 0.', 'error');
      return;
    }
    setBusy(true);
    try {
      const linkedFestival = activeEvents.find((ev) => ev.id === donFestivalId);
      const res = await recordTempleDonationTx(
        {
          templeId: selectedTemple.id,
          amount: amt,
          category: donCategory,
          date: donDate,
          paymentMethod: donMethod,
          donorName: donName,
          donorContact: donContact,
          donorConsentPublic: donConsent,
          paymentRef: donRef,
          festivalId: linkedFestival?.id,
          festivalName: linkedFestival?.name,
          remarks: donRemarks,
        },
        smartUser
      );
      setVerifiedReceipt(res.receipt);
      setReceiptModalOpen(true);
      setDonationOpen(false);
      setDonAmount('');
      setDonName('');
      setDonContact('');
      setDonConsent(false);
      setDonRef('');
      setDonRemarks('');
      setDonFestivalId('');
      onToast(isTe ? 'విరాళం నమోదైంది & రసీదు జారీ అయింది!' : 'Donation recorded and receipt generated!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to record donation', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitExpense = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTemple) return;
    if (!smartUser) {
      onToast(isTe ? 'ఖర్చు నమోదు చేయడానికి సైన్ ఇన్ చేయండి.' : 'Please sign in to submit an expense.', 'error');
      return;
    }
    const amt = Number(expAmount);
    if (!Number.isFinite(amt) || amt <= 0 || !expDesc.trim()) {
      onToast(isTe ? 'మొత్తం మరియు వివరణ తప్పనిసరి.' : 'Valid amount and description are required.', 'error');
      return;
    }
    setBusy(true);
    try {
      let billUrl = '';
      let billFileName = '';
      let billStoragePath = '';
      if (expBillFile) {
        const uploaded = await uploadTempleAsset(selectedTemple.id, expBillFile, 'invoices');
        billUrl = uploaded.url;
        billFileName = uploaded.fileName;
        billStoragePath = uploaded.path;
      }
      const linkedFestival = activeEvents.find((ev) => ev.id === expFestivalId);
      await submitTempleExpenseTx(
        {
          templeId: selectedTemple.id,
          category: expCategory,
          amount: amt,
          date: expDate,
          description: expDesc,
          vendorName: expVendor,
          billUrl,
          billFileName,
          billStoragePath,
          festivalId: linkedFestival?.id,
          festivalName: linkedFestival?.name,
          remarks: expRemarks,
        },
        smartUser
      );
      setExpenseOpen(false);
      setExpAmount('');
      setExpDesc('');
      setExpVendor('');
      setExpRemarks('');
      setExpFestivalId('');
      setExpBillFile(null);
      onToast(isTe ? 'ఖర్చు ఆమోదం కోసం సమర్పించబడింది!' : 'Expense submitted for approval!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Expense submission failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDecideExpense = async (exp: TempleExpense, decision: 'Approved' | 'Rejected') => {
    if (!selectedTemple || !smartUser) return;
    setBusy(true);
    try {
      await decideTempleExpenseTx(exp.id, selectedTemple.id, decision, '', smartUser);
      onToast(
        decision === 'Approved'
          ? isTe ? 'ఖర్చు ఆమోదించబడింది!' : 'Expense approved!'
          : isTe ? 'ఖర్చు తిరస్కరించబడింది.' : 'Expense rejected.',
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Action failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateMaintenance = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTemple || !mntTitle.trim()) return;
    if (!smartUser) {
      onToast(isTe ? 'మరమ్మతు అభ్యర్థనకు సైన్ ఇన్ చేయండి.' : 'Please sign in to submit a maintenance request.', 'error');
      return;
    }
    setBusy(true);
    try {
      const mediaUrls: string[] = [];
      if (mntFile) {
        const uploaded = await uploadTempleAsset(selectedTemple.id, mntFile, 'public');
        mediaUrls.push(uploaded.url);
      }
      await createTempleMaintenanceRequest(
        {
          templeId: selectedTemple.id,
          templeName: selectedTemple.name,
          title: mntTitle,
          description: mntDesc,
          mediaUrls,
          priority: mntPriority,
          estimatedCost: Math.max(0, Number(mntEstCost) || 0),
          submissionDate: new Date().toISOString().slice(0, 10),
          status: 'Submitted',
          completionPhotoUrls: [],
          submittedByUid: smartUser.uid,
          submittedByName: smartUser.displayName,
        },
        smartUser
      );
      setMaintenanceOpen(false);
      setMntTitle('');
      setMntDesc('');
      setMntEstCost('');
      setMntFile(null);
      onToast(isTe ? 'మరమ్మతు అభ్యర్థన నమోదైంది!' : 'Maintenance request submitted!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateMaintenance = async (e: FormEvent) => {
    e.preventDefault();
    if (!maintUpdateTarget || !selectedTemple || !smartUser) return;
    setBusy(true);
    try {
      const nextCompletion = [...(maintUpdateTarget.completionPhotoUrls || [])];
      if (mntUpdFile) {
        const uploaded = await uploadTempleAsset(selectedTemple.id, mntUpdFile, 'public');
        nextCompletion.push(uploaded.url);
      }
      const patch = {
        status: mntUpdStatus,
        assignedPerson: mntUpdPerson.trim(),
        actualCost: mntUpdCost ? Math.max(0, Number(mntUpdCost) || 0) : undefined,
        completionPhotoUrls: nextCompletion,
        resolutionRemarks: mntUpdRemarks.trim(),
      };
      await updateTempleMaintenanceStatus(
        maintUpdateTarget.id,
        selectedTemple.id,
        selectedTemple.name,
        patch,
        smartUser
      );
      setMaintUpdateTarget(null);
      setMntUpdFile(null);
      onToast(isTe ? 'స్థితి అప్‌డేట్ చేయబడింది!' : 'Maintenance status updated!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCommittee = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTemple || !comName.trim() || !smartUser) return;
    setBusy(true);
    try {
      await saveTempleCommitteeMember(
        {
          templeId: selectedTemple.id,
          name: comName,
          nameTe: comNameTe,
          designation: comDesig,
          responsibilities: comResp,
          linkedUid: comUid,
          isActive: true,
          publishPublic: comPublic,
          verified: true,
          permissions: comPerms,
        },
        { verifiedPhone: comPhone, verifiedEmail: comEmail },
        smartUser
      );
      setCommitteeOpen(false);
      setComName('');
      setComNameTe('');
      setComResp('');
      setComPhone('');
      setComEmail('');
      setComUid('');
      setComPerms({ ...DEFAULT_COMMITTEE_PERMISSIONS });
      onToast(isTe ? 'కమిటీ సభ్యుడు నమోదయ్యారు!' : 'Committee member registered!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTemple || !evtName.trim() || !smartUser) return;
    setBusy(true);
    try {
      let posterUrl = '';
      if (evtPosterFile) {
        const uploaded = await uploadTempleAsset(selectedTemple.id, evtPosterFile, 'public');
        posterUrl = uploaded.url;
      }
      await saveTempleEvent(
        {
          templeId: selectedTemple.id,
          templeName: selectedTemple.name,
          name: evtName,
          nameTe: evtNameTe,
          type: evtType,
          date: evtDate,
          startTime: evtStart,
          endTime: evtEnd,
          description: evtDesc,
          descriptionTe: evtDescTe,
          posterUrl,
          estimatedBudget: Math.max(0, Number(evtBudget) || 0),
          actualExpenditure: Math.max(0, Number(evtActual) || 0),
          donationsCollected: Math.max(0, Number(evtDonations) || 0),
          organizingCommittee: evtCommittee,
          status: evtStatus,
          notifyCitizens: evtNotify,
        },
        smartUser
      );
      setEventOpen(false);
      setEvtName('');
      setEvtNameTe('');
      setEvtDesc('');
      setEvtDescTe('');
      setEvtBudget('');
      setEvtActual('');
      setEvtDonations('');
      setEvtCommittee('');
      setEvtPosterFile(null);
      onToast(isTe ? 'ఉత్సవం / కార్యక్రమం సేవ్ అయింది!' : 'Festival / event saved!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  // Filtered per-temple collections
  const tDonations = useMemo(
    () => (selectedTempleId ? activeDonations.filter((d) => d.templeId === selectedTempleId) : []),
    [activeDonations, selectedTempleId]
  );
  const tExpenses = useMemo(
    () => (selectedTempleId ? activeExpenses.filter((e) => e.templeId === selectedTempleId) : []),
    [activeExpenses, selectedTempleId]
  );
  const tMaintenance = useMemo(
    () => (selectedTempleId ? activeMaintenance.filter((m) => m.templeId === selectedTempleId) : []),
    [activeMaintenance, selectedTempleId]
  );
  const tCommittee = useMemo(
    () => (selectedTempleId ? activeCommittee.filter((c) => c.templeId === selectedTempleId) : []),
    [activeCommittee, selectedTempleId]
  );
  const tEvents = useMemo(
    () => (selectedTempleId ? activeEvents.filter((ev) => ev.templeId === selectedTempleId) : []),
    [activeEvents, selectedTempleId]
  );

  // ========================================================================
  // Render: All Three Temples Overview Dashboard
  // ========================================================================
  if (!selectedTemple) {
    const today = new Date().toISOString().slice(0, 10);
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8 fade-in">
        {/* Accounting Separation Banner */}
        <div className="bg-[#FFF6EC] border border-[#F0CFA6] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#6B3A10]">
          <div className="flex items-start gap-2.5 max-w-3xl">
            <ShieldCheck className="w-4 h-4 text-[#B85D12] shrink-0 mt-0.5" />
            <span>
              <strong>{isTe ? 'స్వతంత్ర ఆలయ ఖాతాల నియమం: ' : 'Separate Temple Accounting: '}</strong>
              {isTe
                ? 'మూడు దేవాలయాల నిధులు ఒకదానితో ఒకటి గాని లేదా గ్రామ పంచాయతీ ప్రభుత్వ నిధులతో గాని కలపబడవు. ప్రతి ఆలయానికి ప్రత్యేక లెడ్జర్ మరియు రసీదులు ఉంటాయి.'
                : 'Each temple maintains an independent fund ledger. Temple accounts are never combined with each other or with Gram Panchayat government funds.'}
            </span>
          </div>
          {isRealAdmin && (
            <button
              type="button"
              disabled={busy}
              onClick={handleInitTemplesFirestore}
              className="px-3 py-1.5 rounded-lg bg-[#1B6B3A] text-white font-semibold hover:bg-[#14532D] cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {isTe ? 'Firestore లో 3 ఆలయాలు సిద్ధం చేయి' : 'Init 3 Temples in Firestore'}
            </button>
          )}
        </div>

        {/* Receipt Verification Bar */}
        <form
          onSubmit={handleVerifyReceipt}
          className="bg-white border border-[#DFE3D5] rounded-xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-[#162E21] shrink-0">
            <Receipt className="w-4 h-4 text-[#1B6B3A]" />
            <span>{isTe ? 'విరాళ రసీదు తనిఖీ' : 'Verify Donation Receipt'}</span>
          </div>
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#5C7065] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={verifyQuery}
              onChange={(e) => setVerifyQuery(e.target.value)}
              placeholder={isTe ? 'రసీదు నంబర్ నమోదు చేయండి (ఉదా: RCP-SHV-2026-...)' : 'Enter receipt number (e.g., RCP-SHV-2026-...)'}
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] text-xs font-mono uppercase focus:border-[#1B6B3A] outline-none"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#223B38] text-white text-xs font-semibold hover:bg-[#162E21] cursor-pointer whitespace-nowrap"
          >
            {isTe ? 'తనిఖీ చేయండి' : 'Verify Receipt'}
          </button>
        </form>

        {/* Three Independent Temple Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {perTempleSummaries.map(({ temple, summary }) => {
            const pendingMaint = activeMaintenance.filter(
              (m) => m.templeId === temple.id && !['Completed', 'Rejected'].includes(m.status)
            ).length;
            const upcomingFests = activeEvents
              .filter((e) => e.templeId === temple.id && e.status === 'Upcoming' && e.date >= today)
              .slice(0, 2);
            const recentCount =
              activeDonations.filter((d) => d.templeId === temple.id).length +
              activeExpenses.filter((e) => e.templeId === temple.id && e.approvalStatus === 'Approved').length;

            return (
              <article
                key={temple.id}
                className="bg-white border border-[#DFE3D5] rounded-xl overflow-hidden flex flex-col hover:border-[#1B6B3A] transition-colors"
              >
                <div className="relative aspect-[4/3] bg-[#EFF5EA] overflow-hidden">
                  <img
                    src={temple.photoURL}
                    alt={temple.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  {temple.isIllustrativePhoto && (
                    <div className="absolute bottom-2 left-2 right-2 text-[10px] text-white bg-[#162E21]/70 rounded px-2 py-0.5 truncate">
                      {isTe ? 'ప్రతినిధి చిత్రం · అడ్మిన్ మార్చవచ్చు' : 'Illustrative photo · Admin can replace'}
                    </div>
                  )}
                </div>

                <div className="p-5 flex-1 flex flex-col gap-4">
                  <div>
                    <div className="text-xs text-[#5C7065]">{isTe ? temple.deityTe : temple.deity}</div>
                    <h3 className="text-lg font-bold text-[#162E21] mt-0.5 leading-snug">
                      {isTe ? temple.nameTe : temple.name}
                    </h3>
                    <div className="text-xs text-[#455B50]">{isTe ? temple.name : temple.nameTe}</div>
                  </div>

                  {/* Independent Financial Figures */}
                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#ECEFE6] text-xs tabular-nums">
                    <div>
                      <div className="text-[11px] text-[#5C7065]">{isTe ? 'విరాళాలు' : 'Donations'}</div>
                      <div className="font-bold text-[#1B6B3A] mt-0.5">{fmtINR(summary.totalIncome)}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#5C7065]">{isTe ? 'ఖర్చులు' : 'Expenses'}</div>
                      <div className="font-bold text-[#8C3B2B] mt-0.5">{fmtINR(summary.totalExpenses)}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#5C7065]">{isTe ? 'నిల్వ' : 'Balance'}</div>
                      <div className="font-bold text-[#356E78] mt-0.5">{fmtINR(summary.availableBalance)}</div>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs text-[#455B50] pt-2 border-t border-[#ECEFE6]">
                    <div className="flex items-center justify-between">
                      <span>{isTe ? 'పెండింగ్ మరమ్మతులు' : 'Pending maintenance'}</span>
                      <span className="font-semibold text-[#162E21] tabular-nums">{pendingMaint}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>{isTe ? 'ధృవీకరించిన లావాదేవీలు' : 'Verified transactions'}</span>
                      <span className="font-semibold text-[#162E21] tabular-nums">{recentCount}</span>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="shrink-0">{isTe ? 'రాబోయే ఉత్సవం' : 'Upcoming festival'}</span>
                      <span className="font-medium text-[#D97724] text-right truncate">
                        {upcomingFests[0] ? `${upcomingFests[0].name} (${upcomingFests[0].date})` : isTe ? 'ఏదీ లేదు' : 'None yet'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTempleId(temple.id);
                      setSubTab('overview');
                    }}
                    className="mt-auto w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                  >
                    <span>{isTe ? 'ప్రత్యేక ఆలయ డ్యాష్‌బోర్డ్ తెరవండి' : 'Open Temple Dashboard'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {/* Village-Level Separate Accounts Overview Table */}
        <section className="bg-white border border-[#DFE3D5] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DFE3D5] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#162E21]">
                {isTe ? 'గ్రామ స్థాయి ఆలయ నిధుల సమగ్ర పట్టిక (ప్రతి ఆలయం వేరుగా)' : 'Village-Level Temple Overview (Strictly Separate Funds)'}
              </h3>
              <p className="text-xs text-[#5C7065] mt-0.5">
                {isTe
                  ? 'నిధుల మిశ్రమాన్ని నివారించేందుకు మూడు ఆలయాల నిల్వలు విడివిడిగానే చూపించబడతాయి.'
                  : 'Funds are intentionally listed per temple without pooling into a combined fund or mixing with Panchayat accounts.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] text-xs font-semibold text-[#162E21] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isTe ? 'ప్రింట్ / PDF' : 'Print / PDF'}</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FAF9F3] text-[#455B50] border-b border-[#DFE3D5]">
                <tr>
                  <th className="py-3 px-4 font-semibold">{isTe ? 'దేవాలయం' : 'Temple'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{isTe ? 'ప్రారంభ నిల్వ' : 'Opening'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{isTe ? 'విరాళాలు' : 'Donations'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{isTe ? 'ఇతర ఆదాయం' : 'Other Income'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{isTe ? 'ఆమోదించిన ఖర్చులు' : 'Approved Exp.'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{isTe ? 'పెండింగ్ ఖర్చులు' : 'Pending Exp.'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{isTe ? 'లభ్య నిల్వ' : 'Available Balance'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEFE6] tabular-nums">
                {perTempleSummaries.map(({ temple, summary }) => (
                  <tr key={temple.id} className="hover:bg-[#FAF9F3]">
                    <td className="py-3 px-4 font-semibold text-[#162E21] whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTempleId(temple.id);
                          setSubTab('finance');
                        }}
                        className="text-left hover:text-[#1B6B3A] hover:underline cursor-pointer"
                      >
                        {isTe ? temple.nameTe : temple.name}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right">{fmtINR(summary.openingBalance)}</td>
                    <td className="py-3 px-4 text-right text-[#1B6B3A] font-medium">{fmtINR(summary.totalDonations)}</td>
                    <td className="py-3 px-4 text-right">{fmtINR(summary.totalOtherIncome)}</td>
                    <td className="py-3 px-4 text-right text-[#8C3B2B] font-medium">{fmtINR(summary.totalExpenses)}</td>
                    <td className="py-3 px-4 text-right text-[#B85D12]">{fmtINR(summary.pendingExpenses)}</td>
                    <td className="py-3 px-4 text-right font-bold text-[#356E78]">{fmtINR(summary.availableBalance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <TempleReceiptModal
          open={receiptModalOpen}
          lang={lang}
          receipt={verifiedReceipt}
          temple={verifiedReceipt ? activeTemples.find((t) => t.id === verifiedReceipt.templeId) : null}
          onClose={() => setReceiptModalOpen(false)}
        />
      </div>
    );
  }

  // ========================================================================
  // Render: Individual Temple Management Dashboard
  // ========================================================================
  const summary = selectedSummary!;
  const isLowBalance =
    selectedTemple.lowBalanceAlertThreshold > 0 &&
    summary.availableBalance < selectedTemple.lowBalanceAlertThreshold;

  const subTabs: Array<{ id: TempleSubTab; label: string; Icon: typeof IndianRupee }> = [
    { id: 'overview', label: isTe ? 'ప్రొఫైల్' : 'Overview', Icon: ClipboardList },
    { id: 'finance', label: isTe ? 'నిధులు & చార్టులు' : 'Finances & Charts', Icon: IndianRupee },
    { id: 'maintenance', label: isTe ? 'మరమ్మతులు' : 'Maintenance', Icon: Wrench },
    { id: 'inventory', label: isTe ? 'సామగ్రి & సమావేశాలు' : 'Inventory & Meetings', Icon: Package },
    { id: 'committee', label: isTe ? 'కమిటీ' : 'Committee', Icon: Users },
    { id: 'events', label: isTe ? 'ఉత్సవాలు' : 'Festivals', Icon: Calendar },
    { id: 'audit', label: isTe ? 'ఆడిట్ & హెచ్చరికలు' : 'Audit & Alerts', Icon: ShieldCheck },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 fade-in">
      {/* Top Breadcrumb & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setSelectedTempleId(null)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1B6B3A] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{isTe ? 'అన్ని ఆలయాలకు తిరిగి వెళ్ళండి' : 'Back to All Temples'}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setReportsModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DFE3D5] bg-white hover:border-[#1B6B3A] text-xs font-semibold text-[#162E21] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#1B6B3A]" />
            <span>{isTe ? 'నివేదికలు (CSV/PDF)' : 'Reports (CSV/PDF)'}</span>
          </button>
          {perms?.canEditProfile && (
            <button
              type="button"
              onClick={openEditProfile}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#223B38] text-white text-xs font-semibold cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{isTe ? 'ప్రొఫైల్ సవరించండి' : 'Edit Profile'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Temple Hero Card */}
      <div className="bg-white border border-[#DFE3D5] rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
        <div className="md:col-span-4 relative bg-[#EFF5EA] min-h-[200px]">
          <img
            src={selectedTemple.photoURL}
            alt={selectedTemple.name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          {selectedTemple.isIllustrativePhoto && (
            <div className="absolute bottom-2 left-2 right-2 text-[10px] text-white bg-[#162E21]/70 rounded px-2 py-0.5 truncate">
              {isTe ? 'ప్రతినిధి చిత్రం · అడ్మిన్ మార్చవచ్చు' : 'Illustrative photo · Admin can replace'}
            </div>
          )}
        </div>
        <div className="md:col-span-8 p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div>
            <div className="text-xs text-[#D97724] font-semibold">
              {isTe ? selectedTemple.deityTe : selectedTemple.deity}
              <span aria-hidden="true"> · </span>
              {isTe ? 'స్వతంత్ర ఆలయ ఖాతా' : 'Independent Temple Account'}
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#1B6B3A] mt-0.5">
              {isTe ? selectedTemple.nameTe : selectedTemple.name}
            </h2>
            <div className="text-xs text-[#455B50] mt-0.5">
              {isTe ? selectedTemple.name : selectedTemple.nameTe}
            </div>
            <p className="text-xs sm:text-sm text-[#3E5549] mt-2 leading-relaxed">
              {isTe ? selectedTemple.descriptionTe : selectedTemple.description}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#ECEFE6] tabular-nums text-xs">
            <div>
              <div className="text-[#5C7065]">{isTe ? 'ప్రారంభ నిల్వ' : 'Opening Balance'}</div>
              <div className="text-base font-bold text-[#162E21]">{fmtINR(summary.openingBalance)}</div>
            </div>
            <div>
              <div className="text-[#5C7065]">{isTe ? 'మొత్తం ఆదాయం' : 'Total Income'}</div>
              <div className="text-base font-bold text-[#1B6B3A]">{fmtINR(summary.totalIncome)}</div>
            </div>
            <div>
              <div className="text-[#5C7065]">{isTe ? 'ఆమోదించిన ఖర్చులు' : 'Approved Expenses'}</div>
              <div className="text-base font-bold text-[#8C3B2B]">{fmtINR(summary.totalExpenses)}</div>
            </div>
            <div>
              <div className="text-[#5C7065]">{isTe ? 'లభ్య నిల్వ' : 'Available Balance'}</div>
              <div className={`text-base font-bold ${isLowBalance ? 'text-[#A62B22]' : 'text-[#356E78]'}`}>
                {fmtINR(summary.availableBalance)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {isLowBalance && (
        <div className="bg-[#FCEBE9] border border-[#E5B4AE] rounded-xl px-4 py-3 text-xs text-[#8C221A] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {isTe
              ? `తక్కువ నిధుల హెచ్చరిక: ప్రస్తుత నిల్వ (${fmtINR(summary.availableBalance)}) సెట్ చేసిన పరిమితి (${fmtINR(selectedTemple.lowBalanceAlertThreshold)}) కంటే తక్కువగా ఉంది.`
              : `Low balance alert: Available balance (${fmtINR(summary.availableBalance)}) is below the configured threshold (${fmtINR(selectedTemple.lowBalanceAlertThreshold)}).`}
          </span>
        </div>
      )}

      {/* Segmented Sub-Tab Navigation */}
      <div className="flex items-center gap-1 p-1 bg-[#EFEFE5] rounded-xl overflow-x-auto no-scrollbar">
        {subTabs.map(({ id, label, Icon }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                active ? 'bg-white text-[#1B6B3A] shadow-xs' : 'text-[#455B50] hover:text-[#162E21]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: OVERVIEW & VERIFIED PROFILE */}
      {subTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-[#DFE3D5] rounded-xl p-5 sm:p-6 space-y-4 text-xs sm:text-sm">
            <h3 className="text-base font-bold text-[#162E21]">
              {isTe ? 'ధృవీకరించిన ఆలయ వివరాలు' : 'Verified Temple Profile'}
            </h3>
            <dl className="divide-y divide-[#ECEFE6]">
              {[
                { label: isTe ? 'అధిష్ఠాన దైవం' : 'Deity', value: isTe ? selectedTemple.deityTe : selectedTemple.deity },
                {
                  label: isTe ? 'ఆలయ స్థలం / చిరునామా' : 'Location',
                  value: (isTe ? selectedTemple.locationTe || selectedTemple.location : selectedTemple.location) || (isTe ? 'అడ్మిన్ నమోదు చేయలేదు' : 'Not yet verified by Admin'),
                },
                {
                  label: isTe ? 'దర్శన సమయాలు' : 'Opening & Closing Timings',
                  value: (isTe ? selectedTemple.timingsTe || selectedTemple.timings : selectedTemple.timings) || (isTe ? 'అడ్మిన్ నమోదు చేయలేదు' : 'Not yet provided'),
                },
                {
                  label: isTe ? 'ధృవీకరించిన సంప్రదింపు' : 'Verified Contact',
                  value: selectedTemple.contactVerified || (isTe ? 'అందుబాటులో లేదు' : 'Not yet verified'),
                },
                {
                  label: isTe ? 'నిర్వహణ సమాచారం' : 'Maintenance Notes',
                  value: (isTe ? selectedTemple.maintenanceInfoTe || selectedTemple.maintenanceInfo : selectedTemple.maintenanceInfo) || (isTe ? 'నమోదు కాలేదు' : 'Not yet entered'),
                },
              ].map((row) => (
                <div key={row.label} className="py-3 grid grid-cols-1 sm:grid-cols-3 gap-1">
                  <dt className="text-xs font-medium text-[#5C7065]">{row.label}</dt>
                  <dd className="sm:col-span-2 text-xs sm:text-sm text-[#162E21]">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="lg:col-span-5 bg-white border border-[#DFE3D5] rounded-xl p-5 sm:p-6 space-y-4">
            <h3 className="text-base font-bold text-[#162E21]">
              {isTe ? 'విరాళ మార్గదర్శకాలు' : 'Donation Transparency Guidelines'}
            </h3>
            <p className="text-xs sm:text-sm text-[#455B50] leading-relaxed">
              {isTe ? selectedTemple.donationInstructionsTe : selectedTemple.donationInstructions}
            </p>
            <div className="bg-[#FAF9F3] border border-[#DFE3D5] rounded-lg p-3.5 text-xs text-[#455B50] leading-relaxed">
              {selectedTemple.taxExemptionVerified && selectedTemple.taxExemptionRef
                ? `${isTe ? 'ధృవీకరించిన పన్ను మినహాయింపు నమోదు: ' : 'Verified tax registration: '}${selectedTemple.taxExemptionRef}`
                : isTe
                  ? 'గమనిక: చట్టపరమైన నమోదు ధృవీకరించే వరకు ఈ పోర్టల్ పన్ను మినహాయింపు (80G) సర్టిఫికెట్లు జారీ చేయదు.'
                  : 'Note: Tax-exemption / 80G certificates are not claimed or issued unless legal registration is verified.'}
            </div>
            {perms?.canRecordDonations && (
              <button
                type="button"
                onClick={() => setDonationOpen(true)}
                className="w-full py-2.5 rounded-lg bg-[#1B6B3A] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
              >
                {isTe ? 'కొత్త విరాళం నమోదు చేయండి' : 'Record Verified Donation'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: FINANCES, BALANCE EQUATION, 5 CHARTS & LEDGERS */}
      {subTab === 'finance' && (
        <div className="space-y-6">
          {/* Equation & Action Bar */}
          <div className="bg-white border border-[#DFE3D5] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#162E21]">
                  {isTe ? 'స్వతంత్ర ఆర్థిక నివేదిక & సమీకరణం' : 'Independent Balance Calculation'}
                </h3>
                <p className="text-xs text-[#5C7065] mt-0.5 tabular-nums">
                  {isTe
                    ? `ముగింపు నిల్వ = ప్రారంభ నిల్వ (${fmtINR(summary.openingBalance)}) + మొత్తం ఆదాయం (${fmtINR(summary.totalIncome)}) - ఆమోదించిన ఖర్చులు (${fmtINR(summary.totalExpenses)}) = ${fmtINR(summary.availableBalance)}`
                    : `Closing Balance = Opening (${fmtINR(summary.openingBalance)}) + Total Income (${fmtINR(summary.totalIncome)}) - Approved Expenses (${fmtINR(summary.totalExpenses)}) = ${fmtINR(summary.availableBalance)}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {perms?.canRecordDonations && (
                  <button
                    type="button"
                    onClick={() => setDonationOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isTe ? 'విరాళం నమోదు' : 'Record Donation'}</span>
                  </button>
                )}
                {perms?.canSubmitExpenses && (
                  <button
                    type="button"
                    onClick={() => setExpenseOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D97724] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isTe ? 'ఖర్చు నమోదు' : 'Submit Expense'}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-3 border-t border-[#ECEFE6] text-xs tabular-nums">
              <div>
                <div className="text-[#5C7065]">{isTe ? 'విరాళాలు' : 'Donations'}</div>
                <div className="font-bold text-[#1B6B3A] mt-0.5">{fmtINR(summary.totalDonations)}</div>
              </div>
              <div>
                <div className="text-[#5C7065]">{isTe ? 'ఇతర ఆదాయం' : 'Other Income'}</div>
                <div className="font-bold text-[#162E21] mt-0.5">{fmtINR(summary.totalOtherIncome)}</div>
              </div>
              <div>
                <div className="text-[#5C7065]">{isTe ? 'పెండింగ్ ఖర్చులు' : 'Pending Exp.'}</div>
                <div className="font-bold text-[#B85D12] mt-0.5">{fmtINR(summary.pendingExpenses)}</div>
              </div>
              <div>
                <div className="text-[#5C7065]">{isTe ? 'ఈ నెల ఆదాయం' : 'Monthly Income'}</div>
                <div className="font-bold text-[#1B6B3A] mt-0.5">{fmtINR(summary.monthlyIncome)}</div>
              </div>
              <div>
                <div className="text-[#5C7065]">{isTe ? 'ఈ నెల ఖర్చు' : 'Monthly Exp.'}</div>
                <div className="font-bold text-[#8C3B2B] mt-0.5">{fmtINR(summary.monthlyExpense)}</div>
              </div>
              <div>
                <div className="text-[#5C7065]">{isTe ? 'వార్షిక ఆదాయం / ఖర్చు' : 'Yearly In / Out'}</div>
                <div className="font-bold text-[#162E21] mt-0.5">
                  {fmtINR(summary.yearlyIncome)} / {fmtINR(summary.yearlyExpense)}
                </div>
              </div>
            </div>
          </div>

          {/* Granularity Toggle & 5 Interactive Charts */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-bold text-[#162E21]">
              {isTe ? 'ఆర్థిక విశ్లేషణ గ్రాఫులు' : 'Interactive Financial Charts'}
            </h3>
            <div className="inline-flex p-1 bg-[#EFEFE5] rounded-lg text-xs">
              {(['monthly', 'quarterly', 'yearly'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setChartGranularity(g)}
                  className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                    chartGranularity === g ? 'bg-white text-[#1B6B3A] shadow-xs' : 'text-[#455B50]'
                  }`}
                >
                  {g === 'monthly'
                    ? isTe ? 'నెలవారీ' : 'Monthly'
                    : g === 'quarterly'
                      ? isTe ? 'త్రైమాసికం' : 'Quarterly'
                      : isTe ? 'వార్షిక' : 'Yearly'}
                </button>
              ))}
            </div>
          </div>

          <TempleCharts lang={lang} summary={summary} granularity={chartGranularity} />

          {/* Donations Ledger */}
          <section className="bg-white border border-[#DFE3D5] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DFE3D5] flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#162E21]">
                {isTe ? 'ఆలయ విరాళాల లెడ్జర్ (గోప్య దాత వివరాలు రక్షించబడతాయి)' : 'Temple Donations Ledger (Private Donor Info Protected)'}
              </h4>
              <span className="text-xs text-[#5C7065] tabular-nums">{tDonations.length}</span>
            </div>
            {tDonations.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5C7065]">
                {isTe ? 'ఇంకా విరాళాలు నమోదు కాలేదు.' : 'No donations recorded for this temple yet.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#FAF9F3] text-[#455B50] border-b border-[#DFE3D5]">
                    <tr>
                      <th className="py-2.5 px-4">{isTe ? 'తేదీ' : 'Date'}</th>
                      <th className="py-2.5 px-4">{isTe ? 'రసీదు నంబర్' : 'Receipt'}</th>
                      <th className="py-2.5 px-4">{isTe ? 'విభాగం' : 'Category'}</th>
                      <th className="py-2.5 px-4">{isTe ? 'దాత' : 'Donor (Public)'}</th>
                      <th className="py-2.5 px-4">{isTe ? 'చెల్లింపు' : 'Method'}</th>
                      <th className="py-2.5 px-4 text-right">{isTe ? 'మొత్తం' : 'Amount'}</th>
                      <th className="py-2.5 px-4 text-right">{isTe ? 'చర్య' : 'Receipt'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEFE6] tabular-nums">
                    {tDonations.map((d) => (
                      <tr key={d.id} className="hover:bg-[#FAF9F3]">
                        <td className="py-2.5 px-4 whitespace-nowrap">{d.date}</td>
                        <td className="py-2.5 px-4 font-mono text-[11px]">{d.receiptNumber}</td>
                        <td className="py-2.5 px-4">{d.category}</td>
                        <td className="py-2.5 px-4">{d.donorPublicLabel}</td>
                        <td className="py-2.5 px-4">{d.paymentMethod}</td>
                        <td className="py-2.5 px-4 text-right font-bold text-[#1B6B3A]">{fmtINR(d.amount)}</td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setVerifiedReceipt({
                                id: d.receiptNumber,
                                receiptNumber: d.receiptNumber,
                                donationId: d.id,
                                templeId: d.templeId,
                                templeName: selectedTemple.name,
                                templeNameTe: selectedTemple.nameTe,
                                date: d.date,
                                donorPublicLabel: d.donorPublicLabel,
                                amount: d.amount,
                                paymentMethod: d.paymentMethod,
                                purpose: d.category,
                                recordedByName: d.recordedByName,
                                taxExemptionVerified: selectedTemple.taxExemptionVerified,
                                taxExemptionNote:
                                  'Receipt acknowledges temple contribution only. Not a tax-exemption / 80G certificate unless legal registration is verified.',
                                verified: d.verified,
                              });
                              setReceiptModalOpen(true);
                            }}
                            className="text-[#1B6B3A] font-semibold hover:underline cursor-pointer"
                          >
                            {isTe ? 'చూడండి' : 'View'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Expenses Ledger (Distinguishing Approved vs Pending) */}
          <section className="bg-white border border-[#DFE3D5] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#DFE3D5] flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#162E21]">
                {isTe ? 'ఆలయ ఖర్చులు (ఆమోదం vs పెండింగ్)' : 'Temple Expenses (Verified vs Pending)'}
              </h4>
              <span className="text-xs text-[#5C7065] tabular-nums">{tExpenses.length}</span>
            </div>
            {tExpenses.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5C7065]">
                {isTe ? 'ఇంకా ఖర్చులు నమోదు కాలేదు.' : 'No expenses recorded for this temple yet.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#FAF9F3] text-[#455B50] border-b border-[#DFE3D5]">
                    <tr>
                      <th className="py-2.5 px-4">{isTe ? 'తేదీ' : 'Date'}</th>
                      <th className="py-2.5 px-4">{isTe ? 'విభాగం' : 'Category'}</th>
                      <th className="py-2.5 px-4">{isTe ? 'వివరణ / వెండార్' : 'Description / Vendor'}</th>
                      <th className="py-2.5 px-4">{isTe ? 'స్థితి' : 'Status'}</th>
                      <th className="py-2.5 px-4 text-right">{isTe ? 'మొత్తం' : 'Amount'}</th>
                      <th className="py-2.5 px-4 text-right">{isTe ? 'బిల్లు / ఆమోదం' : 'Bill / Action'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEFE6] tabular-nums">
                    {tExpenses.map((e) => (
                      <tr key={e.id} className="hover:bg-[#FAF9F3]">
                        <td className="py-2.5 px-4 whitespace-nowrap">{e.date}</td>
                        <td className="py-2.5 px-4">{e.category}</td>
                        <td className="py-2.5 px-4 max-w-xs">
                          <div className="font-medium text-[#162E21]">{e.description}</div>
                          {e.vendorName && <div className="text-[11px] text-[#5C7065]">{e.vendorName}</div>}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap font-semibold">
                          <span
                            className={
                              e.approvalStatus === 'Approved'
                                ? 'text-[#1B6B3A]'
                                : e.approvalStatus === 'Rejected'
                                  ? 'text-[#A62B22]'
                                  : 'text-[#B85D12]'
                            }
                          >
                            {e.approvalStatus}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-[#8C3B2B]">{fmtINR(e.amount)}</td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-2">
                          {e.billUrl && perms?.canViewFinance && (
                            <a
                              href={e.billUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#356E78] hover:underline"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              {isTe ? 'బిల్లు' : 'Bill'}
                            </a>
                          )}
                          {e.approvalStatus === 'Pending' && perms?.canApproveExpenses && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDecideExpense(e, 'Approved')}
                                className="inline-flex items-center gap-0.5 text-[#1B6B3A] font-semibold hover:underline cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {isTe ? 'ఆమోదం' : 'Approve'}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDecideExpense(e, 'Rejected')}
                                className="inline-flex items-center gap-0.5 text-[#A62B22] font-semibold hover:underline cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                {isTe ? 'తిరస్కరించు' : 'Reject'}
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUB-TAB 3: MAINTENANCE REQUESTS & HISTORY */}
      {subTab === 'maintenance' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#162E21]">
                {isTe ? 'మరమ్మతులు & నిర్వహణ చరిత్ర' : 'Maintenance Requests & History'}
              </h3>
              <p className="text-xs text-[#5C7065]">
                {isTe ? 'ప్రతి దశ మరియు పూర్తయిన ఫోటోల పూర్తి రికార్డు' : 'Track status from submission through completion proof'}
              </p>
            </div>
            {(perms?.canManageMaintenance || isAdminEffective || isSarpanchEffective) && (
              <button
                type="button"
                onClick={() => setMaintenanceOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isTe ? 'కొత్త అభ్యర్థన' : 'New Request'}</span>
              </button>
            )}
          </div>

          {tMaintenance.length === 0 ? (
            <div className="bg-white border border-[#DFE3D5] rounded-xl p-8 text-center text-xs text-[#5C7065]">
              {isTe ? 'ఈ ఆలయానికి ఇంకా మరమ్మతు అభ్యర్థనలు లేవు.' : 'No maintenance requests recorded yet for this temple.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {tMaintenance.map((m) => (
                <article key={m.id} className="bg-white border border-[#DFE3D5] rounded-xl p-5 space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-[#5C7065] tabular-nums">
                        {m.submissionDate} · {m.priority}
                      </div>
                      <h4 className="text-sm font-bold text-[#162E21] mt-0.5">{m.title}</h4>
                    </div>
                    <span className="font-semibold text-[#D97724] whitespace-nowrap">{m.status}</span>
                  </div>
                  <p className="text-[#455B50] leading-relaxed">{m.description}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[#5C7065] tabular-nums pt-2 border-t border-[#ECEFE6]">
                    <span>{isTe ? 'అంచనా:' : 'Est:'} {fmtINR(m.estimatedCost)}</span>
                    {m.actualCost !== undefined && (
                      <span>{isTe ? 'వాస్తవ ఖర్చు:' : 'Actual:'} {fmtINR(m.actualCost)}</span>
                    )}
                    {m.assignedPerson && <span>{m.assignedPerson}</span>}
                  </div>
                  {(m.mediaUrls?.length > 0 || m.completionPhotoUrls?.length > 0) && (
                    <div className="flex flex-wrap gap-2">
                      {m.mediaUrls?.map((u, i) => (
                        <img key={i} src={u} alt="Before" referrerPolicy="no-referrer" className="w-16 h-16 rounded-md object-cover border border-[#DFE3D5]" />
                      ))}
                      {m.completionPhotoUrls?.map((u, i) => (
                        <img key={`c-${i}`} src={u} alt="Completed" referrerPolicy="no-referrer" className="w-16 h-16 rounded-md object-cover border border-[#1B6B3A]" />
                      ))}
                    </div>
                  )}
                  {(perms?.canManageMaintenance || isAdminEffective || isSarpanchEffective) && (
                    <button
                      type="button"
                      onClick={() => {
                        setMaintUpdateTarget(m);
                        setMntUpdStatus(m.status);
                        setMntUpdPerson(m.assignedPerson || '');
                        setMntUpdCost(m.actualCost !== undefined ? String(m.actualCost) : '');
                        setMntUpdRemarks(m.resolutionRemarks || '');
                      }}
                      className="text-[#1B6B3A] font-semibold hover:underline cursor-pointer"
                    >
                      {isTe ? 'స్థితి / పూర్తయిన ఫోటో అప్‌డేట్' : 'Update Status / Proof'}
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 4: MANAGEMENT COMMITTEE */}
      {subTab === 'committee' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#162E21]">
                {isTe ? 'ఆలయ నిర్వహణ కమిటీ' : 'Temple Management Committee'}
              </h3>
              <p className="text-xs text-[#5C7065]">
                {isTe
                  ? 'ధృవీకరించిన సభ్యులు మాత్రమే నమోదు చేయబడతారు. సర్పంచ్ లేదా వార్డు సభ్యులు స్వయంచాలకంగా చేర్చబడరు.'
                  : 'Only verified members are listed. Sarpanch and Ward Members are never auto-assigned without explicit authorization.'}
              </p>
            </div>
            {perms?.canManageCommittee && (
              <button
                type="button"
                onClick={() => setCommitteeOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isTe ? 'సభ్యుడిని జోడించండి' : 'Register Member'}</span>
              </button>
            )}
          </div>

          {tCommittee.length === 0 ? (
            <div className="bg-white border border-[#DFE3D5] rounded-xl p-8 text-center text-xs text-[#5C7065]">
              {isTe
                ? 'ధృవీకరించిన కమిటీ సభ్యులు ఇంకా నమోదు కాలేదు. అడ్మిన్ నమోదు చేయవచ్చు.'
                : 'No verified committee members registered yet. Authorized administrators can add them.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {tCommittee.map((m) => (
                <article key={m.id} className="bg-white border border-[#DFE3D5] rounded-xl p-5 space-y-2 text-xs">
                  <div className="font-bold text-sm text-[#162E21]">{isTe ? m.nameTe || m.name : m.name}</div>
                  <div className="text-[#D97724] font-semibold">{m.designation}</div>
                  {m.responsibilities && <p className="text-[#455B50]">{m.responsibilities}</p>}
                  <div className="pt-2 border-t border-[#ECEFE6] flex flex-wrap gap-x-2 gap-y-1 text-[11px] text-[#5C7065]">
                    {m.permissions.canViewFinance && <span>View Finance</span>}
                    {m.permissions.canRecordDonations && <span>· Donations</span>}
                    {m.permissions.canSubmitExpenses && <span>· Submit Exp.</span>}
                    {m.permissions.canApproveExpenses && <span>· Approve Exp.</span>}
                    {m.permissions.canManageMaintenance && <span>· Maintenance</span>}
                    {m.permissions.canManageEvents && <span>· Events</span>}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 5: FESTIVALS & EVENTS */}
      {subTab === 'events' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#162E21]">
                {isTe ? 'ఉత్సవాలు & ధార్మిక కార్యక్రమాల క్యాలెండర్' : 'Festivals & Religious Events'}
              </h3>
              <p className="text-xs text-[#5C7065]">
                {isTe ? 'రాబోయే ఉత్సవాలు హోమ్‌పేజీలో కూడా కనిపిస్తాయి.' : 'Upcoming festivals also appear on the public homepage.'}
              </p>
            </div>
            {(perms?.canManageEvents || isAdminEffective) && (
              <button
                type="button"
                onClick={() => setEventOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D97724] text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isTe ? 'ఉత్సవం జోడించండి' : 'Add Festival / Event'}</span>
              </button>
            )}
          </div>

          {tEvents.length === 0 ? (
            <div className="bg-white border border-[#DFE3D5] rounded-xl p-8 text-center text-xs text-[#5C7065]">
              {isTe ? 'ఇంకా ఉత్సవాలు నమోదు కాలేదు.' : 'No festivals or events scheduled yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {tEvents.map((ev) => (
                <article key={ev.id} className="bg-white border border-[#DFE3D5] rounded-xl overflow-hidden flex flex-col">
                  {ev.posterUrl && (
                    <img src={ev.posterUrl} alt={ev.name} referrerPolicy="no-referrer" className="w-full h-40 object-cover" />
                  )}
                  <div className="p-5 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2 text-[#5C7065]">
                      <span>{ev.type}</span>
                      <span className="font-semibold text-[#1B6B3A]">{ev.status}</span>
                    </div>
                    <h4 className="text-base font-bold text-[#162E21]">{isTe ? ev.nameTe || ev.name : ev.name}</h4>
                    <div className="flex items-center gap-2 text-[#455B50] tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-[#D97724]" />
                      <span>{ev.date}</span>
                      {ev.startTime && (
                        <>
                          <Clock className="w-3.5 h-3.5 text-[#5C7065] ml-2" />
                          <span>{ev.startTime}{ev.endTime ? ` - ${ev.endTime}` : ''}</span>
                        </>
                      )}
                    </div>
                    {(ev.description || ev.descriptionTe) && (
                      <p className="text-[#455B50] leading-relaxed">
                        {isTe ? ev.descriptionTe || ev.description : ev.description}
                      </p>
                    )}
                    <div className="pt-2 border-t border-[#ECEFE6] grid grid-cols-3 gap-2 tabular-nums">
                      <div>
                        <div className="text-[11px] text-[#5C7065]">{isTe ? 'బడ్జెట్' : 'Budget'}</div>
                        <div className="font-semibold">{fmtINR(ev.estimatedBudget)}</div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#5C7065]">{isTe ? 'విరాళాలు' : 'Donations'}</div>
                        <div className="font-semibold text-[#1B6B3A]">{fmtINR(ev.donationsCollected)}</div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#5C7065]">{isTe ? 'ఖర్చు' : 'Spent'}</div>
                        <div className="font-semibold text-[#8C3B2B]">{fmtINR(ev.actualExpenditure)}</div>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB: INVENTORY & COMMITTEE MEETINGS */}
      {subTab === 'inventory' && (
        <TempleInventoryPanel
          lang={lang}
          templeId={selectedTemple.id}
          templeName={isTe ? selectedTemple.nameTe : selectedTemple.name}
          actor={smartUser}
          canManage={Boolean(isAdminEffective || perms?.canManageMaintenance || perms?.canManageEvents)}
          onToast={onToast}
        />
      )}

      {/* SUB-TAB 6: AUDIT TRAIL & NOTIFICATIONS */}
      {subTab === 'audit' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-[#DFE3D5] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#162E21]">{isTe ? 'మార్చలేని ఆడిట్ లాగ్' : 'Immutable Audit Trail'}</h3>
              <Lock className="w-4 h-4 text-[#5C7065]" />
            </div>
            {!perms?.canViewFinance ? (
              <div className="text-xs text-[#5C7065] py-4">
                {isTe ? 'ఆడిట్ రికార్డులు అడ్మిన్ మరియు అధికారిక కమిటీ సభ్యులకే పరిమితం.' : 'Audit history is restricted to authorized Admin and temple committee members.'}
              </div>
            ) : activeAuditLogs.filter((l) => l.templeId === selectedTemple.id).length === 0 ? (
              <div className="text-xs text-[#5C7065] py-4">{isTe ? 'ఇంకా ఆడిట్ ఎంట్రీలు లేవు.' : 'No audit entries recorded yet.'}</div>
            ) : (
              <ul className="divide-y divide-[#ECEFE6] text-xs max-h-96 overflow-y-auto">
                {activeAuditLogs
                  .filter((l) => l.templeId === selectedTemple.id)
                  .map((l) => (
                    <li key={l.id} className="py-2.5 space-y-0.5">
                      <div className="flex items-center justify-between gap-2 font-semibold text-[#162E21]">
                        <span>{l.action}</span>
                        <span className="text-[11px] font-normal text-[#5C7065] tabular-nums">
                          {l.createdAt?.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                      <div className="text-[#455B50]">{l.summary}</div>
                      <div className="text-[11px] text-[#5C7065]">{l.actorName} · {l.actorRole}</div>
                    </li>
                  ))}
              </ul>
            )}
          </div>

          <div className="bg-white border border-[#DFE3D5] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#162E21]">{isTe ? 'ఆలయ ప్రకటనలు & హెచ్చరికలు' : 'Temple Notifications & Alerts'}</h3>
            {templeNotifs.length === 0 ? (
              <div className="text-xs text-[#5C7065] py-4">{isTe ? 'ప్రస్తుతం నోటిఫికేషన్లు లేవు.' : 'No recent alerts for this temple.'}</div>
            ) : (
              <ul className="divide-y divide-[#ECEFE6] text-xs max-h-96 overflow-y-auto">
                {templeNotifs.map((n) => (
                  <li key={n.id} className="py-2.5 space-y-0.5">
                    <div className="font-semibold text-[#162E21]">{isTe ? n.titleTe || n.titleEn : n.titleEn}</div>
                    <div className="text-[#455B50]">{isTe ? n.bodyTe || n.bodyEn : n.bodyEn}</div>
                    <div className="text-[11px] text-[#5C7065] tabular-nums">{n.createdAt.slice(0, 16).replace('T', ' ')}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODALS */}
      {/* ================================================================= */}
      <Modal
        open={donationOpen}
        onClose={() => setDonationOpen(false)}
        title={isTe ? `${selectedTemple.nameTe} — విరాళం నమోదు` : `Record Donation — ${selectedTemple.name}`}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleRecordDonation} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'మొత్తం (₹) *' : 'Amount (₹) *'}</label>
              <input type="number" min="1" step="0.01" required value={donAmount} onChange={(e) => setDonAmount(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] tabular-nums" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'తేదీ *' : 'Date *'}</label>
              <input type="date" required value={donDate} onChange={(e) => setDonDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'విభాగం' : 'Category'}</label>
              <select value={donCategory} onChange={(e) => setDonCategory(e.target.value as DonationCategory)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]">
                {DONATION_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{isTe ? `${c.te} (${c.key})` : c.key}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'చెల్లింపు విధానం' : 'Payment Method'}</label>
              <select value={donMethod} onChange={(e) => setDonMethod(e.target.value as TemplePaymentMethod)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]">
                {PAYMENT_METHODS.map((m) => <option key={m.key} value={m.key}>{isTe ? `${m.te} (${m.key})` : m.key}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'దాత పేరు (ఐచ్ఛికం)' : 'Donor Name (Optional)'}</label>
              <input type="text" value={donName} onChange={(e) => setDonName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'సంప్రదింపు (గోప్యం)' : 'Contact (Private)'}</label>
              <input type="text" value={donContact} onChange={(e) => setDonContact(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
          </div>
          <label className="flex items-start gap-2 text-[#455B50] cursor-pointer">
            <input type="checkbox" checked={donConsent} onChange={(e) => setDonConsent(e.target.checked)} className="mt-0.5" />
            <span>{isTe ? 'దాత పేరును పబ్లిక్ రసీదులో ప్రదర్శించడానికి స్పష్టమైన అనుమతి ఉంది.' : 'Donor explicitly consented to display their name publicly (contact always stays private).'}</span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'UPI / బ్యాంకు రిఫరెన్స్' : 'Payment Ref (Private)'}</label>
              <input type="text" value={donRef} onChange={(e) => setDonRef(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'సంబంధిత ఉత్సవం' : 'Linked Festival'}</label>
              <select value={donFestivalId} onChange={(e) => setDonFestivalId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]">
                <option value="">{isTe ? 'ఏదీ లేదు' : 'None'}</option>
                {tEvents.map((ev) => <option key={ev.id} value={ev.id}>{ev.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'వ్యాఖ్యలు' : 'Remarks'}</label>
            <textarea rows={2} value={donRemarks} onChange={(e) => setDonRemarks(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
          </div>
          <button disabled={busy} type="submit" className="w-full py-2.5 rounded-lg bg-[#1B6B3A] text-white font-semibold cursor-pointer disabled:opacity-60">
            {isTe ? 'విరాళం సేవ్ & రసీదు జారీ చేయి' : 'Save Donation & Generate Receipt'}
          </button>
        </form>
      </Modal>

      <Modal
        open={expenseOpen}
        onClose={() => setExpenseOpen(false)}
        title={isTe ? `${selectedTemple.nameTe} — ఖర్చు నమోదు` : `Submit Expense — ${selectedTemple.name}`}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSubmitExpense} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'మొత్తం (₹) *' : 'Amount (₹) *'}</label>
              <input type="number" min="1" step="0.01" required value={expAmount} onChange={(e) => setExpAmount(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] tabular-nums" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'తేదీ *' : 'Date *'}</label>
              <input type="date" required value={expDate} onChange={(e) => setExpDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'ఖర్చు విభాగం' : 'Expense Category'}</label>
            <select value={expCategory} onChange={(e) => setExpCategory(e.target.value as TempleExpenseCategory)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]">
              {EXPENSE_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{isTe ? `${c.te} (${c.key})` : c.key}</option>)}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'వివరణ *' : 'Description *'}</label>
            <input type="text" required value={expDesc} onChange={(e) => setExpDesc(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'వెండార్ / గ్రహీత పేరు' : 'Vendor / Recipient'}</label>
              <input type="text" value={expVendor} onChange={(e) => setExpVendor(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'సంబంధిత ఉత్సవం' : 'Linked Festival'}</label>
              <select value={expFestivalId} onChange={(e) => setExpFestivalId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]">
                <option value="">{isTe ? 'ఏదీ లేదు' : 'None'}</option>
                {tEvents.map((ev) => <option key={ev.id} value={ev.id}>{ev.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'బిల్లు / ఇన్వాయిస్ అప్‌లోడ్ (రక్షిత నిల్వ)' : 'Bill / Invoice Attachment (Protected Storage)'}</label>
            <input type="file" accept="image/*,application/pdf" onChange={(e) => setExpBillFile(e.target.files?.[0] || null)} className="w-full text-[11px]" />
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'వ్యాఖ్యలు' : 'Remarks'}</label>
            <textarea rows={2} value={expRemarks} onChange={(e) => setExpRemarks(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
          </div>
          <button disabled={busy} type="submit" className="w-full py-2.5 rounded-lg bg-[#D97724] text-white font-semibold cursor-pointer disabled:opacity-60">
            {isTe ? 'ఆమోదం కోసం సమర్పించండి' : 'Submit Expense for Approval'}
          </button>
        </form>
      </Modal>

      <Modal
        open={maintenanceOpen}
        onClose={() => setMaintenanceOpen(false)}
        title={isTe ? 'మరమ్మతు అభ్యర్థన' : 'New Maintenance Request'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreateMaintenance} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'సమస్య శీర్షిక *' : 'Issue Title *'}</label>
            <input type="text" required value={mntTitle} onChange={(e) => setMntTitle(e.target.value)} placeholder={isTe ? 'ఉదా: పైకప్పు నీటి లీకేజ్' : 'e.g., Roof leakage'} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'వివరణ' : 'Detailed Description'}</label>
            <textarea rows={3} value={mntDesc} onChange={(e) => setMntDesc(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'ప్రాధాన్యత' : 'Priority'}</label>
              <select value={mntPriority} onChange={(e) => setMntPriority(e.target.value as MaintenancePriority)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]">
                {(['Low', 'Medium', 'High', 'Urgent'] as const).map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'అంచనా వ్యయం (₹)' : 'Estimated Cost (₹)'}</label>
              <input type="number" min="0" value={mntEstCost} onChange={(e) => setMntEstCost(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] tabular-nums" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'ఫోటో / వీడియో' : 'Photo or Video'}</label>
            <input type="file" accept="image/*,video/*" onChange={(e) => setMntFile(e.target.files?.[0] || null)} className="w-full text-[11px]" />
          </div>
          <button disabled={busy} type="submit" className="w-full py-2.5 rounded-lg bg-[#1B6B3A] text-white font-semibold cursor-pointer">
            {isTe ? 'సమర్పించండి' : 'Submit Request'}
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(maintUpdateTarget)}
        onClose={() => setMaintUpdateTarget(null)}
        title={isTe ? 'మరమ్మతు స్థితి అప్‌డేట్' : 'Update Maintenance Status'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleUpdateMaintenance} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'స్థితి' : 'Status'}</label>
            <select value={mntUpdStatus} onChange={(e) => setMntUpdStatus(e.target.value as MaintenanceStatus)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]">
              {MAINTENANCE_STATUSES.map((s) => <option key={s.key} value={s.key}>{isTe ? `${s.te} (${s.key})` : s.key}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'కేటాయించిన వ్యక్తి' : 'Assigned Person'}</label>
              <input type="text" value={mntUpdPerson} onChange={(e) => setMntUpdPerson(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'వాస్తవ వ్యయం (₹)' : 'Actual Cost (₹)'}</label>
              <input type="number" min="0" value={mntUpdCost} onChange={(e) => setMntUpdCost(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] tabular-nums" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'పూర్తయిన ఫోటో' : 'Completion Photo'}</label>
            <input type="file" accept="image/*" onChange={(e) => setMntUpdFile(e.target.files?.[0] || null)} className="w-full text-[11px]" />
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'వ్యాఖ్యలు' : 'Resolution Remarks'}</label>
            <textarea rows={2} value={mntUpdRemarks} onChange={(e) => setMntUpdRemarks(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
          </div>
          <button disabled={busy} type="submit" className="w-full py-2.5 rounded-lg bg-[#1B6B3A] text-white font-semibold cursor-pointer">
            {isTe ? 'అప్‌డేట్ సేవ్ చేయండి' : 'Save Update'}
          </button>
        </form>
      </Modal>

      <Modal
        open={committeeOpen}
        onClose={() => setCommitteeOpen(false)}
        title={isTe ? 'కమిటీ సభ్యుడిని నమోదు చేయండి' : 'Register Verified Committee Member'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveCommittee} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'పేరు (English) *' : 'Name (English) *'}</label>
              <input type="text" required value={comName} onChange={(e) => setComName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'పేరు (తెలుగు)' : 'Name (Telugu)'}</label>
              <input type="text" value={comNameTe} onChange={(e) => setComNameTe(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'హోదా' : 'Designation'}</label>
              <select value={comDesig} onChange={(e) => setComDesig(e.target.value as CommitteeDesignation)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]">
                {COMMITTEE_DESIGNATIONS.map((d) => <option key={d.key} value={d.key}>{isTe ? `${d.te} (${d.key})` : d.key}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'లింక్ చేసిన Firebase UID' : 'Linked Firebase UID'}</label>
              <input type="text" value={comUid} onChange={(e) => setComUid(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] font-mono text-[11px]" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'ధృవీకరించిన ఫోన్ (గోప్యం)' : 'Verified Phone (Private)'}</label>
              <input type="text" value={comPhone} onChange={(e) => setComPhone(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'ఇమెయిల్ (గోప్యం)' : 'Verified Email (Private)'}</label>
              <input type="email" value={comEmail} onChange={(e) => setComEmail(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'బాధ్యతలు' : 'Responsibilities'}</label>
            <input type="text" value={comResp} onChange={(e) => setComResp(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#ECEFE6]">
            {([
              ['canViewFinance', 'View Private Finance'],
              ['canRecordDonations', 'Record Donations'],
              ['canSubmitExpenses', 'Submit Expenses'],
              ['canApproveExpenses', 'Approve Expenses'],
              ['canManageMaintenance', 'Manage Maintenance'],
              ['canManageEvents', 'Manage Festivals'],
            ] as Array<[keyof TemplePermissions, string]>).map(([k, lbl]) => (
              <label key={k} className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={comPerms[k]} onChange={(e) => setComPerms((prev) => ({ ...prev, [k]: e.target.checked }))} />
                <span>{lbl}</span>
              </label>
            ))}
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={comPublic} onChange={(e) => setComPublic(e.target.checked)} />
            <span>{isTe ? 'పేరు మరియు హోదాను పబ్లిక్‌గా చూపించు (ఫోన్/ఇమెయిల్ ఎప్పుడూ గోప్యం)' : 'Show name & designation publicly (phone/email always stay private)'}</span>
          </label>
          <button disabled={busy} type="submit" className="w-full py-2.5 rounded-lg bg-[#1B6B3A] text-white font-semibold cursor-pointer">
            {isTe ? 'సభ్యుడిని సేవ్ చేయండి' : 'Save Committee Member'}
          </button>
        </form>
      </Modal>

      <Modal
        open={eventOpen}
        onClose={() => setEventOpen(false)}
        title={isTe ? 'ఉత్సవం / కార్యక్రమం నమోదు' : 'Add Festival or Event'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveEvent} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'పేరు (English) *' : 'Event Name (English) *'}</label>
              <input type="text" required value={evtName} onChange={(e) => setEvtName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'పేరు (తెలుగు)' : 'Event Name (Telugu)'}</label>
              <input type="text" value={evtNameTe} onChange={(e) => setEvtNameTe(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'రకం' : 'Type'}</label>
              <select value={evtType} onChange={(e) => setEvtType(e.target.value as TempleEventType)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]">
                {EVENT_TYPES.map((t) => <option key={t.key} value={t.key}>{isTe ? `${t.te} (${t.key})` : t.key}</option>)}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'స్థితి' : 'Status'}</label>
              <select value={evtStatus} onChange={(e) => setEvtStatus(e.target.value as TempleEventStatus)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]">
                {(['Upcoming', 'Ongoing', 'Completed', 'Cancelled'] as const).map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'తేదీ *' : 'Date *'}</label>
              <input type="date" required value={evtDate} onChange={(e) => setEvtDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'ప్రారంభ సమయం' : 'Start'}</label>
              <input type="time" value={evtStart} onChange={(e) => setEvtStart(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'ముగింపు' : 'End'}</label>
              <input type="time" value={evtEnd} onChange={(e) => setEvtEnd(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'అంచనా బడ్జెట్' : 'Est. Budget'}</label>
              <input type="number" min="0" value={evtBudget} onChange={(e) => setEvtBudget(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] tabular-nums" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'వాస్తవ ఖర్చు' : 'Actual Exp.'}</label>
              <input type="number" min="0" value={evtActual} onChange={(e) => setEvtActual(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] tabular-nums" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'సేకరించిన విరాళాలు' : 'Donations'}</label>
              <input type="number" min="0" value={evtDonations} onChange={(e) => setEvtDonations(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] tabular-nums" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'నిర్వహణ కమిటీ' : 'Organizing Committee'}</label>
            <input type="text" value={evtCommittee} onChange={(e) => setEvtCommittee(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'వివరణ (English)' : 'Description (English)'}</label>
            <textarea rows={2} value={evtDesc} onChange={(e) => setEvtDesc(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'వివరణ (తెలుగు)' : 'Description (Telugu)'}</label>
            <textarea rows={2} value={evtDescTe} onChange={(e) => setEvtDescTe(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'పోస్టర్ / ఫోటో' : 'Event Poster / Photo'}</label>
            <input type="file" accept="image/*" onChange={(e) => setEvtPosterFile(e.target.files?.[0] || null)} className="w-full text-[11px]" />
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={evtNotify} onChange={(e) => setEvtNotify(e.target.checked)} />
            <span>{isTe ? 'గ్రామస్తులకు ఈ ఉత్సవ ప్రకటనను పంపండి' : 'Send upcoming festival alert to interested citizens'}</span>
          </label>
          <button disabled={busy} type="submit" className="w-full py-2.5 rounded-lg bg-[#D97724] text-white font-semibold cursor-pointer">
            {isTe ? 'ఉత్సవం సేవ్ చేయండి' : 'Save Festival / Event'}
          </button>
        </form>
      </Modal>

      <Modal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title={isTe ? `${selectedTemple.nameTe} — ప్రొఫైల్ సవరణ` : `Edit Temple Profile — ${selectedTemple.name}`}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveProfile} className="space-y-3 text-xs">
          <div>
            <label className="inline-flex items-center gap-1.5 font-semibold mb-1">
              <Upload className="w-3.5 h-3.5" />
              <span>{isTe ? 'నిజమైన ఆలయ ఫోటో అప్‌లోడ్ చేయండి' : 'Replace with Verified Temple Photo'}</span>
            </label>
            <input type="file" accept="image/*" onChange={(e) => setProfPhotoFile(e.target.files?.[0] || null)} className="w-full text-[11px]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'ప్రారంభ నిల్వ (₹)' : 'Opening Balance (₹)'}</label>
              <input type="number" min="0" step="0.01" value={profOpening} onChange={(e) => setProfOpening(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] tabular-nums" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'తక్కువ నిల్వ హెచ్చరిక పరిమితి' : 'Low Balance Alert Threshold'}</label>
              <input type="number" min="0" value={profLowThreshold} onChange={(e) => setProfLowThreshold(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] tabular-nums" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'చిరునామా (EN)' : 'Verified Location (EN)'}</label>
              <input type="text" value={profLocation} onChange={(e) => setProfLocation(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'చిరునామా (TE)' : 'Verified Location (TE)'}</label>
              <input type="text" value={profLocationTe} onChange={(e) => setProfLocationTe(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'సమయాలు (EN)' : 'Timings (EN)'}</label>
              <input type="text" value={profTimings} onChange={(e) => setProfTimings(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{isTe ? 'సమయాలు (TE)' : 'Timings (TE)'}</label>
              <input type="text" value={profTimingsTe} onChange={(e) => setProfTimingsTe(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'ధృవీకరించిన సంప్రదింపు' : 'Verified Temple Contact'}</label>
            <input type="text" value={profContact} onChange={(e) => setProfContact(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'వివరణ (EN)' : 'Description (EN)'}</label>
            <textarea rows={2} value={profDesc} onChange={(e) => setProfDesc(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'వివరణ (TE)' : 'Description (TE)'}</label>
            <textarea rows={2} value={profDescTe} onChange={(e) => setProfDescTe(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
          </div>
          <div>
            <label className="block font-semibold mb-1">{isTe ? 'నిర్వహణ సమాచారం' : 'Maintenance Info'}</label>
            <textarea rows={2} value={profMaintInfo} onChange={(e) => setProfMaintInfo(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={profTaxVerified} onChange={(e) => setProfTaxVerified(e.target.checked)} />
            <span>{isTe ? 'చట్టపరమైన పన్ను మినహాయింపు (80G) నమోదు ధృవీకరించబడింది' : 'Legal tax-exemption (80G) registration verified'}</span>
          </label>
          {profTaxVerified && (
            <input type="text" value={profTaxRef} onChange={(e) => setProfTaxRef(e.target.value)} placeholder="Verified registration reference number" className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3]" />
          )}
          <button disabled={busy} type="submit" className="w-full py-2.5 rounded-lg bg-[#223B38] text-white font-semibold cursor-pointer">
            {isTe ? 'ప్రొఫైల్ సేవ్ చేయండి' : 'Save Temple Profile'}
          </button>
        </form>
      </Modal>

      <TempleReceiptModal
        open={receiptModalOpen}
        lang={lang}
        receipt={verifiedReceipt}
        temple={selectedTemple}
        onClose={() => setReceiptModalOpen(false)}
      />

      <TempleReportsModal
        open={reportsModalOpen}
        lang={lang}
        temple={selectedTemple}
        summary={summary}
        donations={tDonations}
        expenses={tExpenses}
        maintenance={tMaintenance}
        events={tEvents}
        onClose={() => setReportsModalOpen(false)}
      />
    </div>
  );
}

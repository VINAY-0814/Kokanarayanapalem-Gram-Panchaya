import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Phone, Clock, X, Camera } from 'lucide-react';
import portalSeed from './data/portalSeed.json';
import type {
  Announcement,
  Beneficiary,
  Disbursement,
  Lang,
  LedgerEntry,
  MeetingInput,
  MeetingRecord,
  PortalData,
  ProblemReport,
  PushService,
  SchemeApplication,
  SchemeApplicationStatus,
  SessionRole,
  TabId,
  TeFont,
  TextSize,
  ToastItem,
  WorkItem,
} from './types/portal';
import {
  computeFinancials,
  downloadLedgerCSV,
  fmtINR,
  runDuplicateAudit,
} from './utils/portalHelpers';
import {
  auth,
  signInWithGooglePopup,
  signOutFirebase,
  testFirestoreConnection,
} from './lib/firebase';
import {
  ensureUserProfile,
  isComplaintOverdue,
  markNotificationRead,
  runAutoSlaEscalation,
  submitRoutedComplaint,
  subscribeAnnouncements,
  subscribeComplaints,
  subscribeNotifications,
  subscribePolls,
  type SmartAnnouncement,
  type SmartComplaint,
  type SmartNotification,
  type SmartPoll,
  type SmartUserProfile,
} from './lib/firestoreService';
import {
  deleteOfflineDraft,
  listOfflineDrafts,
  type OfflineVoiceDraft,
} from './lib/offlineQueue';
import { uploadMediaFile } from './lib/smartApi';
import {
  appendMeetingInputInFirestore,
  fetchSchemeApplicationPrivate,
  migratePortalSeedToFirestore,
  saveBeneficiaryToFirestore,
  saveDisbursementToFirestore,
  saveLedgerEntryToFirestore,
  saveMeetingToFirestore,
  saveNoticeToFirestore,
  saveProblemToFirestore,
  saveReviewToFirestore,
  saveWorkToFirestore,
  submitSchemeApplicationToFirestore,
  subscribeUnifiedVillageData,
  updateMeetingMinutesInFirestore,
  updateProblemInFirestore,
  updateSchemeApplicationStatusInFirestore,
  updateWorkInFirestore,
} from './lib/villageStore';
import {
  playNotificationChime,
  showBrowserNotification,
} from './lib/smartData';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { HomePage } from './components/HomePage';
import { FundsPage } from './components/FundsPage';
import { SchemePage } from './components/SchemePage';
import { WardsPage } from './components/WardsPage';
import { ProblemsPage } from './components/ProblemsPage';
import { MeetingsPage } from './components/MeetingsPage';
import { DownloadsPage } from './components/DownloadsPage';
import { SettingsPage } from './components/SettingsPage';
import { LoginView } from './components/LoginView';
import { Modal } from './components/Modal';
import { ToastContainer } from './components/Toast';
import { ServiceIcon } from './components/ServiceIcon';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NotificationCenter } from './components/NotificationCenter';
import { VoiceComplaintModal } from './components/VoiceComplaintModal';
import { VoiceAssistantDrawer } from './components/VoiceAssistantDrawer';
import { RoleDashboards } from './components/RoleDashboards';
import { OfflineIndicator } from './components/OfflineIndicator';
import { WardQRPostersModal } from './components/WardQRPostersModal';
import { MobileBottomNav } from './components/MobileBottomNav';
import { WhatsAppShareModal, type ShareCardData } from './components/WhatsAppShareModal';
import { ServicesReceiptsPage } from './components/ServicesReceiptsPage';

const STORAGE_KEY = 'kokanarayanapalem_gp_portal_react_v1';
const SESSION_KEY = 'kokanarayanapalem_gp_session_v1';

const VALID_TABS: TabId[] = [
  'home',
  'funds',
  'scheme',
  'services',
  'wards',
  'problems',
  'dashboard',
  'meetings',
  'downloads',
  'settings',
  'login-public',
  'login-ward',
  'login-sarpanch',
];

function cloneSeed(): PortalData {
  return JSON.parse(JSON.stringify(portalSeed.defaultData)) as PortalData;
}

function loadInitialData(): PortalData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as PortalData;
  } catch {
    // ignore storage errors
  }
  return cloneSeed();
}

function loadInitialSession(): { verified: boolean; role: SessionRole } {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { role: SessionRole };
      if (parsed?.role) return { verified: true, role: parsed.role };
    }
  } catch {
    // ignore
  }
  return {
    verified: false,
    role: { type: 'public', ward: null, name: '', phone: '' },
  };
}

export default function App() {
  const [lang, setLang] = useState<Lang>('te');
  const [teFont, setTeFont] = useState<TeFont>('royal');
  const [textSize, setTextSize] = useState<TextSize>('md');
  const [tab, setTab] = useState<TabId>('home');
  const [data, setData] = useState<PortalData>(loadInitialData);
  const initialSession = useMemo(() => loadInitialSession(), []);
  const [sessionVerified, setSessionVerified] = useState(initialSession.verified);
  const [role, setRole] = useState<SessionRole>(initialSession.role);
  const [demoPreviewRole, setDemoPreviewRole] = useState<SessionRole | null>(null);
  const [fundsSearch, setFundsSearch] = useState('');
  const [openReportSignal, setOpenReportSignal] = useState(0);

  // Overlays
  const [activeService, setActiveService] = useState<PushService | null>(null);
  const [editNoticeOpen, setEditNoticeOpen] = useState(false);
  const [noticeDraftEn, setNoticeDraftEn] = useState('');
  const [noticeDraftTe, setNoticeDraftTe] = useState('');
  const [zoomPhoto, setZoomPhoto] = useState<{ src: string; caption: string } | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [bigTileMode, setBigTileMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('knp_big_tile_mode') === '1';
    } catch {
      return false;
    }
  });
  const [shareCard, setShareCard] = useState<ShareCardData | null>(null);

  // Smart Gram Panchayat (Firebase + AI Voice) State
  const [smartUser, setSmartUser] = useState<SmartUserProfile | null>(null);
  const [smartComplaints, setSmartComplaints] = useState<SmartComplaint[]>([]);
  const [smartNotifications, setSmartNotifications] = useState<SmartNotification[]>([]);
  const [smartAnnouncements, setSmartAnnouncements] = useState<SmartAnnouncement[]>([]);
  const [smartPolls, setSmartPolls] = useState<SmartPoll[]>([]);
  const [schemeApplications, setSchemeApplications] = useState<SchemeApplication[]>([]);
  const [offlineDrafts, setOfflineDrafts] = useState<OfflineVoiceDraft[]>([]);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrInitialWard, setQrInitialWard] = useState<number | undefined>(undefined);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [focusComplaintId, setFocusComplaintId] = useState<string | null>(null);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const firstNotifBatchRef = useRef(true);
  const slaRanRef = useRef(false);

  const isTe = lang === 'te';

  const t = useCallback(
    (key: string): string => {
      const dict = (portalSeed.I18N as Record<Lang, Record<string, string>>)[lang];
      const fallback = (portalSeed.I18N as Record<Lang, Record<string, string>>).en;
      return dict?.[key] ?? fallback?.[key] ?? key;
    },
    [lang]
  );

  const pushToast = useCallback((message: string, type: ToastItem['type'] = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3400);
  }, []);

  // Persist portal data
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // ignore quota
    }
  }, [data]);

  // Sync HTML attributes for fonts, text size, and language
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.setAttribute('data-te-font', teFont);
    document.documentElement.setAttribute('data-text-size', textSize);
  }, [lang, teFont, textSize]);

  // Remember preferred language
  useEffect(() => {
    try {
      const saved = localStorage.getItem('knp_lang');
      if (saved === 'en' || saved === 'te') setLang(saved);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('knp_lang', lang);
    } catch {
      // ignore
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem('knp_big_tile_mode', bigTileMode ? '1' : '0');
    } catch {
      // ignore
    }
  }, [bigTileMode]);

  const toggleBigTileMode = useCallback(() => {
    setBigTileMode((prev) => !prev);
  }, []);

  // Deep-link support for printable Ward QR posters: /?action=voice&ward=N
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('action') === 'voice') {
        const w = Number(params.get('ward'));
        if (Number.isInteger(w) && w >= 1 && w <= 8) {
          setQrInitialWard(w);
        }
        setVoiceModalOpen(true);
      }
    } catch {
      // ignore malformed URL
    }
  }, []);

  // Startup Firestore connectivity probe + unified real-time listeners
  useEffect(() => {
    testFirestoreConnection().catch(() => undefined);
    listOfflineDrafts().then(setOfflineDrafts).catch(() => undefined);

    const unsubComplaints = subscribeComplaints(setSmartComplaints);
    const unsubAnnouncements = subscribeAnnouncements(setSmartAnnouncements);
    const unsubPolls = subscribePolls(setSmartPolls);
    const unsubVillage = subscribeUnifiedVillageData({
      onMeta: (m) =>
        setData((prev) => ({
          ...prev,
          notice: m.notice ?? prev.notice,
          noticeTe: m.noticeTe ?? prev.noticeTe,
          meta: {
            ...prev.meta,
            openingBalance: m.openingBalance ?? prev.meta.openingBalance,
            lastUpdated: m.lastUpdated ?? prev.meta.lastUpdated,
          },
        })),
      onWards: (wards) => setData((prev) => ({ ...prev, wards })),
      onLedger: (ledger) => setData((prev) => ({ ...prev, ledger })),
      onBeneficiaries: (beneficiaries) => setData((prev) => ({ ...prev, beneficiaries })),
      onDisbursements: (disbursements) => setData((prev) => ({ ...prev, disbursements })),
      onWorks: (works) => setData((prev) => ({ ...prev, works })),
      onMeetings: (meetings) => setData((prev) => ({ ...prev, meetings })),
      onProblems: (problems) => setData((prev) => ({ ...prev, problems })),
      onReviews: (reviews) => setData((prev) => ({ ...prev, reviews })),
      onSchemeApplications: setSchemeApplications,
    });

    return () => {
      unsubComplaints();
      unsubAnnouncements();
      unsubPolls();
      unsubVillage();
    };
  }, []);

  // Firebase Auth listener (keeps legacy SessionRole in sync for existing pages)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setSmartUser(null);
        setSmartNotifications([]);
        firstNotifBatchRef.current = true;
        seenNotifIdsRef.current.clear();
        slaRanRef.current = false;
        return;
      }
      const isFbVerified = fbUser.emailVerified || Boolean(fbUser.phoneNumber);
      if (!isFbVerified) {
        // Leave profile unsynced until email verification completes (firestore.rules requires isVerified())
        setSmartUser(null);
        setSmartNotifications([]);
        return;
      }
      try {
        const profile = await ensureUserProfile(fbUser, lang);
        setDemoPreviewRole(null);
        setSmartUser(profile);
        if (['admin', 'sarpanch', 'secretary'].includes(profile.role)) {
          const syncedRole: SessionRole = {
            type: 'sarpanch',
            ward: null,
            name: profile.displayName,
            phone: fbUser.phoneNumber || '',
          };
          setRole(syncedRole);
          setSessionVerified(true);
        } else if (profile.role === 'ward_member' && profile.ward >= 1) {
          const syncedRole: SessionRole = {
            type: 'ward',
            ward: profile.ward,
            name: profile.displayName,
            phone: fbUser.phoneNumber || '',
          };
          setRole(syncedRole);
          setSessionVerified(true);
        } else {
          setRole({
            type: 'public',
            ward: profile.ward >= 1 ? profile.ward : null,
            name: profile.displayName,
            phone: fbUser.phoneNumber || '',
          });
          setSessionVerified(true);
        }
      } catch (err) {
        console.warn('Profile sync failed:', err);
      }
    });
    return () => unsub();
  }, [lang]);

  // Targeted real-time notifications listener
  useEffect(() => {
    if (!smartUser) return;
    const unsub = subscribeNotifications(smartUser, (items) => {
      setSmartNotifications(items);
      if (firstNotifBatchRef.current) {
        items.forEach((n) => seenNotifIdsRef.current.add(n.id));
        firstNotifBatchRef.current = false;
        return;
      }
      const brandNew = items.filter((n) => !seenNotifIdsRef.current.has(n.id));
      brandNew.forEach((n) => {
        seenNotifIdsRef.current.add(n.id);
        if (!n.read) {
          if (soundEnabled) playNotificationChime(n.priority === 'Emergency' || n.priority === 'High');
          showBrowserNotification(isTe ? n.titleTe : n.titleEn, isTe ? n.bodyTe : n.bodyEn, n.id);
        }
      });
    });
    return () => unsub();
  }, [smartUser, soundEnabled, isTe]);

  const handleSignInGoogle = useCallback(async () => {
    const fbUser = await signInWithGooglePopup();
    const profile = await ensureUserProfile(fbUser, lang);
    setSmartUser(profile);
    pushToast(
      isTe ? `స్వాగతం, ${profile.displayName}!` : `Welcome, ${profile.displayName}!`,
      'success'
    );
  }, [isTe, lang, pushToast]);

  const handlePhoneSignedIn = useCallback(async () => {
    if (!auth.currentUser) return;
    const profile = await ensureUserProfile(auth.currentUser, lang);
    setSmartUser(profile);
    pushToast(
      isTe ? `ఫోన్ OTP ధృవీకరణ విజయవంతం! స్వాగతం, ${profile.displayName}` : `Phone OTP verified! Welcome, ${profile.displayName}`,
      'success'
    );
  }, [isTe, lang, pushToast]);

  const handleEmailSignedIn = useCallback(async () => {
    const current = auth.currentUser;
    if (!current || !current.emailVerified) return;
    const profile = await ensureUserProfile(current, lang);
    setSmartUser(profile);
    pushToast(
      isTe ? `ఇమెయిల్ ధృవీకరణ విజయవంతం! స్వాగతం, ${profile.displayName}` : `Signed in! Welcome, ${profile.displayName}`,
      'success'
    );
  }, [isTe, lang, pushToast]);

  const refreshOfflineDrafts = useCallback(async () => {
    const list = await listOfflineDrafts();
    setOfflineDrafts(list);
  }, []);

  const handleRetryDraft = useCallback(
    async (draft: OfflineVoiceDraft) => {
      if (!smartUser) {
        pushToast(
          isTe ? 'డ్రాఫ్ట్ పంపడానికి ముందుగా సైన్ ఇన్ చేయండి.' : 'Please sign in first to send your offline draft.',
          'info'
        );
        return;
      }
      try {
        let audioMediaId: string | undefined;
        let audioUrl: string | undefined;
        let audioMimeType: string | undefined;
        if (draft.audioBlob) {
          const up = await uploadMediaFile(draft.audioBlob, draft.audioName || 'voice.webm', 'audio');
          audioMediaId = up.mediaId;
          audioUrl = up.storageBackend === 'firebase' ? up.url : undefined;
          audioMimeType = up.mimeType;
        }
        const photoMediaIds: string[] = [];
        const photoUrls: string[] = [];
        for (const p of draft.photoBlobs || []) {
          const up = await uploadMediaFile(p.blob, p.name, 'image');
          if (up.mediaId) photoMediaIds.push(up.mediaId);
          if (up.storageBackend === 'firebase') photoUrls.push(up.url);
        }
        let videoMediaId: string | undefined;
        let videoUrl: string | undefined;
        if (draft.videoBlob) {
          const up = await uploadMediaFile(draft.videoBlob.blob, draft.videoBlob.name, 'video');
          videoMediaId = up.mediaId;
          videoUrl = up.storageBackend === 'firebase' ? up.url : undefined;
        }
        const effectiveWard =
          smartUser.role === 'citizen' && smartUser.ward >= 1 && smartUser.ward <= 8
            ? smartUser.ward
            : draft.ward;
        const { complaintId } = await submitRoutedComplaint({
          user: smartUser,
          ward: effectiveWard,
          wardList: data.wards,
          category: draft.category,
          priority: draft.priority,
          slaHours: draft.slaHours,
          originalLang: draft.originalLang,
          descriptionTe: draft.descriptionTe,
          descriptionEn: draft.descriptionEn,
          isAnonymous: draft.isAnonymous,
          phone: draft.phone,
          exactLandmark: draft.exactLandmark,
          audioMediaId,
          audioUrl,
          audioMimeType,
          audioDurationSec: draft.audioDurationSec,
          photoMediaIds,
          photoUrls,
          videoMediaId,
          videoUrl,
        });
        await deleteOfflineDraft(draft.id);
        await refreshOfflineDrafts();
        pushToast(
          isTe ? `ఆఫ్‌లైన్ డ్రాఫ్ట్ ${complaintId} గా పంపబడింది!` : `Offline draft submitted as ${complaintId}!`,
          'success'
        );
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Unable to send offline draft yet.',
          'error'
        );
      }
    },
    [smartUser, data.wards, isTe, pushToast, refreshOfflineDrafts]
  );

  const handleDeleteDraft = useCallback(
    async (id: string) => {
      await deleteOfflineDraft(id);
      await refreshOfflineDrafts();
      pushToast(isTe ? 'ఆఫ్‌లైన్ డ్రాఫ్ట్ తొలగించబడింది.' : 'Offline draft deleted.', 'info');
    },
    [isTe, pushToast, refreshOfflineDrafts]
  );

  // Auto-retry offline drafts whenever connectivity returns
  useEffect(() => {
    const onOnline = async () => {
      if (!smartUser) return;
      const drafts = await listOfflineDrafts();
      for (const d of drafts) {
        await handleRetryDraft(d);
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [smartUser, handleRetryDraft]);

  // Automatic SLA escalation sweep for signed-in officials (cooldown guarded)
  useEffect(() => {
    if (!smartUser || !['admin', 'sarpanch', 'secretary'].includes(smartUser.role)) return;
    if (smartComplaints.length === 0) return;

    const runSweep = () => {
      runAutoSlaEscalation(smartComplaints, smartUser)
        .then((n) => {
          if (n > 0) {
            pushToast(
              isTe
                ? `ఆటో SLA అలర్ట్: గడువు ముగిసిన ${n} ఫిర్యాదులు ఎస్కలేట్ అయ్యాయి.`
                : `Auto SLA escalation triggered for ${n} overdue complaint(s).`,
              'info'
            );
          }
        })
        .catch(() => undefined);
    };

    if (!slaRanRef.current) {
      slaRanRef.current = true;
      runSweep();
    }
    const timer = window.setInterval(runSweep, 15 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [smartUser, smartComplaints, isTe, pushToast]);

  // Sync route hash
  useEffect(() => {
    const readHash = () => {
      const raw = window.location.hash.replace(/^#\/?/, '').trim() as TabId;
      if (VALID_TABS.includes(raw)) setTab(raw);
    };
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, []);

  const switchTab = useCallback((nextTab: TabId) => {
    setTab(nextTab);
    window.location.hash = `#/${nextTab}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const financials = useMemo(() => computeFinancials(data), [data]);

  const openNoticeShareCard = useCallback(() => {
    setShareCard({
      kind: 'notice',
      badgeTe: 'అత్యవసర గ్రామ సభ ప్రకటన',
      badgeEn: 'URGENT GRAM SABHA NOTICE',
      titleTe: 'గ్రామ ప్రజలకు ముఖ్య గమనిక',
      titleEn: 'Important Notice for Villagers',
      bodyTe: data.noticeTe || data.notice,
      bodyEn: data.notice,
      metaLineTe: `చివరి నవీకరణ: ${data.meta.lastUpdated}`,
      metaLineEn: `Last updated: ${data.meta.lastUpdated}`,
      filename: 'knp_gram_sabha_notice',
    });
  }, [data.notice, data.noticeTe, data.meta.lastUpdated]);

  const openFundsShareCard = useCallback(() => {
    setShareCard({
      kind: 'funds',
      badgeTe: 'గ్రామ పారదర్శకత నివేదిక',
      badgeEn: 'VILLAGE TRANSPARENCY SUMMARY',
      titleTe: 'గ్రామ పంచాయతీ నిధుల సారాంశం',
      titleEn: 'Panchayat Funds Snapshot',
      metaLineTe: `${data.ledger.length} బిల్లులు & లావాదేవీలు · ${data.meta.lastUpdated}`,
      metaLineEn: `${data.ledger.length} ledger entries · Updated ${data.meta.lastUpdated}`,
      stats: [
        { labelTe: 'మొత్తం అందుబాటు', labelEn: 'Total Available', value: fmtINR(financials.totalAvailable) },
        { labelTe: 'మొత్తం ఖర్చు', labelEn: 'Total Spent', value: fmtINR(financials.totalSpent) },
        { labelTe: 'ప్రస్తుత నిల్వ', labelEn: 'Remaining Balance', value: fmtINR(financials.remaining) },
        { labelTe: '₹3,000 సంక్షేమం', labelEn: '₹3,000 Welfare', value: fmtINR(financials.welfareSpent) },
      ],
      bodyTe:
        'కొకనారాయణపాలెం గ్రామ పంచాయతీ ప్రతి రూపాయి ఆదాయం మరియు ఖర్చు వివరాలు పారదర్శకంగా అందుబాటులో ఉన్నాయి.',
      bodyEn:
        'Every rupee received and spent by Kokanarayanapalem Gram Panchayat is published transparently on the village portal.',
      filename: 'knp_funds_summary',
    });
  }, [data.ledger.length, data.meta.lastUpdated, financials]);

  const openMeetingShareCard = useCallback((m: MeetingRecord) => {
    setShareCard({
      kind: 'meeting',
      badgeTe: m.type === 'gram_sabha' ? 'గ్రామ సభ సమావేశం' : `వార్డు ${m.ward} సమావేశం`,
      badgeEn: m.type === 'gram_sabha' ? 'GRAM SABHA MEETING' : `WARD ${m.ward} MEETING`,
      titleTe: m.titleTe || m.title,
      titleEn: m.title,
      metaLineTe: `${m.date} · ${m.time} · ${m.venueTe || m.venue}`,
      metaLineEn: `${m.date} · ${m.time} · ${m.venue}`,
      bodyTe: `ఎజెండా: ${m.agendaTe || m.agenda}`,
      bodyEn: `Agenda: ${m.agenda}`,
      filename: `knp_meeting_${m.id.toLowerCase()}`,
    });
  }, []);
  const audit = useMemo(
    () => runDuplicateAudit(data.beneficiaries, data.disbursements),
    [data.beneficiaries, data.disbursements]
  );

  const isOfficialSmart = Boolean(
    smartUser && ['admin', 'sarpanch', 'secretary'].includes(smartUser.role)
  );
  const isDemoSandbox = Boolean(demoPreviewRole && !smartUser);
  const uiVerified = sessionVerified || isDemoSandbox;

  const handleLogout = async () => {
    setSessionVerified(false);
    setDemoPreviewRole(null);
    setRole({ type: 'public', ward: null, name: '', phone: '' });
    if (auth.currentUser) {
      await signOutFirebase().catch(() => undefined);
    }
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    pushToast(isTe ? 'మీరు లాగ్ అవుట్ అయ్యారు.' : 'Signed out.', 'info');
    switchTab('home');
  };

  const handleGlobalSearch = (query: string) => {
    setFundsSearch(query);
    switchTab('funds');
  };

  const handleOpenReportProblem = () => {
    setOpenReportSignal((n) => n + 1);
    switchTab('problems');
  };

  const handleSaveNotice = (e: FormEvent) => {
    e.preventDefault();
    const nextEn = noticeDraftEn.trim() || data.notice;
    const nextTe = noticeDraftTe.trim() || data.noticeTe;
    setData((prev) => ({
      ...prev,
      notice: nextEn,
      noticeTe: nextTe,
      meta: { ...prev.meta, lastUpdated: new Date().toISOString().slice(0, 10) },
    }));
    if (isOfficialSmart) {
      saveNoticeToFirestore(nextEn, nextTe).catch(() => undefined);
    }
    setEditNoticeOpen(false);
    pushToast(isTe ? 'ప్రకటన నవీకరించబడింది!' : 'Notice updated!', 'success');
  };

  const handleSubmitReview = (name: string, stars: number, text: string) => {
    const roleLabel =
      sessionVerified && role.type === 'sarpanch'
        ? isTe ? 'సర్పంచ్' : 'Sarpanch'
        : sessionVerified && role.type === 'ward'
          ? isTe ? `వార్డు ${role.ward} సభ్యుడు` : `Ward ${role.ward} Member`
          : isTe ? 'ప్రజలు' : 'Citizen';

    const newReview = {
      id: `REV-${Date.now().toString().slice(-6)}`,
      name: name || role.name || (isTe ? 'గ్రామస్తుడు' : 'Villager'),
      role: roleLabel,
      stars,
      date: new Date().toISOString().slice(0, 10),
      text,
    };
    setData((prev) => ({
      ...prev,
      reviews: [newReview, ...prev.reviews],
    }));
    if (smartUser) {
      saveReviewToFirestore(newReview).catch(() => undefined);
    }
    pushToast(isTe ? 'మీ సమీక్ష నమోదైంది! ధన్యవాదాలు' : 'Thank you for your review!', 'success');
  };

  const handleSubmitSchemeApplication = async (app: SchemeApplication) => {
    if (isDemoSandbox) {
      const maskTail = (v: string, keep = 4) => {
        const s = (v || '').trim();
        if (s.length <= keep) return s ? `••••${s}` : '••••';
        return `${'•'.repeat(Math.min(6, Math.max(2, s.length - keep)))}${s.slice(-keep)}`;
      };
      const maskedDemoApp: SchemeApplication = {
        ...app,
        houseId: app.houseId ? maskTail(app.houseId, 2) : '••••',
        rationId: app.rationId ? maskTail(app.rationId, 4) : '••••',
        aadhaar4: 'XXXX',
        phone: app.phone ? maskTail(app.phone, 4) : '••••',
        date: app.date || new Date().toISOString().slice(0, 10),
      };
      setSchemeApplications((prev) => [maskedDemoApp, ...prev]);
      return;
    }
    await submitSchemeApplicationToFirestore(app);
  };

  const handleReviewSchemeApplication = async (
    app: SchemeApplication,
    status: SchemeApplicationStatus,
    note: string
  ) => {
    const reviewer = smartUser?.displayName || role.name || 'Sarpanch';
    if (isDemoSandbox) {
      setSchemeApplications((prev) =>
        prev.map((item) =>
          item.id === app.id
            ? {
                ...item,
                status,
                reviewerNote: note,
                reviewedBy: reviewer,
                updatedAt: new Date().toISOString().slice(0, 10),
              }
            : item
        )
      );
      if (status === 'Approved') {
        const alreadyExists = data.beneficiaries.some(
          (b) => b.name.toLowerCase() === app.name.toLowerCase() && b.ward === app.ward
        );
        if (!alreadyExists) {
          const nextId = `BEN-${String(data.beneficiaries.length + 1).padStart(3, '0')}`;
          const newBen: Beneficiary = {
            id: nextId,
            name: app.name,
            nameTe: app.nameTe || app.name,
            ward: app.ward,
            category: app.category,
            houseId: app.houseId || '••••',
            rationId: app.rationId || '••••',
            aadhaar4: 'XXXX',
            age: app.age,
            guardian: app.guardian || 'Self',
            guardianTe: (app.guardian || 'Self') === 'Self' ? 'స్వయం' : app.guardian,
            phone: app.phone || '••••',
            status: 'Active',
            verifiedBy: `${reviewer} (Demo)`,
          };
          handleAddBeneficiary(newBen);
        }
      }
      return;
    }

    await updateSchemeApplicationStatusInFirestore(app.id, status, note, reviewer);
    if (status === 'Approved') {
      const priv = await fetchSchemeApplicationPrivate(app.id);
      const rawHouseId = priv?.houseId || app.houseId;
      const rawRationId = priv?.rationId || app.rationId;
      const rawAadhaar4 = priv?.aadhaar4 || app.aadhaar4;
      const rawPhone = priv?.phone || app.phone;
      const rawGuardian = priv?.guardian || app.guardian || 'Self';

      const alreadyExists = data.beneficiaries.some(
        (b) => b.houseId.toUpperCase() === rawHouseId.toUpperCase()
      );
      if (!alreadyExists) {
        const nextId = `BEN-${String(data.beneficiaries.length + 1).padStart(3, '0')}`;
        const newBen: Beneficiary = {
          id: nextId,
          name: app.name,
          nameTe: app.nameTe || app.name,
          ward: app.ward,
          category: app.category,
          houseId: rawHouseId,
          rationId: rawRationId,
          aadhaar4: rawAadhaar4,
          age: app.age,
          guardian: rawGuardian,
          guardianTe: rawGuardian === 'Self' ? 'స్వయం' : rawGuardian,
          phone: rawPhone,
          status: 'Active',
          verifiedBy: reviewer,
        };
        handleAddBeneficiary(newBen);
      }
    }
  };

  const handleAddLedger = (entry: LedgerEntry) => {
    setData((prev) => ({
      ...prev,
      ledger: [entry, ...prev.ledger],
      meta: { ...prev.meta, lastUpdated: new Date().toISOString().slice(0, 10) },
    }));
    if (isOfficialSmart) saveLedgerEntryToFirestore(entry).catch(() => undefined);
  };

  const handleAddBeneficiary = (b: Beneficiary) => {
    setData((prev) => ({
      ...prev,
      beneficiaries: [b, ...prev.beneficiaries],
    }));
    if (isOfficialSmart) saveBeneficiaryToFirestore(b).catch(() => undefined);
  };

  const handleAddPayment = (d: Disbursement) => {
    setData((prev) => ({
      ...prev,
      disbursements: [d, ...prev.disbursements],
    }));
    if (isOfficialSmart) saveDisbursementToFirestore(d).catch(() => undefined);
  };

  const handleAddWork = (w: WorkItem) => {
    setData((prev) => ({
      ...prev,
      works: [w, ...prev.works],
    }));
    if (smartUser && (isOfficialSmart || smartUser.role === 'ward_member')) {
      saveWorkToFirestore(w).catch(() => undefined);
    }
  };

  const handleUpdateWork = (
    id: string,
    progress: number,
    spent: number,
    status: string,
    beforePhoto?: string | null,
    afterPhoto?: string | null
  ) => {
    setData((prev) => ({
      ...prev,
      works: prev.works.map((wk) =>
        wk.id === id
          ? {
              ...wk,
              progress,
              spent,
              status,
              beforePhoto: beforePhoto !== undefined ? beforePhoto : wk.beforePhoto,
              afterPhoto: afterPhoto !== undefined ? afterPhoto : wk.afterPhoto,
            }
          : wk
      ),
    }));
    if (smartUser && (isOfficialSmart || smartUser.role === 'ward_member')) {
      updateWorkInFirestore(id, progress, spent, status, beforePhoto, afterPhoto).catch(
        () => undefined
      );
    }
  };

  const handleAddProblem = (p: ProblemReport) => {
    setData((prev) => ({
      ...prev,
      problems: [p, ...prev.problems],
    }));
    if (smartUser) saveProblemToFirestore(p).catch(() => undefined);
  };

  const handleUpdateProblem = (
    id: string,
    status: string,
    note: string,
    resPhoto: string | null
  ) => {
    setData((prev) => ({
      ...prev,
      problems: prev.problems.map((p) =>
        p.id === id ? { ...p, status, note, noteTe: note, resPhoto } : p
      ),
    }));
    if (smartUser && (isOfficialSmart || smartUser.role === 'ward_member')) {
      updateProblemInFirestore(id, status, note, resPhoto).catch(() => undefined);
    }
  };

  const handleAddMeeting = (m: MeetingRecord) => {
    setData((prev) => ({
      ...prev,
      meetings: [m, ...prev.meetings],
    }));
    if (isOfficialSmart) saveMeetingToFirestore(m).catch(() => undefined);
  };

  const handleAddMeetingInput = (meetingId: string, input: MeetingInput) => {
    const target = data.meetings.find((m) => m.id === meetingId);
    setData((prev) => ({
      ...prev,
      meetings: prev.meetings.map((m) =>
        m.id === meetingId
          ? { ...m, inputs: [...(m.inputs || []), input] }
          : m
      ),
    }));
    if (smartUser && target && (isOfficialSmart || smartUser.role === 'ward_member')) {
      appendMeetingInputInFirestore(target, input).catch(() => undefined);
    }
  };

  const handleUpdateMinutes = (
    meetingId: string,
    decisions: string,
    attendance: string,
    status: string,
    decisionsTe?: string,
    attendanceTe?: string
  ) => {
    setData((prev) => ({
      ...prev,
      meetings: prev.meetings.map((m) =>
        m.id === meetingId
          ? {
              ...m,
              decisions,
              decisionsTe: decisionsTe ?? decisions,
              attendance,
              attendanceTe: attendanceTe ?? attendance,
              status,
            }
          : m
      ),
    }));
    if (isOfficialSmart) {
      updateMeetingMinutesInFirestore(
        meetingId,
        decisions,
        attendance,
        status,
        decisionsTe,
        attendanceTe
      ).catch(() => undefined);
    }
  };

  const handleAddAnnouncement = (a: Announcement) => {
    setData((prev) => ({
      ...prev,
      announcements: [a, ...prev.announcements],
    }));
  };

  const handleDeleteAnnouncement = (id: string) => {
    setData((prev) => ({
      ...prev,
      announcements: prev.announcements.filter((a) => a.id !== id),
    }));
    pushToast(isTe ? 'ప్రకటన తొలగించబడింది' : 'Announcement deleted', 'info');
  };

  const handleResetDemoData = () => {
    setData(cloneSeed());
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    pushToast(isTe ? 'డెమో డేటా రీసెట్ అయింది!' : 'Demo data restored!', 'success');
  };

  const cycleTextSize = () => {
    setTextSize((prev) => (prev === 'sm' ? 'md' : prev === 'md' ? 'lg' : 'sm'));
  };

  const isLoginTab =
    tab === 'login-public' || tab === 'login-ward' || tab === 'login-sarpanch';

  const readAloudPageText = useMemo(() => {
    if (isTe) {
      return `కోకనారాయణపాలెం స్మార్ట్ గ్రామ పంచాయతీ పోర్టల్. ప్రస్తుతం ${smartComplaints.length} వాయిస్ ఫిర్యాదులు నమోదయ్యాయి. మీ సమస్యను చెప్పడానికి నారింజ లేదా ఆకుపచ్చ మైక్ బటన్ నొక్కి తెలుగులో మాట్లాడండి. మీ వార్డు సభ్యుడు మరియు సర్పంచ్‌కు వెంటనే సమాచారం వెళుతుంది.`;
    }
    return `Welcome to Kokanarayanapalem Smart Gram Panchayat. There are ${smartComplaints.length} voice complaints tracked. Tap Speak Your Problem to record a complaint without typing; it routes automatically to your Ward Member and the Sarpanch.`;
  }, [isTe, smartComplaints.length]);

  return (
    <ErrorBoundary>
    <div className="min-h-screen flex flex-col bg-[#FAF9F3] text-[#162E21] pb-20 md:pb-0">
      <Navbar
        lang={lang}
        tab={tab}
        sessionVerified={sessionVerified}
        role={role}
        teFont={teFont}
        textSize={textSize}
        bigTileMode={bigTileMode}
        t={t}
        onSwitchTab={switchTab}
        onToggleLang={() => setLang((prev) => (prev === 'te' ? 'en' : 'te'))}
        onToggleBigTileMode={toggleBigTileMode}
        onChangeTeFont={setTeFont}
        onCycleTextSize={cycleTextSize}
        onLogout={handleLogout}
        onGlobalSearch={handleGlobalSearch}
        smartUserLabel={smartUser?.displayName}
        notificationBell={
          <NotificationCenter
            lang={lang}
            notifications={smartNotifications}
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled((s) => !s)}
            onMarkRead={(id) => markNotificationRead(id).catch(() => undefined)}
            onOpenComplaint={(cid) => {
              setFocusComplaintId(cid);
              switchTab('problems');
            }}
            onToast={pushToast}
          />
        }
      />

      {isDemoSandbox && demoPreviewRole && (
        <div className="bg-[#FFF6EC] border-b border-[#F0CFA6] px-4 py-2 text-xs text-[#6B3A10]">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">
              {demoPreviewRole.type === 'sarpanch'
                ? isTe
                  ? `డెమో శాండ్‌బాక్స్: సర్పంచ్ (${demoPreviewRole.name}) · అన్ని ఫీచర్లు స్థానికంగా పనిచేస్తాయి (లైవ్ DB మార్పులు & ప్రైవేట్ PII రక్షించబడతాయి).`
                  : `Demo Sandbox: Sarpanch (${demoPreviewRole.name}) · All features interactive locally (live DB writes & real citizen PII remain protected).`
                : demoPreviewRole.type === 'ward'
                  ? isTe
                    ? `డెమో శాండ్‌బాక్స్: వార్డు ${demoPreviewRole.ward} సభ్యుడు (${demoPreviewRole.name}) · అన్ని ఫీచర్లు స్థానికంగా పనిచేస్తాయి.`
                    : `Demo Sandbox: Ward ${demoPreviewRole.ward} Member (${demoPreviewRole.name}) · All features interactive locally (no live DB writes).`
                  : isTe
                    ? `డెమో శాండ్‌బాక్స్: ప్రజలు / గ్రామస్తుడు (${demoPreviewRole.name}) · అన్ని ఫీచర్లు స్థానికంగా పనిచేస్తాయి.`
                    : `Demo Sandbox: Public Villager (${demoPreviewRole.name}) · All features interactive locally (no live DB writes).`}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => switchTab('login-public')}
                className="px-2.5 py-1 rounded-lg bg-[#1B6B3A] text-white font-bold cursor-pointer"
              >
                {isTe ? 'రియల్ సైన్ ఇన్' : 'Real Sign In'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDemoPreviewRole(null);
                  setRole({ type: 'public', ward: null, name: '', phone: '' });
                  pushToast(isTe ? 'డెమో శాండ్‌బాక్స్ ముగిసింది.' : 'Exited demo sandbox.', 'info');
                }}
                className="px-2.5 py-1 rounded-lg border border-[#E6B882] bg-white text-[#6B3A10] font-semibold cursor-pointer"
              >
                {isTe ? 'శాండ్‌బాక్స్ ముగించండి' : 'Exit Sandbox'}
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 w-full">
        {isLoginTab ? (
          <LoginView
            mode={tab}
            lang={lang}
            data={data}
            onSwitchMode={switchTab}
            onSignInGoogle={handleSignInGoogle}
            onPhoneSignedIn={handlePhoneSignedIn}
            onEmailSignedIn={handleEmailSignedIn}
            onEnterDemoRole={(nextDemo) => {
              setDemoPreviewRole(nextDemo);
              setRole(nextDemo);
              pushToast(
                nextDemo.type === 'sarpanch'
                  ? isTe
                    ? 'సర్పంచ్ డెమో శాండ్‌బాక్స్ తెరవబడింది (స్థానికంగా అన్ని ఫీచర్లు).'
                    : 'Opened Sarpanch demo sandbox (all features local).'
                  : nextDemo.type === 'ward'
                    ? isTe
                      ? `వార్డు ${nextDemo.ward} సభ్యుడి డెమో శాండ్‌బాక్స్ తెరవబడింది (స్థానికంగా అన్ని ఫీచర్లు).`
                      : `Opened Ward ${nextDemo.ward} Member demo sandbox (all features local).`
                    : isTe
                      ? 'గ్రామస్తుడి డెమో శాండ్‌బాక్స్ తెరవబడింది (స్థానికంగా అన్ని ఫీచర్లు).'
                      : 'Opened Public Villager demo sandbox (all features local).',
                'success'
              );
              switchTab(nextDemo.type === 'public' ? 'home' : 'dashboard');
            }}
            onToast={pushToast}
          />
        ) : tab === 'funds' ? (
          <FundsPage
            lang={lang}
            data={data}
            financials={financials}
            role={role}
            sessionVerified={uiVerified}
            initialSearch={fundsSearch}
            t={t}
            onAddLedger={handleAddLedger}
            onZoomPhoto={(src, caption) => setZoomPhoto({ src, caption })}
            onShareFundsSummary={openFundsShareCard}
            onToast={pushToast}
          />
        ) : tab === 'scheme' ? (
          <SchemePage
            lang={lang}
            data={data}
            audit={audit}
            role={role}
            sessionVerified={sessionVerified}
            isDemoSandbox={isDemoSandbox}
            smartUser={smartUser}
            schemeApplications={schemeApplications}
            onAddBeneficiary={handleAddBeneficiary}
            onAddPayment={handleAddPayment}
            onSubmitApplication={handleSubmitSchemeApplication}
            onReviewApplication={handleReviewSchemeApplication}
            onToast={pushToast}
          />
        ) : tab === 'services' ? (
          <ServicesReceiptsPage
            lang={lang}
            wards={data.wards}
            role={role}
            sessionVerified={sessionVerified}
            isDemoSandbox={isDemoSandbox}
            onToast={pushToast}
          />
        ) : tab === 'wards' ? (
          <WardsPage
            lang={lang}
            data={data}
            financials={financials}
            role={role}
            sessionVerified={uiVerified}
            isDemoSandbox={isDemoSandbox}
            onAddWork={handleAddWork}
            onUpdateWork={handleUpdateWork}
            onZoomPhoto={(src, caption) => setZoomPhoto({ src, caption })}
            onToast={pushToast}
          />
        ) : tab === 'dashboard' ? (
          <RoleDashboards
            lang={lang}
            wards={data.wards}
            complaints={smartComplaints}
            beneficiaries={data.beneficiaries}
            existingLedgerIds={data.ledger.map((l) => l.id)}
            user={smartUser}
            demoPreviewRole={demoPreviewRole}
            onDemoUpdateComplaint={(complaintId, patch) =>
              setSmartComplaints((prev) =>
                prev.map((c) => (c.complaintId === complaintId ? { ...c, ...patch } : c))
              )
            }
            onDemoImportBeneficiaries={(items) =>
              setData((prev) => {
                const existing = new Set(prev.beneficiaries.map((b) => b.id));
                const fresh = items
                  .filter((b) => !existing.has(b.id))
                  .map((b) => ({
                    ...b,
                    aadhaar4: 'XXXX',
                    phone: b.phone ? '••••' : b.phone,
                    rationId: b.rationId ? '••••' : b.rationId,
                  }));
                return {
                  ...prev,
                  beneficiaries: [...fresh, ...prev.beneficiaries],
                };
              })
            }
            onDemoImportLedger={(entries) =>
              setData((prev) => {
                const existing = new Set(prev.ledger.map((l) => l.id));
                const fresh = entries.filter((l) => !existing.has(l.id));
                return {
                  ...prev,
                  ledger: [...fresh, ...prev.ledger],
                  meta: { ...prev.meta, lastUpdated: new Date().toISOString().slice(0, 10) },
                };
              })
            }
            onDemoVerifyBeneficiaries={(ids, status) =>
              setData((prev) => ({
                ...prev,
                beneficiaries: prev.beneficiaries.map((b) =>
                  ids.includes(b.id)
                    ? { ...b, status, verifiedBy: `${role.name || 'Sarpanch'} (Demo)` }
                    : b
                ),
              }))
            }
            onSignInGoogle={handleSignInGoogle}
            onOpenVoiceComplaint={() => setVoiceModalOpen(true)}
            onMigrateSeedToFirestore={() => migratePortalSeedToFirestore(cloneSeed())}
            onRunSlaSweep={async () => {
              if (smartUser) {
                return runAutoSlaEscalation(smartComplaints, smartUser);
              }
              if (isDemoSandbox) {
                const now = Date.now();
                const overdueIds = smartComplaints
                  .filter((c) => isComplaintOverdue(c) && (c.escalatedCount || 0) < 5)
                  .slice(0, 5)
                  .map((c) => c.complaintId);
                if (overdueIds.length > 0) {
                  setSmartComplaints((prev) =>
                    prev.map((c) =>
                      overdueIds.includes(c.complaintId)
                        ? {
                            ...c,
                            escalatedCount: (c.escalatedCount || 0) + 1,
                            lastEscalatedMs: now,
                            priority: 'Emergency' as const,
                          }
                        : c
                    )
                  );
                }
                return overdueIds.length;
              }
              return 0;
            }}
            onOpenQRPosters={() => setQrModalOpen(true)}
            onToast={pushToast}
          />
        ) : tab === 'problems' ? (
          <ProblemsPage
            lang={lang}
            data={data}
            role={role}
            sessionVerified={sessionVerified}
            isDemoSandbox={isDemoSandbox}
            openReportSignal={openReportSignal}
            onConsumeReportSignal={() => setOpenReportSignal(0)}
            onAddProblem={handleAddProblem}
            onUpdateProblem={handleUpdateProblem}
            onZoomPhoto={(src, caption) => setZoomPhoto({ src, caption })}
            onToast={pushToast}
            smartComplaints={smartComplaints}
            smartUser={smartUser}
            offlineDrafts={offlineDrafts}
            onRetryDraft={handleRetryDraft}
            onDeleteDraft={handleDeleteDraft}
            onOpenVoiceComplaint={() => setVoiceModalOpen(true)}
            focusComplaintId={focusComplaintId}
          />
        ) : tab === 'meetings' ? (
          <MeetingsPage
            lang={lang}
            data={data}
            role={role}
            sessionVerified={uiVerified}
            onAddMeeting={handleAddMeeting}
            onAddInput={handleAddMeetingInput}
            onUpdateMinutes={handleUpdateMinutes}
            onToast={pushToast}
            onShareMeeting={openMeetingShareCard}
            smartUser={smartUser}
            smartAnnouncements={smartAnnouncements}
            smartPolls={smartPolls}
            onSignInGoogle={handleSignInGoogle}
          />
        ) : tab === 'downloads' ? (
          <DownloadsPage
            lang={lang}
            data={data}
            financials={financials}
            complaints={smartComplaints}
            role={role}
            sessionVerified={sessionVerified}
            isDemoSandbox={isDemoSandbox}
            smartUser={smartUser}
            onSwitchTab={switchTab}
            onToast={pushToast}
          />
        ) : tab === 'settings' ? (
          <SettingsPage
            lang={lang}
            teFont={teFont}
            textSize={textSize}
            data={data}
            role={role}
            sessionVerified={uiVerified}
            smartUser={smartUser}
            smartAnnouncements={smartAnnouncements}
            onToggleLang={() => setLang((prev) => (prev === 'te' ? 'en' : 'te'))}
            onChangeTeFont={setTeFont}
            onChangeTextSize={setTextSize}
            onAddAnnouncement={handleAddAnnouncement}
            onDeleteAnnouncement={handleDeleteAnnouncement}
            onResetDemoData={handleResetDemoData}
            onSwitchTab={switchTab}
            onLogout={handleLogout}
            onToast={pushToast}
          />
        ) : (
          <HomePage
            lang={lang}
            data={data}
            financials={financials}
            audit={audit}
            role={role}
            sessionVerified={uiVerified}
            t={t}
            onSwitchTab={switchTab}
            onOpenService={(svc) => {
              if (svc.key === 'report') {
                handleOpenReportProblem();
              } else if (svc.key === 'scheme') {
                switchTab('scheme');
              } else {
                setActiveService(svc);
              }
            }}
            onOpenEditNotice={() => {
              setNoticeDraftEn(data.notice);
              setNoticeDraftTe(data.noticeTe);
              setEditNoticeOpen(true);
            }}
            onOpenReportProblem={handleOpenReportProblem}
            onOpenVoiceComplaint={() => setVoiceModalOpen(true)}
            onDownloadLedgerCSV={() => {
              downloadLedgerCSV(data);
              pushToast(isTe ? 'లెడ్జర్ CSV డౌన్‌లోడ్ అయింది' : 'Ledger CSV downloaded', 'success');
            }}
            onSubmitReview={handleSubmitReview}
            bigTileMode={bigTileMode}
            onToggleBigTileMode={toggleBigTileMode}
            onShareNotice={openNoticeShareCard}
          />
        )}
      </main>

      <Footer
        lang={lang}
        lastUpdated={data.meta.lastUpdated}
        onSwitchTab={switchTab}
        onDownloadLedger={() => {
          downloadLedgerCSV(data);
          pushToast(isTe ? 'లెడ్జర్ CSV డౌన్‌లోడ్ అయింది' : 'Ledger CSV downloaded', 'success');
        }}
      />

      {/* Push Service Detail Modal */}
      <Modal
        open={!!activeService}
        onClose={() => setActiveService(null)}
        title={activeService ? (isTe ? activeService.titleTe : activeService.titleEn) : ''}
        subtitle={activeService ? (isTe ? activeService.statusTe : activeService.statusEn) : ''}
      >
        {activeService && (
          <div className="space-y-4 text-sm">
            <div className="flex items-start gap-3 bg-[#EFF5EA] border border-[#CFE0C7] rounded-xl p-4">
              <div className="w-10 h-10 rounded-lg bg-[#1B6B3A] text-white flex items-center justify-center shrink-0">
                <ServiceIcon serviceKey={activeService.key} className="w-5 h-5" />
              </div>
              <p className="text-[#162E21] leading-relaxed">
                {isTe ? activeService.detailsTe : activeService.details}
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[#FAF9F3] border border-[#DFE3D5] flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-[#D97724] shrink-0" />
                <div>
                  <div className="text-[#667B70]">{isTe ? 'సమయం' : 'Timings'}</div>
                  <div className="font-semibold text-[#162E21]">
                    {isTe ? activeService.timingTe : activeService.timing}
                  </div>
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#FAF9F3] border border-[#DFE3D5] flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#1B6B3A] shrink-0" />
                <div>
                  <div className="text-[#667B70]">{isTe ? 'సంప్రదింపు' : 'Contact'}</div>
                  <div className="font-semibold text-[#162E21]">
                    {isTe ? activeService.contactTe : activeService.contact}
                  </div>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setActiveService(null);
                  handleOpenReportProblem();
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D97724] hover:bg-[#B85D12] text-white text-xs font-semibold cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{isTe ? 'ఫోటోతో సమస్య తెలపండి' : 'Report Issue'}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Gram Sabha Notice Modal (Sarpanch) */}
      <Modal
        open={editNoticeOpen}
        onClose={() => setEditNoticeOpen(false)}
        title={isTe ? 'గ్రామ సభ ప్రకటన మార్చండి' : 'Edit Notice Banner'}
      >
        <form onSubmit={handleSaveNotice} className="space-y-3.5 text-xs sm:text-sm">
          <div>
            <label className="block text-xs font-semibold text-[#455B50] mb-1">
              Telugu Notice
            </label>
            <textarea
              rows={3}
              value={noticeDraftTe}
              onChange={(e) => setNoticeDraftTe(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#455B50] mb-1">
              English Notice
            </label>
            <textarea
              rows={3}
              value={noticeDraftEn}
              onChange={(e) => setNoticeDraftEn(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditNoticeOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer"
            >
              {isTe ? 'రద్దు' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-semibold cursor-pointer"
            >
              {isTe ? 'సేవ్ చేయండి' : 'Save Notice'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Photo Lightbox */}
      {zoomPhoto && (
        <div
          className="no-print fixed inset-0 z-[70] bg-[#102017]/90 flex flex-col items-center justify-center p-4"
          onClick={() => setZoomPhoto(null)}
        >
          <button
            type="button"
            onClick={() => setZoomPhoto(null)}
            aria-label="Close photo preview"
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={zoomPhoto.src}
            alt={zoomPhoto.caption}
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl max-h-[82vh] w-auto rounded-xl object-contain shadow-2xl"
          />
          {zoomPhoto.caption && (
            <p className="text-white/90 text-xs sm:text-sm font-medium mt-3">
              {zoomPhoto.caption}
            </p>
          )}
        </div>
      )}

      <VoiceComplaintModal
        open={voiceModalOpen}
        onClose={() => setVoiceModalOpen(false)}
        lang={lang}
        wards={data.wards}
        user={smartUser}
        existingComplaints={smartComplaints}
        onSignInGoogle={handleSignInGoogle}
        onUserProfileUpdated={(patch) =>
          setSmartUser((prev) => (prev ? { ...prev, ...patch } : prev))
        }
        onDraftSaved={refreshOfflineDrafts}
        onSubmitted={(cid) => {
          setFocusComplaintId(cid);
          switchTab('problems');
        }}
        initialWard={qrInitialWard}
        onToast={pushToast}
      />

      <WardQRPostersModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        lang={lang}
        wards={data.wards}
        initialWard={qrInitialWard || 1}
      />

      <VoiceAssistantDrawer
        open={assistantOpen}
        onOpen={() => setAssistantOpen(true)}
        onClose={() => setAssistantOpen(false)}
        lang={lang}
        complaints={smartComplaints}
        notifications={smartNotifications}
        onSwitchTab={switchTab}
        onOpenVoiceComplaint={() => setVoiceModalOpen(true)}
        readAloudPageText={readAloudPageText}
      />

      <WhatsAppShareModal
        open={Boolean(shareCard)}
        onClose={() => setShareCard(null)}
        lang={lang}
        card={shareCard}
        onToast={pushToast}
      />

      <MobileBottomNav
        lang={lang}
        tab={tab}
        bigTileMode={bigTileMode}
        onSwitchTab={switchTab}
        onOpenVoiceComplaint={() => setVoiceModalOpen(true)}
        onToggleBigTileMode={toggleBigTileMode}
      />

      <OfflineIndicator lang={lang} />
      <ToastContainer toasts={toasts} />
    </div>
    </ErrorBoundary>
  );
}

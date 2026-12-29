import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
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
  runDuplicateAudit,
} from './utils/portalHelpers';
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

const STORAGE_KEY = 'kokanarayanapalem_gp_portal_react_v1';
const SESSION_KEY = 'kokanarayanapalem_gp_session_v1';

const VALID_TABS: TabId[] = [
  'home',
  'funds',
  'scheme',
  'wards',
  'problems',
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
  const [fundsSearch, setFundsSearch] = useState('');
  const [openReportSignal, setOpenReportSignal] = useState(0);

  // Overlays
  const [activeService, setActiveService] = useState<PushService | null>(null);
  const [editNoticeOpen, setEditNoticeOpen] = useState(false);
  const [noticeDraftEn, setNoticeDraftEn] = useState('');
  const [noticeDraftTe, setNoticeDraftTe] = useState('');
  const [zoomPhoto, setZoomPhoto] = useState<{ src: string; caption: string } | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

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
  const audit = useMemo(
    () => runDuplicateAudit(data.beneficiaries, data.disbursements),
    [data.beneficiaries, data.disbursements]
  );

  const handleVerifiedLogin = (newRole: SessionRole) => {
    setRole(newRole);
    setSessionVerified(true);
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({ role: newRole }));
    } catch {
      // ignore
    }
    pushToast(
      isTe ? `స్వాగతం, ${newRole.name}!` : `Welcome, ${newRole.name}!`,
      'success'
    );
    switchTab('home');
  };

  const handleLogout = () => {
    setSessionVerified(false);
    setRole({ type: 'public', ward: null, name: '', phone: '' });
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
    setData((prev) => ({
      ...prev,
      notice: noticeDraftEn.trim() || prev.notice,
      noticeTe: noticeDraftTe.trim() || prev.noticeTe,
      meta: { ...prev.meta, lastUpdated: new Date().toISOString().slice(0, 10) },
    }));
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

    setData((prev) => ({
      ...prev,
      reviews: [
        {
          id: `REV-${prev.reviews.length + 1}`,
          name: name || role.name || (isTe ? 'గ్రామస్తుడు' : 'Villager'),
          role: roleLabel,
          stars,
          date: new Date().toISOString().slice(0, 10),
          text,
        },
        ...prev.reviews,
      ],
    }));
    pushToast(isTe ? 'మీ సమీక్ష నమోదైంది! ధన్యవాదాలు' : 'Thank you for your review!', 'success');
  };

  const handleAddLedger = (entry: LedgerEntry) => {
    setData((prev) => ({
      ...prev,
      ledger: [entry, ...prev.ledger],
      meta: { ...prev.meta, lastUpdated: new Date().toISOString().slice(0, 10) },
    }));
  };

  const handleAddBeneficiary = (b: Beneficiary) => {
    setData((prev) => ({
      ...prev,
      beneficiaries: [b, ...prev.beneficiaries],
    }));
  };

  const handleAddPayment = (d: Disbursement) => {
    setData((prev) => ({
      ...prev,
      disbursements: [d, ...prev.disbursements],
    }));
  };

  const handleAddWork = (w: WorkItem) => {
    setData((prev) => ({
      ...prev,
      works: [w, ...prev.works],
    }));
  };

  const handleUpdateWork = (id: string, progress: number, spent: number, status: string) => {
    setData((prev) => ({
      ...prev,
      works: prev.works.map((wk) =>
        wk.id === id ? { ...wk, progress, spent, status } : wk
      ),
    }));
  };

  const handleAddProblem = (p: ProblemReport) => {
    setData((prev) => ({
      ...prev,
      problems: [p, ...prev.problems],
    }));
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
  };

  const handleAddMeeting = (m: MeetingRecord) => {
    setData((prev) => ({
      ...prev,
      meetings: [m, ...prev.meetings],
    }));
  };

  const handleAddMeetingInput = (meetingId: string, input: MeetingInput) => {
    setData((prev) => ({
      ...prev,
      meetings: prev.meetings.map((m) =>
        m.id === meetingId
          ? { ...m, inputs: [...(m.inputs || []), input] }
          : m
      ),
    }));
  };

  const handleUpdateMinutes = (
    meetingId: string,
    decisions: string,
    attendance: string,
    status: string
  ) => {
    setData((prev) => ({
      ...prev,
      meetings: prev.meetings.map((m) =>
        m.id === meetingId
          ? {
              ...m,
              decisions,
              decisionsTe: decisions,
              attendance,
              attendanceTe: attendance,
              status,
            }
          : m
      ),
    }));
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

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F3] text-[#162E21]">
      <Navbar
        lang={lang}
        tab={tab}
        sessionVerified={sessionVerified}
        role={role}
        teFont={teFont}
        textSize={textSize}
        t={t}
        onSwitchTab={switchTab}
        onToggleLang={() => setLang((prev) => (prev === 'te' ? 'en' : 'te'))}
        onChangeTeFont={setTeFont}
        onCycleTextSize={cycleTextSize}
        onLogout={handleLogout}
        onGlobalSearch={handleGlobalSearch}
      />

      <main className="flex-1 w-full">
        {isLoginTab ? (
          <LoginView
            mode={tab}
            lang={lang}
            data={data}
            onSwitchMode={switchTab}
            onVerifiedLogin={handleVerifiedLogin}
            onToast={pushToast}
          />
        ) : tab === 'funds' ? (
          <FundsPage
            lang={lang}
            data={data}
            financials={financials}
            role={role}
            sessionVerified={sessionVerified}
            initialSearch={fundsSearch}
            t={t}
            onAddLedger={handleAddLedger}
            onZoomPhoto={(src, caption) => setZoomPhoto({ src, caption })}
            onToast={pushToast}
          />
        ) : tab === 'scheme' ? (
          <SchemePage
            lang={lang}
            data={data}
            audit={audit}
            role={role}
            sessionVerified={sessionVerified}
            onAddBeneficiary={handleAddBeneficiary}
            onAddPayment={handleAddPayment}
            onToast={pushToast}
          />
        ) : tab === 'wards' ? (
          <WardsPage
            lang={lang}
            data={data}
            financials={financials}
            role={role}
            sessionVerified={sessionVerified}
            onAddWork={handleAddWork}
            onUpdateWork={handleUpdateWork}
            onToast={pushToast}
          />
        ) : tab === 'problems' ? (
          <ProblemsPage
            lang={lang}
            data={data}
            role={role}
            sessionVerified={sessionVerified}
            openReportSignal={openReportSignal}
            onConsumeReportSignal={() => setOpenReportSignal(0)}
            onAddProblem={handleAddProblem}
            onUpdateProblem={handleUpdateProblem}
            onZoomPhoto={(src, caption) => setZoomPhoto({ src, caption })}
            onToast={pushToast}
          />
        ) : tab === 'meetings' ? (
          <MeetingsPage
            lang={lang}
            data={data}
            role={role}
            sessionVerified={sessionVerified}
            onAddMeeting={handleAddMeeting}
            onAddInput={handleAddMeetingInput}
            onUpdateMinutes={handleUpdateMinutes}
            onToast={pushToast}
          />
        ) : tab === 'downloads' ? (
          <DownloadsPage lang={lang} data={data} onToast={pushToast} />
        ) : tab === 'settings' ? (
          <SettingsPage
            lang={lang}
            teFont={teFont}
            textSize={textSize}
            data={data}
            role={role}
            sessionVerified={sessionVerified}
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
            sessionVerified={sessionVerified}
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
            onDownloadLedgerCSV={() => {
              downloadLedgerCSV(data);
              pushToast(isTe ? 'లెడ్జర్ CSV డౌన్‌లోడ్ అయింది' : 'Ledger CSV downloaded', 'success');
            }}
            onSubmitReview={handleSubmitReview}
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

      <ToastContainer toasts={toasts} />
    </div>
  );
}

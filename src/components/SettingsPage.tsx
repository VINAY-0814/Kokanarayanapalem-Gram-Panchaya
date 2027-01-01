import { useState, type FormEvent } from 'react';
import { Plus, Trash2, RotateCcw, Megaphone, UserCheck, Smartphone, ShieldCheck } from 'lucide-react';
import type {
  Announcement,
  Lang,
  PortalData,
  SessionRole,
  TabId,
  TeFont,
  TextSize,
} from '../types/portal';
import { publishVoiceAnnouncement, type SmartAnnouncement, type SmartUserProfile } from '../lib/firestoreService';
import { Modal } from './Modal';
import { PWAInstallButton } from './PWAInstallButton';
import { ReadAloudButton } from './ReadAloudButton';
import { LaunchChecklistCard } from './LaunchChecklistCard';

interface SettingsPageProps {
  lang: Lang;
  teFont: TeFont;
  textSize: TextSize;
  highContrast?: boolean;
  data: PortalData;
  role: SessionRole;
  sessionVerified: boolean;
  smartUser: SmartUserProfile | null;
  smartAnnouncements: SmartAnnouncement[];
  onToggleLang: () => void;
  onToggleHighContrast?: () => void;
  onChangeTeFont: (f: TeFont) => void;
  onChangeTextSize: (s: TextSize) => void;
  onAddAnnouncement: (a: Announcement) => void;
  onDeleteAnnouncement: (id: string) => void;
  onResetDemoData: () => void;
  onSwitchTab: (t: TabId) => void;
  onLogout: () => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function SettingsPage({
  lang,
  teFont,
  textSize,
  highContrast = false,
  data,
  role,
  sessionVerified,
  smartUser,
  smartAnnouncements,
  onToggleLang,
  onToggleHighContrast,
  onChangeTeFont,
  onChangeTextSize,
  onDeleteAnnouncement,
  onResetDemoData,
  onSwitchTab,
  onLogout,
  onToast,
}: SettingsPageProps) {
  const isTe = lang === 'te';
  const isOfficial = Boolean(
    smartUser && smartUser.isActive !== false && ['admin', 'sarpanch', 'secretary'].includes(smartUser.role)
  );
  const isAdmin = Boolean(
    smartUser && smartUser.isActive !== false && smartUser.role === 'admin'
  );
  const canPost = isOfficial;

  const [showAddAnn, setShowAddAnn] = useState(false);
  const [aTitle, setATitle] = useState('');
  const [aBody, setABody] = useState('');
  const [aPriority, setAPriority] = useState<'normal' | 'urgent'>('normal');
  const [confirmReset, setConfirmReset] = useState(false);

  const [savingAnn, setSavingAnn] = useState(false);

  const handleSaveAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!aTitle.trim() || !aBody.trim()) return;
    if (!smartUser || !canPost) {
      onToast(
        isTe ? 'ప్రకటన ప్రచురించడానికి అధికారిక లాగిన్ అవసరం.' : 'Official sign-in is required to publish announcements.',
        'error'
      );
      return;
    }
    setSavingAnn(true);
    try {
      await publishVoiceAnnouncement({
        actor: smartUser,
        titleTe: aTitle.trim(),
        titleEn: aTitle.trim(),
        bodyTe: aBody.trim(),
        bodyEn: aBody.trim(),
        priority: aPriority,
        ward: smartUser.role === 'ward_member' ? smartUser.ward : 0,
      });
      setShowAddAnn(false);
      setATitle('');
      setABody('');
      onToast(isTe ? 'ప్రకటన Firestore లో ప్రచురించబడింది!' : 'Announcement published live to Firestore!', 'success');
    } catch (err) {
      onToast(
        err instanceof Error
          ? err.message
          : isTe
            ? 'ప్రకటన ప్రచురించడం విఫలమైంది.'
            : 'Unable to publish announcement.',
        'error'
      );
    } finally {
      setSavingAnn(false);
    }
  };

  return (
    <div id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Language & Typography */}
        <section className="bg-white border border-[#DFE3D5] rounded-2xl p-6 space-y-5">
          <h3 className="text-lg font-bold text-[#162E21]">
            {isTe ? 'భాష & అక్షర శైలి' : 'Language & Display'}
          </h3>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#455B50]">{isTe ? 'భాష' : 'Language'}</div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={lang === 'te' ? undefined : onToggleLang}
                className={`px-4 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  lang === 'te'
                    ? 'bg-[#1B6B3A] text-white border-[#1B6B3A]'
                    : 'bg-white border-[#DFE3D5] text-[#162E21]'
                }`}
              >
                తెలుగు (Default)
              </button>
              <button
                type="button"
                onClick={lang === 'en' ? undefined : onToggleLang}
                className={`px-4 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[#1B6B3A] text-white border-[#1B6B3A]'
                    : 'bg-white border-[#DFE3D5] text-[#162E21]'
                }`}
              >
                English
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#455B50]">{isTe ? 'ఫాంట్ శైలి' : 'Font Pairing'}</div>
            <div className="flex flex-wrap gap-2">
              {([
                { id: 'royal', label: 'Ramabhadra + Cinzel' },
                { id: 'noto', label: 'Noto Clean' },
                { id: 'anek', label: 'Anek Modern' },
              ] as const).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onChangeTeFont(f.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    teFont === f.id
                      ? 'bg-[#223B38] text-white border-[#223B38]'
                      : 'bg-[#FAF9F3] border-[#DFE3D5] text-[#162E21]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-[#455B50]">{isTe ? 'అక్షర పరిమాణం' : 'Text Size'}</div>
            <div className="flex gap-2">
              {([
                { id: 'sm', label: isTe ? 'చిన్నది (A-)' : 'Small (A-)' },
                { id: 'md', label: isTe ? 'సాధారణం (A)' : 'Standard (A)' },
                { id: 'lg', label: isTe ? 'పెద్దది (A+)' : 'Large (A+)' },
              ] as const).map((sz) => (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => onChangeTextSize(sz.id)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                    textSize === sz.id
                      ? 'bg-[#D97724] text-white border-[#D97724]'
                      : 'bg-[#FAF9F3] border-[#DFE3D5] text-[#162E21]'
                  }`}
                >
                  {sz.label}
                </button>
              ))}
            </div>
          </div>

          {onToggleHighContrast && (
            <div className="space-y-2 pt-2 border-t border-[#EBEEE4]">
              <div className="text-xs font-semibold text-[#455B50]">
                {isTe ? 'హై-కాంట్రాస్ట్ మోడ్ (ఎండలో స్పష్టమైన చూపు కోసం)' : 'High-Contrast Accessibility Mode'}
              </div>
              <button
                type="button"
                onClick={onToggleHighContrast}
                aria-pressed={highContrast}
                className={`px-4 py-2 rounded-lg text-xs font-bold border transition cursor-pointer ${
                  highContrast
                    ? 'bg-black text-white border-black'
                    : 'bg-[#FAF9F3] border-[#DFE3D5] text-[#162E21] hover:border-[#162E21]'
                }`}
              >
                {highContrast
                  ? isTe ? 'హై-కాంట్రాస్ట్: ఆన్' : 'High-Contrast: ON'
                  : isTe ? 'హై-కాంట్రాస్ట్: ఆఫ్' : 'High-Contrast: OFF'}
              </button>
            </div>
          )}
        </section>

        {/* Account & Data Management */}
        <section className="bg-white border border-[#DFE3D5] rounded-2xl p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-3">
            <h3 className="text-lg font-bold text-[#162E21] flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-[#1B6B3A]" />
              <span>{isTe ? 'ఖాతా & అధికారాలు' : 'Account & Access'}</span>
            </h3>
            <div className="bg-[#FAF9F3] border border-[#DFE3D5] rounded-xl p-4 text-xs sm:text-sm space-y-1">
              <div className="font-bold text-[#162E21]">
                {sessionVerified
                  ? role.type === 'sarpanch'
                    ? isTe ? `సర్పంచ్ · ${role.name}` : `Sarpanch · ${role.name}`
                    : role.type === 'ward'
                      ? isTe ? `వార్డు ${role.ward} సభ్యుడు · ${role.name}` : `Ward ${role.ward} Member · ${role.name}`
                      : isTe ? `ప్రజలు · ${role.name}` : `Citizen · ${role.name}`
                  : isTe ? 'ప్రస్తుతం: పబ్లిక్ వీక్షకుడు (లాగిన్ కాలేదు)' : 'Currently: Public Visitor (Signed Out)'}
              </div>
              <div className="text-xs text-[#455B50]">
                {isTe
                  ? 'సమస్యలు నమోదు చేయడానికి, దరఖాస్తులు ట్రాక్ చేయడానికి లేదా అధికారిక అప్‌డేట్ల కోసం Google లేదా Firebase ఫోన్ OTP ద్వారా సైన్ ఇన్ చేయండి.'
                  : 'Sign in with Google or Firebase Phone OTP to file routed complaints, apply for the ₹3,000 scheme, or manage official records.'}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {!sessionVerified ? (
                <>
                  <button
                    type="button"
                    onClick={() => onSwitchTab('login-public')}
                    className="px-3.5 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-semibold cursor-pointer"
                  >
                    {isTe ? 'ప్రజల లాగిన్' : 'Citizen Login'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSwitchTab('login-ward')}
                    className="px-3.5 py-2 rounded-lg bg-[#356E78] text-white text-xs font-semibold cursor-pointer"
                  >
                    {isTe ? 'వార్డు సభ్యుడి లాగిన్' : 'Ward Login'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSwitchTab('login-sarpanch')}
                    className="px-3.5 py-2 rounded-lg bg-[#D97724] text-white text-xs font-semibold cursor-pointer"
                  >
                    {isTe ? 'సర్పంచ్ లాగిన్' : 'Sarpanch Login'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onLogout}
                  className="px-4 py-2 rounded-lg border border-[#A62B22] text-[#A62B22] text-xs font-semibold hover:bg-[#FCEBE9] cursor-pointer"
                >
                  {isTe ? 'లాగ్ అవుట్' : 'Sign Out'}
                </button>
              )}
            </div>

            <div className="pt-3 border-t border-[#EBEEE4] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[#455B50]">
                <Smartphone className="w-4 h-4 text-[#1B6B3A] shrink-0" />
                <span>
                  {isTe
                    ? 'ఆఫ్‌లైన్ సపోర్ట్‌తో మీ ఫోన్‌లో యాప్‌లా ఇన్‌స్టాల్ చేసుకోండి.'
                    : 'Install on your phone home screen for fast offline village access.'}
                </span>
              </div>
              <PWAInstallButton lang={lang} variant="full" />
            </div>
          </div>

          <div className="pt-4 border-t border-[#EBEEE4] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#667B70]">
              {isTe ? 'చివరి అప్‌డేట్:' : 'Last updated:'} {data.meta.lastUpdated}
            </span>
            {isOfficial ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 text-[#A62B22] font-semibold hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isTe ? 'స్థానిక కాష్ రీసెట్' : 'Reset Local Cache'}</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-[#667B70]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#1B6B3A]" />
                {isTe ? 'అధికారుల రక్షణలో ఉంది' : 'Admin-protected cache'}
              </span>
            )}
          </div>
        </section>
      </div>

      {/* Bilingual Launch Readiness Checklist (Admin Only) */}
      {isAdmin && smartUser && (
        <LaunchChecklistCard
          lang={lang}
          smartUser={smartUser}
          onSwitchTab={onSwitchTab}
        />
      )}

      {/* Unified Live Announcements View */}
      <section className="bg-white border border-[#DFE3D5] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 bg-[#FAF9F3] border-b border-[#DFE3D5] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-[#162E21] flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#D97724]" />
              <span>{isTe ? 'పంచాయతీ ప్రకటనలు (లైవ్)' : 'Village Announcements (Live)'}</span>
            </h3>
            <p className="text-[11px] text-[#667B70] mt-0.5">
              {isTe
                ? 'గ్రామ సభ మరియు వార్డు ప్రకటనలు ఇప్పుడు Firestore తో సింక్ చేయబడ్డాయి.'
                : 'Synced with live Firestore announcements across all villagers.'}
            </p>
          </div>
          {canPost && (
            <button
              type="button"
              onClick={() => setShowAddAnn(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isTe ? 'కొత్త ప్రకటన' : 'New Announcement'}</span>
            </button>
          )}
        </div>

        <div className="divide-y divide-[#EBEEE4]">
          {smartAnnouncements.length > 0 &&
            smartAnnouncements.map((a) => (
              <article key={`live-${a.id}`} className="p-5 flex items-start justify-between gap-4 bg-[#EFF5EA]/35">
                <div className="space-y-1 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-[#1B6B3A]">{isTe ? 'లైవ్ ప్రకటన' : 'Live Synced'}</span>
                    <span aria-hidden="true">·</span>
                    <span className={a.priority === 'urgent' ? 'text-[#A62B22] font-semibold' : 'text-[#1B6B3A] font-medium'}>
                      {a.priority === 'urgent' ? (isTe ? 'అత్యవసరం' : 'Urgent') : (isTe ? 'సాధారణం' : 'Notice')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#455B50]">{a.postedByName}</span>
                  </div>
                  <h4 className="text-sm sm:text-base font-bold text-[#162E21]">
                    {isTe ? a.titleTe || a.titleEn : a.titleEn || a.titleTe}
                  </h4>
                  <p className="text-xs sm:text-sm text-[#455B50] leading-relaxed">
                    {isTe ? a.bodyTe || a.bodyEn : a.bodyEn || a.bodyTe}
                  </p>
                </div>
                <ReadAloudButton
                  lang={lang}
                  text={
                    isTe
                      ? `${a.titleTe || a.titleEn}. ${a.bodyTe || a.bodyEn}`
                      : `${a.titleEn || a.titleTe}. ${a.bodyEn || a.bodyTe}`
                  }
                  labelTe="వినండి"
                  labelEn="Listen"
                  onError={(m) => onToast(m, 'info')}
                />
              </article>
            ))}
          {data.announcements.map((a) => (
            <article key={a.id} className="p-5 flex items-start justify-between gap-4">
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-[#667B70]">{a.date}</span>
                  <span aria-hidden="true">·</span>
                  <span className={a.priority === 'urgent' ? 'text-[#A62B22] font-semibold' : 'text-[#1B6B3A] font-medium'}>
                    {a.priority === 'urgent' ? (isTe ? 'అత్యవసరం' : 'Urgent') : (isTe ? 'సాధారణం' : 'Notice')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#455B50]">{isTe ? a.postedByTe || a.postedBy : a.postedBy}</span>
                </div>
                <h4 className="text-sm sm:text-base font-bold text-[#162E21]">
                  {isTe ? a.titleTe || a.title : a.title}
                </h4>
                <p className="text-xs sm:text-sm text-[#455B50] leading-relaxed">
                  {isTe ? a.bodyTe || a.body : a.body}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <ReadAloudButton
                  lang={lang}
                  text={
                    isTe
                      ? `${a.titleTe || a.title}. ${a.bodyTe || a.body}`
                      : `${a.title}. ${a.body}`
                  }
                  labelTe="వినండి"
                  labelEn="Listen"
                  onError={(m) => onToast(m, 'info')}
                />
                {isOfficial && (
                  <button
                    type="button"
                    onClick={() => onDeleteAnnouncement(a.id)}
                    aria-label="Delete announcement"
                    className="p-2 rounded-lg text-[#A62B22] hover:bg-[#FCEBE9] transition cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Add Announcement Modal */}
      <Modal
        open={showAddAnn}
        onClose={() => setShowAddAnn(false)}
        title={isTe ? 'కొత్త ప్రకటన ప్రచురించండి' : 'Post Announcement'}
      >
        <form onSubmit={handleSaveAnnouncement} className="space-y-3.5 text-xs sm:text-sm">
          <select value={aPriority} onChange={(e) => setAPriority(e.target.value as 'normal' | 'urgent')} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]">
            <option value="normal">{isTe ? 'సాధారణ ప్రకటన' : 'Standard Notice'}</option>
            <option value="urgent">{isTe ? 'అత్యవసర ప్రకటన' : 'Urgent Announcement'}</option>
          </select>
          <input required placeholder={isTe ? 'ప్రకటన శీర్షిక *' : 'Title *'} value={aTitle} onChange={(e) => setATitle(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <textarea required rows={3} placeholder={isTe ? 'పూర్తి వివరాలు *' : 'Details *'} value={aBody} onChange={(e) => setABody(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAddAnn(false)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
            <button type="submit" disabled={savingAnn} className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-semibold cursor-pointer disabled:opacity-60">
              {savingAnn ? (isTe ? 'ప్రచురిస్తోంది...' : 'Publishing...') : (isTe ? 'ప్రచురించండి' : 'Publish')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset Local Cache Modal */}
      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title={isTe ? 'స్థానిక బ్రౌజర్ కాష్ రీసెట్' : 'Reset Local Browser Cache'}
      >
        <p className="text-sm text-[#455B50] leading-relaxed">
          {isTe
            ? 'ఇది ఈ బ్రౌజర్‌లో నిల్వ చేసిన స్థానిక కాష్ డేటాను మాత్రమే రీసెట్ చేస్తుంది. లైవ్ Firestore డేటాబేస్‌లోని రికార్డులు సురక్షితంగా ఉంటాయి.'
            : 'This only clears the local browser preview cache and restores sample seed defaults until live Firestore sync reloads. Live records in Firestore are NOT deleted.'}
        </p>
        <div className="flex justify-end gap-2 mt-5">
          <button type="button" onClick={() => setConfirmReset(false)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
          <button
            type="button"
            onClick={() => {
              onResetDemoData();
              setConfirmReset(false);
            }}
            className="px-4 py-2 rounded-lg bg-[#A62B22] text-white text-xs font-semibold cursor-pointer"
          >
            {isTe ? 'కాష్ రీసెట్ చేయండి' : 'Reset Local Cache'}
          </button>
        </div>
      </Modal>
    </div>
  );
}

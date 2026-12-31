import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Lightbulb,
  Phone,
  Plus,
  ShieldAlert,
  ThumbsUp,
  Trash2,
  UserCheck,
  Wrench,
} from 'lucide-react';
import type {
  EmergencyContact,
  Lang,
  MeetingRecord,
  PublicAsset,
  PublicAssetCategory,
  PublicAssetCondition,
  SuggestionCategory,
  SuggestionStatus,
  TabId,
  VillageSuggestion,
  Ward,
} from '../types/portal';
import type { SmartComplaint, SmartUserProfile } from '../lib/firestoreService';
import {
  ASSET_CATEGORIES,
  createSuggestion,
  deleteEmergencyContact,
  deletePublicAsset,
  saveEmergencyContact,
  savePublicAsset,
  subscribeEmergencyContacts,
  subscribePublicAssets,
  subscribeSuggestions,
  subscribeUserSuggestionVotes,
  SUGGESTION_CATEGORIES,
  updateSuggestionStatus,
  VERIFIED_NATIONAL_HELPLINES,
  voteSuggestionTx,
} from '../lib/civicStore';
import { getCategoryLabel, getStatusLabel } from '../lib/smartData';
import { Modal } from './Modal';

type HubTab = 'my' | 'suggestions' | 'assets' | 'emergency';

interface CommunityHubPageProps {
  lang: Lang;
  user: SmartUserProfile | null;
  wards: Ward[];
  complaints: SmartComplaint[];
  meetings: MeetingRecord[];
  onSwitchTab: (tab: TabId) => void;
  onOpenVoiceComplaint: () => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

const STATUS_BADGE: Record<SuggestionStatus, string> = {
  Open: 'bg-[#EFF5EA] text-[#1B6B3A] border-[#CFE0C7]',
  'Under Review': 'bg-[#FFF6EC] text-[#9A3412] border-[#F0CFA6]',
  Planned: 'bg-[#E4EEF0] text-[#223B38] border-[#B8D0D5]',
  'In Progress': 'bg-[#FEF9C3] text-[#854D0E] border-[#FDE047]',
  Completed: 'bg-[#1B6B3A] text-white border-[#1B6B3A]',
  Declined: 'bg-[#FCEBE9] text-[#A62B22] border-[#F1C5C1]',
};

const CONDITION_BADGE: Record<PublicAssetCondition, string> = {
  Good: 'bg-[#EFF5EA] text-[#1B6B3A] border-[#CFE0C7]',
  Fair: 'bg-[#FEF9C3] text-[#854D0E] border-[#FDE047]',
  'Needs Repair': 'bg-[#FFF6EC] text-[#9A3412] border-[#F0CFA6]',
  'Out of Service': 'bg-[#FCEBE9] text-[#A62B22] border-[#F1C5C1]',
};

export function CommunityHubPage({
  lang,
  user,
  wards,
  complaints,
  meetings,
  onSwitchTab,
  onOpenVoiceComplaint,
  onToast,
}: CommunityHubPageProps) {
  const isTe = lang === 'te';
  const [hubTab, setHubTab] = useState<HubTab>('my');

  const [suggestions, setSuggestions] = useState<VillageSuggestion[]>([]);
  const [votedIds, setVotedIds] = useState<Set<string>>(new Set());
  const [assets, setAssets] = useState<PublicAsset[]>([]);
  const [customContacts, setCustomContacts] = useState<EmergencyContact[]>([]);

  // Suggestion modal state
  const [sugOpen, setSugOpen] = useState(false);
  const [sugTitle, setSugTitle] = useState('');
  const [sugDesc, setSugDesc] = useState('');
  const [sugCat, setSugCat] = useState<SuggestionCategory>('Roads & Drains');
  const [sugWard, setSugWard] = useState<number>(user?.ward && user.ward >= 1 ? user.ward : 1);
  const [sugFilter, setSugFilter] = useState<string>('ALL');
  const [votingId, setVotingId] = useState<string | null>(null);

  // Asset modal state
  const [assetOpen, setAssetOpen] = useState(false);
  const [assetEditId, setAssetEditId] = useState<string | undefined>(undefined);
  const [assetName, setAssetName] = useState('');
  const [assetCat, setAssetCat] = useState<PublicAssetCategory>('Roads');
  const [assetWard, setAssetWard] = useState(1);
  const [assetLocation, setAssetLocation] = useState('');
  const [assetCond, setAssetCond] = useState<PublicAssetCondition>('Good');
  const [assetInspNote, setAssetInspNote] = useState('');
  const [assetNextMaint, setAssetNextMaint] = useState('');
  const [assetFilterWard, setAssetFilterWard] = useState<number>(0);

  // Emergency contact modal state
  const [contactOpen, setContactOpen] = useState(false);
  const [cCategory, setCCategory] = useState('Gram Panchayat Office');
  const [cNameEn, setCNameEn] = useState('');
  const [cNameTe, setCNameTe] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cHours, setCHours] = useState('');

  const isOfficial = Boolean(user && ['admin', 'sarpanch', 'secretary'].includes(user.role));
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    const u1 = subscribeSuggestions(setSuggestions);
    const u2 = subscribePublicAssets(setAssets);
    const u3 = subscribeEmergencyContacts(setCustomContacts);
    return () => {
      u1();
      u2();
      u3();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setVotedIds(new Set());
      return;
    }
    return subscribeUserSuggestionVotes(user.uid, setVotedIds);
  }, [user]);

  const myComplaints = useMemo(
    () => (user ? complaints.filter((c) => c.reporterUid === user.uid) : []),
    [complaints, user]
  );

  const mySuggestions = useMemo(
    () => (user ? suggestions.filter((s) => s.authorUid === user.uid) : []),
    [suggestions, user]
  );

  const upcomingMeetings = useMemo(
    () => meetings.filter((m) => (m.status || '').toLowerCase() !== 'completed').slice(0, 5),
    [meetings]
  );

  const filteredSuggestions = useMemo(
    () => (sugFilter === 'ALL' ? suggestions : suggestions.filter((s) => s.category === sugFilter)),
    [suggestions, sugFilter]
  );

  const filteredAssets = useMemo(
    () => (assetFilterWard === 0 ? assets : assets.filter((a) => a.ward === assetFilterWard)),
    [assets, assetFilterWard]
  );

  const allEmergencyContacts = useMemo(
    () => [...VERIFIED_NATIONAL_HELPLINES, ...customContacts],
    [customContacts]
  );

  const handleSubmitSuggestion = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      onToast(isTe ? 'సూచన సమర్పించడానికి ముందుగా సైన్ ఇన్ చేయండి.' : 'Please sign in first to submit a suggestion.', 'info');
      onSwitchTab('login-public');
      return;
    }
    try {
      await createSuggestion(
        { title: sugTitle, description: sugDesc, category: sugCat, ward: sugWard },
        user
      );
      setSugOpen(false);
      setSugTitle('');
      setSugDesc('');
      onToast(isTe ? 'మీ గ్రామ సూచన నమోదైంది!' : 'Your village suggestion has been submitted!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to submit suggestion.', 'error');
    }
  };

  const handleVote = async (s: VillageSuggestion) => {
    if (!user) {
      onToast(isTe ? 'మద్దతు ఇవ్వడానికి ముందుగా సైన్ ఇన్ చేయండి.' : 'Please sign in to support a suggestion.', 'info');
      onSwitchTab('login-public');
      return;
    }
    if (votedIds.has(s.id)) {
      onToast(isTe ? 'మీరు ఇప్పటికే ఈ సూచనకు మద్దతు ఇచ్చారు.' : 'You have already supported this suggestion.', 'info');
      return;
    }
    setVotingId(s.id);
    try {
      await voteSuggestionTx(s.id, user);
      onToast(isTe ? 'మీ మద్దతు నమోదైంది!' : 'Support recorded!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Vote failed.', 'error');
    } finally {
      setVotingId(null);
    }
  };

  const handleSaveAsset = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await savePublicAsset({
        id: assetEditId,
        name: assetName,
        category: assetCat,
        ward: assetWard,
        location: assetLocation,
        condition: assetCond,
        lastInspectionDate: new Date().toISOString().slice(0, 10),
        lastInspectionNote: assetInspNote,
        nextMaintenanceDate: assetNextMaint,
      });
      setAssetOpen(false);
      setAssetEditId(undefined);
      setAssetName('');
      setAssetLocation('');
      setAssetInspNote('');
      setAssetNextMaint('');
      onToast(isTe ? 'ప్రజా ఆస్తి వివరాలు సేవ్ అయ్యాయి!' : 'Public asset saved!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save asset.', 'error');
    }
  };

  const handleSaveContact = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await saveEmergencyContact({
        category: cCategory,
        nameEn: cNameEn,
        nameTe: cNameTe || cNameEn,
        phone: cPhone,
        descriptionEn: cDesc,
        descriptionTe: cDesc,
        hours: cHours,
        isNationalVerified: false,
      });
      setContactOpen(false);
      setCNameEn('');
      setCNameTe('');
      setCPhone('');
      setCDesc('');
      setCHours('');
      onToast(isTe ? 'సంప్రదింపు నంబర్ జోడించబడింది!' : 'Verified contact saved!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save contact.', 'error');
    }
  };

  return (
    <div id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Sub-navigation */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            { key: 'my', Icon: UserCheck, te: 'నా వ్యక్తిగత డ్యాష్‌బోర్డ్', en: 'My Dashboard' },
            { key: 'suggestions', Icon: Lightbulb, te: 'గ్రామ సూచనలు & ఓటింగ్', en: 'Village Suggestions' },
            { key: 'assets', Icon: Building2, te: 'ప్రజా ఆస్తులు', en: 'Public Assets' },
            { key: 'emergency', Icon: Phone, te: 'అత్యవసర నంబర్లు', en: 'Emergency Directory' },
          ] as const
        ).map(({ key, Icon, te, en }) => (
          <button
            key={key}
            type="button"
            onClick={() => setHubTab(key)}
            className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap border transition cursor-pointer ${
              hubTab === key
                ? 'bg-[#1B6B3A] text-white border-[#1B6B3A]'
                : 'bg-white text-[#162E21] border-[#DFE3D5] hover:bg-[#EFF5EA]'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{isTe ? te : en}</span>
          </button>
        ))}
      </div>

      {/* 1. Citizen Personal Dashboard */}
      {hubTab === 'my' && (
        <div className="space-y-5">
          {!user ? (
            <div className="bg-white rounded-2xl border border-[#DFE3D5] p-8 text-center space-y-3">
              <UserCheck className="w-10 h-10 text-[#1B6B3A] mx-auto" />
              <h3 className="text-lg font-bold text-[#162E21]">
                {isTe ? 'మీ వ్యక్తిగత డ్యాష్‌బోర్డ్‌ను చూడటానికి సైన్ ఇన్ చేయండి' : 'Sign in to view your personal dashboard'}
              </h3>
              <p className="text-xs sm:text-sm text-[#455B50] max-w-lg mx-auto">
                {isTe
                  ? 'మీ ఫిర్యాదులు, గ్రామ సూచనలు, స్థితి మార్పులు మరియు రాబోయే గ్రామ సభలను ఒకే చోట చూడటానికి మీ ఫోన్ OTP లేదా Google ఖాతాతో సైన్ ఇన్ చేయండి.'
                  : 'Track your submitted complaints, village suggestions, feedback history, and upcoming Gram Sabha meetings in one place.'}
              </p>
              <button
                type="button"
                onClick={() => onSwitchTab('login-public')}
                className="px-5 py-2.5 rounded-xl bg-[#1B6B3A] text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                {isTe ? 'సైన్ ఇన్ పేజీకి వెళ్లండి' : 'Go to Sign In'}
              </button>
            </div>
          ) : (
            <>
              <div className="bg-white rounded-2xl border border-[#DFE3D5] p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-semibold text-[#1B6B3A]">
                    {isTe ? 'ధృవీకరించబడిన గ్రామస్తుడి ప్రొఫైల్' : 'Verified Citizen Profile'}
                  </div>
                  <h3 className="text-xl font-extrabold text-[#162E21] mt-0.5">{user.displayName}</h3>
                  <div className="text-xs text-[#455B50] mt-0.5">
                    {isTe ? 'పాత్ర' : 'Role'}: <span className="font-semibold uppercase">{user.role}</span>
                    {user.ward >= 1 ? ` · ${isTe ? `వార్డు ${user.ward}` : `Ward ${user.ward}`}` : ''}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onOpenVoiceComplaint}
                    className="px-4 py-2 rounded-xl bg-[#D97724] text-white text-xs font-bold cursor-pointer"
                  >
                    {isTe ? 'కొత్త వాయిస్ ఫిర్యాదు' : 'File Voice Complaint'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHubTab('suggestions');
                      setSugOpen(true);
                    }}
                    className="px-4 py-2 rounded-xl bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
                  >
                    {isTe ? 'కొత్త సూచన ఇవ్వండి' : 'Submit Suggestion'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4">
                  <div className="text-[11px] font-semibold text-[#667B70]">{isTe ? 'నా ఫిర్యాదులు' : 'My Complaints'}</div>
                  <div className="text-2xl font-extrabold text-[#162E21] mt-1">{myComplaints.length}</div>
                </div>
                <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4">
                  <div className="text-[11px] font-semibold text-[#667B70]">{isTe ? 'నా సూచనలు' : 'My Suggestions'}</div>
                  <div className="text-2xl font-extrabold text-[#1B6B3A] mt-1">{mySuggestions.length}</div>
                </div>
                <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4 col-span-2 sm:col-span-1">
                  <div className="text-[11px] font-semibold text-[#667B70]">{isTe ? 'రాబోయే గ్రామ సభలు' : 'Upcoming Meetings'}</div>
                  <div className="text-2xl font-extrabold text-[#D97724] mt-1">{upcomingMeetings.length}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
                  <div className="px-4 py-3 bg-[#FAF9F3] border-b border-[#DFE3D5] font-bold text-sm text-[#162E21]">
                    {isTe ? 'నా ఫిర్యాదుల ట్రాకింగ్' : 'My Submitted Complaints'}
                  </div>
                  {myComplaints.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#667B70]">
                      {isTe ? 'రికార్డులు అందుబాటులో లేవు.' : 'No records available.'}
                    </div>
                  ) : (
                    <div className="divide-y divide-[#EBEEE4]">
                      {myComplaints.map((c) => (
                        <div key={c.complaintId} className="p-4 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-[#1B6B3A]">{c.complaintId}</span>
                            <span className="font-bold text-[#D97724]">{getStatusLabel(c.status, lang)}</span>
                          </div>
                          <div className="font-bold text-[#162E21]">
                            W{c.ward} · {getCategoryLabel(c.category, lang)}
                          </div>
                          <p className="text-[#455B50] line-clamp-2">{isTe ? c.descriptionTe : c.descriptionEn}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
                  <div className="px-4 py-3 bg-[#FAF9F3] border-b border-[#DFE3D5] font-bold text-sm text-[#162E21] flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#D97724]" />
                    <span>{isTe ? 'రాబోయే సమావేశాలు' : 'Upcoming Gram Sabha Meetings'}</span>
                  </div>
                  {upcomingMeetings.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#667B70]">
                      {isTe ? 'రికార్డులు అందుబాటులో లేవు.' : 'No records available.'}
                    </div>
                  ) : (
                    <div className="divide-y divide-[#EBEEE4]">
                      {upcomingMeetings.map((m) => (
                        <div key={m.id} className="p-4 text-xs space-y-1">
                          <div className="font-bold text-[#162E21]">{isTe ? m.titleTe || m.title : m.title}</div>
                          <div className="text-[#455B50]">{m.date} · {m.time} · {isTe ? m.venueTe || m.venue : m.venue}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* 2. Village Suggestions Portal */}
      {hubTab === 'suggestions' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-sm sm:text-base text-[#162E21]">
                {isTe ? 'గ్రామ అభివృద్ధి సూచనలు' : 'Village Development Suggestions'}
              </h3>
              <select
                value={sugFilter}
                onChange={(e) => setSugFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-[#DFE3D5] text-xs bg-[#FAF9F3]"
              >
                <option value="ALL">{isTe ? 'అన్ని వర్గాలు' : 'All Categories'}</option>
                {SUGGESTION_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.key}>
                    {isTe ? `${c.te} (${c.key})` : c.key}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  onToast(isTe ? 'సూచన ఇవ్వడానికి సైన్ ఇన్ చేయండి.' : 'Sign in to post a suggestion.', 'info');
                  onSwitchTab('login-public');
                  return;
                }
                setSugOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isTe ? 'కొత్త సూచన' : 'New Suggestion'}</span>
            </button>
          </div>

          {filteredSuggestions.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#DFE3D5] p-10 text-center text-xs sm:text-sm text-[#667B70]">
              {isTe
                ? 'ఇంకా గ్రామ సూచనలు నమోదు కాలేదు. మొదటి సూచనను మీరే ఇవ్వండి!'
                : 'No records available. Be the first resident to submit a development suggestion.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredSuggestions.map((s) => {
                const alreadyVoted = votedIds.has(s.id);
                return (
                  <article key={s.id} className="bg-white rounded-2xl border border-[#DFE3D5] p-4 flex flex-col justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-[#1B6B3A]">
                          W{s.ward} · {s.category}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full border font-bold ${STATUS_BADGE[s.status]}`}>
                          {s.status}
                        </span>
                      </div>
                      <h4 className="text-sm sm:text-base font-bold text-[#162E21]">{s.title}</h4>
                      <p className="text-xs text-[#455B50] leading-relaxed">{s.description}</p>
                      {s.officialNote && (
                        <div className="rounded-lg bg-[#EFF5EA] border border-[#CFE0C7] px-3 py-2 text-[11px] text-[#162E21]">
                          <strong>{isTe ? 'పంచాయతీ గమనిక:' : 'Official Note:'}</strong> {s.officialNote}
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-[#EBEEE4] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-[11px] text-[#667B70]">
                        {s.authorName} · {s.date}
                      </span>
                      <div className="flex items-center gap-2">
                        {isOfficial && (
                          <select
                            value={s.status}
                            onChange={(e) => {
                              updateSuggestionStatus(
                                s.id,
                                e.target.value as SuggestionStatus,
                                s.officialNote || ''
                              )
                                .then(() => onToast(isTe ? 'స్థితి నవీకరించబడింది.' : 'Status updated.', 'success'))
                                .catch((err) => onToast(err instanceof Error ? err.message : 'Update failed.', 'error'));
                            }}
                            className="px-2 py-1 rounded border border-[#DFE3D5] text-[11px] bg-white"
                          >
                            {(['Open', 'Under Review', 'Planned', 'In Progress', 'Completed', 'Declined'] as SuggestionStatus[]).map((st) => (
                              <option key={st} value={st}>{st}</option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          disabled={alreadyVoted || votingId === s.id}
                          onClick={() => void handleVote(s)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-bold text-xs cursor-pointer disabled:cursor-default ${
                            alreadyVoted
                              ? 'bg-[#EFF5EA] text-[#1B6B3A] border-[#1B6B3A]/40'
                              : 'bg-white text-[#162E21] border-[#DFE3D5] hover:border-[#1B6B3A]'
                          }`}
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          <span>{s.votesCount || 0}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3. Public Assets Management */}
      {hubTab === 'assets' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-sm sm:text-base text-[#162E21]">
                {isTe ? 'గ్రామ ప్రజా ఆస్తుల రిజిస్టర్' : 'Public Asset Register'}
              </h3>
              <select
                value={assetFilterWard}
                onChange={(e) => setAssetFilterWard(Number(e.target.value))}
                className="px-3 py-1.5 rounded-lg border border-[#DFE3D5] text-xs bg-[#FAF9F3]"
              >
                <option value={0}>{isTe ? 'అన్ని వార్డులు' : 'All Wards'}</option>
                {wards.map((w) => (
                  <option key={w.id} value={w.id}>
                    {isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}
                  </option>
                ))}
              </select>
            </div>
            {isOfficial && (
              <button
                type="button"
                onClick={() => {
                  setAssetEditId(undefined);
                  setAssetName('');
                  setAssetLocation('');
                  setAssetInspNote('');
                  setAssetNextMaint('');
                  setAssetOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isTe ? 'ఆస్తిని జోడించండి' : 'Add Asset'}</span>
              </button>
            )}
          </div>

          {filteredAssets.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#DFE3D5] p-10 text-center text-xs sm:text-sm text-[#667B70]">
              {isTe
                ? 'రికార్డులు అందుబాటులో లేవు. ధృవీకరించిన ప్రజా ఆస్తులను అధికారులు నమోదు చేస్తారు.'
                : 'No records available. Authorized Panchayat officials may register verified public assets.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredAssets.map((a) => (
                <article key={a.id} className="bg-white rounded-2xl border border-[#DFE3D5] p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#1B6B3A]">{a.id}</span>
                    <span className={`px-2 py-0.5 rounded-full border font-bold ${CONDITION_BADGE[a.condition]}`}>
                      {a.condition}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-[#162E21]">{a.name}</div>
                  <div className="text-[#455B50]">
                    W{a.ward} · {a.category} · {a.location}
                  </div>
                  {a.lastInspectionNote && (
                    <div className="rounded-lg bg-[#FAF9F3] border border-[#EBEEE4] p-2 text-[11px] text-[#455B50] flex items-start gap-1.5">
                      <ClipboardCheck className="w-3.5 h-3.5 text-[#1B6B3A] shrink-0 mt-0.5" />
                      <span>{a.lastInspectionNote}</span>
                    </div>
                  )}
                  {a.nextMaintenanceDate && (
                    <div className="text-[11px] text-[#9A3412] font-semibold flex items-center gap-1">
                      <Wrench className="w-3 h-3" />
                      <span>{isTe ? 'తదుపరి నిర్వహణ:' : 'Next Maintenance:'} {a.nextMaintenanceDate}</span>
                    </div>
                  )}
                  {isOfficial && (
                    <div className="pt-2 border-t border-[#EBEEE4] flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setAssetEditId(a.id);
                          setAssetName(a.name);
                          setAssetCat(a.category);
                          setAssetWard(a.ward);
                          setAssetLocation(a.location);
                          setAssetCond(a.condition);
                          setAssetInspNote(a.lastInspectionNote || '');
                          setAssetNextMaint(a.nextMaintenanceDate || '');
                          setAssetOpen(true);
                        }}
                        className="px-2.5 py-1 rounded border border-[#DFE3D5] font-semibold cursor-pointer"
                      >
                        {isTe ? 'అప్‌డేట్' : 'Inspect / Edit'}
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            deletePublicAsset(a.id)
                              .then(() => onToast(isTe ? 'ఆస్తి తొలగించబడింది.' : 'Asset deleted.', 'info'))
                              .catch((err) => onToast(err instanceof Error ? err.message : 'Delete failed.', 'error'));
                          }}
                          className="p-1 rounded text-[#A62B22] hover:bg-[#FCEBE9] cursor-pointer"
                          aria-label="Delete asset"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. Emergency & Important Contact Directory */}
      {hubTab === 'emergency' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#DFE3D5] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-sm sm:text-base text-[#162E21] flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#A62B22]" />
                <span>{isTe ? 'అత్యవసర & ముఖ్య సంప్రదింపు నంబర్లు' : 'Emergency & Important Contacts'}</span>
              </h3>
              <p className="text-[11px] text-[#667B70] mt-0.5">
                {isTe
                  ? 'ధృవీకరించిన జాతీయ అత్యవసర హెల్ప్‌లైన్లు & అడ్మిన్ ధృవీకరించిన స్థానిక నంబర్లు మాత్రమే ప్రదర్శించబడతాయి.'
                  : 'Displays verified national emergency helplines and Admin-verified local contacts only. Zero unverified numbers.'}
              </p>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setContactOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isTe ? 'స్థానిక నంబర్ జోడించండి' : 'Add Verified Local Contact'}</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {allEmergencyContacts.map((c) => (
              <div key={c.id} className="bg-white rounded-2xl border border-[#DFE3D5] p-4 flex flex-col justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold uppercase text-[#1B6B3A]">{c.category}</span>
                    {c.isNationalVerified ? (
                      <span className="inline-flex items-center gap-1 text-[#1B6B3A] font-semibold">
                        <CheckCircle2 className="w-3 h-3" /> {isTe ? 'ధృవీకరించబడింది' : 'Verified'}
                      </span>
                    ) : (
                      isAdmin && (
                        <button
                          type="button"
                          onClick={() => {
                            deleteEmergencyContact(c.id)
                              .then(() => onToast(isTe ? 'తొలగించబడింది.' : 'Deleted.', 'info'))
                              .catch((err) => onToast(err instanceof Error ? err.message : 'Delete failed.', 'error'));
                          }}
                          className="text-[#A62B22] hover:underline cursor-pointer"
                        >
                          {isTe ? 'తొలగించు' : 'Remove'}
                        </button>
                      )
                    )}
                  </div>
                  <div className="text-sm font-bold text-[#162E21]">
                    {isTe ? c.nameTe || c.nameEn : c.nameEn}
                  </div>
                  {(c.descriptionTe || c.descriptionEn) && (
                    <p className="text-xs text-[#455B50]">
                      {isTe ? c.descriptionTe || c.descriptionEn : c.descriptionEn || c.descriptionTe}
                    </p>
                  )}
                  {c.hours && <div className="text-[11px] text-[#667B70]">{c.hours}</div>}
                </div>
                <a
                  href={`tel:${c.phone.replace(/[^0-9+]/g, '')}`}
                  className="inline-flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-[#1B6B3A] hover:bg-[#14532D] text-white text-sm font-extrabold tracking-wide transition"
                >
                  <Phone className="w-4 h-4" />
                  <span>{c.phone}</span>
                </a>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* New Suggestion Modal */}
      <Modal
        open={sugOpen}
        onClose={() => setSugOpen(false)}
        title={isTe ? 'గ్రామ అభివృద్ధి సూచన సమర్పించండి' : 'Submit Village Suggestion'}
      >
        <form onSubmit={handleSubmitSuggestion} className="space-y-3 text-xs sm:text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select value={sugCat} onChange={(e) => setSugCat(e.target.value as SuggestionCategory)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]">
              {SUGGESTION_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>{isTe ? `${c.te} (${c.key})` : c.key}</option>
              ))}
            </select>
            <select value={sugWard} onChange={(e) => setSugWard(Number(e.target.value))} className="px-3 py-2 rounded-lg border border-[#DFE3D5]">
              {wards.map((w) => (
                <option key={w.id} value={w.id}>{isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}</option>
              ))}
            </select>
          </div>
          <input required maxLength={180} value={sugTitle} onChange={(e) => setSugTitle(e.target.value)} placeholder={isTe ? 'సూచన శీర్షిక *' : 'Suggestion title *'} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <textarea required rows={4} maxLength={2000} value={sugDesc} onChange={(e) => setSugDesc(e.target.value)} placeholder={isTe ? 'పూర్తి వివరాలు & ప్రయోజనాలు *' : 'Details and expected benefit *'} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSugOpen(false)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer">{isTe ? 'సమర్పించండి' : 'Submit'}</button>
          </div>
        </form>
      </Modal>

      {/* Public Asset Modal */}
      <Modal
        open={assetOpen}
        onClose={() => setAssetOpen(false)}
        title={assetEditId ? (isTe ? 'ఆస్తి తనిఖీ / అప్‌డేట్' : 'Inspect / Update Asset') : (isTe ? 'కొత్త ప్రజా ఆస్తి' : 'Register Public Asset')}
      >
        <form onSubmit={handleSaveAsset} className="space-y-3 text-xs sm:text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select value={assetCat} onChange={(e) => setAssetCat(e.target.value as PublicAssetCategory)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]">
              {ASSET_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>{isTe ? `${c.te} (${c.key})` : c.key}</option>
              ))}
            </select>
            <select value={assetWard} onChange={(e) => setAssetWard(Number(e.target.value))} className="px-3 py-2 rounded-lg border border-[#DFE3D5]">
              {wards.map((w) => (
                <option key={w.id} value={w.id}>{isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}</option>
              ))}
            </select>
          </div>
          <input required value={assetName} onChange={(e) => setAssetName(e.target.value)} placeholder={isTe ? 'ఆస్తి పేరు *' : 'Asset name *'} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <input required value={assetLocation} onChange={(e) => setAssetLocation(e.target.value)} placeholder={isTe ? 'ప్రదేశం / ల్యాండ్‌మార్క్ *' : 'Location / landmark *'} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select value={assetCond} onChange={(e) => setAssetCond(e.target.value as PublicAssetCondition)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]">
              <option value="Good">Good</option>
              <option value="Fair">Fair</option>
              <option value="Needs Repair">Needs Repair</option>
              <option value="Out of Service">Out of Service</option>
            </select>
            <input type="date" value={assetNextMaint} onChange={(e) => setAssetNextMaint(e.target.value)} className="px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          </div>
          <textarea rows={2} value={assetInspNote} onChange={(e) => setAssetInspNote(e.target.value)} placeholder={isTe ? 'తనిఖీ గమనిక' : 'Inspection report note'} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAssetOpen(false)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer">{isTe ? 'సేవ్ చేయండి' : 'Save Asset'}</button>
          </div>
        </form>
      </Modal>

      {/* Emergency Contact Modal */}
      <Modal
        open={contactOpen}
        onClose={() => setContactOpen(false)}
        title={isTe ? 'ధృవీకరించిన స్థానిక సంప్రదింపు జోడించండి' : 'Add Verified Local Contact'}
      >
        <form onSubmit={handleSaveContact} className="space-y-3 text-xs sm:text-sm">
          <input required value={cCategory} onChange={(e) => setCCategory(e.target.value)} placeholder={isTe ? 'విభాగం (ఉదా: ఆరోగ్య కేంద్రం) *' : 'Category (e.g., Health Center) *'} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <input required value={cNameEn} onChange={(e) => setCNameEn(e.target.value)} placeholder="Contact Name (English) *" className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <input value={cNameTe} onChange={(e) => setCNameTe(e.target.value)} placeholder="పేరు (తెలుగు)" className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <input required value={cPhone} onChange={(e) => setCPhone(e.target.value)} placeholder={isTe ? 'ధృవీకరించిన ఫోన్ నంబర్ *' : 'Verified phone number *'} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <input value={cHours} onChange={(e) => setCHours(e.target.value)} placeholder={isTe ? 'సమయాలు (ఉదా: ఉ.9 - సా.5)' : 'Hours (e.g., 9 AM - 5 PM)'} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <input value={cDesc} onChange={(e) => setCDesc(e.target.value)} placeholder={isTe ? 'చిన్న వివరణ' : 'Short description'} className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5]" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setContactOpen(false)} className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer">{isTe ? 'రద్దు' : 'Cancel'}</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer">{isTe ? 'సేవ్ చేయండి' : 'Save'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

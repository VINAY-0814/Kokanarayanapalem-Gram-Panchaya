import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Frown,
  MapPin,
  Meh,
  Mic,
  RotateCcw,
  Search,
  Smile,
  Star,
  Volume2,
} from 'lucide-react';
import type { Lang } from '../types/portal';
import {
  closeComplaintByCitizen,
  escalateComplaint,
  getComplaintHistory,
  getPublicReporterLabel,
  isComplaintOverdue,
  lookupComplaintByPhone,
  submitCitizenFeedback,
  type ComplaintHistoryEntry,
  type SmartComplaint,
  type SmartUserProfile,
} from '../lib/firestoreService';
import type { OfflineVoiceDraft } from '../lib/offlineQueue';
import {
  COMPLAINT_STATUSES,
  PRIORITY_META,
  getCategoryLabel,
  getStatusLabel,
  readAloudText,
} from '../lib/smartData';
import { getOfficialWardMember } from '../data/officialRepresentatives';
import { uploadMediaFile } from '../lib/smartApi';
import { AudioPlayer } from './AudioPlayer';
import { RepresentativeAvatar } from './RepresentativeAvatar';
import { Modal } from './Modal';

interface SmartComplaintsSectionProps {
  lang: Lang;
  complaints: SmartComplaint[];
  user: SmartUserProfile | null;
  offlineDrafts?: OfflineVoiceDraft[];
  onRetryDraft?: (draft: OfflineVoiceDraft) => Promise<void>;
  onDeleteDraft?: (id: string) => Promise<void>;
  onOpenVoiceComplaint: () => void;
  onZoomPhoto: (src: string, caption: string) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
  focusComplaintId?: string | null;
}

export function SmartComplaintsSection({
  lang,
  complaints,
  user,
  offlineDrafts = [],
  onRetryDraft,
  onDeleteDraft,
  onOpenVoiceComplaint,
  onZoomPhoto,
  onToast,
  focusComplaintId,
}: SmartComplaintsSectionProps) {
  const isTe = lang === 'te';
  const [viewMode, setViewMode] = useState<'list' | 'overdue'>('list');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'mine'>('all');
  const [trackQuery, setTrackQuery] = useState(focusComplaintId || '');
  const [wardFilter, setWardFilter] = useState(0);
  const [phoneResults, setPhoneResults] = useState<SmartComplaint[] | null>(null);
  const [historyMap, setHistoryMap] = useState<Record<string, ComplaintHistoryEntry[]>>({});
  const [busyComplaintId, setBusyComplaintId] = useState<string | null>(null);

  // Feedback modal
  const [fbTarget, setFbTarget] = useState<SmartComplaint | null>(null);
  const [stars, setStars] = useState(5);
  const [sentiment, setSentiment] = useState<'happy' | 'neutral' | 'unhappy'>('happy');
  const [fbComment, setFbComment] = useState('');
  const [reopen, setReopen] = useState(false);
  const [fbVoiceBlob, setFbVoiceBlob] = useState<Blob | null>(null);
  const [fbRecording, setFbRecording] = useState(false);
  const fbRecRef = useRef<MediaRecorder | null>(null);
  const fbChunksRef = useRef<Blob[]>([]);
  const [submittingFb, setSubmittingFb] = useState(false);

  const handleTrackSearch = async () => {
    const q = trackQuery.trim();
    if (!q) {
      setPhoneResults(null);
      return;
    }
    const digits = q.replace(/\D/g, '');
    if (digits.length === 10 && !q.toUpperCase().startsWith('KNP')) {
      if (!user) {
        onToast(
          isTe
            ? 'మొబైల్ నంబర్ ద్వారా చూడటానికి దయచేసి ముందు సైన్ ఇన్ చేయండి.'
            : 'Please sign in to look up complaints by mobile number.',
          'info'
        );
        return;
      }
      const found = await lookupComplaintByPhone(digits, user);
      setPhoneResults(found);
      if (found.length === 0) {
        onToast(
          isTe ? 'ఆ నంబర్‌పై ఫిర్యాదులు కనబడలేదు.' : 'No complaints found for that mobile number.',
          'info'
        );
      }
    } else {
      setPhoneResults(null);
    }
  };

  const loadHistory = async (complaintId: string) => {
    if (historyMap[complaintId]) return;
    const rows = await getComplaintHistory(complaintId);
    setHistoryMap((prev) => ({ ...prev, [complaintId]: rows }));
  };

  const handleVoiceStatusRead = (c: SmartComplaint) => {
    const msgTe = `ఫిర్యాదు ${c.complaintId}, వార్డు ${c.ward}. వర్గం ${getCategoryLabel(c.category, 'te')}. ప్రస్తుత స్థితి ${getStatusLabel(c.status, 'te')}.`;
    const msgEn = `Complaint ${c.complaintId}, Ward ${c.ward}. Category ${c.category}. Current status is ${c.status}.`;
    readAloudText(isTe ? msgTe : msgEn, lang);
  };

  const toggleFbVoice = async () => {
    if (fbRecording) {
      fbRecRef.current?.stop();
      setFbRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      fbChunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) fbChunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setFbVoiceBlob(new Blob(fbChunksRef.current, { type: 'audio/webm' }));
      };
      fbRecRef.current = rec;
      rec.start();
      setFbRecording(true);
    } catch {
      onToast(isTe ? 'మైక్ అనుమతి అవసరం.' : 'Microphone permission required.', 'error');
    }
  };

  const handleSubmitFeedback = async () => {
    if (!fbTarget || !user) return;
    setSubmittingFb(true);
    try {
      let voiceMediaId: string | undefined;
      if (fbVoiceBlob) {
        const up = await uploadMediaFile(fbVoiceBlob, `fb-${Date.now()}.webm`, 'audio');
        voiceMediaId = up.mediaId;
      }
      await submitCitizenFeedback({
        complaint: fbTarget,
        user,
        stars,
        sentiment,
        comment: fbComment.trim(),
        voiceMediaId,
        reopenRequested: reopen,
      });
      onToast(
        reopen
          ? isTe ? 'ఫిర్యాదు మళ్లీ తెరవబడింది మరియు అభిప్రాయం సేవ్ అయింది.' : 'Complaint reopened and feedback saved.'
          : isTe ? 'మీ అభిప్రాయానికి ధన్యవాదాలు!' : 'Thank you for your feedback!',
        'success'
      );
      setFbTarget(null);
      setFbComment('');
      setFbVoiceBlob(null);
      setReopen(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Feedback failed.', 'error');
    } finally {
      setSubmittingFb(false);
    }
  };

  const handleCitizenClose = async (c: SmartComplaint) => {
    if (!user) return;
    setBusyComplaintId(c.complaintId);
    try {
      await closeComplaintByCitizen(c, user);
      onToast(
        isTe
          ? 'మీ ఫిర్యాదు పరిష్కరించబడిందని నిర్ధారించి మూసివేశారు.'
          : 'Resolution confirmed and complaint closed.',
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to close complaint.', 'error');
    } finally {
      setBusyComplaintId(null);
    }
  };

  const handleCitizenEscalate = async (c: SmartComplaint) => {
    if (!user) return;
    setBusyComplaintId(c.complaintId);
    try {
      await escalateComplaint(
        c,
        user,
        isTe
          ? 'సమస్య పరిష్కారంలో ఆలస్యం కారణంగా సర్పంచ్‌కు ఎస్కలేట్ చేయబడింది.'
          : 'Escalated to Sarpanch by citizen due to delayed resolution.'
      );
      onToast(
        isTe
          ? 'ఫిర్యాదు సర్పంచ్ దృష్టికి ఎస్కలేట్ చేయబడింది.'
          : 'Complaint escalated to the Sarpanch.',
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to escalate complaint.', 'error');
    } finally {
      setBusyComplaintId(null);
    }
  };

  const myComplaintsCount = user
    ? complaints.filter((c) => c.reporterUid === user.uid).length
    : 0;

  const baseList = phoneResults !== null ? phoneResults : complaints;
  const filtered = baseList.filter((c) => {
    if (scopeFilter === 'mine' && user && c.reporterUid !== user.uid) return false;
    if (wardFilter > 0 && c.ward !== wardFilter) return false;
    if (viewMode === 'overdue' && !isComplaintOverdue(c) && !c.escalated) return false;
    const q = trackQuery.trim().toLowerCase();
    if (q && phoneResults === null) {
      return (
        c.complaintId.toLowerCase().includes(q) ||
        c.descriptionTe.toLowerCase().includes(q) ||
        c.descriptionEn.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const overdueCount = complaints.filter((c) => isComplaintOverdue(c) || c.escalated).length;

  return (
    <div className="space-y-5">
      {/* Prominent Voice Complaint CTA Strip */}
      <div className="rounded-2xl bg-gradient-to-r from-[#1B6B3A] to-[#223B38] text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-bold">
            {isTe
              ? 'AI వాయిస్ ఫిర్యాదు & ఆటోమేటిక్ వార్డు రూటింగ్'
              : 'AI Voice Complaints & Automatic Ward Routing'}
          </h2>
          <p className="text-xs text-[#DCEBD7] max-w-2xl">
            {isTe
              ? 'తెలుగు లేదా ఇంగ్లీషులో మాట్లాడండి. AI మీ సమస్యను టెక్స్ట్‌గా మార్చి, మీ వార్డు సభ్యుడు మరియు సర్పంచ్‌కు వెంటనే పంపుతుంది.'
              : 'Speak in Telugu or English. AI transcribes, classifies priority, and routes immediately to your Ward Member and Sarpanch.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenVoiceComplaint}
          className="flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#D97724] hover:bg-[#B85D12] text-white text-sm font-bold shadow-lg shrink-0 cursor-pointer transition-transform active:scale-95"
        >
          <Mic className="w-5 h-5" />
          <span>{isTe ? 'మీ సమస్యను చెప్పండి' : 'Speak Your Problem'}</span>
        </button>
      </div>

      {/* Offline Voice Drafts Queue */}
      {offlineDrafts.length > 0 && (
        <div className="rounded-2xl bg-[#FFF6EC] border border-[#F0CFA6] p-4 space-y-2.5 text-xs">
          <div className="font-bold text-[#9A3412] flex items-center justify-between gap-2">
            <span>
              {isTe
                ? `ఆఫ్‌లైన్ వాయిస్ డ్రాఫ్టులు (${offlineDrafts.length}) — నెట్‌వర్క్ వచ్చినప్పుడు పంపడానికి సిద్ధం`
                : `Offline Voice Drafts (${offlineDrafts.length}) — Pending Auto-Retry`}
            </span>
          </div>
          <div className="space-y-2">
            {offlineDrafts.map((d) => (
              <div
                key={d.id}
                className="bg-white rounded-xl border border-[#F0CFA6] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[#162E21]">
                    {getCategoryLabel(d.category, lang)} • {isTe ? `వార్డు ${d.ward}` : `Ward ${d.ward}`}
                  </div>
                  <div className="text-[#455B50] line-clamp-1">
                    {isTe ? d.descriptionTe : d.descriptionEn}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {onRetryDraft && (
                    <button
                      type="button"
                      onClick={() => onRetryDraft(d)}
                      className="px-3 py-1.5 rounded-lg bg-[#1B6B3A] text-white font-bold cursor-pointer"
                    >
                      {isTe ? 'ఇప్పుడు పంపండి' : 'Retry Now'}
                    </button>
                  )}
                  {onDeleteDraft && (
                    <button
                      type="button"
                      onClick={() => onDeleteDraft(d.id)}
                      className="px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 font-semibold cursor-pointer"
                    >
                      {isTe ? 'తొలగించు' : 'Delete'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Controls: Track by ID/Mobile + View Modes */}
      <div className="bg-white rounded-2xl border border-[#DFE3D5] p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#667B70] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={trackQuery}
              onChange={(e) => {
                setTrackQuery(e.target.value);
                if (!e.target.value.trim()) setPhoneResults(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleTrackSearch();
              }}
              placeholder={
                isTe
                  ? 'ఫిర్యాదు ID (KNP-...) లేదా మొబైల్ నంబర్ నమోదు చేయండి'
                  : 'Enter Complaint ID (KNP-...) or Mobile Number'
              }
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#DFE3D5] text-xs"
            />
          </div>
          <button
            type="button"
            onClick={handleTrackSearch}
            className="px-3.5 py-2 rounded-xl bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer shrink-0"
          >
            {isTe ? 'వెతుకు' : 'Track'}
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={wardFilter}
            onChange={(e) => setWardFilter(Number(e.target.value))}
            className="px-3 py-1.5 rounded-lg border border-[#DFE3D5] text-xs bg-[#FAF9F3]"
          >
            <option value={0}>{isTe ? 'అన్ని వార్డులు' : 'All Wards'}</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((w) => (
              <option key={w} value={w}>
                {isTe ? `వార్డు ${w}` : `Ward ${w}`}
              </option>
            ))}
          </select>

          {user && (
            <button
              type="button"
              onClick={() => setScopeFilter((s) => (s === 'mine' ? 'all' : 'mine'))}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer border ${
                scopeFilter === 'mine'
                  ? 'bg-[#223B38] text-[#F4C44E] border-[#223B38]'
                  : 'bg-[#EFF5EA] text-[#1B6B3A] border-[#CFE0C7]'
              }`}
            >
              {scopeFilter === 'mine'
                ? isTe ? `నా ఫిర్యాదులు (${myComplaintsCount})` : `My Complaints (${myComplaintsCount})`
                : isTe ? `నావి మాత్రమే (${myComplaintsCount})` : `My Complaints (${myComplaintsCount})`}
            </button>
          )}

          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer border ${
              viewMode === 'list'
                ? 'bg-[#1B6B3A] text-white border-[#1B6B3A]'
                : 'bg-[#FAF9F3] text-[#162E21] border-[#DFE3D5]'
            }`}
          >
            {isTe ? `జాబితా (${complaints.length})` : `List (${complaints.length})`}
          </button>

          <button
            type="button"
            onClick={() => setViewMode('overdue')}
            className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer border ${
              viewMode === 'overdue'
                ? 'bg-[#D97724] text-white border-[#D97724]'
                : 'bg-[#FFF6EC] text-[#9A3412] border-[#F0CFA6]'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{isTe ? `గడువు ముగిసినవి (${overdueCount})` : `Overdue (${overdueCount})`}</span>
          </button>
        </div>
      </div>

      {/* Content */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#DFE3D5] p-8 text-center text-xs text-[#667B70]">
          {isTe
            ? 'ఇక్కడ ఇంకా AI వాయిస్ ఫిర్యాదులు నమోదు కాలేదు. పైన ఉన్న "మీ సమస్యను చెప్పండి" బటన్ నొక్కి మొదటి ఫిర్యాదు నమోదు చేయండి.'
            : 'No AI voice complaints recorded yet. Press "Speak Your Problem" above to file the first one.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((c) => {
            const p = PRIORITY_META[c.priority] || PRIORITY_META.Medium;
            const overdue = isComplaintOverdue(c);
            const curStepIdx = COMPLAINT_STATUSES.findIndex((s) => s.key === c.status);
            const history = historyMap[c.complaintId];

            return (
              <div
                key={c.complaintId}
                className="bg-white rounded-2xl border border-[#DFE3D5] shadow-sm p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-[11px] font-bold text-[#1B6B3A]">
                        {c.complaintId}
                      </span>
                      <span
                        className="text-[10px] font-bold px-2 py-0.5 rounded border"
                        style={{ backgroundColor: p.bg, color: p.text, borderColor: p.border }}
                      >
                        {isTe ? p.labelTe : p.labelEn}
                      </span>
                      {(overdue || c.escalated) && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-100 text-red-700 border border-red-200 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {c.escalated
                            ? isTe ? 'ఎస్కలేట్ అయింది' : 'Escalated'
                            : isTe ? 'గడువు ముగిసింది' : 'Overdue'}
                        </span>
                      )}
                    </div>
                    <h4 className="font-bold text-sm text-[#162E21] mt-1">
                      {getCategoryLabel(c.category, lang)} •{' '}
                      {isTe ? `వార్డు ${c.ward}` : `Ward ${c.ward}`}
                    </h4>
                    <div className="text-[11px] text-[#667B70]">
                      {getPublicReporterLabel(c, user, lang)} • {c.dateLabel || ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleVoiceStatusRead(c)}
                    title={isTe ? 'స్థితిని వినిపించండి' : 'Read status aloud'}
                    className="p-2 rounded-lg bg-[#EFF5EA] border border-[#CFE0C7] text-[#1B6B3A] hover:bg-[#E1EDE0] cursor-pointer shrink-0"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Bilingual Descriptions */}
                <div className="space-y-1 text-xs bg-[#FAF9F3] rounded-xl p-3 border border-[#EEF2E8]">
                  <p className="font-medium text-[#162E21] leading-relaxed">
                    {isTe ? c.descriptionTe : c.descriptionEn}
                  </p>
                  <p className="text-[11px] text-[#667B70] leading-relaxed">
                    {isTe ? c.descriptionEn : c.descriptionTe}
                  </p>
                </div>

                {/* Original Voice Player */}
                {(c.audioUrl || c.audioMediaId) && (
                  <AudioPlayer
                    compact
                    allowDownload
                    src={c.audioUrl || `/api/media/${c.audioMediaId}`}
                    label={isTe ? 'ఒరిజినల్ వాయిస్ రికార్డింగ్' : 'Original Voice Recording'}
                  />
                )}

                {/* Photos & Video */}
                {(c.photoUrls?.length || c.photoMediaIds?.length || c.videoUrl || c.videoMediaId || c.afterPhotoUrl || c.afterPhotoMediaId) && (
                  <div className="flex gap-2 flex-wrap">
                    {(c.photoUrls?.length
                      ? c.photoUrls
                      : (c.photoMediaIds || []).map((mid) => `/api/media/${mid}`)
                    ).map((src) => (
                      <img
                        key={src}
                        src={src}
                        alt="Complaint proof"
                        onClick={() => onZoomPhoto(src, `${c.complaintId} (Before)`)}
                        className="w-16 h-16 rounded-lg object-cover border border-[#DFE3D5] cursor-pointer"
                      />
                    ))}
                    {(c.afterPhotoUrl || c.afterPhotoMediaId) && (
                      <img
                        src={c.afterPhotoUrl || `/api/media/${c.afterPhotoMediaId}`}
                        alt="After completion proof"
                        onClick={() =>
                          onZoomPhoto(
                            c.afterPhotoUrl || `/api/media/${c.afterPhotoMediaId}`,
                            `${c.complaintId} (After Fix)`
                          )
                        }
                        className="w-16 h-16 rounded-lg object-cover border-2 border-[#1B6B3A] cursor-pointer"
                      />
                    )}
                    {(c.videoUrl || c.videoMediaId) && (
                      <video
                        src={c.videoUrl || `/api/media/${c.videoMediaId}`}
                        controls
                        className="w-40 h-20 rounded-lg border border-[#DFE3D5] bg-black"
                      />
                    )}
                  </div>
                )}

                {/* 7-Step Compact Lifecycle Bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-[#1B6B3A]">
                      {getStatusLabel(c.status, lang)}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#455B50] font-medium">
                      <RepresentativeAvatar
                        src={getOfficialWardMember(c.ward)?.photoURL}
                        name={getOfficialWardMember(c.ward)?.fullName || c.assignedWardMemberName || `Ward ${c.ward}`}
                        size="xs"
                        ringColor="#356E78"
                        className="w-5 h-5"
                      />
                      <span className="truncate max-w-[180px]">
                        {isTe
                          ? getOfficialWardMember(c.ward)?.fullNameTe || c.assignedWardMemberName || `వార్డు ${c.ward}`
                          : getOfficialWardMember(c.ward)?.fullName || c.assignedWardMemberName || `Ward ${c.ward}`}
                      </span>
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {COMPLAINT_STATUSES.slice(0, 6).map((s, idx) => (
                      <div
                        key={s.key}
                        title={isTe ? s.labelTe : s.labelEn}
                        className={`h-1.5 rounded-full ${
                          c.status === 'Rejected'
                            ? 'bg-red-300'
                            : idx <= curStepIdx
                              ? 'bg-[#1B6B3A]'
                              : 'bg-[#DFE3D5]'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {c.rejectionReason && (
                  <div className="text-[11px] bg-red-50 border border-red-200 text-red-700 rounded-lg p-2">
                    <strong>{isTe ? 'తిరస్కరణ కారణం:' : 'Rejection reason:'}</strong> {c.rejectionReason}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 flex-wrap pt-1.5 text-[11px] border-t border-[#EEF2E8]">
                  <button
                    type="button"
                    onClick={() => loadHistory(c.complaintId)}
                    className="font-semibold text-[#455B50] hover:text-[#1B6B3A] hover:underline cursor-pointer"
                  >
                    {history
                      ? isTe ? `చరిత్ర (${history.length})` : `History (${history.length})`
                      : isTe ? 'టైమ్‌లైన్ చూడండి' : 'View timeline'}
                  </button>

                  <div className="flex items-center gap-2 flex-wrap">
                    {user && c.reporterUid === user.uid && c.status === 'Resolved' && (
                      <>
                        <button
                          type="button"
                          disabled={busyComplaintId === c.complaintId}
                          onClick={() => handleCitizenClose(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1B6B3A] text-white font-bold cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{isTe ? 'నిర్ధారించి మూసివేయండి' : 'Confirm & Close'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyComplaintId === c.complaintId}
                          onClick={() => {
                            setReopen(true);
                            setSentiment('unhappy');
                            setFbTarget(c);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-300 bg-red-50 text-red-700 font-bold cursor-pointer disabled:opacity-60"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{isTe ? 'మళ్లీ తెరవండి' : 'Reopen'}</span>
                        </button>
                      </>
                    )}

                    {user &&
                      c.reporterUid === user.uid &&
                      !['Resolved', 'Closed', 'Rejected', 'Escalated'].includes(c.status) &&
                      overdue && (
                        <button
                          type="button"
                          disabled={busyComplaintId === c.complaintId}
                          onClick={() => handleCitizenEscalate(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFF6EC] border border-[#F0CFA6] text-[#9A3412] font-bold cursor-pointer disabled:opacity-60"
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>{isTe ? 'సర్పంచ్‌కు ఎస్కలేట్' : 'Escalate to Sarpanch'}</span>
                        </button>
                      )}

                    {c.status === 'Resolved' && user && (
                      <button
                        type="button"
                        onClick={() => {
                          setReopen(false);
                          setSentiment('happy');
                          setFbTarget(c);
                        }}
                        className="font-bold text-[#D97724] hover:underline cursor-pointer"
                      >
                        {isTe ? 'అభిప్రాయం ఇవ్వండి' : 'Rate & Feedback'}
                      </button>
                    )}
                  </div>
                </div>

                {history && history.length > 0 && (
                  <div className="space-y-1.5 pt-1 text-[11px] border-l-2 border-[#CFE0C7] pl-3">
                    {history.map((h) => (
                      <div key={h.id}>
                        <div className="font-bold text-[#162E21]">
                          {getStatusLabel(h.status, lang)} —{' '}
                          <span className="font-normal text-[#667B70]">{h.actorName}</span>
                        </div>
                        <div className="text-[#455B50]">{isTe ? h.noteTe : h.noteEn}</div>
                        {h.audioMediaId && (
                          <AudioPlayer compact src={`/api/media/${h.audioMediaId}`} className="mt-1" />
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Citizen Post-Resolution Feedback Modal */}
      <Modal
        open={!!fbTarget}
        onClose={() => setFbTarget(null)}
        title={isTe ? 'పౌరుల అభిప్రాయం & రేటింగ్' : 'Citizen Feedback & Rating'}
        subtitle={fbTarget?.complaintId}
      >
        <div className="space-y-4 text-xs">
          <div className="flex justify-center gap-2">
            {[1, 2, 3, 4, 5].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStars(s)}
                className="p-1 cursor-pointer"
              >
                <Star
                  className={`w-7 h-7 ${
                    s <= stars ? 'fill-[#D97724] text-[#D97724]' : 'text-[#DFE3D5]'
                  }`}
                />
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { key: 'happy', labelTe: 'సంతోషం', labelEn: 'Happy', Icon: Smile },
                { key: 'neutral', labelTe: 'సాధారణం', labelEn: 'Neutral', Icon: Meh },
                { key: 'unhappy', labelTe: 'అసంతృప్తి', labelEn: 'Unhappy', Icon: Frown },
              ] as const
            ).map(({ key, labelTe, labelEn, Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setSentiment(key)}
                className={`p-3 rounded-xl border flex flex-col items-center gap-1 font-bold cursor-pointer ${
                  sentiment === key
                    ? 'bg-[#EFF5EA] border-[#1B6B3A] text-[#1B6B3A]'
                    : 'bg-white border-[#DFE3D5] text-[#455B50]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{isTe ? labelTe : labelEn}</span>
              </button>
            ))}
          </div>

          <textarea
            rows={3}
            value={fbComment}
            onChange={(e) => setFbComment(e.target.value)}
            placeholder={isTe ? 'మీ అభిప్రాయాన్ని రాయండి...' : 'Write your comment...'}
            className="w-full px-3 py-2 rounded-xl border border-[#DFE3D5]"
          />

          <button
            type="button"
            onClick={toggleFbVoice}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
              fbRecording
                ? 'bg-red-600 text-white border-red-600'
                : 'bg-[#FAF9F3] text-[#1B6B3A] border-[#CFE0C7]'
            }`}
          >
            <Mic className="w-4 h-4" />
            <span>
              {fbRecording
                ? isTe ? 'రికార్డింగ్ ఆపండి' : 'Stop Recording'
                : fbVoiceBlob
                  ? isTe ? 'వాయిస్ అభిప్రాయం జోడించబడింది' : 'Voice feedback attached'
                  : isTe ? 'వాయిస్ అభిప్రాయం రికార్డ్ చేయండి' : 'Record Voice Feedback'}
            </span>
          </button>

          {fbTarget?.reporterUid === user?.uid && (
            <label className="flex items-center gap-2 cursor-pointer text-red-700 font-semibold">
              <input
                type="checkbox"
                checked={reopen}
                onChange={(e) => setReopen(e.target.checked)}
                className="accent-red-600"
              />
              <span>
                {isTe
                  ? 'సమస్య ఇంకా పరిష్కారం కాలేదు — మళ్లీ తెరవండి'
                  : 'Issue is NOT actually fixed — Reopen complaint'}
              </span>
            </label>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFbTarget(null)}
              className="px-4 py-2 rounded-lg border border-[#DFE3D5] font-semibold cursor-pointer"
            >
              {isTe ? 'రద్దు' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={submittingFb}
              onClick={handleSubmitFeedback}
              className="px-4 py-2 rounded-lg bg-[#1B6B3A] text-white font-bold cursor-pointer"
            >
              {submittingFb
                ? isTe ? 'పంపబడుతోంది...' : 'Saving...'
                : isTe ? 'అభిప్రాయం పంపండి' : 'Submit Feedback'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

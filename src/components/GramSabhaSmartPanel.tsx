import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Megaphone,
  Mic,
  Plus,
  Sparkles,
  Square,
  Volume2,
  Vote,
} from 'lucide-react';
import type { Lang } from '../types/portal';
import {
  castPollVote,
  createCommunityPoll,
  hasUserVotedPoll,
  publishVoiceAnnouncement,
  type SmartAnnouncement,
  type SmartPoll,
  type SmartUserProfile,
} from '../lib/firestoreService';
import { translateAnnouncementWithAi, uploadMediaFile } from '../lib/smartApi';
import { readAloudText } from '../lib/smartData';
import { AudioPlayer } from './AudioPlayer';
import { formatFirebaseGoogleAuthError } from '../lib/firebase';

interface GramSabhaSmartPanelProps {
  lang: Lang;
  user: SmartUserProfile | null;
  announcements: SmartAnnouncement[];
  polls: SmartPoll[];
  onSignInGoogle: () => Promise<void>;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

export function GramSabhaSmartPanel({
  lang,
  user,
  announcements,
  polls,
  onSignInGoogle,
  onToast,
}: GramSabhaSmartPanelProps) {
  const isTe = lang === 'te';
  const isOfficial = user && ['admin', 'sarpanch', 'secretary'].includes(user.role);

  // Track which polls user has voted in
  const [votedMap, setVotedMap] = useState<Record<string, boolean>>({});
  const [votingId, setVotingId] = useState<string | null>(null);

  // New poll form (officials)
  const [pollOpen, setPollOpen] = useState(false);
  const [qTe, setQTe] = useState('');
  const [qEn, setQEn] = useState('');
  const [opts, setOpts] = useState(['', '']);

  // Voice announcement form (officials)
  const [annOpen, setAnnOpen] = useState(false);
  const [aTitleTe, setATitleTe] = useState('');
  const [aTitleEn, setATitleEn] = useState('');
  const [aBodyTe, setABodyTe] = useState('');
  const [aBodyEn, setABodyEn] = useState('');
  const [aPriority, setAPriority] = useState<'normal' | 'urgent'>('normal');
  const [aWard, setAWard] = useState(0);
  const [aBlob, setABlob] = useState<Blob | null>(null);
  const [aRecording, setARecording] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (!user) return;
    polls.forEach((p) => {
      hasUserVotedPoll(p.id, user.uid).then((voted) => {
        if (voted) setVotedMap((prev) => ({ ...prev, [p.id]: true }));
      });
    });
  }, [polls, user]);

  const handleVote = async (poll: SmartPoll, optionIndex: number) => {
    if (!user) {
      onToast(isTe ? 'ఓటు వేయడానికి Google తో సైన్ ఇన్ చేయండి.' : 'Sign in with Google to vote.', 'info');
      return;
    }
    if (votedMap[poll.id]) return;
    setVotingId(poll.id);
    try {
      await castPollVote(poll, user.uid, optionIndex);
      setVotedMap((prev) => ({ ...prev, [poll.id]: true }));
      onToast(isTe ? 'మీ ఓటు నమోదైంది!' : 'Your vote has been recorded!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to vote.', 'error');
    } finally {
      setVotingId(null);
    }
  };

  const toggleRecordAnnouncement = async () => {
    if (aRecording) {
      recRef.current?.stop();
      setARecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setABlob(new Blob(chunksRef.current, { type: 'audio/webm' }));
      };
      recRef.current = rec;
      rec.start();
      setARecording(true);
    } catch {
      onToast(isTe ? 'మైక్ అనుమతి అవసరం.' : 'Microphone permission required.', 'error');
    }
  };

  const handleAutoTranslate = async () => {
    setTranslating(true);
    try {
      let mediaId: string | undefined;
      let audioUrl: string | undefined;
      if (aBlob) {
        const up = await uploadMediaFile(aBlob, `ann-${Date.now()}.webm`, 'audio');
        mediaId = up.mediaId;
        audioUrl = up.storageBackend === 'firebase' ? up.url : undefined;
      }
      const res = await translateAnnouncementWithAi({
        title: aTitleTe || aTitleEn,
        text: aBodyTe || aBodyEn,
        mediaId,
        audioUrl,
      });
      setATitleTe(res.titleTe);
      setATitleEn(res.titleEn);
      setABodyTe(res.bodyTe);
      setABodyEn(res.bodyEn);
      onToast(isTe ? 'ద్విభాషా అనువాదం సిద్ధమైంది!' : 'Bilingual translation ready!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Translation failed.', 'error');
    } finally {
      setTranslating(false);
    }
  };

  const handlePublishAnnouncement = async () => {
    if (!user || !isOfficial) return;
    if (!aTitleTe.trim() && !aTitleEn.trim()) {
      onToast(isTe ? 'దయచేసి శీర్షిక నమోదు చేయండి.' : 'Please enter an announcement title.', 'error');
      return;
    }
    setPublishing(true);
    try {
      let audioMediaId: string | undefined;
      if (aBlob) {
        const up = await uploadMediaFile(aBlob, `ann-${Date.now()}.webm`, 'audio');
        audioMediaId = up.mediaId;
      }
      await publishVoiceAnnouncement({
        actor: user,
        titleTe: aTitleTe.trim() || aTitleEn.trim(),
        titleEn: aTitleEn.trim() || aTitleTe.trim(),
        bodyTe: aBodyTe.trim() || aBodyEn.trim(),
        bodyEn: aBodyEn.trim() || aBodyTe.trim(),
        priority: aPriority,
        ward: aWard,
        audioMediaId,
      });
      onToast(isTe ? 'వాయిస్ ప్రకటన ప్రచురించబడింది!' : 'Voice announcement published!', 'success');
      setAnnOpen(false);
      setATitleTe('');
      setATitleEn('');
      setABodyTe('');
      setABodyEn('');
      setABlob(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to publish.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleCreatePoll = async () => {
    if (!user || !isOfficial) return;
    const validOpts = opts.map((o) => o.trim()).filter(Boolean);
    if ((!qTe.trim() && !qEn.trim()) || validOpts.length < 2) {
      onToast(isTe ? 'ప్రశ్న మరియు కనీసం 2 ఎంపికలు ఇవ్వండి.' : 'Provide a question and at least 2 options.', 'error');
      return;
    }
    try {
      await createCommunityPoll({
        actor: user,
        questionTe: qTe.trim() || qEn.trim(),
        questionEn: qEn.trim() || qTe.trim(),
        options: validOpts,
        ward: 0,
      });
      onToast(isTe ? 'కొత్త పోల్ సృష్టించబడింది!' : 'Community poll created!', 'success');
      setPollOpen(false);
      setQTe('');
      setQEn('');
      setOpts(['', '']);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Poll creation failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Community Voice Announcements */}
      <div className="bg-white rounded-2xl border border-[#DFE3D5] shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-[#EFF5EA] border-b border-[#CFE0C7] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sm text-[#162E21]">
            <Megaphone className="w-4 h-4 text-[#D97724]" />
            <span>{isTe ? 'కమ్యూనిటీ వాయిస్ ప్రకటనలు' : 'Community Voice Announcements'}</span>
          </div>
          {isOfficial && (
            <button
              type="button"
              onClick={() => setAnnOpen((v) => !v)}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isTe ? 'కొత్త వాయిస్ ప్రకటన' : 'New Voice Announcement'}</span>
            </button>
          )}
        </div>

        {annOpen && isOfficial && (
          <div className="p-4 bg-[#FAF9F3] border-b border-[#DFE3D5] space-y-3 text-xs">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={toggleRecordAnnouncement}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-bold text-white cursor-pointer ${
                  aRecording ? 'bg-red-600 animate-pulse' : 'bg-[#D97724]'
                }`}
              >
                {aRecording ? <Square className="w-3.5 h-3.5 fill-current" /> : <Mic className="w-3.5 h-3.5" />}
                <span>
                  {aRecording
                    ? isTe ? 'రికార్డింగ్ ఆపండి' : 'Stop Recording'
                    : aBlob
                      ? isTe ? 'మళ్లీ రికార్డ్ చేయండి' : 'Re-record Voice'
                      : isTe ? 'వాయిస్ రికార్డ్ చేయండి' : 'Record Voice'}
                </span>
              </button>
              <button
                type="button"
                disabled={translating}
                onClick={handleAutoTranslate}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#223B38] text-white font-bold cursor-pointer"
              >
                {translating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-[#F3D19C]" />}
                <span>{isTe ? 'AI తెలుగు ↔ ఇంగ్లీష్ అనువాదం' : 'AI Transcribe & Translate'}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input value={aTitleTe} onChange={(e) => setATitleTe(e.target.value)} placeholder="Telugu Title" className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white" />
              <input value={aTitleEn} onChange={(e) => setATitleEn(e.target.value)} placeholder="English Title" className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white" />
              <textarea rows={2} value={aBodyTe} onChange={(e) => setABodyTe(e.target.value)} placeholder="Telugu Message" className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white" />
              <textarea rows={2} value={aBodyEn} onChange={(e) => setABodyEn(e.target.value)} placeholder="English Message" className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select value={aPriority} onChange={(e) => setAPriority(e.target.value as 'normal' | 'urgent')} className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white">
                <option value="normal">Normal</option>
                <option value="urgent">Urgent</option>
              </select>
              <select value={aWard} onChange={(e) => setAWard(Number(e.target.value))} className="px-2.5 py-1.5 rounded-lg border border-[#DFE3D5] bg-white">
                <option value={0}>{isTe ? 'మొత్తం గ్రామం' : 'All Wards'}</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((w) => (
                  <option key={w} value={w}>{isTe ? `వార్డు ${w}` : `Ward ${w}`}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={publishing}
                onClick={handlePublishAnnouncement}
                className="ml-auto px-4 py-2 rounded-lg bg-[#1B6B3A] text-white font-bold cursor-pointer"
              >
                {publishing ? 'Publishing...' : isTe ? 'ప్రచురించండి' : 'Publish'}
              </button>
            </div>
          </div>
        )}

        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          {announcements.length === 0 ? (
            <p className="text-xs text-[#667B70] col-span-full text-center py-4">
              {isTe ? 'కొత్త వాయిస్ ప్రకటనలు ఇంకా ప్రచురించబడలేదు.' : 'No live voice announcements published yet.'}
            </p>
          ) : (
            announcements.map((a) => (
              <div
                key={a.id}
                className={`rounded-xl border p-3.5 space-y-2 text-xs ${
                  a.priority === 'urgent' ? 'bg-[#FFF6EC] border-[#F0CFA6]' : 'bg-[#FAF9F3] border-[#DFE3D5]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold text-[#162E21]">{isTe ? a.titleTe : a.titleEn}</div>
                  <button
                    type="button"
                    onClick={() =>
                      readAloudText(isTe ? `${a.titleTe}. ${a.bodyTe}` : `${a.titleEn}. ${a.bodyEn}`, lang)
                    }
                    className="p-1.5 rounded-lg bg-white border border-[#DFE3D5] text-[#1B6B3A] cursor-pointer shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[#455B50] leading-relaxed">{isTe ? a.bodyTe : a.bodyEn}</p>
                {a.audioMediaId && (
                  <AudioPlayer compact src={`/api/media/${a.audioMediaId}`} label={isTe ? 'వాయిస్ ప్రకటన వినండి' : 'Listen to Announcement'} />
                )}
                <div className="text-[10px] text-[#667B70]">
                  {a.postedByName} • {a.ward === 0 ? (isTe ? 'అన్ని వార్డులు' : 'All Wards') : `Ward ${a.ward}`}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Authenticated Duplicate-Locked Community Polls */}
      <div className="bg-white rounded-2xl border border-[#DFE3D5] shadow-sm overflow-hidden">
        <div className="px-4 py-3 bg-[#EFF5EA] border-b border-[#CFE0C7] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sm text-[#162E21]">
            <Vote className="w-4 h-4 text-[#1B6B3A]" />
            <span>{isTe ? 'గ్రామ సభ కమ్యూనిటీ పోల్స్ (ఒక్కరికి ఒకే ఓటు)' : 'Gram Sabha Community Polls (One Vote per Citizen)'}</span>
          </div>
          {isOfficial && (
            <button
              type="button"
              onClick={() => setPollOpen((v) => !v)}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1B6B3A] text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isTe ? 'కొత్త పోల్' : 'Create Poll'}</span>
            </button>
          )}
        </div>

        {pollOpen && isOfficial && (
          <div className="p-4 bg-[#FAF9F3] border-b border-[#DFE3D5] space-y-2.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input value={qTe} onChange={(e) => setQTe(e.target.value)} placeholder="Question (Telugu)" className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white" />
              <input value={qEn} onChange={(e) => setQEn(e.target.value)} placeholder="Question (English)" className="px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white" />
            </div>
            {opts.map((o, idx) => (
              <input
                key={idx}
                value={o}
                onChange={(e) => setOpts((prev) => prev.map((x, i) => (i === idx ? e.target.value : x)))}
                placeholder={`Option ${idx + 1}`}
                className="w-full px-3 py-1.5 rounded-lg border border-[#DFE3D5] bg-white"
              />
            ))}
            <div className="flex items-center gap-2">
              {opts.length < 6 && (
                <button
                  type="button"
                  onClick={() => setOpts((p) => [...p, ''])}
                  className="text-[#1B6B3A] font-bold hover:underline cursor-pointer"
                >
                  + Add option
                </button>
              )}
              <button
                type="button"
                onClick={handleCreatePoll}
                className="ml-auto px-4 py-2 rounded-lg bg-[#1B6B3A] text-white font-bold cursor-pointer"
              >
                {isTe ? 'పోల్ ప్రారంభించు' : 'Launch Poll'}
              </button>
            </div>
          </div>
        )}

        <div className="p-4 space-y-4">
          {!user && (
            <div className="rounded-xl bg-[#FFF6EC] border border-[#F0CFA6] p-3 flex items-center justify-between gap-2 text-xs">
              <span className="text-[#6B3A10]">
                {isTe ? 'పోల్స్‌లో ఓటు వేయడానికి Google తో సైన్ ఇన్ చేయండి.' : 'Sign in with Google to cast your verified single vote.'}
              </span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await onSignInGoogle();
                  } catch (e) {
                    onToast(formatFirebaseGoogleAuthError(e, lang).message, 'error');
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-[#1B6B3A] text-white font-bold cursor-pointer shrink-0"
              >
                {isTe ? 'సైన్ ఇన్' : 'Sign In'}
              </button>
            </div>
          )}

          {polls.length === 0 ? (
            <p className="text-xs text-[#667B70] text-center py-4">
              {isTe ? 'ప్రస్తుతం సక్రియ పోల్స్ లేవు.' : 'No active community polls right now.'}
            </p>
          ) : (
            polls.map((poll) => {
              const totalVotes = (poll.voteCounts || []).reduce((a, b) => a + b, 0);
              const voted = Boolean(votedMap[poll.id]);
              return (
                <div key={poll.id} className="rounded-xl border border-[#DFE3D5] p-4 space-y-3 bg-[#FAF9F3]">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-bold text-sm text-[#162E21]">
                      {isTe ? poll.questionTe : poll.questionEn}
                    </h4>
                    {voted && (
                      <span className="flex items-center gap-1 text-[11px] font-bold text-[#1B6B3A] shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                        {isTe ? 'ఓటు వేశారు' : 'Voted'}
                      </span>
                    )}
                  </div>
                  <div className="space-y-2 text-xs">
                    {poll.options.map((opt, idx) => {
                      const count = poll.voteCounts?.[idx] || 0;
                      const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                      return (
                        <button
                          key={opt + idx}
                          type="button"
                          disabled={!poll.active || voted || votingId === poll.id}
                          onClick={() => handleVote(poll, idx)}
                          className="w-full text-left rounded-lg border border-[#CFE0C7] bg-white p-2.5 hover:border-[#1B6B3A] disabled:cursor-default cursor-pointer relative overflow-hidden"
                        >
                          <div
                            className="absolute inset-y-0 left-0 bg-[#DCEBD7]/70 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                          <div className="relative flex items-center justify-between gap-2 font-semibold">
                            <span className="text-[#162E21]">{opt}</span>
                            <span className="text-[#1B6B3A]">
                              {count} ({pct}%)
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-[10px] text-[#667B70]">
                    {isTe ? `మొత్తం ఓట్లు: ${totalVotes}` : `Total votes: ${totalVotes}`}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

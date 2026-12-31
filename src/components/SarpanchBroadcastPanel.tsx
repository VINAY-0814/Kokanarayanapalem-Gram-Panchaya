import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Languages,
  Loader2,
  Megaphone,
  Mic,
  Radio,
  RefreshCw,
  Send,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Lang, Ward } from '../types/portal';
import {
  analyzeComplaintWithAi,
  fetchWardBroadcastHistory,
  sendWardVoiceBroadcast,
  translateAnnouncementWithAi,
  uploadMediaFile,
  type DeliveryStatus,
  type WardBroadcastOutcomeDto,
} from '../lib/smartApi';
import type { ComplaintPriority } from '../lib/smartData';
import type { SmartUserProfile } from '../lib/firestoreService';
import {
  saveWardBroadcastToFirestore,
  subscribeWardBroadcastAcks,
  subscribeWardBroadcasts,
  type FirestoreWardBroadcast,
  type FirestoreWardBroadcastAck,
} from '../lib/broadcastStore';

interface SarpanchBroadcastPanelProps {
  lang: Lang;
  wards: Ward[];
  senderName: string;
  actor?: SmartUserProfile | null;
  twilioConfigured?: boolean;
  whatsappConfigured?: boolean;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

interface QuickTemplate {
  id: string;
  labelTe: string;
  labelEn: string;
  title: string;
  priority: ComplaintPriority;
  transcriptTe: string;
  translationEn: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results?: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const QUICK_TEMPLATES: QuickTemplate[] = [
  {
    id: 'water',
    labelTe: 'తాగునీటి సరఫరా',
    labelEn: 'Water Supply',
    title: 'Water Supply Alert',
    priority: 'High',
    transcriptTe:
      'ఈరోజు సాయంత్రం 5 గంటలకు ట్యాంక్ మరమ్మతు కారణంగా తాగునీటి సరఫరా 2 గంటలు ఆలస్యమవుతుంది. మీ వార్డు ప్రజలకు వెంటనే తెలియజేయండి.',
    translationEn:
      'Drinking water supply will be delayed by 2 hours this evening at 5 PM due to tank repair. Please inform your ward residents promptly.',
  },
  {
    id: 'emergency',
    labelTe: 'అత్యవసర తుఫాను / విద్యుత్',
    labelEn: 'Emergency Storm',
    title: 'Urgent Safety Alert',
    priority: 'Emergency',
    transcriptTe:
      'అత్యవసర హెచ్చరిక: భారీ వర్షం మరియు గాలుల కారణంగా విద్యుత్ తీగలు, తక్కువ స్థాయి వంతెనల వద్ద అప్రమత్తంగా ఉండాలి. సమస్యలుంటే వెంటనే పోర్టల్‌లో తెలపండి.',
    translationEn:
      'Urgent alert: Due to heavy rain and winds, stay cautious near power lines and low-lying culverts. Report any issues immediately on the portal.',
  },
  {
    id: 'gram-sabha',
    labelTe: 'గ్రామ సభ సమావేశం',
    labelEn: 'Gram Sabha',
    title: 'Gram Sabha Notice',
    priority: 'Medium',
    transcriptTe:
      'రేపు ఉదయం 10 గంటలకు గ్రామ పంచాయతీ కార్యాలయంలో ప్రత్యేక గ్రామ సభ సమావేశం జరుగుతుంది. వార్డు సభ్యులందరూ ప్రజలతో హాజరు కావాలి.',
    translationEn:
      'Special Gram Sabha meeting tomorrow at 10 AM at the Panchayat Office. All ward members please attend with residents.',
  },
  {
    id: 'sanitation',
    labelTe: 'పారిశుధ్య కార్యక్రమం',
    labelEn: 'Sanitation Drive',
    title: 'Cleanliness Drive',
    priority: 'Medium',
    transcriptTe:
      'రేపు ఉదయం 7 గంటల నుండి పారిశుధ్య మరియు బ్లీచింగ్ చల్లే కార్యక్రమం ఉంటుంది. మీ వార్డులోని డ్రైనేజీ సమస్యల వివరాలను ముందుగా సిద్ధం చేయండి.',
    translationEn:
      'Sanitation and bleaching powder drive starts tomorrow at 7 AM. Please prepare details of any drainage hotspots in your ward.',
  },
];

const STATUS_STYLE: Record<DeliveryStatus, { bg: string; text: string; border: string; te: string; en: string }> = {
  queued: { bg: '#FFF6EC', text: '#9A3412', border: '#F0CFA6', te: 'క్యూలో', en: 'Queued' },
  sent: { bg: '#EBF4F6', text: '#1F5660', border: '#B9D6DC', te: 'పంపబడింది', en: 'Sent' },
  delivered: { bg: '#EFF5EA', text: '#1B6B3A', border: '#CFE0C7', te: 'చేరింది', en: 'Delivered' },
  failed: { bg: '#FCEBE9', text: '#A62B22', border: '#F2C0BC', te: 'విఫలం', en: 'Failed' },
};

function estimateSmsSegments(text: string): { chars: number; segments: number; isUnicode: boolean } {
  const chars = text.length;
  const isUnicode = /[^\x00-\x7F]/.test(text);
  if (chars === 0) return { chars: 0, segments: 0, isUnicode };
  if (isUnicode) {
    return {
      chars,
      segments: chars <= 70 ? 1 : Math.ceil(chars / 67),
      isUnicode: true,
    };
  }
  return {
    chars,
    segments: chars <= 160 ? 1 : Math.ceil(chars / 153),
    isUnicode: false,
  };
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function SarpanchBroadcastPanel({
  lang,
  wards,
  senderName,
  actor = null,
  twilioConfigured = false,
  whatsappConfigured = false,
  onToast,
}: SarpanchBroadcastPanelProps) {
  const isTe = lang === 'te';

  const [selectedWards, setSelectedWards] = useState<number[]>(() =>
    wards.map((w) => w.id).filter((id) => id >= 1 && id <= 8)
  );
  const [title, setTitle] = useState('');
  const [transcriptTe, setTranscriptTe] = useState('');
  const [translationEn, setTranslationEn] = useState('');
  const [priority, setPriority] = useState<ComplaintPriority>('High');
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Voice recording & transcription state
  const [recording, setRecording] = useState(false);
  const [recordMode, setRecordMode] = useState<'none' | 'media' | 'speech'>('none');
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  // Broadcast dispatch & history state
  const [sending, setSending] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [history, setHistory] = useState<WardBroadcastOutcomeDto[]>([]);
  const [fsBroadcasts, setFsBroadcasts] = useState<FirestoreWardBroadcast[]>([]);
  const [fsAcks, setFsAcks] = useState<FirestoreWardBroadcastAck[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [liveTwilio, setLiveTwilio] = useState(twilioConfigured);
  const [liveWhatsApp, setLiveWhatsApp] = useState(whatsappConfigured);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setLiveTwilio(twilioConfigured);
    setLiveWhatsApp(whatsappConfigured);
  }, [twilioConfigured, whatsappConfigured]);

  const stopAllCapture = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (speechRef.current) {
      try {
        speechRef.current.stop();
      } catch {
        // ignore
      }
      speechRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setRecording(false);
    setRecordMode('none');
  }, []);

  useEffect(() => {
    return () => {
      stopAllCapture();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [stopAllCapture]);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await fetchWardBroadcastHistory(15);
      setHistory(res.broadcasts);
      setLiveTwilio(res.twilioConfigured);
      setLiveWhatsApp(res.whatsappConfigured);
    } catch {
      // Keep UI usable with Firestore broadcasts even if server SMS history is unavailable
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    if (!actor) return;
    const unsubB = subscribeWardBroadcasts(actor, setFsBroadcasts);
    const unsubA = subscribeWardBroadcastAcks(actor, setFsAcks);
    return () => {
      unsubB();
      unsubA();
    };
  }, [actor]);

  const sortedWards = useMemo(() => [...wards].sort((a, b) => a.id - b.id), [wards]);

  const toggleWard = (wardId: number) => {
    setConfirmOpen(false);
    setSelectedWards((prev) =>
      prev.includes(wardId) ? prev.filter((id) => id !== wardId) : [...prev, wardId].sort((a, b) => a - b)
    );
  };

  const selectAllWards = () => {
    setConfirmOpen(false);
    setSelectedWards(sortedWards.map((w) => w.id));
  };

  const clearWards = () => {
    setConfirmOpen(false);
    setSelectedWards([]);
  };

  const applyTemplate = (tpl: QuickTemplate) => {
    setConfirmOpen(false);
    setTitle(tpl.title);
    setPriority(tpl.priority);
    setTranscriptTe(tpl.transcriptTe);
    setTranslationEn(tpl.translationEn);
  };

  const previewBody = useMemo(() => {
    const cleanTe = transcriptTe.trim() || (isTe ? '[తెలుగు వాయిస్-అలర్ట్ సందేశం ఇక్కడ కనిపిస్తుంది]' : '[Your Telugu voice-alert transcript appears here]');
    const isUrgent = priority === 'Emergency';
    const titlePart = title.trim() ? ` (${title.trim()})` : '';
    return [
      'కొకనారాయణపాలెం గ్రామ పంచాయతీ',
      isUrgent ? `అత్యవసర సర్పంచ్ వాయిస్ అలర్ట్${titlePart}` : `సర్పంచ్ వాయిస్ అలర్ట్${titlePart}`,
      '---',
      cleanTe,
      translationEn.trim() ? `\nEN: ${translationEn.trim()}` : '',
      '---',
      `${isUrgent ? 'URGENT SARPANCH VOICE ALERT' : 'SARPANCH VOICE ALERT'} [${priority.toUpperCase()}]`,
      `From: ${senderName || 'Sarpanch'}`,
    ]
      .filter(Boolean)
      .join('\n');
  }, [transcriptTe, translationEn, priority, title, senderName, isTe]);

  const smsStats = useMemo(() => estimateSmsSegments(previewBody), [previewBody]);

  const startTimer = () => {
    setRecordSeconds(0);
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
  };

  const handleStartTeluguVoice = async () => {
    if (recording || transcribing) {
      stopAllCapture();
      return;
    }
    setConfirmOpen(false);

    const SpeechCtor = getSpeechRecognitionCtor();
    const canMediaRecord =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined';

    if (canMediaRecord) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : '';
        const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
        chunksRef.current = [];
        rec.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };
        rec.onstop = async () => {
          const blob = new Blob(chunksRef.current, { type: mime || 'audio/webm' });
          chunksRef.current = [];
          if (streamRef.current) {
            streamRef.current.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
          }
          if (blob.size < 200) return;
          setTranscribing(true);
          try {
            const uploaded = await uploadMediaFile(blob, `sarpanch_alert_${Date.now()}.webm`, 'audio');
            const ai = await analyzeComplaintWithAi({
              mediaId: uploaded.mediaId,
              audioUrl: uploaded.url,
              lang: 'te',
            });
            const nextTe = (ai.descriptionTe || ai.transcript || '').trim();
            if (nextTe) {
              setTranscriptTe((prev) => (prev.trim() ? `${prev.trim()} ${nextTe}` : nextTe));
            }
            if (ai.descriptionEn && !translationEn.trim()) {
              setTranslationEn(ai.descriptionEn.trim());
            }
            onToast(
              isTe ? 'తెలుగు వాయిస్ రికార్డింగ్ SMS టెక్స్ట్‌గా మార్చబడింది!' : 'Telugu voice recording transcribed to SMS text!',
              'success'
            );
          } catch (err) {
            onToast(
              err instanceof Error
                ? err.message
                : isTe
                  ? 'వాయిస్ ట్రాన్స్‌క్రిప్షన్ విఫలమైంది. దయచేసి టైప్ చేయండి.'
                  : 'Voice transcription failed. You can edit or type manually.',
              'error'
            );
          } finally {
            setTranscribing(false);
          }
        };
        mediaRecorderRef.current = rec;
        rec.start(250);
        setRecording(true);
        setRecordMode('media');
        startTimer();
        return;
      } catch {
        // Fall through to SpeechRecognition if mic permissions or MediaRecorder fail
      }
    }

    if (SpeechCtor) {
      try {
        const sr = new SpeechCtor();
        sr.lang = 'te-IN';
        sr.interimResults = false;
        sr.continuous = true;
        sr.onresult = (event) => {
          const results = event.results;
          if (!results || results.length === 0) return;
          const last = results[results.length - 1];
          const text = last?.[0]?.transcript?.trim();
          if (text) {
            setTranscriptTe((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
          }
        };
        sr.onerror = () => {
          stopAllCapture();
          onToast(
            isTe
              ? 'మైక్రోఫోన్ అందుబాటులో లేదు. దయచేసి టెక్స్ట్ టైప్ చేయండి లేదా టెంప్లేట్ ఎంచుకోండి.'
              : 'Microphone dictation unavailable. Please pick a template or type Telugu text.',
            'info'
          );
        };
        sr.onend = () => {
          if (timerRef.current !== null) {
            window.clearInterval(timerRef.current);
            timerRef.current = null;
          }
          speechRef.current = null;
          setRecording(false);
          setRecordMode('none');
        };
        speechRef.current = sr;
        sr.start();
        setRecording(true);
        setRecordMode('speech');
        startTimer();
        return;
      } catch {
        // ignore and notify below
      }
    }

    onToast(
      isTe
        ? 'ఈ బ్రౌజర్‌లో వాయిస్ రికార్డింగ్ లేదు. తెలుగు టెంప్లేట్‌ను ఎంచుకుని మార్చవచ్చు.'
        : 'Voice capture is not supported in this browser. Pick a quick Telugu template or type directly.',
      'info'
    );
  };

  const handleAutoTranslate = async () => {
    const src = transcriptTe.trim();
    if (!src) {
      onToast(isTe ? 'ముందుగా తెలుగు సందేశం రాయండి.' : 'Enter a Telugu message first.', 'info');
      return;
    }
    setTranslating(true);
    try {
      const res = await translateAnnouncementWithAi({ title: title.trim() || 'Voice Alert', text: src });
      if (res.bodyEn) setTranslationEn(res.bodyEn.trim());
      onToast(isTe ? 'ఇంగ్లీష్ అనువాదం జోడించబడింది!' : 'English summary added!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Translation failed.', 'error');
    } finally {
      setTranslating(false);
    }
  };

  const handleListenPreview = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onToast(isTe ? 'ఈ బ్రౌజర్‌లో రీడ్-అలౌడ్ అందుబాటులో లేదు.' : 'Speech preview unavailable in this browser.', 'info');
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const text = transcriptTe.trim();
    if (!text) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'te-IN';
    utter.rate = 0.95;
    const voices = window.speechSynthesis.getVoices();
    const teVoice = voices.find((v) => v.lang.toLowerCase().startsWith('te'));
    if (teVoice) utter.voice = teVoice;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const handleSendBroadcast = async () => {
    const cleanTe = transcriptTe.trim();
    if (selectedWards.length === 0) {
      onToast(isTe ? 'కనీసం ఒక వార్డును ఎంచుకోండి.' : 'Select at least one ward.', 'error');
      return;
    }
    if (cleanTe.length < 3) {
      onToast(
        isTe ? 'కనీసం 3 అక్షరాల తెలుగు సందేశం రాయండి.' : 'Enter at least 3 characters for the Telugu transcript.',
        'error'
      );
      return;
    }

    setSending(true);
    try {
      const outcome = await sendWardVoiceBroadcast({
        wards: selectedWards,
        title: title.trim() || undefined,
        transcriptTe: cleanTe,
        translationEn: translationEn.trim() || undefined,
        priority,
      });
      if (actor) {
        try {
          const smsStatus: 'queued' | 'sent' | 'failed' =
            outcome.summary.sent > 0
              ? 'sent'
              : outcome.summary.failed > 0 && outcome.summary.queued === 0
                ? 'failed'
                : 'queued';
          await saveWardBroadcastToFirestore(
            {
              id: outcome.broadcastId,
              title: outcome.title,
              transcriptTe: outcome.transcriptTe,
              translationEn: outcome.translationEn,
              priority: outcome.priority,
              isUrgent: outcome.isUrgent,
              targetWards: outcome.targetWards,
              messageBody: outcome.messageBody || previewBody,
              createdAt: outcome.createdAt,
              smsStatus,
              whatsappStatus: outcome.whatsappConfigured ? smsStatus : 'queued',
            },
            actor
          );
        } catch (fsErr) {
          console.warn('Firestore broadcast mirror warning:', fsErr);
        }
      }
      setHistory((prev) => [outcome, ...prev.filter((h) => h.broadcastId !== outcome.broadcastId)].slice(0, 20));
      setExpandedId(outcome.broadcastId);
      setConfirmOpen(false);
      setTitle('');
      setTranscriptTe('');
      setTranslationEn('');
      onToast(
        outcome.summary.sent > 0
          ? isTe
            ? `${outcome.summary.sent}/${outcome.summary.total} వార్డు సభ్యులకు SMS పంపబడింది!`
            : `Broadcast sent to ${outcome.summary.sent}/${outcome.summary.total} ward member(s)!`
          : isTe
            ? `${outcome.summary.queued} వార్డు సభ్యుల SMS లాగ్ క్యూలో సేవ్ అయింది (Twilio సెటప్ తర్వాత లైవ్ వెళుతుంది).`
            : `Queued ${outcome.summary.queued}/${outcome.summary.total} ward alert(s) safely in SMS log.`,
        outcome.summary.failed > 0 && outcome.summary.sent === 0 && outcome.summary.queued === 0 ? 'error' : 'success'
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : isTe ? 'బ్రాడ్‌కాస్ట్ పంపడం విఫలమైంది.' : 'Broadcast failed.',
        'error'
      );
    } finally {
      setSending(false);
    }
  };

  const canAttemptSend = selectedWards.length > 0 && transcriptTe.trim().length >= 3 && !sending && !recording && !transcribing;

  return (
    <div className="bg-white rounded-2xl border border-[#DFE3D5] overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 bg-[#FAF9F3] border-b border-[#DFE3D5] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#D97724] text-white flex items-center justify-center shrink-0">
            <Megaphone className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-sm sm:text-base text-[#162E21]">
              {isTe
                ? 'తెలుగు వాయిస్-అలర్ట్ బల్క్ SMS ప్రసారం'
                : 'Bulk SMS Telugu Voice-Alert Broadcaster'}
            </h3>
            <p className="text-[11px] text-[#455B50]">
              {isTe
                ? 'తెలుగులో మాట్లాడి లేదా టైప్ చేసి ఎంచుకున్న వార్డు సభ్యులందరికీ తక్షణమే SMS / WhatsApp హెచ్చరికలు పంపండి.'
                : 'Dictate in Telugu or use a template to send instant bilingual SMS / WhatsApp transcript alerts to selected ward members.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold shrink-0">
          <span className="px-2 py-1 rounded-lg border bg-[#EFF5EA] text-[#1B6B3A] border-[#CFE0C7]">
            ● {isTe ? 'Firestore లైవ్ రసీదు' : 'Firestore Live Acks'}
          </span>
          <span
            className={`px-2 py-1 rounded-lg border ${
              liveTwilio
                ? 'bg-[#EFF5EA] text-[#1B6B3A] border-[#CFE0C7]'
                : 'bg-[#FFF6EC] text-[#9A3412] border-[#F0CFA6]'
            }`}
          >
            {liveTwilio ? '● Twilio SMS Live' : '○ SMS Queued Log Mode'}
          </span>
          <span
            className={`px-2 py-1 rounded-lg border ${
              liveWhatsApp
                ? 'bg-[#EFF5EA] text-[#1B6B3A] border-[#CFE0C7]'
                : 'bg-[#FAF9F3] text-[#455B50] border-[#DFE3D5]'
            }`}
          >
                {liveWhatsApp ? '● WhatsApp Live' : '○ WA Queued'}
          </span>
        </div>
      </div>

      {/* Main Composer Grid */}
      <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
        {/* Left: Target Wards + Voice Composer */}
        <div className="lg:col-span-7 space-y-4">
          {/* Quick Templates */}
          <div className="space-y-1.5">
            <div className="font-bold text-[#162E21]">
              {isTe ? 'త్వరిత తెలుగు అలర్ట్ టెంప్లేట్‌లు' : 'Quick Telugu Alert Templates'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                    tpl.priority === 'Emergency'
                      ? 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100'
                      : 'bg-[#FAF9F3] border-[#DFE3D5] text-[#162E21] hover:border-[#1B6B3A] hover:bg-[#EFF5EA]'
                  }`}
                >
                  {isTe ? tpl.labelTe : tpl.labelEn}
                </button>
              ))}
            </div>
          </div>

          {/* Ward Recipients */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-[#162E21]">
                {isTe
                  ? `వార్డు సభ్యుల ఎంపిక (${selectedWards.length}/${sortedWards.length})`
                  : `Target Ward Members (${selectedWards.length}/${sortedWards.length})`}
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={selectAllWards}
                  className="font-bold text-[#1B6B3A] hover:underline cursor-pointer"
                >
                  {isTe ? 'అన్ని 8 వార్డులు' : 'All 8 Wards'}
                </button>
                <span className="text-[#DFE3D5]">|</span>
                <button
                  type="button"
                  onClick={clearWards}
                  className="font-semibold text-[#667B70] hover:text-[#A62B22] hover:underline cursor-pointer"
                >
                  {isTe ? 'క్లియర్' : 'Clear'}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {sortedWards.map((w) => {
                const checked = selectedWards.includes(w.id);
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => toggleWard(w.id)}
                    className={`p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                      checked
                        ? 'bg-[#EFF5EA] border-[#1B6B3A] text-[#162E21]'
                        : 'bg-white border-[#DFE3D5] text-[#455B50] hover:bg-[#FAF9F3]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-[11px]">
                        {isTe ? `వార్డు ${w.id}` : `Ward ${w.id}`}
                      </span>
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center text-[10px] font-bold border ${
                          checked
                            ? 'bg-[#1B6B3A] border-[#1B6B3A] text-white'
                            : 'border-[#C5CCB8] bg-white'
                        }`}
                      >
                        {checked ? '✓' : ''}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#667B70] truncate mt-0.5">
                      {isTe ? w.memberTe || w.member : w.member}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Title + Priority */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-[#455B50] mb-1">
                {isTe ? 'అలర్ట్ శీర్షిక (ఐచ్ఛికం)' : 'Alert Label (optional)'}
              </label>
              <input
                type="text"
                maxLength={80}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setConfirmOpen(false);
                }}
                placeholder={isTe ? 'ఉదా: తాగునీటి సరఫరా సమాచారం' : 'e.g. Evening Water Supply Update'}
                className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#455B50] mb-1">
                {isTe ? 'ప్రాధాన్యత' : 'Priority'}
              </label>
              <select
                value={priority}
                onChange={(e) => {
                  setPriority(e.target.value as ComplaintPriority);
                  setConfirmOpen(false);
                }}
                className="w-full px-2.5 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs font-semibold"
              >
                <option value="Medium">{isTe ? 'సాధారణం (Medium)' : 'Normal (Medium)'}</option>
                <option value="High">{isTe ? 'అధికం (High)' : 'High Priority'}</option>
                <option value="Emergency">{isTe ? 'అత్యవసరం (Emergency)' : 'Emergency Alert'}</option>
              </select>
            </div>
          </div>

          {/* Telugu Voice Dictation + Transcript Box */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-[#162E21]">
                {isTe ? 'తెలుగు వాయిస్-అలర్ట్ సందేశం (తప్పనిసరి) *' : 'Telugu Voice-Alert Transcript *'}
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={transcribing}
                  onClick={() => void handleStartTeluguVoice()}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-60 ${
                    recording
                      ? 'bg-red-600 text-white'
                      : 'bg-[#D97724] hover:bg-[#B85D12] text-white'
                  }`}
                >
                  {transcribing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{isTe ? 'మారుస్తోంది...' : 'Transcribing...'}</span>
                    </>
                  ) : recording ? (
                    <>
                      <Square className="w-3 h-3 fill-current" />
                      <span>
                        {recordMode === 'speech' ? (isTe ? 'ఆపండి' : 'Stop') : (isTe ? 'ఆపి మార్చండి' : 'Stop & Transcribe')} ({recordSeconds}s)
                      </span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5" />
                      <span>{isTe ? 'తెలుగులో మాట్లాడండి' : 'Record Telugu Voice'}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleListenPreview}
                  disabled={!transcriptTe.trim()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#DFE3D5] bg-white text-[#162E21] hover:bg-[#FAF9F3] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {speaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  <span>{speaking ? (isTe ? 'ఆపు' : 'Stop') : (isTe ? 'వినండి' : 'Listen')}</span>
                </button>
              </div>
            </div>
            <textarea
              rows={4}
              maxLength={1000}
              value={transcriptTe}
              onChange={(e) => {
                setTranscriptTe(e.target.value);
                setConfirmOpen(false);
              }}
              placeholder={
                isTe
                  ? 'తెలుగులో మాట్లాడి రికార్డ్ చేయండి లేదా వార్డు సభ్యులకు పంపాల్సిన సందేశాన్ని ఇక్కడ టైప్ చేయండి...'
                  : 'Tap "Record Telugu Voice" to dictate in Telugu, or type/paste the Telugu transcript here...'
              }
              className="w-full px-3 py-2.5 rounded-xl border border-[#DFE3D5] bg-white text-sm leading-relaxed focus:outline-none focus:border-[#1B6B3A]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#667B70]">
              <span>
                {transcriptTe.length}/1000 {isTe ? 'అక్షరాలు' : 'chars'}
              </span>
              <span className="font-mono">
                SMS {isTe ? 'విభాగాలు' : 'est.'}: ~{smsStats.segments} {smsStats.segments === 1 ? 'SMS' : 'parts'} ({smsStats.chars} {smsStats.isUnicode ? 'Unicode' : 'GSM-7'})
              </span>
            </div>
          </div>

          {/* Optional English Summary */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-semibold text-[#455B50]">
                {isTe ? 'ఇంగ్లీష్ సారాంశం (ఐచ్ఛికం)' : 'English Summary (optional)'}
              </label>
              <button
                type="button"
                disabled={translating || !transcriptTe.trim()}
                onClick={() => void handleAutoTranslate()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#DFE3D5] bg-[#FAF9F3] text-[#1B6B3A] text-[10px] font-bold hover:bg-[#EFF5EA] cursor-pointer disabled:opacity-50"
              >
                {translating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Languages className="w-3 h-3" />}
                <span>{isTe ? 'తెలుగు → ఇంగ్లీష్ అనువదించు' : 'Auto-Translate TE → EN'}</span>
              </button>
            </div>
            <textarea
              rows={2}
              maxLength={1000}
              value={translationEn}
              onChange={(e) => {
                setTranslationEn(e.target.value);
                setConfirmOpen(false);
              }}
              placeholder={isTe ? 'ఐచ్ఛిక ఇంగ్లీష్ వివరణ...' : 'Optional short English companion line appended in the SMS...'}
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white text-xs"
            />
          </div>
        </div>

        {/* Right: Live SMS Preview & Confirm Action */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="font-bold text-[#162E21] flex items-center gap-1.5">
              <Radio className="w-4 h-4 text-[#1B6B3A]" />
              <span>{isTe ? 'లైవ్ SMS ప్రివ్యూ' : 'Live Bilingual SMS Preview'}</span>
            </div>
            <div
              className={`rounded-2xl border p-3.5 text-[11px] leading-relaxed whitespace-pre-wrap font-mono ${
                priority === 'Emergency'
                  ? 'bg-red-50 border-red-200 text-[#450A0A]'
                  : 'bg-[#FAF9F3] border-[#DFE3D5] text-[#162E21]'
              }`}
            >
              {previewBody}
            </div>
          </div>

          <div className="rounded-2xl border border-[#CFE0C7] bg-[#EFF5EA] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#162E21]">
              <span>{isTe ? 'గ్రహీతలు' : 'Recipients Ready'}</span>
              <span className="text-[#1B6B3A]">
                {selectedWards.length} {isTe ? 'వార్డు సభ్యులు' : selectedWards.length === 1 ? 'Ward Member' : 'Ward Members'}
              </span>
            </div>
            {!confirmOpen ? (
              <button
                type="button"
                disabled={!canAttemptSend}
                onClick={() => setConfirmOpen(true)}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-white font-bold text-xs cursor-pointer disabled:opacity-50 ${
                  priority === 'Emergency'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[#1B6B3A] hover:bg-[#14532D]'
                }`}
              >
                <Send className="w-4 h-4" />
                <span>
                  {isTe
                    ? `${selectedWards.length} వార్డు సభ్యులకు ప్రసారం చేయండి`
                    : `Broadcast to ${selectedWards.length} Ward Member${selectedWards.length === 1 ? '' : 's'}`}
                </span>
              </button>
            ) : (
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-[#162E21] flex items-start gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-[#D97724] shrink-0 mt-0.5" />
                  <span>
                    {isTe
                      ? `వార్డులు ${selectedWards.join(', ')} సభ్యులకు వెంటనే తెలుగు అలర్ట్ పంపాలా?`
                      : `Send this Telugu voice-alert to Wards ${selectedWards.join(', ')} now?`}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => void handleSendBroadcast()}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-white font-bold text-xs cursor-pointer disabled:opacity-60 ${
                      priority === 'Emergency' ? 'bg-red-600 hover:bg-red-700' : 'bg-[#1B6B3A] hover:bg-[#14532D]'
                    }`}
                  >
                    {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    <span>{sending ? (isTe ? 'పంపుతోంది...' : 'Sending...') : isTe ? 'నిర్ధారించి పంపండి' : 'Confirm & Send'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => setConfirmOpen(false)}
                    className="px-3 py-2 rounded-xl border border-[#DFE3D5] bg-white text-[#162E21] font-semibold text-xs cursor-pointer"
                  >
                    {isTe ? 'రద్దు' : 'Cancel'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Broadcast History */}
      <div className="border-t border-[#DFE3D5] bg-[#FCFCF8]">
        <div className="px-4 py-2.5 flex items-center justify-between gap-2 border-b border-[#EBEEE4]">
          <div className="text-xs font-bold text-[#162E21]">
            {isTe ? `ఇటీవలి వాయిస్ అలర్ట్ ప్రసారాలు (${history.length})` : `Recent Voice-Alert Broadcasts (${history.length})`}
          </div>
          <button
            type="button"
            disabled={loadingHistory}
            onClick={() => void loadHistory()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#DFE3D5] bg-white text-[10px] font-semibold text-[#162E21] cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${loadingHistory ? 'animate-spin' : ''}`} />
            <span>{isTe ? 'రిఫ్రెష్' : 'Refresh'}</span>
          </button>
        </div>

        {(() => {
          const ackMap = new Map<string, FirestoreWardBroadcastAck>();
          for (const a of fsAcks) {
            ackMap.set(`${a.broadcastId}_W${a.ward}`, a);
          }
          const byId = new Map<string, WardBroadcastOutcomeDto>();
          for (const h of history) {
            byId.set(h.broadcastId, h);
          }
          for (const fb of fsBroadcasts) {
            if (!byId.has(fb.id)) {
              const recipients = fb.targetWards.map((wId) => {
                const wObj = sortedWards.find((w) => w.id === wId);
                const ack = ackMap.get(`${fb.id}_W${wId}`);
                return {
                  logId: `${fb.id}_W${wId}`,
                  ward: wId,
                  wardNameEn: wObj?.name || `Ward ${wId}`,
                  wardNameTe: wObj?.te || `వార్డు ${wId}`,
                  recipientName: wObj?.member || `Ward ${wId} Member`,
                  maskedPhone: '',
                  status: (fb.smsStatus || 'queued') as DeliveryStatus,
                  providerStatus: fb.smsStatus || 'queued',
                  whatsappStatus: (fb.whatsappStatus || 'queued') as DeliveryStatus,
                  acknowledgedAt: ack?.acknowledgedAt,
                  ackNote: ack?.ackNote,
                  acknowledgedByName: ack?.acknowledgedByName,
                };
              });
              const acked = recipients.filter((r) => Boolean(r.acknowledgedAt)).length;
              byId.set(fb.id, {
                broadcastId: fb.id,
                createdAt: fb.createdAt,
                title: fb.title,
                transcriptTe: fb.transcriptTe,
                translationEn: fb.translationEn,
                priority: fb.priority,
                isUrgent: fb.isUrgent,
                targetWards: fb.targetWards,
                senderName: fb.senderName || senderName,
                messageBody: fb.messageBody,
                recipients,
                summary: {
                  total: recipients.length,
                  sent: fb.smsStatus === 'sent' ? recipients.length : 0,
                  queued: fb.smsStatus === 'queued' || !fb.smsStatus ? recipients.length : 0,
                  delivered: 0,
                  failed: fb.smsStatus === 'failed' ? recipients.length : 0,
                  acknowledged: acked,
                },
                twilioConfigured: liveTwilio,
                whatsappConfigured: liveWhatsApp,
              });
            }
          }
          const displayedHistory = Array.from(byId.values())
            .map((b) => {
              const mergedRecipients = b.recipients.map((r) => {
                const fsAck = ackMap.get(`${b.broadcastId}_W${r.ward}`);
                if (!fsAck) return r;
                return {
                  ...r,
                  acknowledgedAt: fsAck.acknowledgedAt || r.acknowledgedAt,
                  ackNote: fsAck.ackNote ?? r.ackNote,
                  acknowledgedBy: fsAck.acknowledgedByName || r.acknowledgedBy,
                };
              });
              const ackCountLive = mergedRecipients.filter((r) => Boolean(r.acknowledgedAt)).length;
              return {
                ...b,
                recipients: mergedRecipients,
                summary: { ...b.summary, acknowledged: ackCountLive },
              };
            })
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
            .slice(0, 20);
          if (displayedHistory.length === 0) {
            return (
              <div className="p-4 text-center text-xs text-[#667B70]">
                {isTe
                  ? 'ఇంకా బల్క్ SMS ప్రసారాలు లేవు. పైన తెలుగు సందేశం తయారు చేసి పంపండి.'
                  : 'No voice-alert broadcasts sent yet. Compose a Telugu alert above to broadcast to ward members.'}
              </div>
            );
          }
          return (
            <div className="divide-y divide-[#EBEEE4]">
              {displayedHistory.map((b) => {
                const isOpen = expandedId === b.broadcastId;
                const ackCount =
                  b.summary.acknowledged ?? b.recipients.filter((r) => Boolean(r.acknowledgedAt)).length;
                return (
                  <div key={b.broadcastId} className="p-3.5 text-xs space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-bold text-[#1B6B3A]">{b.broadcastId}</span>
                        <span className="font-bold text-[#162E21]">{b.title}</span>
                        {b.isUrgent && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-700 border border-red-200">
                            {isTe ? 'అత్యవసరం' : 'EMERGENCY'}
                          </span>
                        )}
                      </div>
                      <p className="text-[#455B50] line-clamp-2">{b.transcriptTe}</p>
                      <div className="text-[10px] text-[#667B70]">
                        {new Date(b.createdAt).toLocaleString()} ·{' '}
                        {isTe ? 'వార్డులు' : 'Wards'}: {b.targetWards.map((w) => `W${w}`).join(', ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                      {b.summary.sent > 0 && (
                        <span className="px-2 py-0.5 rounded bg-[#EBF4F6] text-[#1F5660] border border-[#B9D6DC] text-[10px] font-bold">
                          {b.summary.sent} {isTe ? 'పంపబడింది' : 'Sent'}
                        </span>
                      )}
                      {b.summary.queued > 0 && (
                        <span className="px-2 py-0.5 rounded bg-[#FFF6EC] text-[#9A3412] border border-[#F0CFA6] text-[10px] font-bold">
                          {b.summary.queued} {isTe ? 'క్యూలో' : 'Queued'}
                        </span>
                      )}
                      {b.summary.failed > 0 && (
                        <span className="px-2 py-0.5 rounded bg-[#FCEBE9] text-[#A62B22] border border-[#F2C0BC] text-[10px] font-bold">
                          {b.summary.failed} {isTe ? 'విఫలం' : 'Failed'}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                          ackCount > 0
                            ? 'bg-[#EFF5EA] text-[#1B6B3A] border-[#CFE0C7]'
                            : 'bg-[#FAF9F3] text-[#455B50] border-[#DFE3D5]'
                        }`}
                      >
                        {ackCount}/{b.summary.total} {isTe ? 'చూశారు' : 'Ack'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : b.broadcastId)}
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded border border-[#DFE3D5] bg-white text-[10px] font-semibold text-[#162E21] cursor-pointer"
                      >
                        <span>{isOpen ? (isTe ? 'దాచు' : 'Hide') : (isTe ? 'వివరాలు' : 'Details')}</span>
                        {isOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                  {isOpen && (
                    <div className="space-y-2 pt-2 border-t border-[#EBEEE4]">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                        {b.recipients.map((r) => {
                          const st = STATUS_STYLE[r.status] || STATUS_STYLE.queued;
                          return (
                            <div
                              key={r.logId}
                              className={`p-2 rounded-lg border text-[11px] ${
                                r.acknowledgedAt
                                  ? 'border-[#CFE0C7] bg-[#F4F9F0]'
                                  : 'border-[#DFE3D5] bg-white'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold text-[#162E21]">
                                  {isTe ? `వార్డు ${r.ward}` : `Ward ${r.ward}`}
                                </span>
                                <span
                                  className="px-1.5 py-0.5 rounded border text-[9px] font-bold"
                                  style={{ backgroundColor: st.bg, color: st.text, borderColor: st.border }}
                                >
                                  {isTe ? st.te : st.en}
                                </span>
                              </div>
                              <div className="text-[10px] text-[#455B50] truncate">{r.recipientName}</div>
                              {r.maskedPhone && (
                                <div className="text-[10px] font-mono text-[#667B70]">{r.maskedPhone}</div>
                              )}
                              {r.acknowledgedAt ? (
                                <div className="mt-1 pt-1 border-t border-[#CFE0C7] space-y-0.5">
                                  <div className="text-[10px] font-bold text-[#1B6B3A]">
                                    ✓ {isTe ? 'చూశారు / చర్య తీసుకుంటున్నారు' : 'Seen / Acting'}
                                  </div>
                                  {r.ackNote && (
                                    <div className="text-[10px] text-[#2E4237] italic">“{r.ackNote}”</div>
                                  )}
                                </div>
                              ) : (
                                <div className="mt-1 text-[9px] text-[#667B70]">
                                  {isTe ? 'నిర్ధారణ కోసం వేచి ఉంది' : 'Awaiting acknowledgment'}
                                </div>
                              )}
                              {r.errorMessage && (
                                <div className="text-[9px] text-[#9A3412] mt-0.5">{r.errorMessage}</div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          );
        })()}
      </div>
    </div>
  );
}

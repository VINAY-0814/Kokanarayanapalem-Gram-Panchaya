import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileAudio,
  ImagePlus,
  Loader2,
  Mic,
  Pause,
  Play,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  Volume2,
} from 'lucide-react';
import type { Lang, Ward } from '../types/portal';
import { Modal } from './Modal';
import { AudioPlayer } from './AudioPlayer';
import {
  COMPLAINT_CATEGORIES,
  PRIORITY_META,
  formatBytes,
  formatDuration,
  getCategoryLabel,
  readAloudText,
  type ComplaintPriority,
} from '../lib/smartData';
import {
  analyzeComplaintWithAi,
  uploadMediaFile,
} from '../lib/smartApi';
import {
  findPossibleDuplicates,
  submitRoutedComplaint,
  updateMyProfile,
  type SmartComplaint,
  type SmartUserProfile,
} from '../lib/firestoreService';
import { saveOfflineDraft } from '../lib/offlineQueue';
import { formatFirebaseGoogleAuthError } from '../lib/firebase';

interface VoiceComplaintModalProps {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  wards: Ward[];
  user: SmartUserProfile | null;
  existingComplaints: SmartComplaint[];
  onSignInGoogle: () => Promise<void>;
  onUserProfileUpdated?: (patch: Partial<SmartUserProfile>) => void;
  onDraftSaved?: () => void;
  onSubmitted: (complaintId: string) => void;
  initialWard?: number;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

const ACCEPTED_AUDIO_EXT = '.mp3,.wav,.m4a,.aac,.webm,.ogg';

export function VoiceComplaintModal({
  open,
  onClose,
  lang,
  wards,
  user,
  existingComplaints,
  onSignInGoogle,
  onUserProfileUpdated,
  onDraftSaved,
  onSubmitted,
  initialWard,
  onToast,
}: VoiceComplaintModalProps) {
  const isTe = lang === 'te';
  const isWardLocked = Boolean(user && user.role === 'citizen' && user.ward >= 1 && user.ward <= 8);

  // Audio recording / upload state
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const [recState, setRecState] = useState<'idle' | 'recording' | 'paused' | 'ready'>('idle');
  const [durationSec, setDurationSec] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioName, setAudioName] = useState('voice-complaint.webm');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioSize, setAudioSize] = useState(0);
  const [audioMediaId, setAudioMediaId] = useState<string | undefined>();
  const [audioStorageUrl, setAudioStorageUrl] = useState<string | undefined>();
  const [audioMime, setAudioMime] = useState<string | undefined>();
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadingAudio, setUploadingAudio] = useState(false);

  // Photos & Video
  const [photos, setPhotos] = useState<Array<{ file: File; preview: string; mediaId?: string; storageUrl?: string }>>([]);
  const [videoFile, setVideoFile] = useState<{ file: File; preview: string; mediaId?: string; storageUrl?: string } | null>(null);
  const [uploadingExtra, setUploadingExtra] = useState(false);

  // Complaint fields (AI populated, user editable!)
  const [ward, setWard] = useState<number>(user?.ward && user.ward >= 1 ? user.ward : 1);
  const [category, setCategory] = useState<string>('Street Lights');
  const [priority, setPriority] = useState<ComplaintPriority>('Medium');
  const [slaHours, setSlaHours] = useState<number>(72);
  const [descriptionTe, setDescriptionTe] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [aiReasoning, setAiReasoning] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [phone, setPhone] = useState('');
  const [exactLandmark, setExactLandmark] = useState('');

  // Status flags
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (user?.ward && user.ward >= 1 && user.ward <= 8) {
      setWard(user.ward);
    } else if (open && initialWard && initialWard >= 1 && initialWard <= 8) {
      setWard(initialWard);
    }
  }, [user?.ward, open, initialWard]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      mediaRecorderRef.current?.stream.getTracks().forEach((tr) => tr.stop());
    };
  }, [audioUrl]);

  const stopTimer = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const resetAudio = () => {
    stopTimer();
    mediaRecorderRef.current?.stream.getTracks().forEach((tr) => tr.stop());
    mediaRecorderRef.current = null;
    chunksRef.current = [];
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioBlob(null);
    setAudioUrl(null);
    setAudioSize(0);
    setAudioMediaId(undefined);
    setAudioStorageUrl(undefined);
    setAudioMime(undefined);
    setUploadPct(0);
    setDurationSec(0);
    setRecState('idle');
  };

  const startRecording = async () => {
    setErrorMsg('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        isTe
          ? 'మీ బ్రౌజర్ మైక్రోఫోన్ రికార్డింగ్‌కు మద్దతు ఇవ్వదు. దయచేసి ఆడియో ఫైల్‌ను అప్‌లోడ్ చేయండి.'
          : 'Microphone recording is not supported in this browser. Please upload an audio file instead.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : 'audio/mp4';
      const rec = new MediaRecorder(stream, { mimeType: preferredMime });
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const cleanMime = preferredMime.split(';')[0];
        const blob = new Blob(chunksRef.current, { type: cleanMime });
        const url = URL.createObjectURL(blob);
        setAudioBlob(blob);
        setAudioName(`voice-${Date.now()}.${cleanMime.includes('mp4') ? 'm4a' : 'webm'}`);
        setAudioUrl(url);
        setAudioSize(blob.size);
        setAudioMime(cleanMime);
        setRecState('ready');
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setDurationSec(0);
      setRecState('recording');
      timerRef.current = window.setInterval(() => {
        setDurationSec((s) => s + 1);
      }, 1000);
    } catch {
      setErrorMsg(
        isTe
          ? 'మైక్రోఫోన్ అనుమతి నిరాకరించబడింది. దయచేసి మైక్రోఫోన్ అనుమతి ఇవ్వండి లేదా ఆడియో ఫైల్ అప్‌లోడ్ చేయండి.'
          : 'Microphone permission denied. Please allow microphone access or upload an audio file.'
      );
    }
  };

  const pauseRecording = () => {
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.pause();
      stopTimer();
      setRecState('paused');
    }
  };

  const resumeRecording = () => {
    if (mediaRecorderRef.current?.state === 'paused') {
      mediaRecorderRef.current.resume();
      setRecState('recording');
      timerRef.current = window.setInterval(() => setDurationSec((s) => s + 1), 1000);
    }
  };

  const stopRecording = () => {
    stopTimer();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleUploadAudioFile = (file: File | undefined) => {
    if (!file) return;
    setErrorMsg('');
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg(
        isTe ? 'ఆడియో ఫైల్ 15MB కంటే చిన్నదిగా ఉండాలి.' : 'Audio file must be smaller than 15 MB.'
      );
      return;
    }
    resetAudio();
    const url = URL.createObjectURL(file);
    setAudioBlob(file);
    setAudioName(file.name);
    setAudioUrl(url);
    setAudioSize(file.size);
    setAudioMime(file.type || 'audio/mpeg');
    setRecState('ready');
    // Estimate duration via Audio element
    const probe = new Audio(url);
    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration)) setDurationSec(Math.round(probe.duration));
    };
  };

  const ensureAudioUploaded = async (): Promise<{ mediaId?: string; storageUrl?: string }> => {
    if (!audioBlob) return {};
    if (audioMediaId || audioStorageUrl) {
      return { mediaId: audioMediaId, storageUrl: audioStorageUrl };
    }
    setUploadingAudio(true);
    setUploadPct(5);
    try {
      const uploaded = await uploadMediaFile(audioBlob, audioName, 'audio', (p) => setUploadPct(p));
      const storageUrl = uploaded.storageBackend === 'firebase' ? uploaded.url : undefined;
      if (uploaded.mediaId) setAudioMediaId(uploaded.mediaId);
      if (storageUrl) setAudioStorageUrl(storageUrl);
      setAudioMime(uploaded.mimeType);
      return { mediaId: uploaded.mediaId, storageUrl };
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleAiAnalyze = async () => {
    setErrorMsg('');
    if (!audioBlob && !descriptionTe.trim() && !descriptionEn.trim()) {
      setErrorMsg(
        isTe
          ? 'ముందుగా మీ సమస్యను మాట్లాడండి, ఆడియో అప్‌లోడ్ చేయండి లేదా చిన్న వివరణ ఇవ్వండి.'
          : 'Please record your voice, upload an audio file, or enter a short description first.'
      );
      return;
    }
    setAnalyzing(true);
    try {
      const uploaded = await ensureAudioUploaded();
      const rawText = (isTe ? descriptionTe || descriptionEn : descriptionEn || descriptionTe).trim();
      const result = await analyzeComplaintWithAi({
        mediaId: uploaded.mediaId,
        audioUrl: uploaded.storageUrl,
        text: rawText || undefined,
        lang,
        selectedWard: ward,
      });
      setDescriptionTe(result.descriptionTe);
      setDescriptionEn(result.descriptionEn);
      setCategory(result.category);
      setPriority(result.priority);
      setSlaHours(result.slaHours);
      if (!isWardLocked && result.wardHint >= 1 && result.wardHint <= 8) {
        setWard(result.wardHint);
      }
      setAiReasoning(isTe ? result.reasoningTe : result.reasoningEn);
      onToast(
        isTe
          ? 'AI మీ సమస్యను తెలుగు & ఇంగ్లీషులో రాసింది మరియు వర్గీకరించింది!'
          : 'AI transcribed, translated, and classified your complaint!',
        'success'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAddPhotos = (files: FileList | null) => {
    if (!files) return;
    const next = [...photos];
    Array.from(files)
      .slice(0, Math.max(0, 4 - next.length))
      .forEach((f) => {
        if (f.size <= 8 * 1024 * 1024) {
          next.push({ file: f, preview: URL.createObjectURL(f) });
        }
      });
    setPhotos(next);
  };

  const handleAddVideo = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setErrorMsg(isTe ? 'వీడియో 25MB లోపు ఉండాలి.' : 'Video must be under 25 MB.');
      return;
    }
    setVideoFile({ file, preview: URL.createObjectURL(file) });
  };

  const possibleDupes = findPossibleDuplicates(existingComplaints, ward, category);

  const saveToOfflineQueue = async () => {
    const finalTe =
      descriptionTe.trim() ||
      descriptionEn.trim() ||
      'వాయిస్ ఫిర్యాదు (ఆఫ్‌లైన్‌లో సేవ్ చేయబడింది).';
    const finalEn =
      descriptionEn.trim() ||
      descriptionTe.trim() ||
      'Voice complaint (saved offline for auto-retry).';
    await saveOfflineDraft({
      id: `DRAFT-${Date.now().toString(36).toUpperCase()}`,
      createdAt: Date.now(),
      ward,
      category,
      priority,
      slaHours,
      originalLang: lang,
      descriptionTe: finalTe,
      descriptionEn: finalEn,
      isAnonymous,
      phone: isAnonymous ? undefined : phone.replace(/\D/g, '').slice(-10),
      exactLandmark: isAnonymous ? undefined : exactLandmark.trim(),
      audioBlob: audioBlob || undefined,
      audioName,
      audioDurationSec: durationSec,
      photoBlobs: photos.map((p) => ({ blob: p.file, name: p.file.name })),
      videoBlob: videoFile ? { blob: videoFile.file, name: videoFile.file.name } : undefined,
    });
    onDraftSaved?.();
    onToast(
      isTe
        ? 'ఇంటర్నెట్ లేదు: మీ వాయిస్ ఫిర్యాదు ఆఫ్‌లైన్ డ్రాఫ్ట్‌గా సేవ్ చేయబడింది. నెట్‌వర్క్ వచ్చిన వెంటనే స్వయంచాలకంగా పంపబడుతుంది.'
        : 'Offline: Your voice complaint was saved safely and will auto-retry when back online.',
      'info'
    );
    resetAudio();
    setPhotos([]);
    setVideoFile(null);
    setDescriptionTe('');
    setDescriptionEn('');
    setAiReasoning('');
    setExactLandmark('');
    onClose();
  };

  const handleSubmit = async () => {
    setErrorMsg('');
    if (!audioBlob && !descriptionTe.trim() && !descriptionEn.trim()) {
      setErrorMsg(
        isTe
          ? 'కనీసం వాయిస్ రికార్డింగ్ లేదా ఫిర్యాదు వివరణ ఇవ్వాలి.'
          : 'Please provide at least a voice recording or complaint description.'
      );
      return;
    }

    if (!navigator.onLine) {
      await saveToOfflineQueue();
      return;
    }

    if (!user) {
      setErrorMsg(
        isTe
          ? 'ఫిర్యాదు నమోదు చేసి ట్రాక్ చేయడానికి దయచేసి Google లేదా SMS OTP తో సైన్ ఇన్ చేయండి.'
          : 'Please sign in with Google or SMS OTP to submit and track your routed complaint.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const effectiveWard = isWardLocked ? user.ward : ward;

      // Save registered ward for wardless citizens on first submission
      if (user.role === 'citizen' && (!user.ward || user.ward === 0) && effectiveWard >= 1 && effectiveWard <= 8) {
        try {
          await updateMyProfile(user.uid, { ward: effectiveWard });
          onUserProfileUpdated?.({ ward: effectiveWard });
        } catch {
          // non-fatal, proceed
        }
      }

      const uploadedAudio = await ensureAudioUploaded();
      setUploadingExtra(true);

      const photoIds: string[] = [];
      const photoUrls: string[] = [];
      for (const p of photos) {
        if (p.mediaId || p.storageUrl) {
          if (p.mediaId) photoIds.push(p.mediaId);
          if (p.storageUrl) photoUrls.push(p.storageUrl);
        } else {
          const up = await uploadMediaFile(p.file, p.file.name, 'image');
          if (up.mediaId) photoIds.push(up.mediaId);
          if (up.storageBackend === 'firebase') photoUrls.push(up.url);
        }
      }

      let vidId: string | undefined;
      let vidUrl: string | undefined;
      if (videoFile) {
        if (videoFile.mediaId || videoFile.storageUrl) {
          vidId = videoFile.mediaId;
          vidUrl = videoFile.storageUrl;
        } else {
          const up = await uploadMediaFile(videoFile.file, videoFile.file.name, 'video');
          vidId = up.mediaId;
          vidUrl = up.storageBackend === 'firebase' ? up.url : undefined;
        }
      }
      setUploadingExtra(false);

      const finalTe =
        descriptionTe.trim() ||
        descriptionEn.trim() ||
        'వాయిస్ ఫిర్యాదు నమోదైంది. దయచేసి ఆడియో వినండి.';
      const finalEn =
        descriptionEn.trim() ||
        descriptionTe.trim() ||
        'Voice complaint submitted. Please listen to the attached recording.';

      const { complaintId, channelResults } = await submitRoutedComplaint({
        user,
        ward: effectiveWard,
        wardList: wards,
        category,
        priority,
        slaHours,
        originalLang: lang,
        descriptionTe: finalTe,
        descriptionEn: finalEn,
        isAnonymous,
        phone: isAnonymous ? undefined : phone.replace(/\D/g, '').slice(-10),
        exactLandmark: isAnonymous ? undefined : exactLandmark.trim(),
        audioMediaId: uploadedAudio.mediaId,
        audioUrl: uploadedAudio.storageUrl,
        audioMimeType: audioMime,
        audioDurationSec: durationSec,
        photoMediaIds: photoIds,
        photoUrls,
        videoMediaId: vidId,
        videoUrl: vidUrl,
      });

      const sentExtras = Object.entries(channelResults || {})
        .filter(([, v]) => v.status === 'sent')
        .map(([k]) => k.toUpperCase());

      onToast(
        isTe
          ? `ఫిర్యాదు ${complaintId} వార్డు ${effectiveWard} సభ్యుడు మరియు సర్పంచ్‌కు పంపబడింది!${sentExtras.length ? ` (${sentExtras.join(', ')})` : ''}`
          : `Complaint ${complaintId} routed to Ward ${effectiveWard} Member & Sarpanch!${sentExtras.length ? ` (${sentExtras.join(', ')})` : ''}`,
        'success'
      );

      resetAudio();
      setPhotos([]);
      setVideoFile(null);
      setDescriptionTe('');
      setDescriptionEn('');
      setAiReasoning('');
      setExactLandmark('');
      onSubmitted(complaintId);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit complaint.';
      if (
        !navigator.onLine ||
        msg.toLowerCase().includes('network') ||
        msg.toLowerCase().includes('failed to fetch') ||
        msg.toLowerCase().includes('offline')
      ) {
        await saveToOfflineQueue();
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setUploadingExtra(false);
      setSubmitting(false);
    }
  };

  const pMeta = PRIORITY_META[priority];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isTe ? 'మీ సమస్యను చెప్పండి (AI వాయిస్ ఫిర్యాదు)' : 'Speak Your Problem (AI Voice Complaint)'}
      subtitle={
        isTe
          ? 'టైప్ చేయవలసిన అవసరం లేదు • ఆడియో రికార్డ్ లేదా అప్‌లోడ్ చేయండి'
          : 'No typing required • Record voice or upload audio note'
      }
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Read Aloud Instruction Bar */}
        <div className="flex items-center justify-between gap-2 bg-[#EFF5EA] border border-[#CFE0C7] rounded-xl px-3.5 py-2.5 text-xs">
          <span className="text-[#162E21] font-medium">
            {isTe
              ? 'మైక్ బటన్ నొక్కి మీ సమస్యను తెలుగులో లేదా ఇంగ్లీషులో చెప్పండి.'
              : 'Tap the microphone and speak your problem in Telugu or English.'}
          </span>
          <button
            type="button"
            onClick={() =>
              readAloudText(
                isTe
                  ? 'దయచేసి నారింజ మైక్ బటన్ నొక్కి మీ సమస్యను తెలుగులో చెప్పండి. తరువాత AI విశ్లేషణ నొక్కి, సబ్మిట్ చేయండి.'
                  : 'Tap the orange microphone button and speak your problem clearly. Then tap AI Analyze and Submit.',
                lang
              )
            }
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#CFE0C7] text-[#1B6B3A] font-semibold shrink-0 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>{isTe ? 'వినండి' : 'Listen'}</span>
          </button>
        </div>

        {/* Auth Gate Notice */}
        {!user && (
          <div className="rounded-xl bg-[#FFF6EC] border border-[#F0CFA6] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-[#6B3A10]">
              <div className="font-bold">
                {isTe ? 'ఫిర్యాదు పంపడానికి సైన్ ఇన్ అవసరం' : 'Sign in required to route your complaint'}
              </div>
              <p className="mt-0.5 opacity-90">
                {isTe
                  ? 'మీ ఫిర్యాదును ట్రాక్ చేయడానికి మరియు మీ వార్డు సభ్యుడికి పంపడానికి Google తో సైన్ ఇన్ చేయండి.'
                  : 'Sign in with Google to securely route and receive real-time updates.'}
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await onSignInGoogle();
                } catch (e) {
                  setErrorMsg(formatFirebaseGoogleAuthError(e, lang).message);
                }
              }}
              className="px-3.5 py-2 rounded-lg bg-[#1B6B3A] hover:bg-[#14522C] text-white text-xs font-bold shrink-0 cursor-pointer"
            >
              {isTe ? 'Google తో సైన్ ఇన్' : 'Sign in with Google'}
            </button>
          </div>
        )}

        {/* Prominent Voice Recorder + Upload Audio Card */}
        <div className="rounded-2xl border-2 border-dashed border-[#D97724]/60 bg-[#FAF9F3] p-4 sm:p-5 text-center space-y-3">
          {recState === 'idle' && (
            <div className="flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={startRecording}
                className="w-20 h-20 rounded-full bg-[#D97724] hover:bg-[#B85D12] text-white shadow-lg flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
              >
                <Mic className="w-9 h-9" />
              </button>
              <div>
                <div className="font-bold text-base text-[#162E21]">
                  {isTe ? 'మీ సమస్యను చెప్పండి' : 'Speak Your Problem'}
                </div>
                <div className="text-[11px] text-[#667B70]">
                  {isTe
                    ? 'తెలుగు & ఇంగ్లీష్ వాయిస్ సపోర్ట్ • ఒరిజినల్ ఆడియో సురక్షితంగా భద్రపరచబడుతుంది'
                    : 'Telugu & English supported • Original voice preserved securely'}
                </div>
              </div>

              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#DFE3D5] hover:border-[#1B6B3A] text-xs font-semibold text-[#1B6B3A] cursor-pointer">
                <FileAudio className="w-4 h-4" />
                <span>
                  {isTe ? 'లేదా ఆడియో ఫైల్ అప్‌లోడ్ (MP3/WAV/M4A)' : 'Or Upload Audio Note (MP3/WAV/M4A)'}
                </span>
                <input
                  type="file"
                  accept={`${ACCEPTED_AUDIO_EXT},audio/*`}
                  className="hidden"
                  onChange={(e) => handleUploadAudioFile(e.target.files?.[0])}
                />
              </label>
            </div>
          )}

          {(recState === 'recording' || recState === 'paused') && (
            <div className="flex flex-col items-center gap-3 py-2">
              <div
                className={`w-16 h-16 rounded-full flex items-center justify-center text-white ${
                  recState === 'recording' ? 'bg-red-600 animate-pulse' : 'bg-[#D97724]'
                }`}
              >
                <Mic className="w-8 h-8" />
              </div>
              <div className="font-mono text-2xl font-bold text-[#162E21]">
                {formatDuration(durationSec)}
              </div>
              <div className="text-xs font-semibold text-[#455B50]">
                {recState === 'recording'
                  ? isTe ? 'రికార్డ్ అవుతోంది... స్పష్టంగా మాట్లాడండి' : 'Recording... speak clearly'
                  : isTe ? 'రికార్డింగ్ తాత్కాలికంగా ఆపబడింది' : 'Recording paused'}
              </div>
              <div className="flex items-center gap-2">
                {recState === 'recording' ? (
                  <button
                    type="button"
                    onClick={pauseRecording}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#DFE3D5] text-xs font-semibold cursor-pointer"
                  >
                    <Pause className="w-4 h-4 text-[#D97724]" />
                    <span>{isTe ? 'పాజ్' : 'Pause'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={resumeRecording}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B6B3A] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    <span>{isTe ? 'కొనసాగించు' : 'Resume'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={stopRecording}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>{isTe ? 'ఆపండి' : 'Stop'}</span>
                </button>
              </div>
            </div>
          )}

          {recState === 'ready' && audioUrl && (
            <div className="space-y-2.5 text-left">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-[#1B6B3A] truncate">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">{audioName}</span>
                  <span className="text-[#667B70] font-normal shrink-0">
                    ({formatBytes(audioSize)} • {formatDuration(durationSec)})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={resetAudio}
                  className="flex items-center gap-1 text-red-600 hover:underline font-semibold shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isTe ? 'తొలగించి మళ్లీ రికార్డ్' : 'Re-record'}</span>
                </button>
              </div>

              <AudioPlayer
                src={audioUrl}
                label={isTe ? 'మీ ఒరిజినల్ వాయిస్ రికార్డింగ్ (వినండి)' : 'Your Original Voice Recording'}
              />

              {uploadingAudio && (
                <div className="space-y-1">
                  <div className="h-1.5 w-full rounded-full bg-[#DFE3D5] overflow-hidden">
                    <div
                      className="h-full bg-[#1B6B3A] transition-all"
                      style={{ width: `${uploadPct}%` }}
                    />
                  </div>
                  <div className="text-[10px] text-[#455B50] font-semibold">
                    {isTe ? `అప్‌లోడ్ అవుతోంది... ${uploadPct}%` : `Uploading audio... ${uploadPct}%`}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* AI Transcribe & Classify Button */}
        <button
          type="button"
          disabled={analyzing || uploadingAudio}
          onClick={handleAiAnalyze}
          className="w-full py-2.5 px-4 rounded-xl bg-[#223B38] hover:bg-[#192D2A] disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          {analyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>
                {isTe
                  ? 'AI వాయిస్‌ను రాసి, వర్గీకరిస్తోంది...'
                  : 'AI is transcribing & classifying...'}
              </span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 text-[#F3D19C]" />
              <span>
                {isTe
                  ? 'AI తో తెలుగు & ఇంగ్లీష్ టెక్స్ట్ మరియు వర్గీకరణ చేయండి'
                  : 'Transcribe (Telugu + English) & Auto-Classify with AI'}
              </span>
            </>
          )}
        </button>

        {aiReasoning && (
          <div className="rounded-xl bg-[#EFF5EA] border border-[#CFE0C7] px-3.5 py-2 text-xs text-[#1B6B3A] flex items-start gap-2">
            <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-[#D97724]" />
            <span>{aiReasoning}</span>
          </div>
        )}

        {/* Ward, Category & Priority Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-[#455B50] mb-1">
              {isTe ? 'వార్డు (ఆటోమేటిక్ రూటింగ్)' : 'Ward (Auto-Routing)'}
              {isWardLocked && (
                <span className="ml-1 text-[10px] text-[#1B6B3A]">
                  ({isTe ? 'లాక్ చేయబడింది' : 'Locked'})
                </span>
              )}
            </label>
            <select
              value={ward}
              disabled={isWardLocked}
              onChange={(e) => setWard(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white disabled:bg-[#EFF5EA] disabled:cursor-not-allowed"
            >
              {wards.map((w) => (
                <option key={w.id} value={w.id}>
                  {isTe ? `వార్డు ${w.id} - ${w.memberTe}` : `Ward ${w.id} - ${w.member}`}
                </option>
              ))}
            </select>
            <p className="text-[10px] text-[#667B70] mt-1">
              {isWardLocked
                ? isTe
                  ? 'మీ ఫిర్యాదులు మీ నమోదిత వార్డు సభ్యునికి మాత్రమే పంపబడతాయి.'
                  : 'Locked to your registered ward for strict routing.'
                : user && user.role === 'citizen' && (!user.ward || user.ward === 0)
                  ? isTe
                    ? 'ఈసారి ఎంచుకున్న వార్డు మీ శాశ్వత వార్డుగా సేవ్ చేయబడుతుంది.'
                    : 'This ward will be saved as your registered ward.'
                  : ''}
            </p>
          </div>
          <div>
            <label className="block font-semibold text-[#455B50] mb-1">
              {isTe ? 'సమస్య వర్గం' : 'Category'}
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white"
            >
              {COMPLAINT_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {isTe ? c.labelTe : c.labelEn}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[#455B50] mb-1">
              {isTe ? 'ప్రాధాన్యత స్థాయి' : 'Priority Level'}
            </label>
            <div
              className="w-full px-3 py-2 rounded-lg border font-bold text-center"
              style={{ backgroundColor: pMeta.bg, color: pMeta.text, borderColor: pMeta.border }}
            >
              {isTe ? pMeta.labelTe : pMeta.labelEn} ({slaHours}h SLA)
            </div>
          </div>
        </div>

        {/* Duplicate Alert */}
        {possibleDupes.length > 0 && (
          <div className="rounded-xl bg-[#FEF3C7] border border-[#FCD34D] p-3 text-xs text-[#92400E] flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {isTe
                ? `గమనిక: వార్డు ${ward} లో "${getCategoryLabel(category, 'te')}" పై ఇప్పటికే ${possibleDupes.length} తెరిచిన ఫిర్యాదు ఉంది (${possibleDupes[0].complaintId}). అవసరమైతేనే కొత్తది పంపండి.`
                : `Heads up: Ward ${ward} already has ${possibleDupes.length} open "${category}" complaint (${possibleDupes[0].complaintId}). You may still submit if it is a separate spot.`}
            </span>
          </div>
        )}

        {/* Editable Bilingual Descriptions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-[#455B50] mb-1">
              {isTe ? 'తెలుగు వివరణ (సవరించవచ్చు)' : 'Telugu Description (Editable)'}
            </label>
            <textarea
              rows={3}
              value={descriptionTe}
              onChange={(e) => setDescriptionTe(e.target.value)}
              placeholder={isTe ? 'AI రాసిన తెలుగు టెక్స్ట్ ఇక్కడ కనిపిస్తుంది...' : 'AI Telugu transcription appears here...'}
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#455B50] mb-1">
              {isTe ? 'ఇంగ్లీష్ అనువాదం (సవరించవచ్చు)' : 'English Translation (Editable)'}
            </label>
            <textarea
              rows={3}
              value={descriptionEn}
              onChange={(e) => setDescriptionEn(e.target.value)}
              placeholder={isTe ? 'AI ఇంగ్లీష్ అనువాదం ఇక్కడ కనిపిస్తుంది...' : 'AI English translation appears here...'}
              className="w-full px-3 py-2 rounded-lg border border-[#DFE3D5] bg-white"
            />
          </div>
        </div>

        {/* Photo + Video Attachments */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-[#DFE3D5] bg-[#FAF9F3] p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-[#162E21] flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-[#1B6B3A]" />
                {isTe ? `ఫోటోలు (${photos.length}/4)` : `Photos (${photos.length}/4)`}
              </span>
              {photos.length < 4 && (
                <label className="text-[#1B6B3A] font-bold hover:underline cursor-pointer flex items-center gap-1">
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{isTe ? 'జోడించు' : 'Add'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    multiple
                    className="hidden"
                    onChange={(e) => handleAddPhotos(e.target.files)}
                  />
                </label>
              )}
            </div>
            {photos.length > 0 ? (
              <div className="flex gap-2 flex-wrap">
                {photos.map((p, i) => (
                  <div key={p.preview} className="relative w-14 h-14 rounded-lg overflow-hidden border border-[#DFE3D5]">
                    <img src={p.preview} alt="Issue preview" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setPhotos((prev) => prev.filter((_, idx) => idx !== i))}
                      className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/70 text-white text-[10px] flex items-center justify-center cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-[#667B70]">
                {isTe ? 'సమస్య ఫోటోలను జోడించండి (ఐచ్ఛికం)' : 'Attach photos of the issue (optional)'}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-[#DFE3D5] bg-[#FAF9F3] p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-[#162E21] flex items-center gap-1.5">
                <Video className="w-3.5 h-3.5 text-[#D97724]" />
                {isTe ? 'చిన్న వీడియో' : 'Short Video'}
              </span>
              <label className="text-[#D97724] font-bold hover:underline cursor-pointer flex items-center gap-1">
                <Upload className="w-3.5 h-3.5" />
                <span>{videoFile ? (isTe ? 'మార్చు' : 'Change') : (isTe ? 'జోడించు' : 'Add')}</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  className="hidden"
                  onChange={(e) => handleAddVideo(e.target.files?.[0])}
                />
              </label>
            </div>
            {videoFile ? (
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate font-medium text-[#162E21]">{videoFile.file.name}</span>
                <button
                  type="button"
                  onClick={() => setVideoFile(null)}
                  className="text-red-600 font-bold cursor-pointer shrink-0"
                >
                  {isTe ? 'తొలగించు' : 'Remove'}
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-[#667B70]">
                {isTe ? '25MB లోపు MP4/WebM వీడియో (ఐచ్ఛికం)' : 'Under 25 MB MP4/WebM (optional)'}
              </p>
            )}
          </div>
        </div>

        {/* Anonymous Toggle + Contact Fields */}
        <div className="rounded-xl border border-[#DFE3D5] bg-white p-3.5 space-y-2.5 text-xs">
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isAnonymous}
              onChange={(e) => setIsAnonymous(e.target.checked)}
              className="mt-0.5 accent-[#1B6B3A]"
            />
            <div>
              <div className="font-bold text-[#162E21]">
                {isTe ? 'అనామకంగా ఫిర్యాదు పంపండి' : 'Submit Anonymously'}
              </div>
              <div className="text-[11px] text-[#667B70]">
                {isTe
                  ? 'మీ పేరు ప్రజా మ్యాప్‌లో చూపించబడదు. గమనిక: అనామక ఫిర్యాదులకు వ్యక్తిగత ఫోన్ ఫాలో-అప్ పరిమితంగా ఉంటుంది.'
                  : 'Your name is hidden publicly. Note: anonymous complaints may have limited personal follow-up.'}
              </div>
            </div>
          </label>

          {!isAnonymous && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={isTe ? 'మొబైల్ నంబర్ (SMS/WhatsApp అలర్ట్స్)' : 'Mobile number (SMS/WhatsApp alerts)'}
                className="px-3 py-2 rounded-lg border border-[#DFE3D5]"
              />
              <input
                type="text"
                value={exactLandmark}
                onChange={(e) => setExactLandmark(e.target.value)}
                placeholder={isTe ? 'గుర్తు / వీధి (ప్రజా మ్యాప్‌లో దాచబడుతుంది)' : 'Landmark / street (hidden on public map)'}
                className="px-3 py-2 rounded-lg border border-[#DFE3D5]"
              />
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Submit Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[#EEF2E8]">
          <div className="text-[11px] text-[#455B50]">
            {isTe
              ? `వార్డు ${ward} సభ్యుడు & సర్పంచ్‌కు ఒకేసారి వెళుతుంది.`
              : `Auto-routed simultaneously to Ward ${ward} Member & Sarpanch.`}
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#DFE3D5] text-xs font-semibold cursor-pointer"
            >
              {isTe ? 'రద్దు' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={submitting || uploadingAudio || uploadingExtra || !user}
              onClick={handleSubmit}
              className="px-5 py-2.5 rounded-lg bg-[#1B6B3A] hover:bg-[#14522C] disabled:opacity-50 text-white text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isTe ? 'పంపబడుతోంది...' : 'Submitting...'}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isTe ? 'ఫిర్యాదు పంపండి' : 'Submit Complaint'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

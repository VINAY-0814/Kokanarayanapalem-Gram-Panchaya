import { useRef, useState } from 'react';
import {
  Bot,
  Loader2,
  Mic,
  Send,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { Lang, TabId } from '../types/portal';
import { askVoiceAssistant, uploadMediaFile } from '../lib/smartApi';
import { readAloudText, stopReadAloud } from '../lib/smartData';
import type { SmartComplaint, SmartNotification } from '../lib/firestoreService';

interface VoiceAssistantDrawerProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  lang: Lang;
  complaints: SmartComplaint[];
  notifications: SmartNotification[];
  onSwitchTab: (tab: TabId) => void;
  onOpenVoiceComplaint: () => void;
  readAloudPageText: string;
}

interface ChatMessage {
  id: number;
  sender: 'user' | 'assistant';
  textTe: string;
  textEn: string;
  action?: string;
}

export function VoiceAssistantDrawer({
  open,
  onOpen,
  onClose,
  lang,
  complaints,
  notifications,
  onSwitchTab,
  onOpenVoiceComplaint,
  readAloudPageText,
}: VoiceAssistantDrawerProps) {
  const isTe = lang === 'te';
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 1,
      sender: 'assistant',
      textTe:
        'నమస్కారం! నేను కోకనారాయణపాలెం స్మార్ట్ గ్రామ సహాయకుడిని. ఫిర్యాదు నమోదు, పథకాలు, మీ ఫిర్యాదు స్థితి లేదా నోటిఫికేషన్ల గురించి మైక్ నొక్కి అడగండి.',
      textEn:
        'Namaskaram! I am your Kokanarayanapalem Smart Village Assistant. Tap the mic to ask about filing complaints, schemes, complaint status, or notifications.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const speak = async (text: string) => {
    setSpeaking(true);
    await readAloudText(text, lang, () => setSpeaking(false));
  };

  const buildContext = () => ({
    totalComplaints: complaints.length,
    openComplaints: complaints.filter((c) => c.status !== 'Resolved' && c.status !== 'Rejected').length,
    recentComplaintIds: complaints.slice(0, 6).map((c) => ({
      id: c.complaintId,
      ward: c.ward,
      category: c.category,
      status: c.status,
      priority: c.priority,
    })),
    unreadNotifications: notifications.filter((n) => !n.read).slice(0, 3).map((n) => ({
      titleTe: n.titleTe,
      titleEn: n.titleEn,
    })),
  });

  const handleSend = async (text?: string, audioMediaId?: string, audioUrl?: string) => {
    const q = (text ?? input).trim();
    if (!q && !audioMediaId && !audioUrl) return;
    setInput('');
    setLoading(true);
    if (q) {
      setMessages((prev) => [
        ...prev,
        { id: Date.now(), sender: 'user', textTe: q, textEn: q },
      ]);
    }

    try {
      const reply = await askVoiceAssistant({
        question: q || undefined,
        audioMediaId,
        audioUrl,
        lang,
        context: buildContext(),
      });
      if (!q && reply.question) {
        setMessages((prev) => [
          ...prev,
          { id: Date.now() - 1, sender: 'user', textTe: reply.question, textEn: reply.question },
        ]);
      }
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now(),
          sender: 'assistant',
          textTe: reply.replyTe,
          textEn: reply.replyEn,
          action: reply.suggestedAction,
        },
      ]);
      await speak(isTe ? reply.replyTe : reply.replyEn);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Assistant unavailable.';
      setMessages((prev) => [
        ...prev,
        { id: Date.now(), sender: 'assistant', textTe: msg, textEn: msg },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoiceRecord = async () => {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const rec = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mime });
        try {
          setLoading(true);
          const up = await uploadMediaFile(blob, `ask-${Date.now()}.webm`, 'audio');
          await handleSend(
            undefined,
            up.mediaId,
            up.storageBackend === 'firebase' ? up.url : undefined
          );
        } catch (err) {
          setMessages((prev) => [
            ...prev,
            {
              id: Date.now(),
              sender: 'assistant',
              textTe: err instanceof Error ? err.message : 'ఆడియో అప్‌లోడ్ విఫలమైంది.',
              textEn: err instanceof Error ? err.message : 'Audio upload failed.',
            },
          ]);
          setLoading(false);
        }
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now(),
          sender: 'assistant',
          textTe: 'మైక్రోఫోన్ అనుమతి అవసరం.',
          textEn: 'Microphone permission is required.',
        },
      ]);
    }
  };

  const runAction = (action: string) => {
    if (action === 'voice_complaint') {
      onClose();
      onOpenVoiceComplaint();
    } else if (action === 'track_status') {
      onClose();
      onSwitchTab('problems');
    } else if (action === 'schemes') {
      onClose();
      onSwitchTab('scheme');
    } else if (action === 'meetings') {
      onClose();
      onSwitchTab('meetings');
    }
  };

  const quickPrompts = isTe
    ? [
        'ఫిర్యాదు ఎలా నమోదు చేయాలి?',
        '₹3,000 పథకం గురించి చెప్పండి',
        'తాజా నోటిఫికేషన్లు చదివి వినిపించండి',
      ]
    : [
        'How do I file a complaint?',
        'Explain the ₹3,000 welfare scheme',
        'Read my latest notifications',
      ];

  return (
    <>
      {/* Floating Accessibility Controls */}
      {!open && (
        <div className="no-print fixed bottom-20 md:bottom-4 right-4 z-40 flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => (speaking ? (stopReadAloud(), setSpeaking(false)) : speak(readAloudPageText))}
            className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-white border border-[#CFE0C7] shadow-lg text-xs font-bold text-[#1B6B3A] hover:bg-[#EFF5EA] cursor-pointer"
          >
            {speaking ? <VolumeX className="w-4 h-4 text-[#D97724]" /> : <Volume2 className="w-4 h-4 text-[#D97724]" />}
            <span className="hidden sm:inline">
              {speaking
                ? isTe ? 'ఆపండి' : 'Stop'
                : isTe ? 'నేను చదవలేను – వినిపించండి' : 'Read Page Aloud'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpen}
            className="flex items-center gap-2 px-4 py-3 rounded-full bg-[#1B6B3A] hover:bg-[#14522C] text-white shadow-xl text-xs sm:text-sm font-bold cursor-pointer transition-transform active:scale-95"
          >
            <Bot className="w-5 h-5 text-[#F3D19C]" />
            <span>{isTe ? 'గ్రామ సహాయకుడు' : 'Voice Assistant'}</span>
          </button>
        </div>
      )}

      {/* Drawer Panel */}
      {open && (
        <div className="no-print fixed bottom-20 md:bottom-3 right-3 w-[calc(100vw-24px)] sm:w-96 max-h-[75vh] md:max-h-[82vh] bg-white rounded-2xl border border-[#DFE3D5] shadow-2xl z-[68] flex flex-col overflow-hidden">
          <div className="px-4 py-3 bg-[#1B6B3A] text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-[#D97724] flex items-center justify-center">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-bold">
                  {isTe ? 'AI గ్రామ వాయిస్ సహాయకుడు' : 'AI Village Voice Assistant'}
                </div>
                <div className="text-[10px] text-[#DCEBD7]">
                  {isTe ? 'తెలుగు & ఇంగ్లీష్ • మాట్లాడండి లేదా వినండి' : 'Telugu & English • Speak or listen'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {speaking && (
                <button
                  type="button"
                  onClick={() => {
                    stopReadAloud();
                    setSpeaking(false);
                  }}
                  className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
                >
                  <VolumeX className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  stopReadAloud();
                  onClose();
                }}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#FAF9F3]">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-sm ${
                    m.sender === 'user'
                      ? 'bg-[#D97724] text-white'
                      : 'bg-white border border-[#DFE3D5] text-[#162E21]'
                  }`}
                >
                  <div>{isTe ? m.textTe : m.textEn}</div>
                  {m.sender === 'assistant' && (
                    <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => speak(isTe ? m.textTe : m.textEn)}
                        className="inline-flex items-center gap-1 text-[10px] font-bold text-[#1B6B3A] hover:underline cursor-pointer"
                      >
                        <Volume2 className="w-3 h-3" />
                        <span>{isTe ? 'వినండి' : 'Play'}</span>
                      </button>
                      {m.action && m.action !== 'none' && (
                        <button
                          type="button"
                          onClick={() => runAction(m.action!)}
                          className="text-[10px] font-bold text-[#D97724] hover:underline cursor-pointer"
                        >
                          {m.action === 'voice_complaint'
                            ? isTe ? 'ఫిర్యాదు పేజీ తెరువు →' : 'Open voice complaint →'
                            : m.action === 'schemes'
                              ? isTe ? 'పథకం చూడండి →' : 'View scheme →'
                              : m.action === 'meetings'
                                ? isTe ? 'సమావేశాలు →' : 'Meetings →'
                                : isTe ? 'ఫిర్యాదు ట్రాక్ →' : 'Track complaints →'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-xs text-[#455B50]">
                <Loader2 className="w-4 h-4 animate-spin text-[#1B6B3A]" />
                <span>{isTe ? 'సమాధానం సిద్ధం అవుతోంది...' : 'Thinking...'}</span>
              </div>
            )}
          </div>

          {/* Quick prompts */}
          <div className="px-3 py-2 bg-white border-t border-[#EEF2E8] flex gap-1.5 overflow-x-auto no-scrollbar">
            {quickPrompts.map((qp) => (
              <button
                key={qp}
                type="button"
                onClick={() => handleSend(qp)}
                className="shrink-0 px-2.5 py-1 rounded-full bg-[#EFF5EA] border border-[#CFE0C7] text-[10px] font-semibold text-[#1B6B3A] hover:bg-[#E1EDE0] cursor-pointer"
              >
                {qp}
              </button>
            ))}
          </div>

          {/* Input + Voice Button */}
          <div className="p-2.5 bg-white border-t border-[#DFE3D5] flex items-center gap-2">
            <button
              type="button"
              onClick={toggleVoiceRecord}
              aria-label="Ask by voice"
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer text-white ${
                recording ? 'bg-red-600 animate-pulse' : 'bg-[#D97724] hover:bg-[#B85D12]'
              }`}
            >
              {recording ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSend();
              }}
              placeholder={isTe ? 'లేదా ఇక్కడ అడగండి...' : 'Or ask here...'}
              className="flex-1 px-3 py-2 rounded-xl border border-[#DFE3D5] text-xs"
            />
            <button
              type="button"
              disabled={loading || !input.trim()}
              onClick={() => handleSend()}
              aria-label="Send question"
              className="w-9 h-9 rounded-xl bg-[#1B6B3A] disabled:opacity-40 text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}

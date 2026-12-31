import { useEffect, useRef, useState } from 'react';
import { Loader2, Square, Volume2 } from 'lucide-react';
import type { Lang } from '../types/portal';
import { getCurrentIdToken } from '../lib/firebase';

interface ReadAloudButtonProps {
  text: string;
  lang: Lang;
  size?: 'xs' | 'sm';
  labelTe?: string;
  labelEn?: string;
  className?: string;
  onError?: (msg: string) => void;
}

function stopBrowserSpeech(): void {
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore speech cancel errors
  }
}

export function ReadAloudButton({
  text,
  lang,
  size = 'xs',
  labelTe = 'వినండి',
  labelEn = 'Listen',
  className = '',
  onError,
}: ReadAloudButtonProps) {
  const isTe = lang === 'te';
  const [speaking, setSpeaking] = useState(false);
  const [loading, setLoading] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  const stopAll = () => {
    stopBrowserSpeech();
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (mountedRef.current) {
      setSpeaking(false);
      setLoading(false);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopBrowserSpeech();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
    };
  }, []);

  const speakViaBrowser = (cleanText: string): boolean => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utter = new SpeechSynthesisUtterance(cleanText);
      const targetLang = isTe ? 'te-IN' : 'en-IN';
      utter.lang = targetLang;
      utter.rate = isTe ? 0.92 : 0.95;

      const voices = synth.getVoices();
      const matched =
        voices.find((v) => v.lang.toLowerCase().startsWith(isTe ? 'te' : 'en-in')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(isTe ? 'te' : 'en'));
      if (matched) utter.voice = matched;

      utter.onend = () => {
        if (mountedRef.current) setSpeaking(false);
      };
      utter.onerror = () => {
        if (mountedRef.current) setSpeaking(false);
      };

      setSpeaking(true);
      synth.speak(utter);
      return true;
    } catch {
      return false;
    }
  };

  const handleToggle = async () => {
    if (speaking || loading) {
      stopAll();
      return;
    }

    const cleanText = text.replace(/\s+/g, ' ').trim().slice(0, 1000);
    if (!cleanText) return;

    // Slow-network friendly: prefer native Telugu/English device voice immediately when available
    const hasNativeVoice =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      window.speechSynthesis
        .getVoices()
        .some((v) => v.lang.toLowerCase().startsWith(isTe ? 'te' : 'en-in'));

    if (hasNativeVoice) {
      if (speakViaBrowser(cleanText)) return;
    }

    // If signed in and online, try natural server TTS endpoint first when device lacks Telugu voice
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      const token = await getCurrentIdToken();
      if (token) {
        setLoading(true);
        try {
          const res = await fetch('/api/ai/tts', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ text: cleanText, lang }),
          });
          if (res.ok) {
            const payload = (await res.json()) as { audioBase64?: string; mimeType?: string };
            if (payload.audioBase64 && mountedRef.current) {
              const binary = atob(payload.audioBase64);
              const bytes = new Uint8Array(binary.length);
              for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
              const blob = new Blob([bytes], { type: payload.mimeType || 'audio/wav' });
              const url = URL.createObjectURL(blob);
              audioUrlRef.current = url;
              const audio = new Audio(url);
              audioRef.current = audio;
              audio.onended = () => stopAll();
              audio.onerror = () => {
                stopAll();
                speakViaBrowser(cleanText);
              };
              setLoading(false);
              setSpeaking(true);
              await audio.play();
              return;
            }
          }
        } catch {
          // Fall back gracefully to browser synthesis
        } finally {
          if (mountedRef.current) setLoading(false);
        }
      }
    }

    // Final offline/guest fallback: browser SpeechSynthesis
    const ok = speakViaBrowser(cleanText);
    if (!ok) {
      onError?.(
        isTe
          ? 'ఈ బ్రౌజర్‌లో వాయిస్ రీడ్-అలౌడ్ అందుబాటులో లేదు.'
          : 'Read-aloud speech is not available in this browser.'
      );
    }
  };

  const pad = size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-2.5 py-1 text-[11px]';

  return (
    <button
      type="button"
      onClick={() => void handleToggle()}
      title={speaking ? (isTe ? 'ఆపండి' : 'Stop reading') : isTe ? 'తెలుగులో చదివి వినిపించు' : 'Read aloud'}
      aria-label={speaking ? (isTe ? 'చదవడం ఆపండి' : 'Stop read aloud') : isTe ? labelTe : labelEn}
      className={`no-print inline-flex items-center gap-1 rounded-lg border font-semibold transition cursor-pointer ${pad} ${
        speaking
          ? 'bg-[#D97724] border-[#D97724] text-white'
          : 'bg-[#EFF5EA] border-[#CFE0C7] text-[#1B6B3A] hover:bg-[#DCEBD7]'
      } ${className}`}
    >
      {loading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
      ) : speaking ? (
        <Square className="w-3 h-3 fill-current shrink-0" />
      ) : (
        <Volume2 className="w-3.5 h-3.5 shrink-0" />
      )}
      <span>
        {loading
          ? isTe ? 'లోడ్...' : 'Loading…'
          : speaking
            ? isTe ? 'ఆపండి' : 'Stop'
            : isTe ? labelTe : labelEn}
      </span>
    </button>
  );
}

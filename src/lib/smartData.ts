import type { Lang } from '../types/portal';

export type ComplaintPriority = 'Emergency' | 'High' | 'Medium' | 'Low';
export type ComplaintStatus =
  | 'Submitted'
  | 'Assigned'
  | 'Acknowledged'
  | 'In Progress'
  | 'Escalated'
  | 'Resolved'
  | 'Closed'
  | 'Reopened'
  | 'Rejected'
  | 'Work Started'
  | 'Work In Progress';

export interface CategoryMeta {
  key: string;
  labelEn: string;
  labelTe: string;
  defaultSlaHours: number;
  icon: string;
}

export const COMPLAINT_CATEGORIES: CategoryMeta[] = [
  { key: 'Drinking Water', labelEn: 'Drinking Water', labelTe: 'త్రాగునీరు', defaultSlaHours: 24, icon: 'droplet' },
  { key: 'Drainage', labelEn: 'Drainage', labelTe: 'డ్రైనేజీ / మురుగు కాలువ', defaultSlaHours: 48, icon: 'waves' },
  { key: 'Roads', labelEn: 'Roads', labelTe: 'రోడ్లు', defaultSlaHours: 72, icon: 'road' },
  { key: 'Street Lights', labelEn: 'Street Lights', labelTe: 'వీధి దీపాలు', defaultSlaHours: 48, icon: 'lamp' },
  { key: 'Garbage Collection', labelEn: 'Garbage Collection', labelTe: 'చెత్త సేకరణ', defaultSlaHours: 24, icon: 'trash' },
  { key: 'Electricity', labelEn: 'Electricity', labelTe: 'విద్యుత్ సమస్యలు', defaultSlaHours: 12, icon: 'zap' },
  { key: 'Public Toilets', labelEn: 'Public Toilets', labelTe: 'ప్రజా మరుగుదొడ్లు', defaultSlaHours: 48, icon: 'building' },
  { key: 'Sanitation', labelEn: 'Sanitation', labelTe: 'పారిశుద్ధ్యం', defaultSlaHours: 48, icon: 'sparkles' },
  { key: 'Government Schemes', labelEn: 'Government Schemes', labelTe: 'ప్రభుత్వ పథకాలు', defaultSlaHours: 120, icon: 'landmark' },
  { key: 'Pension Issues', labelEn: 'Pension Issues', labelTe: 'పెన్షన్ సమస్యలు', defaultSlaHours: 120, icon: 'wallet' },
  { key: 'Ration Card Issues', labelEn: 'Ration Card Issues', labelTe: 'రేషన్ కార్డ్ సమస్యలు', defaultSlaHours: 120, icon: 'card' },
  { key: 'Certificates', labelEn: 'Certificates', labelTe: 'ధృవీకరణ పత్రాలు', defaultSlaHours: 96, icon: 'file' },
  { key: 'Agriculture', labelEn: 'Agriculture', labelTe: 'వ్యవసాయం', defaultSlaHours: 96, icon: 'sprout' },
  { key: 'Public Safety', labelEn: 'Public Safety', labelTe: 'ప్రజా భద్రత', defaultSlaHours: 6, icon: 'shield' },
  { key: 'Other Issues', labelEn: 'Other Issues', labelTe: 'ఇతర సమస్యలు', defaultSlaHours: 72, icon: 'help' },
];

export const COMPLAINT_STATUSES: Array<{ key: ComplaintStatus; labelEn: string; labelTe: string; color: string }> = [
  { key: 'Submitted', labelEn: 'Submitted', labelTe: 'నమోదైంది', color: '#64748B' },
  { key: 'Assigned', labelEn: 'Assigned', labelTe: 'కేటాయించబడింది', color: '#7C3AED' },
  { key: 'Acknowledged', labelEn: 'Acknowledged', labelTe: 'స్వీకరించబడింది', color: '#0284C7' },
  { key: 'In Progress', labelEn: 'In Progress', labelTe: 'పని జరుగుతోంది', color: '#D97724' },
  { key: 'Escalated', labelEn: 'Escalated', labelTe: 'ఎస్కలేట్ చేయబడింది', color: '#DC2626' },
  { key: 'Resolved', labelEn: 'Resolved', labelTe: 'పరిష్కరించబడింది', color: '#1B6B3A' },
  { key: 'Closed', labelEn: 'Closed', labelTe: 'ముగించబడింది', color: '#14532D' },
  { key: 'Reopened', labelEn: 'Reopened', labelTe: 'మళ్లీ తెరవబడింది', color: '#9A3412' },
  { key: 'Rejected', labelEn: 'Rejected', labelTe: 'తిరస్కరించబడింది', color: '#B91C1C' },
];

export const LEGACY_STATUS_LABELS: Record<string, { labelEn: string; labelTe: string }> = {
  'Work Started': { labelEn: 'Work Started', labelTe: 'పని ప్రారంభమైంది' },
  'Work In Progress': { labelEn: 'Work In Progress', labelTe: 'పని జరుగుతోంది' },
};

export const PRIORITY_META: Record<
  ComplaintPriority,
  { labelEn: string; labelTe: string; bg: string; text: string; border: string; slaHours: number }
> = {
  Emergency: {
    labelEn: 'Emergency',
    labelTe: 'అత్యవసరం',
    bg: '#FEE2E2',
    text: '#991B1B',
    border: '#FCA5A5',
    slaHours: 6,
  },
  High: {
    labelEn: 'High Priority',
    labelTe: 'అధిక ప్రాధాన్యత',
    bg: '#FFEDD5',
    text: '#9A3412',
    border: '#FDBA74',
    slaHours: 24,
  },
  Medium: {
    labelEn: 'Medium Priority',
    labelTe: 'మధ్యస్థం',
    bg: '#FEF3C7',
    text: '#92400E',
    border: '#FCD34D',
    slaHours: 72,
  },
  Low: {
    labelEn: 'Low Priority',
    labelTe: 'సాధారణం',
    bg: '#EFF5EA',
    text: '#1B6B3A',
    border: '#CFE0C7',
    slaHours: 120,
  },
};

export function getCategoryLabel(category: string, lang: Lang): string {
  const found = COMPLAINT_CATEGORIES.find((c) => c.key === category);
  if (!found) return category;
  return lang === 'te' ? found.labelTe : found.labelEn;
}

export function getStatusLabel(status: string, lang: Lang): string {
  const found = COMPLAINT_STATUSES.find((s) => s.key === status);
  if (found) return lang === 'te' ? found.labelTe : found.labelEn;
  const legacy = LEGACY_STATUS_LABELS[status];
  if (legacy) return lang === 'te' ? legacy.labelTe : legacy.labelEn;
  return status;
}

// Privacy-safe SVG village map zones for Wards 1..8 (0-100 coordinates)
export const WARD_MAP_ZONES: Array<{
  ward: number;
  cx: number;
  cy: number;
  path: string;
  labelEn: string;
  labelTe: string;
}> = [
  { ward: 1, cx: 20, cy: 24, path: 'M6,10 L34,10 L32,38 L6,38 Z', labelEn: 'Ward 1', labelTe: 'వార్డు 1' },
  { ward: 2, cx: 48, cy: 22, path: 'M34,10 L62,10 L62,36 L32,38 Z', labelEn: 'Ward 2', labelTe: 'వార్డు 2' },
  { ward: 3, cx: 78, cy: 24, path: 'M62,10 L94,10 L94,38 L62,36 Z', labelEn: 'Ward 3', labelTe: 'వార్డు 3' },
  { ward: 4, cx: 22, cy: 52, path: 'M6,38 L32,38 L36,66 L6,66 Z', labelEn: 'Ward 4', labelTe: 'వార్డు 4' },
  { ward: 5, cx: 50, cy: 52, path: 'M32,38 L62,36 L66,64 L36,66 Z', labelEn: 'Ward 5', labelTe: 'వార్డు 5' },
  { ward: 6, cx: 80, cy: 52, path: 'M62,36 L94,38 L94,66 L66,64 Z', labelEn: 'Ward 6', labelTe: 'వార్డు 6' },
  { ward: 7, cx: 30, cy: 79, path: 'M6,66 L52,66 L52,92 L6,92 Z', labelEn: 'Ward 7', labelTe: 'వార్డు 7' },
  { ward: 8, cx: 74, cy: 79, path: 'M52,66 L94,66 L94,92 L52,92 Z', labelEn: 'Ward 8', labelTe: 'వార్డు 8' },
];

export function randomWardCoordinates(ward: number): { mapX: number; mapY: number } {
  const zone = WARD_MAP_ZONES.find((z) => z.ward === ward) || WARD_MAP_ZONES[0];
  const jitterX = (Math.random() - 0.5) * 14;
  const jitterY = (Math.random() - 0.5) * 12;
  return {
    mapX: Math.max(8, Math.min(92, Math.round((zone.cx + jitterX) * 10) / 10)),
    mapY: Math.max(12, Math.min(89, Math.round((zone.cy + jitterY) * 10) / 10)),
  };
}

// Gentle Web Audio chime for new real-time notifications
export function playNotificationChime(urgent = false): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = urgent ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(urgent ? 880 : 587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(urgent ? 1174.66 : 880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.38);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  } catch {
    // ignore autoplay restriction
  }
}

export async function requestBrowserPushPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function showBrowserNotification(title: string, body: string, tag?: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  const opts: NotificationOptions = {
    body,
    icon: '/assets/extracted_img_1.jpg',
    badge: '/assets/extracted_img_1.jpg',
    tag: tag || 'knp-portal-alert',
  };
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready
      .then((reg) => {
        if (reg && typeof reg.showNotification === 'function') {
          return reg.showNotification(title, opts);
        }
        new Notification(title, opts);
      })
      .catch(() => {
        try {
          new Notification(title, opts);
        } catch {
          // ignore iframe restrictions
        }
      });
    return;
  }
  try {
    new Notification(title, opts);
  } catch {
    // ignore iframe restrictions
  }
}

export function getBrowserPushStatus(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

let activeAudioEl: HTMLAudioElement | null = null;

export function stopReadAloud(): void {
  if (activeAudioEl) {
    activeAudioEl.pause();
    activeAudioEl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export async function readAloudText(
  text: string,
  lang: Lang,
  onDone?: () => void
): Promise<'ai' | 'browser' | 'failed'> {
  stopReadAloud();
  const clean = text.trim();
  if (!clean) {
    onDone?.();
    return 'failed';
  }

  // Try server-side Gemini TTS first
  try {
    const res = await fetch('/api/ai/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean.slice(0, 1000), lang }),
    });
    if (res.ok) {
      const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
      if (data.audioBase64) {
        const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
        activeAudioEl = audio;
        audio.onended = () => {
          activeAudioEl = null;
          onDone?.();
        };
        audio.onerror = () => {
          activeAudioEl = null;
          onDone?.();
        };
        await audio.play();
        return 'ai';
      }
    }
  } catch {
    // fall through to browser speech synthesis
  }

  // Graceful Web Speech API fallback
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = lang === 'te' ? 'te-IN' : 'en-IN';
      utter.rate = 0.92;
      utter.onend = () => onDone?.();
      utter.onerror = () => onDone?.();
      window.speechSynthesis.speak(utter);
      return 'browser';
    } catch {
      onDone?.();
      return 'failed';
    }
  }

  onDone?.();
  return 'failed';
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

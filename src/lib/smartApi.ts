import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import type { Lang } from '../types/portal';
import { auth, getCurrentIdToken, storage } from './firebase';
import type { ComplaintPriority } from './smartData';

export interface UploadedMediaResult {
  mediaId?: string;
  mimeType: string;
  kind: 'audio' | 'image' | 'video';
  size: number;
  url: string;
  storageBackend: 'firebase' | 'local-dev';
}

async function authHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const token = await getCurrentIdToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

function uploadToLocalDevApi(
  file: Blob | File,
  filename: string,
  kind: 'audio' | 'image' | 'video',
  token: string | null,
  onProgress?: (pct: number) => void
): Promise<UploadedMediaResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/media/upload');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}') as {
          mediaId?: string;
          mimeType?: string;
          kind?: 'audio' | 'image' | 'video';
          size?: number;
          url?: string;
          error?: string;
        };
        if (xhr.status >= 200 && xhr.status < 300 && parsed.mediaId) {
          onProgress?.(100);
          resolve({
            mediaId: parsed.mediaId,
            mimeType: parsed.mimeType || file.type || 'application/octet-stream',
            kind: parsed.kind || kind,
            size: parsed.size || file.size,
            url: parsed.url || `/api/media/${parsed.mediaId}`,
            storageBackend: 'local-dev',
          });
        } else {
          reject(new Error(parsed.error || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading file.'));

    const form = new FormData();
    form.append('kind', kind);
    form.append('file', file, filename);
    xhr.send(form);
  });
}

function uploadToFirebaseStorage(
  file: Blob | File,
  filename: string,
  kind: 'audio' | 'image' | 'video',
  onProgress?: (pct: number) => void
): Promise<UploadedMediaResult> {
  return new Promise((resolve, reject) => {
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    const uid = auth.currentUser?.uid || 'anon';
    const path = `complaints/${uid}/${Date.now()}_${safeName}`;
    const storageRef = ref(storage, path);
    const task = uploadBytesResumable(storageRef, file, {
      contentType: file.type || undefined,
    });

    task.on(
      'state_changed',
      (snap) => {
        if (snap.totalBytes > 0 && onProgress) {
          onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100));
        }
      },
      (err) => reject(err),
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          onProgress?.(100);
          resolve({
            mimeType: file.type || 'application/octet-stream',
            kind,
            size: file.size,
            url,
            storageBackend: 'firebase',
          });
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}

// Primary: persistent Firebase Storage. Fallback: local dev Express /api/media/upload.
export async function uploadMediaFile(
  file: Blob | File,
  filename: string,
  kind: 'audio' | 'image' | 'video',
  onProgress?: (pct: number) => void
): Promise<UploadedMediaResult> {
  if (auth.currentUser) {
    try {
      return await uploadToFirebaseStorage(file, filename, kind, onProgress);
    } catch (storageErr) {
      console.warn('Firebase Storage unavailable, falling back to local dev upload:', storageErr);
    }
  }
  const token = await getCurrentIdToken();
  return uploadToLocalDevApi(file, filename, kind, token, onProgress);
}

export interface AiAnalysisResult {
  transcript: string;
  descriptionTe: string;
  descriptionEn: string;
  category: string;
  priority: ComplaintPriority;
  slaHours: number;
  wardHint: number;
  reasoningEn: string;
  reasoningTe: string;
}

export async function analyzeComplaintWithAi(params: {
  mediaId?: string;
  audioUrl?: string;
  text?: string;
  lang: Lang;
  selectedWard?: number;
}): Promise<AiAnalysisResult> {
  const res = await fetch('/api/ai/transcribe-and-analyze', {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as AiAnalysisResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'AI analysis failed.');
  }
  return data;
}

export async function translateAnnouncementWithAi(params: {
  title?: string;
  text?: string;
  mediaId?: string;
  audioUrl?: string;
}): Promise<{ titleTe: string; titleEn: string; bodyTe: string; bodyEn: string }> {
  const res = await fetch('/api/ai/translate', {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    titleTe: string;
    titleEn: string;
    bodyTe: string;
    bodyEn: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Translation failed.');
  }
  return data;
}

export interface AssistantReply {
  question: string;
  replyTe: string;
  replyEn: string;
  suggestedAction: 'none' | 'voice_complaint' | 'track_status' | 'schemes' | 'meetings' | 'notifications';
}

export async function askVoiceAssistant(params: {
  question?: string;
  audioMediaId?: string;
  audioUrl?: string;
  lang: Lang;
  context?: Record<string, unknown>;
}): Promise<AssistantReply> {
  const res = await fetch('/api/ai/assistant', {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as AssistantReply & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Assistant unavailable.');
  }
  return data;
}

export interface MeetingMinutesAiResult {
  decisionsTe: string;
  decisionsEn: string;
  actionItemsTe: string;
  actionItemsEn: string;
  attendanceTe: string;
  attendanceEn: string;
}

export async function generateMeetingMinutesWithAi(params: {
  title: string;
  agenda: string;
  existingNotes: string;
  attendance: string;
  inputs: Array<{ ward?: number; member?: string; note?: string; date?: string }>;
}): Promise<MeetingMinutesAiResult> {
  const res = await fetch('/api/ai/meeting-minutes', {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as MeetingMinutesAiResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Unable to generate bilingual minutes.');
  }
  return data;
}

export interface NotificationChannelInfo {
  inApp: { configured: boolean; provider: string };
  browserPush: { configured: boolean; provider: string };
  sms: { configured: boolean; provider: string };
  whatsapp: { configured: boolean; provider: string };
  email: { configured: boolean; provider: string };
}

export async function fetchNotificationChannels(): Promise<NotificationChannelInfo> {
  const res = await fetch('/api/notifications/channels');
  if (!res.ok) throw new Error('Unable to load notification channel status.');
  const data = (await res.json()) as { channels: NotificationChannelInfo };
  return data.channels;
}

export async function dispatchExternalNotifications(params: {
  phone?: string;
  email?: string;
  messageTe: string;
  messageEn: string;
  lang: Lang;
  subject?: string;
}): Promise<{
  results: Record<string, { status: 'sent' | 'not_configured' | 'skipped' | 'failed'; detail?: string }>;
}> {
  const res = await fetch('/api/notifications/dispatch', {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    return {
      results: {
        sms: { status: 'failed' },
        whatsapp: { status: 'failed' },
        email: { status: 'failed' },
      },
    };
  }
  return (await res.json()) as {
    results: Record<string, { status: 'sent' | 'not_configured' | 'skipped' | 'failed'; detail?: string }>;
  };
}

export type NotificationEventType =
  | 'COMPLAINT_SUBMITTED'
  | 'URGENT_ALERT'
  | 'STATUS_CHANGED'
  | 'ASSIGNED'
  | 'RESOLVED'
  | 'ESCALATED'
  | 'PRIORITY_UPGRADED'
  | 'VOICE_BROADCAST';

export type DeliveryStatus = 'queued' | 'sent' | 'delivered' | 'failed';

export interface OfficialContactDto {
  name: string;
  nameTe: string;
  phone: string;
  active: boolean;
  memberUid?: string;
}

export interface WardMemberContactDto extends OfficialContactDto {
  ward: number;
  wardNameEn: string;
  wardNameTe: string;
}

export interface ContactDirectoryDto {
  sarpanch: OfficialContactDto;
  wards: WardMemberContactDto[];
  updatedAt: string;
  updatedBy?: string;
}

export interface NotificationLogDto {
  logId: string;
  dedupeKey: string;
  complaintId: string;
  eventType: NotificationEventType;
  recipientType: 'sarpanch' | 'ward_member' | 'citizen';
  recipientName: string;
  recipientWard: number;
  complaintWard: number;
  toPhone: string;
  isUrgent: boolean;
  priority: 'Emergency' | 'High' | 'Medium' | 'Low';
  statusLabel: string;
  category: string;
  location: string;
  summary: string;
  summaryTe?: string;
  messageBody: string;
  channel: 'sms';
  status: DeliveryStatus;
  providerStatus: string;
  providerSid?: string;
  errorCode?: string;
  errorMessage?: string;
  whatsappStatus?: DeliveryStatus;
  whatsappProviderStatus?: string;
  whatsappSid?: string;
  whatsappError?: string;
  duplicateOfComplaintId?: string;
  attempts: number;
  maxAttempts: number;
  nextRetryAt?: string | null;
  createdAt: string;
  updatedAt: string;
  sentAt?: string | null;
  deliveredAt?: string | null;
  isTest?: boolean;
}

export interface NotificationLogsResponse {
  sarpanchLogs: NotificationLogDto[];
  wardMemberLogs: NotificationLogDto[];
  citizenLogs: NotificationLogDto[];
  summary: {
    sarpanchTotal: number;
    wardTotal: number;
    citizenTotal: number;
    queued: number;
    sent: number;
    delivered: number;
    failed: number;
    urgent: number;
    duplicatesSuppressed: number;
  };
  twilioConfigured: boolean;
  whatsappConfigured: boolean;
}

export interface VerificationReportDto {
  ok: boolean;
  executedAt: string;
  twilioConfigured: boolean;
  whatsappConfigured?: boolean;
  checks: Array<{ name: string; passed: boolean; detail: string }>;
  testComplaintIds: string[];
  sarpanchLogsCreated: number;
  wardLogsCreated: number;
  citizenLogsCreated?: number;
  duplicatesBlocked: number;
}

export async function dispatchComplaintSmsEvent(params: {
  complaintId: string;
  eventType: NotificationEventType;
  ward: number;
  category: string;
  priority: ComplaintPriority;
  status: string;
  previousStatus?: string;
  location?: string;
  summary: string;
  summaryTe?: string;
  citizenPhone?: string;
  assignedStaffName?: string;
  isUrgent?: boolean;
}): Promise<{
  ok: boolean;
  sarpanchStatus?: string;
  wardMemberStatus?: string;
  citizenStatus?: string;
  wardRouted?: number;
  skippedDuplicates?: number;
  duplicateOfComplaintId?: string;
  guardErrors?: string[];
}> {
  const res = await fetch('/api/notifications/complaint-event', {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    return { ok: false };
  }
  return (await res.json()) as {
    ok: boolean;
    sarpanchStatus?: string;
    wardMemberStatus?: string;
    citizenStatus?: string;
    wardRouted?: number;
    skippedDuplicates?: number;
    duplicateOfComplaintId?: string;
    guardErrors?: string[];
  };
}

export async function fetchOfficialContacts(): Promise<{
  contacts: ContactDirectoryDto;
  twilioConfigured: boolean;
  whatsappConfigured: boolean;
}> {
  const res = await fetch('/api/admin/contacts', {
    headers: await authHeaders(),
  });
  const data = (await res.json()) as {
    contacts: ContactDirectoryDto;
    twilioConfigured: boolean;
    whatsappConfigured: boolean;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || 'Failed to load official contacts.');
  return data;
}

export async function updateOfficialContacts(payload: {
  sarpanch?: Partial<OfficialContactDto>;
  wards?: Array<Partial<WardMemberContactDto> & { ward: number }>;
}): Promise<{
  contacts: ContactDirectoryDto;
  twilioConfigured: boolean;
  whatsappConfigured: boolean;
  mirroredToFirestore?: boolean;
}> {
  const res = await fetch('/api/admin/contacts', {
    method: 'PUT',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    contacts: ContactDirectoryDto;
    twilioConfigured: boolean;
    whatsappConfigured: boolean;
    mirroredToFirestore?: boolean;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || 'Failed to save official contacts.');
  return data;
}

export async function fetchNotificationLogs(params?: {
  recipientType?: 'all' | 'sarpanch' | 'ward_member' | 'citizen';
  ward?: number;
  status?: 'all' | DeliveryStatus;
  urgentOnly?: boolean;
  includeTests?: boolean;
  search?: string;
}): Promise<NotificationLogsResponse> {
  const qs = new URLSearchParams();
  if (params?.recipientType) qs.set('recipientType', params.recipientType);
  if (params?.ward && params.ward > 0) qs.set('ward', String(params.ward));
  if (params?.status) qs.set('status', params.status);
  if (params?.urgentOnly) qs.set('urgentOnly', 'true');
  if (params?.includeTests === false) qs.set('includeTests', 'false');
  if (params?.search) qs.set('search', params.search);
  const res = await fetch(`/api/admin/notification-logs?${qs.toString()}`, {
    headers: await authHeaders(),
  });
  const data = (await res.json()) as NotificationLogsResponse & { error?: string };
  if (!res.ok) throw new Error(data.error || 'Failed to load notification logs.');
  return data;
}

export async function retryNotificationLog(logId: string): Promise<{ log: NotificationLogDto }> {
  const res = await fetch(`/api/admin/notification-logs/${encodeURIComponent(logId)}/retry`, {
    method: 'POST',
    headers: await authHeaders(),
  });
  const data = (await res.json()) as { log: NotificationLogDto; error?: string };
  if (!res.ok) throw new Error(data.error || 'Failed to retry notification.');
  return data;
}

export async function runNotificationVerificationTest(): Promise<VerificationReportDto> {
  const res = await fetch('/api/admin/notifications/run-test', {
    method: 'POST',
    headers: await authHeaders(),
  });
  const data = (await res.json()) as VerificationReportDto & { error?: string };
  if (!res.ok) throw new Error(data.error || 'Verification test failed.');
  return data;
}

export async function clearNotificationTestLogs(): Promise<{ removed: number }> {
  const res = await fetch('/api/admin/notifications/test-logs', {
    method: 'DELETE',
    headers: await authHeaders(),
  });
  const data = (await res.json()) as { removed: number; error?: string };
  if (!res.ok) throw new Error(data.error || 'Failed to clear test logs.');
  return data;
}

export interface WardBroadcastRecipientDto {
  logId: string;
  ward: number;
  wardNameEn: string;
  wardNameTe: string;
  recipientName: string;
  maskedPhone: string;
  status: DeliveryStatus;
  providerStatus: string;
  whatsappStatus: DeliveryStatus;
  errorMessage?: string;
  acknowledgedAt?: string | null;
  acknowledgedBy?: string;
  ackNote?: string;
}

export interface WardBroadcastOutcomeDto {
  broadcastId: string;
  createdAt: string;
  title: string;
  transcriptTe: string;
  translationEn?: string;
  priority: ComplaintPriority;
  isUrgent: boolean;
  targetWards: number[];
  senderName: string;
  messageBody: string;
  recipients: WardBroadcastRecipientDto[];
  summary: {
    total: number;
    sent: number;
    queued: number;
    delivered: number;
    failed: number;
    acknowledged?: number;
  };
  twilioConfigured: boolean;
  whatsappConfigured: boolean;
  isDemoSimulated?: boolean;
}

export interface WardInboxAlertDto {
  logId: string;
  broadcastId: string;
  ward: number;
  title: string;
  transcriptTe: string;
  translationEn?: string;
  priority: ComplaintPriority;
  isUrgent: boolean;
  status: DeliveryStatus;
  createdAt: string;
  acknowledgedAt: string | null;
  acknowledgedBy?: string;
  ackNote?: string;
}

export async function fetchWardBroadcastHistory(limit = 20): Promise<{
  broadcasts: WardBroadcastOutcomeDto[];
  twilioConfigured: boolean;
  whatsappConfigured: boolean;
}> {
  const res = await fetch(`/api/admin/notifications/broadcasts?limit=${encodeURIComponent(String(limit))}`, {
    headers: await authHeaders(),
  });
  const data = (await res.json()) as {
    broadcasts: WardBroadcastOutcomeDto[];
    twilioConfigured: boolean;
    whatsappConfigured: boolean;
    error?: string;
  };
  if (!res.ok) throw new Error(data.error || 'Failed to load broadcast history.');
  return data;
}

export async function sendWardVoiceBroadcast(payload: {
  wards: number[];
  title?: string;
  transcriptTe: string;
  translationEn?: string;
  priority: ComplaintPriority;
}): Promise<WardBroadcastOutcomeDto> {
  const res = await fetch('/api/admin/notifications/broadcast', {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    ok?: boolean;
    broadcast?: WardBroadcastOutcomeDto;
    error?: string;
  };
  if (!res.ok || !data.broadcast) {
    throw new Error(data.error || 'Failed to send bulk SMS broadcast.');
  }
  return data.broadcast;
}

export async function fetchWardInboxBroadcasts(ward?: number): Promise<WardInboxAlertDto[]> {
  const qs = ward && ward >= 1 && ward <= 8 ? `?ward=${encodeURIComponent(String(ward))}` : '';
  const res = await fetch(`/api/ward/broadcasts${qs}`, {
    headers: await authHeaders(),
  });
  const data = (await res.json()) as { alerts?: WardInboxAlertDto[]; error?: string };
  if (!res.ok) throw new Error(data.error || 'Failed to load ward alerts.');
  return Array.isArray(data.alerts) ? data.alerts : [];
}

export async function acknowledgeBroadcastAlert(params: {
  broadcastId: string;
  ward: number;
  ackNote?: string;
}): Promise<WardInboxAlertDto> {
  const res = await fetch(`/api/ward/broadcasts/${encodeURIComponent(params.broadcastId)}/ack`, {
    method: 'POST',
    headers: await authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ ward: params.ward, ackNote: params.ackNote || '' }),
  });
  const data = (await res.json()) as { ok?: boolean; alert?: WardInboxAlertDto; error?: string };
  if (!res.ok || !data.alert) {
    throw new Error(data.error || 'Failed to acknowledge broadcast alert.');
  }
  return data.alert;
}



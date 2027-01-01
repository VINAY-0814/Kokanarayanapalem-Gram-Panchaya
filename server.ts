import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { GoogleGenAI } from '@google/genai';
import {
  acknowledgeWardBroadcast,
  applyTwilioStatusWebhook,
  clearTestLogs,
  dispatchComplaintEvent,
  dispatchWardBroadcastSms,
  getContacts,
  getNotificationLogs,
  getRecentBroadcasts,
  getWardMemberBroadcasts,
  isTwilioConfigured,
  isWhatsAppConfigured,
  mirrorContactsToFirestore,
  processDueRetries,
  retryNotificationLogById,
  runRoutingVerificationTest,
  updateContacts,
  verifyTwilioSignature,
  type ComplaintNotificationEvent,
  type DeliveryStatus,
  type NotificationEventType,
  type RecipientType,
} from './server/notificationEngine';

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Trust reverse proxy headers cleanly in hosted previews
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

// =========================================================================
// Firebase Public Config Loader (for ID token verification & bucket check)
// =========================================================================
interface FirebasePublicConfig {
  apiKey?: string;
  projectId?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
}
let fbPublicConfig: FirebasePublicConfig = {};
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    fbPublicConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirebasePublicConfig;
  }
} catch {
  // ignore missing config
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'vinaypidugu2005@gmail.com';

interface AuthedRequest extends Request {
  authUid?: string;
  authEmail?: string;
  authEmailVerified?: boolean;
  authPhone?: string;
  authToken?: string;
  authRole?: string;
}

const TOKEN_CACHE_MAX = 2000;
const tokenCache = new Map<
  string,
  { uid: string; email?: string; emailVerified: boolean; phone?: string; exp: number }
>();

function pruneTokenCache(now: number): void {
  if (tokenCache.size < TOKEN_CACHE_MAX) return;
  for (const [k, v] of tokenCache) {
    if (v.exp <= now) tokenCache.delete(k);
  }
  while (tokenCache.size >= TOKEN_CACHE_MAX) {
    const oldest = tokenCache.keys().next().value;
    if (oldest === undefined) break;
    tokenCache.delete(oldest);
  }
}

async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ uid: string; email?: string; emailVerified: boolean; phone?: string } | null> {
  if (!idToken || idToken.length < 40) return null;
  const now = Date.now();
  const cached = tokenCache.get(idToken);
  if (cached && cached.exp > now) {
    return {
      uid: cached.uid,
      email: cached.email,
      emailVerified: cached.emailVerified,
      phone: cached.phone,
    };
  }
  const apiKey = process.env.FIREBASE_WEB_API_KEY || fbPublicConfig.apiKey;
  if (!apiKey) return null;
  try {
    const r = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!r.ok) return null;
    const data = (await r.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        phoneNumber?: string;
        disabled?: boolean;
      }>;
    };
    const u = data.users?.[0];
    if (!u?.localId || u.disabled) return null;
    const emailVerified = Boolean(u.emailVerified);
    const phone = u.phoneNumber || undefined;
    pruneTokenCache(now);
    tokenCache.set(idToken, {
      uid: u.localId,
      email: u.email,
      emailVerified,
      phone,
      exp: now + 5 * 60 * 1000,
    });
    return { uid: u.localId, email: u.email, emailVerified, phone };
  } catch {
    return null;
  }
}

function isVerifiedIdentity(v: { emailVerified: boolean; phone?: string }): boolean {
  return v.emailVerified || Boolean(v.phone && v.phone.length >= 8);
}

async function requireFirebaseAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in with Google or Phone OTP.' });
    return;
  }
  const verified = await verifyFirebaseIdToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired session token. Please sign in again.' });
    return;
  }
  if (!isVerifiedIdentity(verified)) {
    res.status(403).json({
      error: 'Please verify your email address or phone number before using this feature.',
    });
    return;
  }
  req.authUid = verified.uid;
  req.authEmail = verified.email;
  req.authEmailVerified = verified.emailVerified;
  req.authPhone = verified.phone;
  req.authToken = token;
  next();
}

async function fetchUserRoleAndWardWithToken(
  uid: string,
  idToken: string,
  email?: string,
  emailVerified = false
): Promise<{ role: string; ward: number; displayName?: string; isActive: boolean }> {
  if (
    emailVerified &&
    email &&
    email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  ) {
    return { role: 'admin', ward: 0, displayName: email.split('@')[0], isActive: true };
  }
  const projectId = fbPublicConfig.projectId;
  const dbId = fbPublicConfig.firestoreDatabaseId;
  if (!projectId || !dbId) return { role: 'citizen', ward: 0, isActive: true };
  try {
    const r = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/users/${encodeURIComponent(uid)}`,
      { headers: { Authorization: `Bearer ${idToken}` } }
    );
    if (!r.ok) return { role: 'citizen', ward: 0, isActive: true };
    const data = (await r.json()) as {
      fields?: {
        role?: { stringValue?: string };
        ward?: { integerValue?: string | number };
        displayName?: { stringValue?: string };
        isActive?: { booleanValue?: boolean };
      };
    };
    return {
      role: data.fields?.role?.stringValue || 'citizen',
      ward: Number(data.fields?.ward?.integerValue || 0),
      displayName: data.fields?.displayName?.stringValue,
      isActive: data.fields?.isActive?.booleanValue !== false,
    };
  } catch {
    return { role: 'citizen', ward: 0, isActive: true };
  }
}

async function fetchUserRoleWithToken(
  uid: string,
  idToken: string,
  email?: string,
  emailVerified = false
): Promise<string> {
  const info = await fetchUserRoleAndWardWithToken(uid, idToken, email, emailVerified);
  return info.isActive ? info.role : 'deactivated';
}

async function verifyComplaintExistsInFirestore(
  complaintId: string,
  idToken: string
): Promise<{
  exists: boolean;
  reporterUid?: string;
  ward?: number;
  priority?: string;
  category?: string;
  status?: string;
}> {
  const projectId = fbPublicConfig.projectId;
  const dbId = fbPublicConfig.firestoreDatabaseId;
  if (!projectId || !dbId) return { exists: false };
  try {
    const r = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/complaints/${encodeURIComponent(complaintId)}`,
      { headers: { Authorization: `Bearer ${idToken}` } }
    );
    if (!r.ok) return { exists: false };
    const data = (await r.json()) as {
      fields?: {
        reporterUid?: { stringValue?: string };
        ward?: { integerValue?: string | number };
        priority?: { stringValue?: string };
        category?: { stringValue?: string };
        status?: { stringValue?: string };
      };
    };
    const wardVal = Number(data.fields?.ward?.integerValue || 0);
    return {
      exists: true,
      reporterUid: data.fields?.reporterUid?.stringValue,
      ward: wardVal >= 1 && wardVal <= 8 ? wardVal : undefined,
      priority: data.fields?.priority?.stringValue,
      category: data.fields?.category?.stringValue,
      status: data.fields?.status?.stringValue,
    };
  } catch {
    return { exists: false };
  }
}

async function fetchComplaintPrivatePhone(complaintId: string, idToken: string): Promise<string> {
  const projectId = fbPublicConfig.projectId;
  const dbId = fbPublicConfig.firestoreDatabaseId;
  if (!projectId || !dbId) return '';
  try {
    const r = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/complaints_private/${encodeURIComponent(complaintId)}`,
      { headers: { Authorization: `Bearer ${idToken}` } }
    );
    if (!r.ok) return '';
    const data = (await r.json()) as { fields?: { phone?: { stringValue?: string } } };
    return data.fields?.phone?.stringValue || '';
  } catch {
    return '';
  }
}

async function requireOfficialRole(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  if (!req.authUid || !req.authToken) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const info = await fetchUserRoleAndWardWithToken(
    req.authUid,
    req.authToken,
    req.authEmail,
    Boolean(req.authEmailVerified)
  );
  if (!info.isActive) {
    res.status(403).json({ error: 'This account has been deactivated by the administrator.' });
    return;
  }
  req.authRole = info.role;
  if (!['admin', 'sarpanch', 'secretary'].includes(info.role)) {
    res.status(403).json({ error: 'Authorized Gram Panchayat official access required.' });
    return;
  }
  next();
}

function requireAdminRole(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (req.authRole !== 'admin') {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  next();
}

function requireSarpanchOrAdminRole(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (req.authRole !== 'admin' && req.authRole !== 'sarpanch') {
    res.status(403).json({ error: 'Sarpanch or Administrator access required.' });
    return;
  }
  next();
}

app.use(express.urlencoded({ extended: false }));

function createRateLimiter(opts: { windowMs: number; max: number; label: string }) {
  const buckets = new Map<string, number[]>();
  const MAX_KEYS = 2000;
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const key = req.authUid ? `u:${req.authUid}` : `ip:${req.ip || 'anon'}`;
    const now = Date.now();
    if (buckets.size >= MAX_KEYS) {
      for (const [k, tsList] of buckets) {
        const recent = tsList.filter((ts) => now - ts < opts.windowMs);
        if (recent.length === 0) buckets.delete(k);
        else buckets.set(k, recent);
      }
      if (buckets.size >= MAX_KEYS) {
        const oldest = buckets.keys().next().value;
        if (oldest !== undefined) buckets.delete(oldest);
      }
    }
    const list = (buckets.get(key) || []).filter((ts) => now - ts < opts.windowMs);
    if (list.length >= opts.max) {
      res.status(429).json({
        error: `Too many ${opts.label} requests. Please wait a minute and try again.`,
      });
      return;
    }
    list.push(now);
    buckets.set(key, list);
    next();
  };
}

const uploadLimiter = createRateLimiter({ windowMs: 60_000, max: 20, label: 'upload' });
const aiLimiter = createRateLimiter({ windowMs: 60_000, max: 15, label: 'AI' });
const ttsLimiter = createRateLimiter({ windowMs: 60_000, max: 20, label: 'read-aloud' });
const dispatchLimiter = createRateLimiter({ windowMs: 60_000, max: 10, label: 'notification' });

function isAllowedStorageUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    if (u.hostname === 'firebasestorage.googleapis.com') {
      const bucket = fbPublicConfig.storageBucket || '';
      return !bucket || u.pathname.includes(`/b/${bucket}/`);
    }
    return false;
  } catch {
    return false;
  }
}

async function loadAudioBytes(params: {
  mediaId?: string;
  audioUrl?: string;
}): Promise<{ base64: string; mimeType: string } | null> {
  if (params.mediaId && isValidMediaId(params.mediaId) && mediaIndex[params.mediaId]?.kind === 'audio') {
    const record = mediaIndex[params.mediaId];
    const filePath = resolveConfinedUploadPath(record.filename);
    if (filePath && fs.existsSync(filePath)) {
      let mime = record.mimeType;
      if (mime === 'audio/mp3') mime = 'audio/mpeg';
      if (mime === 'audio/x-wav' || mime === 'audio/wave') mime = 'audio/wav';
      if (mime === 'audio/x-m4a' || mime === 'audio/m4a') mime = 'audio/mp4';
      return { base64: fs.readFileSync(filePath).toString('base64'), mimeType: mime };
    }
  }
  if (params.audioUrl && isAllowedStorageUrl(params.audioUrl)) {
    const r = await fetch(params.audioUrl);
    if (!r.ok) return null;
    const len = Number(r.headers.get('content-length') || 0);
    if (len > 15 * 1024 * 1024) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 15 * 1024 * 1024) return null;
    let mime = normalizeMime(r.headers.get('content-type') || 'audio/webm');
    if (mime === 'audio/mp3') mime = 'audio/mpeg';
    if (mime === 'audio/x-wav' || mime === 'audio/wave') mime = 'audio/wav';
    if (mime === 'audio/x-m4a' || mime === 'audio/m4a') mime = 'audio/mp4';
    return { base64: buf.toString('base64'), mimeType: mime };
  }
  return null;
}

// =========================================================================
// Media Upload Storage (Path-confined, UUID filenames, Range streaming)
// =========================================================================
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
const UPLOAD_META_FILE = path.join(UPLOAD_DIR, '_meta.json');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

interface MediaMetaRecord {
  id: string;
  filename: string;
  mimeType: string;
  kind: 'audio' | 'image' | 'video';
  size: number;
  originalName: string;
  uploaderUid?: string;
  visibility?: 'private' | 'public';
  createdAt: string;
}

const MEDIA_SIGNING_SECRET =
  process.env.MEDIA_SIGNING_SECRET?.trim() ||
  process.env.APP_SECRET?.trim() ||
  crypto.randomBytes(32).toString('hex');

function signMediaUrl(id: string, ttlSec = 86400 * 7): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const sig = crypto
    .createHmac('sha256', MEDIA_SIGNING_SECRET)
    .update(`${id}:${exp}`)
    .digest('hex')
    .slice(0, 32);
  return `/api/media/${id}?exp=${exp}&sig=${sig}`;
}

function verifyMediaSignature(id: string, expRaw: string, sigRaw: string): boolean {
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return false;
  if (!sigRaw || !/^[a-f0-9]{32}$/.test(sigRaw)) return false;
  const expected = crypto
    .createHmac('sha256', MEDIA_SIGNING_SECRET)
    .update(`${id}:${exp}`)
    .digest('hex')
    .slice(0, 32);
  try {
    return crypto.timingSafeEqual(Buffer.from(sigRaw, 'utf8'), Buffer.from(expected, 'utf8'));
  } catch {
    return false;
  }
}

function matchesMediaMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 4) return false;
  if (mime === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
    );
  }
  if (mime === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  if (mime === 'audio/wav' || mime === 'audio/wave' || mime === 'audio/x-wav') {
    return (
      buf.length >= 12 &&
      buf.toString('ascii', 0, 4) === 'RIFF' &&
      buf.toString('ascii', 8, 12) === 'WAVE'
    );
  }
  if (mime === 'audio/webm' || mime === 'video/webm') {
    return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
  if (mime === 'audio/ogg') {
    return buf.toString('ascii', 0, 4) === 'OggS';
  }
  if (mime === 'audio/mpeg' || mime === 'audio/mp3') {
    return (
      buf.toString('ascii', 0, 3) === 'ID3' ||
      (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
    );
  }
  if (mime === 'audio/aac') {
    return buf[0] === 0xff && (buf[1] & 0xf0) === 0xf0;
  }
  if (
    mime === 'audio/mp4' ||
    mime === 'audio/x-m4a' ||
    mime === 'audio/m4a' ||
    mime === 'video/mp4' ||
    mime === 'video/quicktime'
  ) {
    return buf.length >= 12 && buf.toString('ascii', 4, 8) === 'ftyp';
  }
  return false;
}

const EXT_BY_MIME: Record<string, string> = {
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/wave': '.wav',
  'audio/x-wav': '.wav',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/m4a': '.m4a',
  'audio/aac': '.aac',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'video/webm': '.webm',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
};

const AUDIO_MIMES = new Set([
  'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp3', 'audio/wav',
  'audio/wave', 'audio/x-wav', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac',
]);
const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VIDEO_MIMES = new Set(['video/webm', 'video/mp4', 'video/quicktime']);

const MAX_SIZE_BY_KIND = {
  audio: 15 * 1024 * 1024,
  image: 8 * 1024 * 1024,
  video: 25 * 1024 * 1024,
};

function normalizeMime(raw: string): string {
  return (raw || '').split(';')[0].trim().toLowerCase();
}

function classifyKind(mime: string): 'audio' | 'image' | 'video' | null {
  if (AUDIO_MIMES.has(mime)) return 'audio';
  if (IMAGE_MIMES.has(mime)) return 'image';
  if (VIDEO_MIMES.has(mime)) return 'video';
  return null;
}

function loadMediaMeta(): Record<string, MediaMetaRecord> {
  try {
    if (fs.existsSync(UPLOAD_META_FILE)) {
      return JSON.parse(fs.readFileSync(UPLOAD_META_FILE, 'utf8')) as Record<string, MediaMetaRecord>;
    }
  } catch {
    // ignore corrupt meta
  }
  return {};
}

function saveMediaMeta(meta: Record<string, MediaMetaRecord>): void {
  fs.writeFileSync(UPLOAD_META_FILE, JSON.stringify(meta, null, 2), 'utf8');
}

const mediaIndex: Record<string, MediaMetaRecord> = loadMediaMeta();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function resolveConfinedUploadPath(filename: string): string | null {
  if (!filename || filename.includes('\0') || filename.includes('/') || filename.includes('\\')) {
    return null;
  }
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) return null;
  return resolved;
}

function isValidMediaId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{8,80}$/.test(id);
}

// =========================================================================
// Gemini API Clients (Server-Side Only)
// =========================================================================
function getGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key && key.length > 0 ? key : null;
}

function createClients() {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  const audioAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  return { ai, audioAi };
}

const COMPLAINT_CATEGORIES = [
  'Drinking Water',
  'Drainage',
  'Roads',
  'Street Lights',
  'Garbage Collection',
  'Electricity',
  'Public Toilets',
  'Sanitation',
  'Government Schemes',
  'Pension Issues',
  'Ration Card Issues',
  'Certificates',
  'Agriculture',
  'Public Safety',
  'Other Issues',
] as const;

const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    descriptionTe: { type: 'string' },
    descriptionEn: { type: 'string' },
    category: { type: 'string', enum: [...COMPLAINT_CATEGORIES] },
    priority: { type: 'string', enum: ['Emergency', 'High', 'Medium', 'Low'] },
    slaHours: { type: 'integer' },
    wardHint: { type: 'integer' },
    reasoningEn: { type: 'string' },
    reasoningTe: { type: 'string' },
  },
  required: [
    'descriptionTe',
    'descriptionEn',
    'category',
    'priority',
    'slaHours',
    'wardHint',
    'reasoningEn',
    'reasoningTe',
  ],
};

function sanitizeJsonText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  }
  return trimmed;
}

function mapSlaByPriority(priority: string): number {
  switch (priority) {
    case 'Emergency':
      return 6;
    case 'High':
      return 24;
    case 'Medium':
      return 72;
    default:
      return 120;
  }
}

function extractAudioBase64(interaction: { outputs?: Array<{ type?: string; data?: string }> }): string | null {
  const outputs = interaction.outputs ?? [];
  for (const out of outputs) {
    if (out.type === 'audio' && typeof out.data === 'string' && out.data.length > 0) {
      return out.data;
    }
  }
  return null;
}

// =========================================================================
// Health & Status Route
// =========================================================================
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(getGeminiApiKey()),
  });
});

app.get('/api/system/health', async (req: Request, res: Response) => {
  const geminiConfigured = Boolean(getGeminiApiKey());
  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  let isAdminCaller = false;
  if (token) {
    const verified = await verifyFirebaseIdToken(token);
    if (verified && isVerifiedIdentity(verified)) {
      const role = await fetchUserRoleWithToken(verified.uid, token, verified.email, verified.emailVerified);
      isAdminCaller = role === 'admin';
    }
  }

  if (!isAdminCaller) {
    res.json({
      ok: true,
      checkedAt: new Date().toISOString(),
      aiConfigured: geminiConfigured,
    });
    return;
  }

  const twilioConfigured = isTwilioConfigured();
  const whatsappConfigured = isWhatsAppConfigured();
  const emailConfigured = Boolean(
    process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL
  );
  const firebaseConfigured = Boolean(
    fbPublicConfig.apiKey && fbPublicConfig.projectId && fbPublicConfig.firestoreDatabaseId
  );
  let uploadsWritable = false;
  try {
    fs.accessSync(UPLOAD_DIR, fs.constants.W_OK);
    uploadsWritable = true;
  } catch {
    uploadsWritable = false;
  }

  res.json({
    ok: true,
    checkedAt: new Date().toISOString(),
    services: {
      backendApi: { status: 'connected', label: 'Backend Express API' },
      firebase: {
        status: firebaseConfigured ? 'connected' : 'unconfigured',
        label: 'Firebase Auth & Firestore Config',
      },
      aiService: {
        status: geminiConfigured ? 'connected' : 'unconfigured',
        label: 'Gemini AI (Voice Transcription & Triage)',
      },
      smsProvider: {
        status: twilioConfigured ? 'connected' : 'unconfigured',
        label: 'Twilio SMS Alerts',
      },
      whatsappProvider: {
        status: whatsappConfigured ? 'connected' : 'unconfigured',
        label: 'Meta WhatsApp Business Cloud API',
      },
      storage: {
        status: uploadsWritable ? 'connected' : 'disconnected',
        firebaseBucketConfigured: Boolean(fbPublicConfig.storageBucket),
        label: 'Media & Document Storage',
      },
      notifications: {
        status: firebaseConfigured ? 'connected' : 'unconfigured',
        smsEnabled: twilioConfigured,
        emailEnabled: emailConfigured,
        whatsappEnabled: whatsappConfigured,
        label: 'Multi-Channel Notification Service',
      },
      payments: {
        status: 'unconfigured',
        label: 'Online Payment Gateway (Not Yet Configured)',
      },
    },
  });
});

// =========================================================================
// Media Upload & Streaming Routes (Magic-byte checked + signed access)
// =========================================================================
app.post('/api/media/upload', requireFirebaseAuth, uploadLimiter, upload.single('file'), (req: AuthedRequest, res: Response) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'No file uploaded.' });
    return;
  }

  let mime = normalizeMime(file.mimetype);
  // Some browsers label recorded WebM or M4A generically
  const extFromName = path.extname(file.originalname || '').toLowerCase();
  if (!classifyKind(mime)) {
    if (extFromName === '.m4a') mime = 'audio/mp4';
    else if (extFromName === '.mp3') mime = 'audio/mpeg';
    else if (extFromName === '.wav') mime = 'audio/wav';
    else if (extFromName === '.aac') mime = 'audio/aac';
    else if (extFromName === '.ogg') mime = 'audio/ogg';
    else if (extFromName === '.webm') mime = req.body?.kind === 'video' ? 'video/webm' : 'audio/webm';
    else if (extFromName === '.jpg' || extFromName === '.jpeg') mime = 'image/jpeg';
    else if (extFromName === '.png') mime = 'image/png';
    else if (extFromName === '.webp') mime = 'image/webp';
    else if (extFromName === '.mp4') mime = req.body?.kind === 'audio' ? 'audio/mp4' : 'video/mp4';
  }

  const kind = classifyKind(mime);
  if (!kind) {
    res.status(400).json({
      error: `Unsupported file type (${mime || 'unknown'}). Allowed: MP3, WAV, M4A, AAC, WebM, OGG, JPG, PNG, WebP, MP4.`,
    });
    return;
  }

  if (!matchesMediaMagicBytes(file.buffer, mime)) {
    res.status(400).json({
      error: 'Uploaded file content does not match the declared media type.',
    });
    return;
  }

  const maxAllowed = MAX_SIZE_BY_KIND[kind];
  if (file.size > maxAllowed) {
    res.status(400).json({
      error: `File too large (${Math.round(file.size / 1024 / 1024 * 10) / 10} MB). Max for ${kind} is ${Math.round(maxAllowed / 1024 / 1024)} MB.`,
    });
    return;
  }

  const ext = EXT_BY_MIME[mime] || '.bin';
  const id = `med_${crypto.randomUUID().replace(/-/g, '')}`;
  const filename = `${id}${ext}`;
  const targetPath = resolveConfinedUploadPath(filename);
  if (!targetPath) {
    res.status(400).json({ error: 'Invalid upload destination.' });
    return;
  }

  try {
    fs.writeFileSync(targetPath, file.buffer);
    const record: MediaMetaRecord = {
      id,
      filename,
      mimeType: mime,
      kind,
      size: file.size,
      originalName: String(file.originalname || filename).slice(0, 140),
      uploaderUid: req.authUid,
      visibility: 'private',
      createdAt: new Date().toISOString(),
    };
    mediaIndex[id] = record;
    saveMediaMeta(mediaIndex);
    res.status(201).json({
      mediaId: id,
      mimeType: mime,
      kind,
      size: file.size,
      url: signMediaUrl(id),
    });
  } catch (err) {
    console.error('Upload save failed:', err);
    res.status(500).json({ error: 'Failed to save uploaded media.' });
  }
});

app.get('/api/media/:id', async (req: Request, res: Response) => {
  const id = String(req.params.id || '');
  if (!isValidMediaId(id)) {
    res.status(400).json({ error: 'Invalid media ID.' });
    return;
  }

  const record = mediaIndex[id];
  if (!record) {
    res.status(404).json({ error: 'Media not found.' });
    return;
  }

  const expParam = String(req.query.exp || '');
  const sigParam = String(req.query.sig || '');
  const hasValidSig = verifyMediaSignature(id, expParam, sigParam);

  if (record.visibility !== 'public' && !hasValidSig) {
    const header = String(req.headers.authorization || '');
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const verified = token ? await verifyFirebaseIdToken(token) : null;
    if (!verified || !isVerifiedIdentity(verified)) {
      res.status(401).json({ error: 'Authentication required to access this media.' });
      return;
    }
    const isOwner = Boolean(record.uploaderUid && record.uploaderUid === verified.uid);
    if (!isOwner) {
      const role = await fetchUserRoleWithToken(verified.uid, token, verified.email, verified.emailVerified);
      if (!['admin', 'sarpanch', 'secretary', 'ward_member'].includes(role)) {
        res.status(403).json({ error: 'You do not have permission to view this file.' });
        return;
      }
    }
  }

  const filePath = resolveConfinedUploadPath(record.filename);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Media file missing.' });
    return;
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  res.setHeader('Content-Type', record.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', record.visibility === 'public' ? 'public, max-age=3600' : 'private, no-store');

  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    if (!match) {
      res.status(416).end();
      return;
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Number(match[2]) : fileSize - 1;
    if (start >= fileSize || end >= fileSize || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    res.setHeader('Content-Length', String(end - start + 1));
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.setHeader('Content-Length', String(fileSize));
    fs.createReadStream(filePath).pipe(res);
  }
});

// =========================================================================
// AI Route: Speech-to-Text + Bilingual Translation + Category & Priority
// =========================================================================
app.post('/api/ai/transcribe-and-analyze', requireFirebaseAuth, aiLimiter, async (req: AuthedRequest, res: Response) => {
  const clients = createClients();
  if (!clients) {
    res.status(503).json({
      error: 'AI service is not configured yet (missing GEMINI_API_KEY on server). You can still edit/type your complaint manually and submit.',
    });
    return;
  }

  const { mediaId, audioUrl, text, lang = 'te', selectedWard = 0 } = req.body as {
    mediaId?: string;
    audioUrl?: string;
    text?: string;
    lang?: string;
    selectedWard?: number;
  };

  let transcript = typeof text === 'string' ? text.trim() : '';
  const sourceLang = lang === 'en' ? 'en' : 'te';

  try {
    // Step 1: If audio mediaId or Firebase Storage audioUrl provided, transcribe with gemini-3.5-transcribe
    if (mediaId || audioUrl) {
      const audioData = await loadAudioBytes({ mediaId, audioUrl });
      if (!audioData) {
        res.status(404).json({ error: 'Audio recording not found or invalid storage URL.' });
        return;
      }

      const transcribeInteraction = await clients.audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'text',
            text:
              sourceLang === 'te'
                ? 'Transcribe this village complaint accurately in Telugu (preserving any English words or numbers spoken).'
                : 'Transcribe this village complaint accurately in English or Telugu exactly as spoken.',
          },
          {
            type: 'audio',
            data: audioData.base64,
            mime_type: audioData.mimeType,
          },
        ],
        store: false,
      });

      const transcribedText = (transcribeInteraction.output_text || '').trim();
      if (transcribedText) {
        transcript = transcript ? `${transcribedText}\n${transcript}` : transcribedText;
      }
    }

    if (!transcript) {
      res.status(400).json({
        error: 'Could not hear speech clearly. Please re-record closer to the microphone or enter a brief description.',
      });
      return;
    }

    // Step 2: Classify, translate bilingually, and assign careful priority with gemini-helium
    const analysisInteraction = await clients.ai.interactions.create({
      model: 'gemini-helium',
      input: `You are the AI Civic Complaint Analyst for Kokanarayanapalem Smart Gram Panchayat (Andhra Pradesh, India).
A citizen submitted the following complaint text (possibly transcribed from voice):
"""
${transcript.slice(0, 2000)}
"""
Citizen's currently selected ward number (0 if unspecified): ${Number(selectedWard) || 0}

Tasks:
1. Write a clear, polite, faithful Telugu description (descriptionTe) in natural spoken/official Telugu.
2. Write a clear, faithful English description (descriptionEn).
3. Choose the single best category from this exact list:
   ${COMPLAINT_CATEGORIES.join(', ')}
4. Assign priority carefully (DO NOT mark every complaint Emergency!):
   - "Emergency": immediate danger to life/safety, live fallen electric wire, severe flood/sewage overflow entering homes, collapsed road bridge, acute fire/safety hazard.
   - "High": no drinking water for a street/day+, major drainage blockage causing health hazard, main road impassable, power outage affecting critical needs.
   - "Medium": street lights not working for days, garbage not collected, minor road potholes, sanitation maintenance, pension/ration card delays.
   - "Low": general inquiries, certificate requests, minor aesthetic repairs, routine suggestions.
5. Suggest slaHours: Emergency=6, High=24, Medium=72, Low=120.
6. Extract wardHint (1-8) ONLY if a specific ward number 1..8 is explicitly mentioned in the complaint text; otherwise return 0.
7. Provide brief one-sentence reasoningEn and reasoningTe explaining the chosen category and priority.

Return ONLY valid JSON matching the schema.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ANALYSIS_SCHEMA,
      },
      store: false,
    });

    const parsed = JSON.parse(sanitizeJsonText(analysisInteraction.output_text || '{}')) as {
      descriptionTe?: string;
      descriptionEn?: string;
      category?: string;
      priority?: string;
      slaHours?: number;
      wardHint?: number;
      reasoningEn?: string;
      reasoningTe?: string;
    };

    const validCategory = COMPLAINT_CATEGORIES.includes(parsed.category as typeof COMPLAINT_CATEGORIES[number])
      ? parsed.category!
      : 'Other Issues';
    const validPriority = ['Emergency', 'High', 'Medium', 'Low'].includes(parsed.priority || '')
      ? parsed.priority!
      : 'Medium';
    const slaHours = mapSlaByPriority(validPriority);
    const wardHint = Number.isInteger(parsed.wardHint) && parsed.wardHint! >= 1 && parsed.wardHint! <= 8
      ? parsed.wardHint!
      : 0;

    res.json({
      transcript,
      descriptionTe: (parsed.descriptionTe || transcript).slice(0, 1950),
      descriptionEn: (parsed.descriptionEn || transcript).slice(0, 1950),
      category: validCategory,
      priority: validPriority,
      slaHours,
      wardHint,
      reasoningEn: parsed.reasoningEn || '',
      reasoningTe: parsed.reasoningTe || '',
    });
  } catch (err) {
    console.error('AI transcribe-and-analyze failed:', err);
    res.status(502).json({
      error: 'AI transcription or analysis failed temporarily. Your recording is safely saved—please retry or type the description manually.',
      transcript,
    });
  }
});

// =========================================================================
// AI Route: Bilingual Translation (Telugu <-> English)
// =========================================================================
app.post('/api/ai/translate', requireFirebaseAuth, aiLimiter, async (req: AuthedRequest, res: Response) => {
  const clients = createClients();
  if (!clients) {
    res.status(503).json({ error: 'Translation AI is not configured on the server.' });
    return;
  }

  const { text, title = '', mediaId, audioUrl } = req.body as {
    text?: string;
    title?: string;
    mediaId?: string;
    audioUrl?: string;
  };

  let content = typeof text === 'string' ? text.trim() : '';

  try {
    if (!content && (mediaId || audioUrl)) {
      const audioData = await loadAudioBytes({ mediaId, audioUrl });
      if (audioData) {
        const tr = await clients.audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            { type: 'text', text: 'Transcribe this official village announcement accurately.' },
            { type: 'audio', data: audioData.base64, mime_type: audioData.mimeType },
          ],
          store: false,
        });
        content = (tr.output_text || '').trim();
      }
    }

    if (!content && !title) {
      res.status(400).json({ error: 'Provide text or an audio recording to translate.' });
      return;
    }

    const interaction = await clients.ai.interactions.create({
      model: 'gemini-helium',
      input: `Translate the following Gram Panchayat announcement into BOTH natural Telugu and clear English.
Title: """${String(title).slice(0, 200)}"""
Body: """${content.slice(0, 2000)}"""
Return JSON with exact keys: titleTe, titleEn, bodyTe, bodyEn.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            titleTe: { type: 'string' },
            titleEn: { type: 'string' },
            bodyTe: { type: 'string' },
            bodyEn: { type: 'string' },
          },
          required: ['titleTe', 'titleEn', 'bodyTe', 'bodyEn'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(sanitizeJsonText(interaction.output_text || '{}'));
    res.json(parsed);
  } catch (err) {
    console.error('AI translate failed:', err);
    res.status(502).json({ error: 'Translation failed temporarily.' });
  }
});

// =========================================================================
// AI Route: Bilingual Gram Sabha Minutes Generator
// =========================================================================
app.post('/api/ai/meeting-minutes', requireFirebaseAuth, aiLimiter, async (req: AuthedRequest, res: Response) => {
  const clients = createClients();
  if (!clients) {
    res.status(503).json({ error: 'Minutes AI is not configured on the server.' });
    return;
  }

  const {
    title = '',
    agenda = '',
    existingNotes = '',
    attendance = '',
    inputs = [],
  } = req.body as {
    title?: string;
    agenda?: string;
    existingNotes?: string;
    attendance?: string;
    inputs?: Array<{ ward?: number; member?: string; note?: string; date?: string }>;
  };

  if (!String(agenda).trim() && !String(existingNotes).trim() && (!Array.isArray(inputs) || inputs.length === 0)) {
    res.status(400).json({ error: 'Provide an agenda, notes, or ward member inputs to draft minutes.' });
    return;
  }

  try {
    const formattedInputs = Array.isArray(inputs)
      ? inputs
          .slice(0, 30)
          .map((i) => `- Ward ${Number(i.ward) || 0} (${String(i.member || 'Member').slice(0, 60)}): ${String(i.note || '').slice(0, 400)}`)
          .join('\n')
      : '';

    const interaction = await clients.ai.interactions.create({
      model: 'gemini-helium',
      input: `You are the Official Gram Sabha Minutes Secretary for Kokanarayanapalem Smart Gram Panchayat (Andhra Pradesh).
Draft clear, formal, action-oriented official meeting minutes in BOTH natural Telugu and English based on the following meeting record:

Title: """${String(title).slice(0, 200)}"""
Agenda: """${String(agenda).slice(0, 1500)}"""
Current Decisions / Notes: """${String(existingNotes).slice(0, 1500)}"""
Attendance Info: """${String(attendance).slice(0, 200)}"""
Ward Member Inputs:
${formattedInputs || '(None submitted yet)'}

Return JSON with:
- decisionsTe: concise formal resolutions in Telugu (2-5 clear bullet/sentence lines)
- decisionsEn: matching concise formal resolutions in English
- actionItemsTe: next steps & responsible ward/officials in Telugu
- actionItemsEn: next steps & responsible ward/officials in English
- attendanceTe: clean attendance summary in Telugu
- attendanceEn: clean attendance summary in English`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            decisionsTe: { type: 'string' },
            decisionsEn: { type: 'string' },
            actionItemsTe: { type: 'string' },
            actionItemsEn: { type: 'string' },
            attendanceTe: { type: 'string' },
            attendanceEn: { type: 'string' },
          },
          required: [
            'decisionsTe',
            'decisionsEn',
            'actionItemsTe',
            'actionItemsEn',
            'attendanceTe',
            'attendanceEn',
          ],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(sanitizeJsonText(interaction.output_text || '{}')) as {
      decisionsTe?: string;
      decisionsEn?: string;
      actionItemsTe?: string;
      actionItemsEn?: string;
      attendanceTe?: string;
      attendanceEn?: string;
    };

    res.json({
      decisionsTe: String(parsed.decisionsTe || '').slice(0, 2000),
      decisionsEn: String(parsed.decisionsEn || '').slice(0, 2000),
      actionItemsTe: String(parsed.actionItemsTe || '').slice(0, 1200),
      actionItemsEn: String(parsed.actionItemsEn || '').slice(0, 1200),
      attendanceTe: String(parsed.attendanceTe || '').slice(0, 300),
      attendanceEn: String(parsed.attendanceEn || '').slice(0, 300),
    });
  } catch (err) {
    console.error('AI meeting-minutes failed:', err);
    res.status(502).json({ error: 'Could not generate meeting minutes right now. Please try again.' });
  }
});

// =========================================================================
// AI Route: Bilingual Smart Village Voice Assistant
// =========================================================================
app.post('/api/ai/assistant', requireFirebaseAuth, aiLimiter, async (req: AuthedRequest, res: Response) => {
  const clients = createClients();
  if (!clients) {
    res.status(503).json({ error: 'Voice assistant is not configured on the server.' });
    return;
  }

  const { question, lang = 'te', context = {}, audioMediaId, audioUrl } = req.body as {
    question?: string;
    lang?: string;
    context?: Record<string, unknown>;
    audioMediaId?: string;
    audioUrl?: string;
  };

  let promptQuestion = typeof question === 'string' ? question.trim() : '';

  try {
    if (!promptQuestion && (audioMediaId || audioUrl)) {
      const audioData = await loadAudioBytes({ mediaId: audioMediaId, audioUrl });
      if (audioData) {
        const tr = await clients.audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            { type: 'text', text: 'Transcribe this villager question in Telugu or English exactly as spoken.' },
            { type: 'audio', data: audioData.base64, mime_type: audioData.mimeType },
          ],
          store: false,
        });
        promptQuestion = (tr.output_text || '').trim();
      }
    }

    if (!promptQuestion) {
      res.status(400).json({ error: 'Please ask a question by voice or text.' });
      return;
    }

    const safeContext = JSON.stringify(context || {}).slice(0, 3500);
    const interaction = await clients.ai.interactions.create({
      model: 'gemini-helium',
      input: `You are the warm, helpful Smart Village Voice Assistant for Kokanarayanapalem Gram Panchayat (Andhra Pradesh).
Many citizens cannot read or write, so speak in VERY SIMPLE, respectful, short sentences suitable for reading aloud.
Preferred reply language: ${lang === 'en' ? 'English' : 'Telugu'}.

Portal knowledge:
- Citizens can file a complaint by pressing "మీ సమస్యను చెప్పండి / Speak Your Problem" with voice, photo, or short video — no typing required.
- Complaints are automatically routed to their exact Ward Member (Wards 1 to 8) and the Sarpanch simultaneously.
- Citizens can check status using Complaint ID (e.g. KNP-2026-...) or their registered phone number.
- ₹3,000 Monthly Family Welfare Scheme supports eligible village families with duplicate-prevention audits.
- Gram Sabha meetings, community voice announcements, and single-vote community polls are in the Meetings tab.
- Current live portal context (complaints/notifications summary): ${safeContext}

Villager asked: """${promptQuestion.slice(0, 800)}"""

Respond with concise JSON:
- replyTe: simple, spoken-friendly Telugu answer (2-4 short sentences max)
- replyEn: simple, spoken-friendly English answer (2-4 short sentences max)
- suggestedAction: one of "none", "voice_complaint", "track_status", "schemes", "meetings", "notifications"`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            replyTe: { type: 'string' },
            replyEn: { type: 'string' },
            suggestedAction: {
              type: 'string',
              enum: ['none', 'voice_complaint', 'track_status', 'schemes', 'meetings', 'notifications'],
            },
          },
          required: ['replyTe', 'replyEn', 'suggestedAction'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(sanitizeJsonText(interaction.output_text || '{}')) as {
      replyTe?: string;
      replyEn?: string;
      suggestedAction?: string;
    };

    res.json({
      question: promptQuestion,
      replyTe: parsed.replyTe || '',
      replyEn: parsed.replyEn || '',
      suggestedAction: parsed.suggestedAction || 'none',
    });
  } catch (err) {
    console.error('AI assistant failed:', err);
    res.status(502).json({ error: 'Voice assistant could not respond right now. Please try again.' });
  }
});

// =========================================================================
// AI Route: Read Aloud TTS (gemini-3.8-flash-lite-tts)
// =========================================================================
app.post('/api/ai/tts', requireFirebaseAuth, ttsLimiter, async (req: AuthedRequest, res: Response) => {
  const clients = createClients();
  if (!clients) {
    res.status(503).json({ error: 'TTS not configured', fallbackToBrowser: true });
    return;
  }

  const { text, lang = 'te' } = req.body as { text?: string; lang?: string };
  const cleanText = typeof text === 'string' ? text.trim().slice(0, 1200) : '';
  if (!cleanText) {
    res.status(400).json({ error: 'No text provided for read-aloud.' });
    return;
  }

  try {
    const interaction = await clients.audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text:
            lang === 'en'
              ? `Read aloud clearly, warmly, and slowly for village citizens: ${cleanText}`
              : `Read this Telugu announcement clearly, warmly, and gently for village citizens: ${cleanText}`,
        },
      ],
      response_format: { type: 'audio' },
      store: false,
    });

    const audioBase64 = extractAudioBase64(interaction as { outputs?: Array<{ type?: string; data?: string }> });
    if (!audioBase64) {
      res.status(502).json({ error: 'Audio output unavailable.', fallbackToBrowser: true });
      return;
    }

    res.json({ audioBase64, mimeType: 'audio/wav' });
  } catch (err) {
    console.error('AI TTS failed:', err);
    res.status(502).json({ error: 'Read-aloud AI unavailable.', fallbackToBrowser: true });
  }
});

// =========================================================================
// Multi-Channel Notification Dispatch (Twilio SMS, Meta WhatsApp, Resend Email)
// =========================================================================
function getChannelStatus() {
  const smsConfigured = isTwilioConfigured();
  const whatsappConfigured = Boolean(
    (process.env.WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_TOKEN) &&
      (process.env.WHATSAPP_PHONE_NUMBER_ID || process.env.WHATSAPP_PHONE_ID)
  );
  const emailConfigured = Boolean(
    process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL
  );
  return {
    inApp: { configured: true, provider: 'Firebase Firestore Real-Time' },
    browserPush: { configured: true, provider: 'Web Notifications API' },
    sms: { configured: smsConfigured, provider: 'Twilio SMS' },
    whatsapp: { configured: whatsappConfigured, provider: 'Meta WhatsApp Business Cloud API' },
    email: { configured: emailConfigured, provider: 'Resend Email' },
  };
}

app.get('/api/notifications/channels', (_req: Request, res: Response) => {
  res.json({ channels: getChannelStatus() });
});

app.post('/api/notifications/dispatch', requireFirebaseAuth, requireOfficialRole, dispatchLimiter, async (req: AuthedRequest, res: Response) => {
  const { phone, email, messageTe, messageEn, lang = 'te', subject = 'Kokanarayanapalem Smart Gram Panchayat' } = req.body as {
    phone?: string;
    email?: string;
    messageTe?: string;
    messageEn?: string;
    lang?: string;
    subject?: string;
  };

  const body = (lang === 'en' ? messageEn || messageTe : messageTe || messageEn) || '';
  if (!body.trim()) {
    res.status(400).json({ error: 'Notification message is empty.' });
    return;
  }
  const cleanPhone = typeof phone === 'string' ? phone.trim() : '';
  if (cleanPhone && !/^\+?[0-9]{10,15}$/.test(cleanPhone.replace(/[\s()-]/g, ''))) {
    res.status(400).json({ error: 'Invalid recipient phone format.' });
    return;
  }
  const cleanEmail = typeof email === 'string' ? email.trim() : '';
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Invalid recipient email format.' });
    return;
  }

  const statuses = getChannelStatus();
  const results: Record<string, { status: 'sent' | 'not_configured' | 'skipped' | 'failed'; detail?: string }> = {
    sms: { status: 'not_configured' },
    whatsapp: { status: 'not_configured' },
    email: { status: 'not_configured' },
  };

  // SMS via Twilio
  if (statuses.sms.configured) {
    if (!phone) {
      results.sms = { status: 'skipped', detail: 'No recipient phone number' };
    } else {
      try {
        const sid = process.env.TWILIO_ACCOUNT_SID!;
        const token = process.env.TWILIO_AUTH_TOKEN!;
        const from = process.env.TWILIO_FROM_NUMBER!;
        const to = phone.startsWith('+') ? phone : `+91${phone.replace(/\D/g, '').slice(-10)}`;
        const form = new URLSearchParams({ From: from, To: to, Body: body.slice(0, 600) });
        const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        });
        results.sms = r.ok ? { status: 'sent' } : { status: 'failed', detail: `HTTP ${r.status}` };
      } catch {
        results.sms = { status: 'failed', detail: 'SMS request failed' };
      }
    }
  }

  // WhatsApp via Meta Cloud API
  if (statuses.whatsapp.configured) {
    if (!phone) {
      results.whatsapp = { status: 'skipped', detail: 'No recipient phone number' };
    } else {
      try {
        const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID!;
        const token = process.env.WHATSAPP_ACCESS_TOKEN!;
        const to = phone.replace(/\D/g, '');
        const normalizedTo = to.length === 10 ? `91${to}` : to;
        const r = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(phoneId)}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: normalizedTo,
            type: 'text',
            text: { body: body.slice(0, 1000) },
          }),
        });
        results.whatsapp = r.ok ? { status: 'sent' } : { status: 'failed', detail: `HTTP ${r.status}` };
      } catch {
        results.whatsapp = { status: 'failed', detail: 'WhatsApp request failed' };
      }
    }
  }

  // Email via Resend
  if (statuses.email.configured) {
    if (!email) {
      results.email = { status: 'skipped', detail: 'No recipient email' };
    } else {
      try {
        const apiKey = process.env.RESEND_API_KEY!;
        const from = process.env.RESEND_FROM_EMAIL!;
        const r = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from,
            to: [email],
            subject: String(subject).slice(0, 120),
            text: `${messageTe || ''}\n\n---\n\n${messageEn || ''}`.trim(),
          }),
        });
        results.email = r.ok ? { status: 'sent' } : { status: 'failed', detail: `HTTP ${r.status}` };
      } catch {
        results.email = { status: 'failed', detail: 'Email request failed' };
      }
    }
  }

  res.json({ results, channels: statuses });
});

// =========================================================================
// Authoritative Complaint SMS Routing, Webhook & Admin Management APIs
// =========================================================================
const VALID_EVENTS = new Set<NotificationEventType>([
  'COMPLAINT_SUBMITTED',
  'URGENT_ALERT',
  'STATUS_CHANGED',
  'ASSIGNED',
  'RESOLVED',
  'ESCALATED',
  'PRIORITY_UPGRADED',
]);

app.post('/api/notifications/complaint-event', requireFirebaseAuth, dispatchLimiter, async (req: AuthedRequest, res: Response) => {
  try {
    const body = req.body as Partial<ComplaintNotificationEvent>;
    const complaintId = String(body.complaintId || '').trim();
    const eventType = String(body.eventType || '').trim() as NotificationEventType;
    if (!/^[A-Za-z0-9_-]{4,64}$/.test(complaintId)) {
      res.status(400).json({ error: 'Invalid complaintId.' });
      return;
    }
    if (!VALID_EVENTS.has(eventType)) {
      res.status(400).json({ error: 'Invalid notification eventType.' });
      return;
    }

    // Rule 4: Verify complaint is actually saved in Firestore before dispatching SMS!
    const stored = await verifyComplaintExistsInFirestore(complaintId, req.authToken!);
    if (!stored.exists || !stored.ward) {
      res.status(409).json({
        error: 'Complaint not yet saved in database. Notifications are only sent after successful save.',
      });
      return;
    }

    // Verify caller owns the complaint, is an official, or is the assigned ward member
    const caller = await fetchUserRoleAndWardWithToken(
      req.authUid!,
      req.authToken!,
      req.authEmail,
      Boolean(req.authEmailVerified)
    );
    if (!caller.isActive) {
      res.status(403).json({ error: 'This account has been deactivated.' });
      return;
    }
    const isCallerOfficial = ['admin', 'sarpanch', 'secretary'].includes(caller.role);
    const isCallerOwner = Boolean(stored.reporterUid && stored.reporterUid === req.authUid);
    const isCallerWardMember = caller.role === 'ward_member' && caller.ward === stored.ward;
    if (!isCallerOfficial && !isCallerOwner && !isCallerWardMember) {
      res.status(403).json({
        error: 'Not authorized to trigger alerts for this complaint.',
      });
      return;
    }

    // Trust Firestore-stored values over caller-supplied fields wherever available
    const priorityRaw = String(stored.priority || body.priority || 'Medium');
    const priority = (['Emergency', 'High', 'Medium', 'Low'].includes(priorityRaw)
      ? priorityRaw
      : 'Medium') as ComplaintNotificationEvent['priority'];

    // Fetch citizen phone securely from Firestore complaints_private using caller's token
    const citizenPhone = await fetchComplaintPrivatePhone(complaintId, req.authToken!);

    const outcome = await dispatchComplaintEvent(
      {
        complaintId,
        eventType,
        ward: stored.ward,
        category: String(stored.category || body.category || 'General').slice(0, 80),
        priority,
        status: String(stored.status || body.status || 'Submitted').slice(0, 40),
        previousStatus: body.previousStatus ? String(body.previousStatus).slice(0, 40) : undefined,
        location: body.location ? String(body.location).slice(0, 160) : undefined,
        summary: String(body.summary || 'Citizen complaint update.').slice(0, 300),
        summaryTe: body.summaryTe ? String(body.summaryTe).slice(0, 300) : undefined,
        assignedStaffName: body.assignedStaffName ? String(body.assignedStaffName).slice(0, 100) : undefined,
        citizenPhone: citizenPhone || undefined,
        isUrgent: Boolean(priority === 'Emergency' || eventType === 'URGENT_ALERT'),
        isTest: false,
      },
      { idToken: req.authToken }
    );

    res.json({
      ok: true,
      complaintId: outcome.complaintId,
      isUrgent: outcome.isUrgent,
      sarpanchStatus: outcome.sarpanchLog?.status || 'duplicate_skipped',
      wardMemberStatus: outcome.wardMemberLog?.status || (outcome.guardErrors.length ? 'error' : 'duplicate_skipped'),
      citizenStatus: outcome.citizenLog?.status || (citizenPhone ? 'duplicate_skipped' : 'no_phone'),
      duplicateOfComplaintId: outcome.duplicateOfComplaintId,
      wardRouted: stored.ward,
      skippedDuplicates: outcome.skippedDuplicates.length,
      guardErrors: outcome.guardErrors,
    });
  } catch (err) {
    console.error('complaint-event dispatch error:', err);
    res.status(500).json({ error: 'Unable to dispatch complaint notification.' });
  }
});

// Twilio delivery status callback (HMAC-SHA1 verified)
app.post('/api/notifications/twilio-status', (req: Request, res: Response) => {
  const sig = String(req.headers['x-twilio-signature'] || '');
  const configuredBase = process.env.APP_PUBLIC_URL?.trim().replace(/\/$/, '');
  const configuredUrl =
    process.env.TWILIO_STATUS_CALLBACK_URL?.trim() ||
    (configuredBase ? `${configuredBase}${req.originalUrl}` : '') ||
    (!isProd ? `${req.protocol}://${req.get('host')}${req.originalUrl}` : '');
  const params = (req.body || {}) as Record<string, string>;

  if (!configuredUrl || !verifyTwilioSignature({ signatureHeader: sig, url: configuredUrl, body: params })) {
    res.status(403).send('Invalid Twilio signature');
    return;
  }

  applyTwilioStatusWebhook({
    messageSid: params.MessageSid || params.SmsSid || '',
    messageStatus: params.MessageStatus || params.SmsStatus || '',
    errorCode: params.ErrorCode,
    errorMessage: params.ErrorMessage,
  });

  res.status(200).send('OK');
});

// Admin / Sarpanch: Get Official Contacts & Ward Mapping
app.get('/api/admin/contacts', requireFirebaseAuth, requireOfficialRole, requireSarpanchOrAdminRole, (_req: AuthedRequest, res: Response) => {
  res.json({
    contacts: getContacts(),
    twilioConfigured: isTwilioConfigured(),
    whatsappConfigured: isWhatsAppConfigured(),
  });
});

// Admin / Sarpanch: Update Official Contacts & Ward Mapping (mirrors to Firestore official_contacts/directory)
app.put('/api/admin/contacts', requireFirebaseAuth, requireOfficialRole, requireSarpanchOrAdminRole, async (req: AuthedRequest, res: Response) => {
  try {
    const updated = updateContacts(req.body || {}, req.authEmail || req.authUid || 'admin');
    const mirrored = await mirrorContactsToFirestore(req.authToken);
    res.json({
      ok: true,
      contacts: updated,
      mirroredToFirestore: mirrored,
      twilioConfigured: isTwilioConfigured(),
      whatsappConfigured: isWhatsAppConfigured(),
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid contact details.' });
  }
});

// Admin: View Separate Sarpanch, Ward Member & Citizen Notification Logs
app.get('/api/admin/notification-logs', requireFirebaseAuth, requireOfficialRole, requireAdminRole, (req: AuthedRequest, res: Response) => {
  const recipientType = (String(req.query.recipientType || 'all') as RecipientType | 'all');
  const status = (String(req.query.status || 'all') as DeliveryStatus | 'all');
  const ward = Number(req.query.ward || 0);
  const urgentOnly = req.query.urgentOnly === 'true';
  const includeTests = req.query.includeTests !== 'false';
  const search = String(req.query.search || '');
  const limit = Number(req.query.limit || 100);

  res.json({
    ...getNotificationLogs({ recipientType, status, ward, urgentOnly, includeTests, search, limit }),
    twilioConfigured: isTwilioConfigured(),
    whatsappConfigured: isWhatsAppConfigured(),
  });
});

// Admin: Safely retry a failed or queued notification
app.post('/api/admin/notification-logs/:logId/retry', requireFirebaseAuth, requireOfficialRole, requireAdminRole, async (req: AuthedRequest, res: Response) => {
  const logId = String(req.params.logId || '').trim();
  if (!/^(SRP|WRD|CTZ)-[A-Z0-9-]+$/.test(logId)) {
    res.status(400).json({ error: 'Invalid notification log ID.' });
    return;
  }
  const updated = await retryNotificationLogById(logId, req.authToken);
  if (!updated) {
    res.status(404).json({ error: 'Notification log not found.' });
    return;
  }
  res.json({ ok: true, log: updated, twilioConfigured: isTwilioConfigured(), whatsappConfigured: isWhatsAppConfigured() });
});

// Admin: Run Multi-Ward + Urgent + Deduplication Routing Verification
app.post('/api/admin/notifications/run-test', requireFirebaseAuth, requireOfficialRole, requireAdminRole, async (_req: AuthedRequest, res: Response) => {
  try {
    const report = await runRoutingVerificationTest();
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Verification test failed.' });
  }
});

// Admin: Clear dry-run verification logs
app.delete('/api/admin/notifications/test-logs', requireFirebaseAuth, requireOfficialRole, requireAdminRole, (_req: AuthedRequest, res: Response) => {
  const removed = clearTestLogs();
  res.json({ ok: true, removed });
});

// Sarpanch/Admin: Recent bulk SMS voice-alert broadcasts to ward members
app.get('/api/admin/notifications/broadcasts', requireFirebaseAuth, requireOfficialRole, requireSarpanchOrAdminRole, (req: AuthedRequest, res: Response) => {
  const limit = Number(req.query.limit || 20);
  res.json({
    broadcasts: getRecentBroadcasts(limit),
    twilioConfigured: isTwilioConfigured(),
    whatsappConfigured: isWhatsAppConfigured(),
  });
});

// Sarpanch/Admin: Send bulk SMS voice-alert transcript to selected ward members
app.post(
  '/api/admin/notifications/broadcast',
  requireFirebaseAuth,
  requireOfficialRole,
  requireSarpanchOrAdminRole,
  dispatchLimiter,
  async (req: AuthedRequest, res: Response) => {
    const body = (req.body || {}) as {
      wards?: unknown;
      title?: unknown;
      transcriptTe?: unknown;
      translationEn?: unknown;
      priority?: unknown;
    };

    if (!Array.isArray(body.wards) || body.wards.length === 0 || body.wards.length > 8) {
      res.status(400).json({ error: 'Select between 1 and 8 valid wards.' });
      return;
    }

    const wards = body.wards.map((w) => Number(w));
    if (wards.some((w) => !Number.isInteger(w) || w < 1 || w > 8)) {
      res.status(400).json({ error: 'Each ward number must be an integer between 1 and 8.' });
      return;
    }

    const transcriptTe = typeof body.transcriptTe === 'string' ? body.transcriptTe.trim() : '';
    if (transcriptTe.length < 3 || transcriptTe.length > 1000) {
      res.status(400).json({ error: 'Telugu voice-alert transcript must be between 3 and 1000 characters.' });
      return;
    }

    const translationEn = typeof body.translationEn === 'string' ? body.translationEn.trim().slice(0, 1000) : '';
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 80) : '';
    const rawPriority = String(body.priority || 'High');
    const priority = (['Emergency', 'High', 'Medium', 'Low'].includes(rawPriority)
      ? rawPriority
      : 'High') as 'Emergency' | 'High' | 'Medium' | 'Low';

    try {
      const outcome = await dispatchWardBroadcastSms(
        {
          wards,
          title,
          transcriptTe,
          translationEn,
          priority,
          senderName: req.authEmail ? `${req.authRole === 'sarpanch' ? 'Sarpanch' : 'Admin'} (${req.authEmail.split('@')[0]})` : 'Sarpanch',
        },
        { idToken: req.authToken }
      );
      res.status(201).json({ ok: true, broadcast: outcome });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to send broadcast.' });
    }
  }
);

// Ward Member / Official: View Sarpanch voice-alert broadcasts scoped to a ward
app.get('/api/ward/broadcasts', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
  const caller = await fetchUserRoleAndWardWithToken(req.authUid!, req.authToken!, req.authEmail, Boolean(req.authEmailVerified));
  if (!caller.isActive) {
    res.status(403).json({ error: 'This account has been deactivated.' });
    return;
  }
  const isOfficialCaller = ['admin', 'sarpanch'].includes(caller.role);
  const isWardCaller = caller.role === 'ward_member' && caller.ward >= 1 && caller.ward <= 8;

  if (!isOfficialCaller && !isWardCaller) {
    res.status(403).json({ error: 'Ward Member or official access required.' });
    return;
  }

  const requestedWard = Number(req.query.ward || (isWardCaller ? caller.ward : 1));
  if (!Number.isInteger(requestedWard) || requestedWard < 1 || requestedWard > 8) {
    res.status(400).json({ error: 'Valid ward number (1-8) is required.' });
    return;
  }

  if (isWardCaller && !isOfficialCaller && requestedWard !== caller.ward) {
    res.status(403).json({ error: 'You can only view broadcasts assigned to your own ward.' });
    return;
  }

  res.json({
    ward: requestedWard,
    alerts: getWardMemberBroadcasts(requestedWard, Number(req.query.limit || 25)),
  });
});

// Ward Member / Official: Acknowledge a Sarpanch broadcast alert (two-way confirmation)
app.post('/api/ward/broadcasts/:broadcastId/ack', requireFirebaseAuth, dispatchLimiter, async (req: AuthedRequest, res: Response) => {
  const broadcastId = String(req.params.broadcastId || '').trim();
  if (!/^BCAST-[A-Z0-9-]+$/.test(broadcastId)) {
    res.status(400).json({ error: 'Invalid broadcast ID.' });
    return;
  }

  const caller = await fetchUserRoleAndWardWithToken(req.authUid!, req.authToken!, req.authEmail, Boolean(req.authEmailVerified));
  if (!caller.isActive) {
    res.status(403).json({ error: 'This account has been deactivated.' });
    return;
  }
  const isOfficialCaller = ['admin', 'sarpanch'].includes(caller.role);
  const isWardCaller = caller.role === 'ward_member' && caller.ward >= 1 && caller.ward <= 8;

  if (!isOfficialCaller && !isWardCaller) {
    res.status(403).json({ error: 'Only assigned Ward Members or Sarpanch/Admin can acknowledge alerts.' });
    return;
  }

  const body = (req.body || {}) as { ward?: unknown; ackNote?: unknown };
  const targetWard = Number(body.ward ?? (isWardCaller ? caller.ward : 0));
  if (!Number.isInteger(targetWard) || targetWard < 1 || targetWard > 8) {
    res.status(400).json({ error: 'Valid ward number (1-8) is required.' });
    return;
  }

  if (isWardCaller && !isOfficialCaller && targetWard !== caller.ward) {
    res.status(403).json({ error: 'Cannot acknowledge alerts for another ward.' });
    return;
  }

  const ackNote = typeof body.ackNote === 'string' ? body.ackNote.trim().slice(0, 240) : '';
  const actorName = caller.displayName || (req.authEmail ? req.authEmail.split('@')[0] : `Ward ${targetWard} Member`);

  const updated = acknowledgeWardBroadcast({
    broadcastId,
    ward: targetWard,
    actorName,
    ackNote,
  });

  if (!updated) {
    res.status(404).json({ error: 'Broadcast alert not found for this ward.' });
    return;
  }

  res.json({ ok: true, alert: updated });
});

// =========================================================================
// Village Temple Notifications (Strictly Isolated from Complaint Routing)
// =========================================================================
// Temple notifications have moved directly to Firestore (`temple_notifications`).

// =========================================================================
// Mount Vite Middleware (Dev) or Static Dist (Prod)
// =========================================================================
async function start() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // HMR is disabled in this hosted preview environment; prevent @vite/client
    // from opening a WebSocket that immediately fails against the proxy.
    app.get('/@vite/client', async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled in middleware mode */'
          )
          .replace(
            'setupForwardConsoleHandler(transport, forwardConsole);',
            '/* forwardConsole disabled with HMR */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Safe periodic retry worker for temporary Twilio failures
  const retryTimer = setInterval(() => {
    void processDueRetries().catch(() => undefined);
  }, 30_000);
  retryTimer.unref?.();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kokanarayanapalem Smart Gram Panchayat server running on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

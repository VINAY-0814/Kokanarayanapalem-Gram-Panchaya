import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export type RecipientType = 'sarpanch' | 'ward_member' | 'citizen';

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

export type ProviderStatus =
  | 'awaiting_credentials'
  | 'twilio_sent'
  | 'webhook_delivered'
  | 'retry_scheduled'
  | 'provider_error'
  | 'missing_phone'
  | 'inactive_recipient'
  | 'duplicate_complaint_suppressed';

export interface OfficialContact {
  name: string;
  nameTe: string;
  phone: string;
  active: boolean;
  memberUid?: string;
}

export interface WardMemberContact extends OfficialContact {
  ward: number;
  wardNameEn: string;
  wardNameTe: string;
}

export interface ContactDirectory {
  sarpanch: OfficialContact;
  wards: WardMemberContact[];
  updatedAt: string;
  updatedBy?: string;
}

export interface NotificationLogEntry {
  logId: string;
  dedupeKey: string;
  complaintId: string;
  eventType: NotificationEventType;
  recipientType: RecipientType;
  recipientName: string;
  recipientWard: number; // 0 for Sarpanch, 1..8 for Ward Member / Citizen
  complaintWard: number; // 1..8
  toPhone: string;
  isUrgent: boolean;
  priority: 'Emergency' | 'High' | 'Medium' | 'Low';
  statusLabel: string;
  category: string;
  location: string;
  summary: string;
  messageBody: string;
  channel: 'sms';
  status: DeliveryStatus;
  providerStatus: ProviderStatus;
  providerSid?: string;
  errorCode?: string;
  errorMessage?: string;
  // WhatsApp companion delivery tracking (same routing rules!)
  whatsappStatus: DeliveryStatus;
  whatsappProviderStatus: string;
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
  acknowledgedAt?: string | null;
  acknowledgedBy?: string;
  ackNote?: string;
  mirroredToFirestore?: boolean;
  isTest?: boolean;
}

export interface ComplaintNotificationEvent {
  complaintId: string;
  eventType: NotificationEventType;
  ward: number;
  category: string;
  priority: 'Emergency' | 'High' | 'Medium' | 'Low';
  status: string;
  previousStatus?: string;
  location?: string;
  summary: string;
  summaryTe?: string;
  assignedStaffName?: string;
  citizenPhone?: string;
  citizenName?: string;
  isUrgent?: boolean;
  isTest?: boolean;
}

interface NotificationStoreState {
  contacts: ContactDirectory;
  sarpanchLogs: NotificationLogEntry[];
  wardMemberLogs: NotificationLogEntry[];
  citizenLogs: NotificationLogEntry[];
  dedupeKeys: Record<string, string>;
}

export interface DispatchOutcome {
  complaintId: string;
  eventType: NotificationEventType;
  isUrgent: boolean;
  sarpanchLog: NotificationLogEntry | null;
  wardMemberLog: NotificationLogEntry | null;
  citizenLog: NotificationLogEntry | null;
  duplicateOfComplaintId?: string;
  skippedDuplicates: string[];
  guardErrors: string[];
}

export interface VerificationCheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

export interface VerificationReport {
  ok: boolean;
  executedAt: string;
  twilioConfigured: boolean;
  whatsappConfigured: boolean;
  checks: VerificationCheckResult[];
  testComplaintIds: string[];
  sarpanchLogsCreated: number;
  wardLogsCreated: number;
  citizenLogsCreated: number;
  duplicatesBlocked: number;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'notification_engine.json');
const SEED_FILE = path.resolve(process.cwd(), 'src/data/portalSeed.json');
const MAX_LOGS_PER_BUCKET = 500;
const MAX_AUTO_ATTEMPTS = 3;
const DUPLICATE_WINDOW_MS = 12 * 3600 * 1000;

const CATEGORY_TE_MAP: Record<string, string> = {
  'Drinking Water': 'తాగునీరు',
  Drainage: 'డ్రైనేజీ',
  Roads: 'రోడ్లు',
  'Street Lights': 'వీధి దీపాలు',
  'Garbage Collection': 'చెత్త సేకరణ',
  Electricity: 'విద్యుత్',
  'Public Toilets': 'ప్రజా మరుగుదొడ్లు',
  Sanitation: 'పారిశుధ్యం',
  'Government Schemes': 'ప్రభుత్వ పథకాలు',
  'Pension Issues': 'పెన్షన్ సమస్యలు',
  'Ration Card Issues': 'రేషన్ కార్డ్ సమస్యలు',
  Certificates: 'ధృవీకరణ పత్రాలు',
  Agriculture: 'వ్యవసాయం',
  'Public Safety': 'ప్రజా భద్రత',
  'Other Issues': 'ఇతర సమస్యలు',
};

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function normalizeIndianPhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (digits.length >= 10 && digits.length <= 15 && String(raw).trim().startsWith('+')) {
    return `+${digits}`;
  }
  return '';
}

export function isTwilioConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
      process.env.TWILIO_AUTH_TOKEN?.trim() &&
      process.env.TWILIO_FROM_NUMBER?.trim()
  );
}

export function isWhatsAppConfigured(): boolean {
  const token = (process.env.WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_TOKEN || '').trim();
  const phoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || process.env.WHATSAPP_PHONE_ID || '').trim();
  return Boolean(token && phoneId);
}

const OFFICIAL_DEFAULT_SARPANCH = {
  name: 'Smt. Veernala Adhi Lakshmi',
  nameTe: 'శ్రీమతి వీర్నాల ఆదిలక్ష్మి గారు',
};

const OFFICIAL_DEFAULT_WARD_MEMBERS: Record<number, { name: string; nameTe: string }> = {
  1: { name: 'Dasari Kameswari', nameTe: 'దాసరి కామేశ్వరి' },
  2: { name: 'Veernala Nancharaya', nameTe: 'వీర్నాల నాంచారయ్య' },
  3: { name: 'Kitikila Sitamahalakshmi', nameTe: 'కిటికిల సీతామహాలక్ష్మి' },
  4: { name: 'Pulli Savitri', nameTe: 'పుల్లి సావిత్రి' },
  5: { name: 'Yarramsetty Lokesh', nameTe: 'యర్రంశెట్టి లోకేష్' },
  6: { name: 'Motturi Posha Rani', nameTe: 'మొట్టూరి పోషా రాణి' },
  7: { name: 'Chittibomma Nagarjuna', nameTe: 'చిట్టిబొమ్మ నాగార్జున' },
  8: { name: 'Veernala Sirisha', nameTe: 'వీర్నాల శిరీష' },
};

function getDefaultContactsFromSeed(): ContactDirectory {
  const fallbackWards: WardMemberContact[] = Array.from({ length: 8 }, (_, idx) => {
    const id = idx + 1;
    const def = OFFICIAL_DEFAULT_WARD_MEMBERS[id];
    return {
      ward: id,
      wardNameEn: `Ward ${id}`,
      wardNameTe: `వార్డు ${id}`,
      name: def?.name || `Ward ${id} Member`,
      nameTe: def?.nameTe || `వార్డు ${id} సభ్యులు`,
      phone: '',
      active: true,
      memberUid: '',
    };
  });

  const fallback: ContactDirectory = {
    sarpanch: {
      name: OFFICIAL_DEFAULT_SARPANCH.name,
      nameTe: OFFICIAL_DEFAULT_SARPANCH.nameTe,
      phone: '',
      active: true,
      memberUid: '',
    },
    wards: fallbackWards,
    updatedAt: new Date().toISOString(),
  };

  try {
    if (!fs.existsSync(SEED_FILE)) return fallback;
    type SeedShape = {
      meta?: { sarpanch?: { name?: string; nameTe?: string; phone?: string } };
      wards?: Array<{
        id?: number;
        name?: string;
        te?: string;
        member?: string;
        memberTe?: string;
        phone?: string;
      }>;
    };
    const raw = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8')) as SeedShape & {
      defaultData?: SeedShape;
      SEED?: SeedShape;
    };

    const seedRoot = raw.defaultData || raw.SEED || raw;
    const s = seedRoot.meta?.sarpanch;
    const seededWards = Array.isArray(seedRoot.wards) ? seedRoot.wards : [];

    return {
      sarpanch: {
        name: String(s?.name || OFFICIAL_DEFAULT_SARPANCH.name).slice(0, 100),
        nameTe: String(s?.nameTe || OFFICIAL_DEFAULT_SARPANCH.nameTe).slice(0, 120),
        phone: normalizeIndianPhone(s?.phone || ''),
        active: true,
        memberUid: '',
      },
      wards: Array.from({ length: 8 }, (_, idx) => {
        const wNum = idx + 1;
        const found = seededWards.find((w) => Number(w.id) === wNum);
        const def = OFFICIAL_DEFAULT_WARD_MEMBERS[wNum];
        return {
          ward: wNum,
          wardNameEn: String(found?.name || `Ward ${wNum}`).slice(0, 80),
          wardNameTe: String(found?.te || `వార్డు ${wNum}`).slice(0, 100),
          name: String(def?.name || found?.member || `Ward ${wNum} Member`).slice(0, 100),
          nameTe: String(def?.nameTe || found?.memberTe || `వార్డు ${wNum} సభ్యులు`).slice(0, 120),
          phone: normalizeIndianPhone(found?.phone || ''),
          active: true,
          memberUid: '',
        };
      }),
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return fallback;
  }
}

function isLegacyPlaceholderName(name: string): boolean {
  const n = (name || '').trim().toLowerCase();
  if (!n) return true;
  if (n === 'sarpanch' || n === 'సర్పంచ్') return true;
  if (/^ward\s*\d+\s*member$/.test(n)) return true;
  if (/^వార్డు\s*\d+\s*సభ్యు/.test(n)) return true;
  const legacyNames = [
    'lakshmi narayana',
    'ramesh naik',
    'padma rani',
    'venkat rao',
    'kavitha devi',
    'suresh goud',
    'anitha kumari',
    'mallikarjun',
    'swapna reddy',
    'లక్ష్మీ నారాయణ',
    'రమేష్ నాయక్',
    'పద్మా రాణి',
    'వెంకట్ రావు',
    'కవితా దేవి',
    'సురేష్ గౌడ్',
    'అనితా కుమారి',
    'మల్లికార్జున్',
    'స్వప్నా రెడ్డి',
  ];
  return legacyNames.some((old) => n.includes(old));
}

function sanitizeStoredPhone(phone: string): string {
  const norm = normalizeIndianPhone(phone || '');
  if (/^(\+91)?984801100\d$/.test(norm)) return '';
  return norm;
}

function loadStore(): NotificationStoreState {
  ensureDataDir();
  try {
    if (fs.existsSync(STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')) as Partial<NotificationStoreState>;
      const defaults = getDefaultContactsFromSeed();
      let migrated = false;
      const contacts =
        parsed.contacts?.sarpanch && Array.isArray(parsed.contacts?.wards)
          ? {
              sarpanch: (() => {
                const rawName = String(parsed.contacts!.sarpanch.name || '');
                const rawNameTe = String(parsed.contacts!.sarpanch.nameTe || '');
                const useDefName = isLegacyPlaceholderName(rawName);
                const useDefNameTe = isLegacyPlaceholderName(rawNameTe);
                const cleanedPhone = sanitizeStoredPhone(parsed.contacts!.sarpanch.phone || '');
                if (useDefName || useDefNameTe || cleanedPhone !== normalizeIndianPhone(parsed.contacts!.sarpanch.phone || '')) {
                  migrated = true;
                }
                return {
                  ...defaults.sarpanch,
                  ...parsed.contacts!.sarpanch,
                  name: useDefName ? defaults.sarpanch.name : rawName,
                  nameTe: useDefNameTe ? defaults.sarpanch.nameTe : rawNameTe,
                  phone: cleanedPhone,
                };
              })(),
              wards: Array.from({ length: 8 }, (_, i) => {
                const wNum = i + 1;
                const existing = parsed.contacts!.wards.find((w) => Number(w.ward) === wNum);
                const def = defaults.wards[i];
                if (!existing) {
                  migrated = true;
                  return def;
                }
                const useDefName = isLegacyPlaceholderName(existing.name || '');
                const useDefNameTe = isLegacyPlaceholderName(existing.nameTe || '');
                const cleanedPhone = sanitizeStoredPhone(existing.phone || '');
                if (useDefName || useDefNameTe || cleanedPhone !== normalizeIndianPhone(existing.phone || '')) {
                  migrated = true;
                }
                return {
                  ward: wNum,
                  wardNameEn: String(existing.wardNameEn || def.wardNameEn),
                  wardNameTe: String(existing.wardNameTe || def.wardNameTe),
                  name: useDefName ? def.name : String(existing.name),
                  nameTe: useDefNameTe ? def.nameTe : String(existing.nameTe),
                  phone: cleanedPhone,
                  active: existing.active !== false,
                  memberUid: String(existing.memberUid || ''),
                };
              }),
              updatedAt: migrated ? new Date().toISOString() : parsed.contacts.updatedAt || defaults.updatedAt,
              updatedBy: parsed.contacts.updatedBy,
            }
          : defaults;

      const state: NotificationStoreState = {
        contacts,
        sarpanchLogs: Array.isArray(parsed.sarpanchLogs) ? parsed.sarpanchLogs : [],
        wardMemberLogs: Array.isArray(parsed.wardMemberLogs) ? parsed.wardMemberLogs : [],
        citizenLogs: Array.isArray(parsed.citizenLogs) ? parsed.citizenLogs : [],
        dedupeKeys: parsed.dedupeKeys && typeof parsed.dedupeKeys === 'object' ? parsed.dedupeKeys : {},
      };
      if (migrated) saveStore(state);
      return state;
    }
  } catch (err) {
    console.warn('Notification store corrupt/unreadable, re-initializing defaults:', err);
  }

  const initial: NotificationStoreState = {
    contacts: getDefaultContactsFromSeed(),
    sarpanchLogs: [],
    wardMemberLogs: [],
    citizenLogs: [],
    dedupeKeys: {},
  };
  saveStore(initial);
  return initial;
}

function saveStore(state: NotificationStoreState): void {
  ensureDataDir();
  if (state.sarpanchLogs.length > MAX_LOGS_PER_BUCKET) {
    state.sarpanchLogs = state.sarpanchLogs.slice(0, MAX_LOGS_PER_BUCKET);
  }
  if (state.wardMemberLogs.length > MAX_LOGS_PER_BUCKET) {
    state.wardMemberLogs = state.wardMemberLogs.slice(0, MAX_LOGS_PER_BUCKET);
  }
  if (state.citizenLogs.length > MAX_LOGS_PER_BUCKET) {
    state.citizenLogs = state.citizenLogs.slice(0, MAX_LOGS_PER_BUCKET);
  }

  const keyEntries = Object.entries(state.dedupeKeys);
  if (keyEntries.length > 3000) {
    state.dedupeKeys = Object.fromEntries(keyEntries.slice(-2400));
  }

  const tmpPath = `${STORE_FILE}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_FILE);
}

let store: NotificationStoreState = loadStore();
let isRetrying = false;

// =========================================================================
// Firestore REST Mirror Helper (uses caller's verified Firebase ID token)
// =========================================================================
function toFirestoreValue(v: unknown): Record<string, unknown> {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') {
    return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  }
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) {
    return { arrayValue: { values: v.map((item) => toFirestoreValue(item)) } };
  }
  if (typeof v === 'object') {
    const fields: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (val !== undefined) fields[k] = toFirestoreValue(val);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(v) };
}

function getFirebaseMeta(): { projectId: string; dbId: string } | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
    };
    if (!cfg.projectId || !cfg.firestoreDatabaseId) return null;
    return { projectId: cfg.projectId, dbId: cfg.firestoreDatabaseId };
  } catch {
    return null;
  }
}

export async function mirrorDocToFirestore(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>,
  idToken?: string
): Promise<boolean> {
  if (!idToken) return false;
  const meta = getFirebaseMeta();
  if (!meta) return false;

  const fields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(meta.projectId)}/databases/${encodeURIComponent(meta.dbId)}/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
    const r = await fetch(url, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

export async function mirrorLogToFirestore(
  entry: NotificationLogEntry,
  idToken?: string
): Promise<void> {
  if (!idToken || entry.isTest) return;
  const col =
    entry.recipientType === 'sarpanch'
      ? 'notification_logs_sarpanch'
      : entry.recipientType === 'ward_member'
        ? 'notification_logs_ward'
        : 'notification_logs_citizen';

  const ok = await mirrorDocToFirestore(
    col,
    entry.logId,
    {
      logId: entry.logId,
      dedupeKey: entry.dedupeKey,
      complaintId: entry.complaintId,
      eventType: entry.eventType,
      recipientType: entry.recipientType,
      recipientName: entry.recipientName,
      recipientWard: entry.recipientWard,
      complaintWard: entry.complaintWard,
      isUrgent: entry.isUrgent,
      priority: entry.priority,
      statusLabel: entry.statusLabel,
      category: entry.category,
      status: entry.status,
      providerStatus: entry.providerStatus,
      providerSid: entry.providerSid || '',
      whatsappStatus: entry.whatsappStatus,
      whatsappProviderStatus: entry.whatsappProviderStatus,
      duplicateOfComplaintId: entry.duplicateOfComplaintId || '',
      attempts: entry.attempts,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    },
    idToken
  );
  if (ok) {
    entry.mirroredToFirestore = true;
    saveStore(store);
  }
}

export async function mirrorContactsToFirestore(idToken?: string): Promise<boolean> {
  if (!idToken) return false;
  const c = store.contacts;
  return mirrorDocToFirestore(
    'official_contacts',
    'directory',
    {
      sarpanch: {
        name: c.sarpanch.name,
        nameTe: c.sarpanch.nameTe,
        phone: c.sarpanch.phone,
        active: c.sarpanch.active,
        memberUid: c.sarpanch.memberUid || '',
      },
      wards: c.wards.map((w) => ({
        ward: w.ward,
        wardNameEn: w.wardNameEn,
        wardNameTe: w.wardNameTe,
        name: w.name,
        nameTe: w.nameTe,
        phone: w.phone,
        active: w.active,
        memberUid: w.memberUid || '',
      })),
      updatedAt: c.updatedAt,
      updatedBy: c.updatedBy || '',
    },
    idToken
  );
}

// =========================================================================
// Contact Directory CRUD
// =========================================================================
export function getContacts(): ContactDirectory {
  return structuredClone(store.contacts);
}

export function updateContacts(
  next: {
    sarpanch?: Partial<OfficialContact>;
    wards?: Array<Partial<WardMemberContact> & { ward: number }>;
  },
  actorLabel: string
): ContactDirectory {
  if (next.sarpanch) {
    const normalizedPhone =
      next.sarpanch.phone !== undefined ? normalizeIndianPhone(next.sarpanch.phone) : store.contacts.sarpanch.phone;
    if (next.sarpanch.phone && next.sarpanch.phone.trim() && !normalizedPhone) {
      throw new Error('Invalid Sarpanch phone number. Enter a valid 10-digit Indian mobile number.');
    }
    store.contacts.sarpanch = {
      name: String(next.sarpanch.name ?? store.contacts.sarpanch.name).trim().slice(0, 100) || 'Sarpanch',
      nameTe: String(next.sarpanch.nameTe ?? store.contacts.sarpanch.nameTe).trim().slice(0, 120) || 'సర్పంచ్',
      phone: normalizedPhone,
      active: next.sarpanch.active !== undefined ? Boolean(next.sarpanch.active) : store.contacts.sarpanch.active,
      memberUid: String(next.sarpanch.memberUid ?? store.contacts.sarpanch.memberUid ?? '').trim().slice(0, 128),
    };
  }

  if (Array.isArray(next.wards)) {
    for (const patch of next.wards) {
      const wNum = Number(patch.ward);
      if (!Number.isInteger(wNum) || wNum < 1 || wNum > 8) continue;
      const idx = store.contacts.wards.findIndex((w) => w.ward === wNum);
      if (idx === -1) continue;
      const cur = store.contacts.wards[idx];
      const normalizedPhone = patch.phone !== undefined ? normalizeIndianPhone(patch.phone) : cur.phone;
      if (patch.phone && patch.phone.trim() && !normalizedPhone) {
        throw new Error(`Invalid phone number for Ward ${wNum}. Enter a valid 10-digit mobile number.`);
      }
      store.contacts.wards[idx] = {
        ward: wNum,
        wardNameEn: String(patch.wardNameEn ?? cur.wardNameEn).trim().slice(0, 80) || `Ward ${wNum}`,
        wardNameTe: String(patch.wardNameTe ?? cur.wardNameTe).trim().slice(0, 100) || `వార్డు ${wNum}`,
        name: String(patch.name ?? cur.name).trim().slice(0, 100) || `Ward ${wNum} Member`,
        nameTe: String(patch.nameTe ?? cur.nameTe).trim().slice(0, 120) || `వార్డు ${wNum} సభ్యుడు`,
        phone: normalizedPhone,
        active: patch.active !== undefined ? Boolean(patch.active) : cur.active,
        memberUid: String(patch.memberUid ?? cur.memberUid ?? '').trim().slice(0, 128),
      };
    }
  }

  store.contacts.updatedAt = new Date().toISOString();
  store.contacts.updatedBy = actorLabel.slice(0, 120);
  saveStore(store);
  return getContacts();
}

// =========================================================================
// Bilingual Telugu + English Message Builder
// =========================================================================
export function buildSmsBody(event: ComplaintNotificationEvent, recipientType: RecipientType): string {
  const isUrgent = Boolean(event.isUrgent || event.priority === 'Emergency');
  const location = (event.location || `Ward ${event.ward}, Kokanarayanapalem`).trim().slice(0, 110);
  const summaryEn = String(event.summary || 'Citizen complaint update.').replace(/\s+/g, ' ').trim().slice(0, 140);
  const summaryTe = String(event.summaryTe || summaryEn).replace(/\s+/g, ' ').trim().slice(0, 140);
  const categoryEn = String(event.category || 'General').trim().slice(0, 60);
  const categoryTe = CATEGORY_TE_MAP[categoryEn] || categoryEn;

  if (recipientType === 'citizen') {
    const headerTe =
      event.eventType === 'RESOLVED'
        ? `మీ ఫిర్యాదు పరిష్కారమైంది (${event.complaintId})`
        : event.eventType === 'ASSIGNED'
          ? `మీ ఫిర్యాదుకు సిబ్బందిని కేటాయించారు (${event.complaintId})`
          : event.eventType === 'STATUS_CHANGED'
            ? `మీ ఫిర్యాదు స్థితి మారింది: ${event.status}`
            : `మీ ఫిర్యాదు నమోదైంది (${event.complaintId})`;
    const headerEn =
      event.eventType === 'RESOLVED'
        ? `Complaint Resolved: ${event.complaintId}`
        : event.eventType === 'ASSIGNED'
          ? `Staff Assigned: ${event.complaintId}`
          : event.eventType === 'STATUS_CHANGED'
            ? `Status Update (${event.status}): ${event.complaintId}`
            : `Complaint Registered: ${event.complaintId}`;
    return [
      `కొకనారాయణపాలెం గ్రామ పంచాయతీ`,
      headerTe,
      `వార్డు: ${event.ward} | వర్గం: ${categoryTe}`,
      `---`,
      headerEn,
      `Ward: ${event.ward} | Category: ${categoryEn}`,
      event.eventType === 'RESOLVED'
        ? 'Thank you for helping improve our village!'
        : `Routed to Ward ${event.ward} Member & Sarpanch.`,
    ].join('\n');
  }

  const roleTagEn = recipientType === 'sarpanch' ? 'SARPANCH' : `WARD ${event.ward} MEMBER`;
  const roleTagTe = recipientType === 'sarpanch' ? 'సర్పంచ్' : `వార్డు ${event.ward} సభ్యుడు`;

  const eventHeaderEn: Record<NotificationEventType, string> = {
    COMPLAINT_SUBMITTED: 'NEW COMPLAINT',
    URGENT_ALERT: 'URGENT PRIORITY COMPLAINT',
    STATUS_CHANGED: `STATUS: ${event.status.toUpperCase()}`,
    ASSIGNED: `ASSIGNED${event.assignedStaffName ? ` (${event.assignedStaffName.slice(0, 35)})` : ''}`,
    RESOLVED: 'RESOLVED',
    ESCALATED: 'SLA ESCALATION',
    PRIORITY_UPGRADED: 'URGENT PRIORITY UPGRADE',
    VOICE_BROADCAST: 'VOICE ALERT BROADCAST',
  };

  const eventHeaderTe: Record<NotificationEventType, string> = {
    COMPLAINT_SUBMITTED: 'కొత్త ఫిర్యాదు',
    URGENT_ALERT: 'అత్యవసర ప్రాధాన్యత ఫిర్యాదు',
    STATUS_CHANGED: `స్థితి: ${event.status}`,
    ASSIGNED: `సిబ్బంది కేటాయింపు${event.assignedStaffName ? ` (${event.assignedStaffName.slice(0, 35)})` : ''}`,
    RESOLVED: 'పరిష్కారమైంది',
    ESCALATED: 'గడువు ముగింపు హెచ్చరిక',
    PRIORITY_UPGRADED: 'అత్యవసర ప్రాధాన్యత పెంపు',
    VOICE_BROADCAST: 'వాయిస్ అలర్ట్ ప్రకటన',
  };

  const urgentPrefix = isUrgent ? 'URGENT PRIORITY / అత్యవసర ప్రాధాన్యత - ' : '';

  return [
    `${urgentPrefix}${eventHeaderEn[event.eventType]} [${roleTagEn}]`,
    `${eventHeaderTe[event.eventType]} [${roleTagTe}]`,
    `ID: ${event.complaintId} | Ward: ${event.ward}`,
    `Category: ${categoryEn} (${categoryTe})`,
    `Location: ${location}`,
    `Issue: ${summaryEn}`,
    summaryTe !== summaryEn ? `సమస్య: ${summaryTe}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

// =========================================================================
// Duplicate Complaint Detection (Same ward + category + similar summary in 12h)
// =========================================================================
function tokenize(text: string): Set<string> {
  const stop = new Set(['the', 'and', 'for', 'are', 'not', 'was', 'near', 'has', 'have', 'this', 'that', 'from', 'with']);
  return new Set(
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\u0C00-\u0C7F\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !stop.has(t))
  );
}

function similarityScore(a: string, b: string): number {
  const ta = tokenize(a);
  const tb = tokenize(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const w of ta) {
    if (tb.has(w)) inter++;
  }
  const union = ta.size + tb.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function findRecentSimilarComplaint(event: ComplaintNotificationEvent): string | null {
  if (event.eventType !== 'COMPLAINT_SUBMITTED') return null;
  if (event.isUrgent || event.priority === 'Emergency') return null; // Never suppress urgent alerts!
  const cutoff = Date.now() - DUPLICATE_WINDOW_MS;

  for (const log of store.sarpanchLogs) {
    if (log.isTest !== Boolean(event.isTest)) continue;
    if (log.complaintId === event.complaintId) continue;
    if (log.eventType !== 'COMPLAINT_SUBMITTED' && log.eventType !== 'URGENT_ALERT') continue;
    if (log.complaintWard !== Number(event.ward)) continue;
    if (log.category.toLowerCase() !== String(event.category || '').toLowerCase()) continue;
    const createdMs = new Date(log.createdAt).getTime();
    if (Number.isNaN(createdMs) || createdMs < cutoff) continue;
    if (similarityScore(log.summary, event.summary) >= 0.55) {
      return log.complaintId;
    }
  }
  return null;
}

function buildDedupeKey(
  event: ComplaintNotificationEvent,
  recipientType: RecipientType,
  recipientWard: number
): string {
  const stateToken =
    event.eventType === 'STATUS_CHANGED' || event.eventType === 'ASSIGNED'
      ? `${event.status}:${event.assignedStaffName || ''}`.replace(/\s+/g, '_')
      : event.eventType === 'PRIORITY_UPGRADED'
        ? event.priority
        : event.eventType === 'ESCALATED'
          ? new Date().toISOString().slice(0, 13)
          : event.status.replace(/\s+/g, '_');

  return `${event.complaintId}::${event.eventType}::${recipientType}::W${recipientWard}::${stateToken}`;
}

function makeLogId(prefix: 'SRP' | 'WRD' | 'CTZ'): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function sendViaTwilio(entry: NotificationLogEntry): Promise<void> {
  entry.attempts += 1;
  entry.updatedAt = new Date().toISOString();

  if (!entry.toPhone) {
    entry.status = 'failed';
    entry.providerStatus = 'missing_phone';
    entry.errorMessage = 'Recipient mobile number is not configured.';
    entry.nextRetryAt = null;
    return;
  }

  if (!isTwilioConfigured()) {
    entry.status = 'queued';
    entry.providerStatus = 'awaiting_credentials';
    entry.errorMessage = 'Twilio SMS credentials are not configured on server (queued safely).';
    entry.nextRetryAt = null;
    return;
  }

  const sid = process.env.TWILIO_ACCOUNT_SID!.trim();
  const token = process.env.TWILIO_AUTH_TOKEN!.trim();
  const from = process.env.TWILIO_FROM_NUMBER!.trim();
  const callbackUrl =
    process.env.TWILIO_STATUS_CALLBACK_URL?.trim() ||
    (process.env.APP_PUBLIC_URL?.trim()
      ? `${process.env.APP_PUBLIC_URL.trim().replace(/\/$/, '')}/api/notifications/twilio-status`
      : '');

  const form = new URLSearchParams({ From: from, To: entry.toPhone, Body: entry.messageBody });
  if (callbackUrl && callbackUrl.startsWith('https://')) {
    form.set('StatusCallback', callbackUrl);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  try {
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        signal: controller.signal,
      }
    );

    const payload = (await res.json().catch(() => ({}))) as {
      sid?: string;
      status?: string;
      code?: number | string;
      message?: string;
    };

    if (res.ok && payload.sid) {
      entry.status = payload.status === 'delivered' ? 'delivered' : 'sent';
      entry.providerStatus = payload.status === 'delivered' ? 'webhook_delivered' : 'twilio_sent';
      entry.providerSid = payload.sid;
      entry.errorCode = undefined;
      entry.errorMessage = undefined;
      entry.sentAt = new Date().toISOString();
      if (entry.status === 'delivered') entry.deliveredAt = entry.sentAt;
      entry.nextRetryAt = null;
      return;
    }

    const isRetryable = res.status === 429 || res.status >= 500;
    entry.errorCode = String(payload.code || res.status);
    entry.errorMessage = String(payload.message || `Twilio returned HTTP ${res.status}`).slice(0, 240);

    if (isRetryable && entry.attempts < entry.maxAttempts) {
      const backoffSec = entry.isUrgent ? Math.min(30, entry.attempts * 10) : Math.pow(3, entry.attempts) * 15;
      entry.status = 'queued';
      entry.providerStatus = 'retry_scheduled';
      entry.nextRetryAt = new Date(Date.now() + backoffSec * 1000).toISOString();
    } else {
      entry.status = 'failed';
      entry.providerStatus = 'provider_error';
      entry.nextRetryAt = null;
    }
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    entry.errorCode = isAbort ? 'TIMEOUT' : 'NETWORK';
    entry.errorMessage = isAbort ? 'Twilio request timed out.' : 'Temporary network error contacting Twilio.';
    if (entry.attempts < entry.maxAttempts) {
      const backoffSec = entry.isUrgent ? 15 : Math.pow(2, entry.attempts) * 20;
      entry.status = 'queued';
      entry.providerStatus = 'retry_scheduled';
      entry.nextRetryAt = new Date(Date.now() + backoffSec * 1000).toISOString();
    } else {
      entry.status = 'failed';
      entry.providerStatus = 'provider_error';
      entry.nextRetryAt = null;
    }
  } finally {
    clearTimeout(timeout);
  }
}

async function sendViaWhatsApp(entry: NotificationLogEntry): Promise<void> {
  if (!entry.toPhone) {
    entry.whatsappStatus = 'failed';
    entry.whatsappProviderStatus = 'missing_phone';
    entry.whatsappError = 'Recipient phone not configured.';
    return;
  }
  if (!isWhatsAppConfigured()) {
    entry.whatsappStatus = 'queued';
    entry.whatsappProviderStatus = 'awaiting_credentials';
    return;
  }

  const token = (process.env.WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_TOKEN || '').trim();
  const phoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || process.env.WHATSAPP_PHONE_ID || '').trim();
  const digits = entry.toPhone.replace(/\D/g, '');
  const normalizedTo = digits.length === 10 ? `91${digits}` : digits;

  try {
    const res = await fetch(`https://graph.facebook.com/v20.0/${encodeURIComponent(phoneId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: normalizedTo,
        type: 'text',
        text: { body: entry.messageBody.slice(0, 1024) },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };
    if (res.ok && data.messages?.[0]?.id) {
      entry.whatsappStatus = 'sent';
      entry.whatsappProviderStatus = 'whatsapp_sent';
      entry.whatsappSid = data.messages[0].id;
      entry.whatsappError = undefined;
    } else {
      entry.whatsappStatus = 'failed';
      entry.whatsappProviderStatus = 'provider_error';
      entry.whatsappError = String(data.error?.message || `HTTP ${res.status}`).slice(0, 200);
    }
  } catch {
    entry.whatsappStatus = 'failed';
    entry.whatsappProviderStatus = 'network_error';
    entry.whatsappError = 'Temporary network error contacting WhatsApp API.';
  }
}

export async function dispatchComplaintEvent(
  event: ComplaintNotificationEvent,
  options?: { idToken?: string }
): Promise<DispatchOutcome> {
  const wardNum = Number(event.ward);
  const isUrgent = Boolean(event.isUrgent || event.priority === 'Emergency' || event.eventType === 'URGENT_ALERT');
  const skippedDuplicates: string[] = [];
  const guardErrors: string[] = [];

  if (!event.complaintId || !Number.isInteger(wardNum) || wardNum < 1 || wardNum > 8) {
    throw new Error('Valid complaintId and ward (1-8) are required for notification routing.');
  }

  // Server-side duplicate complaint storm check (non-urgent submissions only!)
  const duplicateOf = findRecentSimilarComplaint(event);

  let sarpanchLog: NotificationLogEntry | null = null;
  let wardMemberLog: NotificationLogEntry | null = null;
  let citizenLog: NotificationLogEntry | null = null;

  const createEntry = (
    prefix: 'SRP' | 'WRD' | 'CTZ',
    recipientType: RecipientType,
    recipientName: string,
    recipientWard: number,
    toPhone: string,
    dedupeKey: string
  ): NotificationLogEntry => {
    const nowIso = new Date().toISOString();
    return {
      logId: makeLogId(prefix),
      dedupeKey,
      complaintId: event.complaintId,
      eventType: event.eventType,
      recipientType,
      recipientName,
      recipientWard,
      complaintWard: wardNum,
      toPhone,
      isUrgent,
      priority: event.priority,
      statusLabel: event.status,
      category: event.category,
      location: event.location || `Ward ${wardNum}, Kokanarayanapalem`,
      summary: event.summary,
      messageBody: buildSmsBody(event, recipientType),
      channel: 'sms',
      status: 'queued',
      providerStatus: 'awaiting_credentials',
      whatsappStatus: 'queued',
      whatsappProviderStatus: 'awaiting_credentials',
      duplicateOfComplaintId: duplicateOf || undefined,
      attempts: 0,
      maxAttempts: MAX_AUTO_ATTEMPTS,
      createdAt: nowIso,
      updatedAt: nowIso,
      isTest: Boolean(event.isTest),
    };
  };

  // -----------------------------------------------------------------------
  // RULE 1: SARPANCH — ALWAYS receives EVERY complaint regardless of ward
  // -----------------------------------------------------------------------
  const sarpanchDedupe = buildDedupeKey(event, 'sarpanch', 0);
  if (store.dedupeKeys[sarpanchDedupe]) {
    skippedDuplicates.push(sarpanchDedupe);
  } else {
    const sContact = store.contacts.sarpanch;
    const sEntry = createEntry('SRP', 'sarpanch', sContact.name, 0, sContact.phone, sarpanchDedupe);

    if (duplicateOf) {
      sEntry.status = 'queued';
      sEntry.providerStatus = 'duplicate_complaint_suppressed';
      sEntry.errorMessage = `Possible duplicate of ${duplicateOf} (same ward & category within 12h); SMS suppressed to prevent flood.`;
    } else if (!sContact.active) {
      sEntry.status = 'failed';
      sEntry.providerStatus = 'inactive_recipient';
      sEntry.whatsappStatus = 'failed';
      sEntry.whatsappProviderStatus = 'inactive_recipient';
      sEntry.errorMessage = 'Sarpanch SMS/WhatsApp contact is paused by admin.';
    } else if (!event.isTest) {
      await Promise.all([sendViaTwilio(sEntry), sendViaWhatsApp(sEntry)]);
    } else {
      sEntry.errorMessage = 'Dry-run routing verification (no live SMS/WhatsApp dispatched).';
    }

    store.sarpanchLogs.unshift(sEntry);
    store.dedupeKeys[sarpanchDedupe] = sEntry.logId;
    sarpanchLog = sEntry;
    void mirrorLogToFirestore(sEntry, options?.idToken);
  }

  // -----------------------------------------------------------------------
  // RULE 2: WARD MEMBER — STRICTLY ONLY their assigned ward!
  // -----------------------------------------------------------------------
  const wardContact = store.contacts.wards.find((w) => Number(w.ward) === wardNum);
  if (!wardContact) {
    guardErrors.push(`No Ward Member mapping found for Ward ${wardNum}.`);
  } else if (Number(wardContact.ward) !== wardNum) {
    guardErrors.push(`Blocked cross-ward routing attempt: expected Ward ${wardNum}, got Ward ${wardContact.ward}.`);
  } else {
    const wardDedupe = buildDedupeKey(event, 'ward_member', wardContact.ward);
    if (store.dedupeKeys[wardDedupe]) {
      skippedDuplicates.push(wardDedupe);
    } else {
      const wEntry = createEntry('WRD', 'ward_member', wardContact.name, wardContact.ward, wardContact.phone, wardDedupe);

      if (duplicateOf) {
        wEntry.status = 'queued';
        wEntry.providerStatus = 'duplicate_complaint_suppressed';
        wEntry.errorMessage = `Possible duplicate of ${duplicateOf}; SMS suppressed.`;
      } else if (!wardContact.active) {
        wEntry.status = 'failed';
        wEntry.providerStatus = 'inactive_recipient';
        wEntry.whatsappStatus = 'failed';
        wEntry.whatsappProviderStatus = 'inactive_recipient';
        wEntry.errorMessage = `Ward ${wardNum} Member contact is paused by admin.`;
      } else if (!event.isTest) {
        await Promise.all([sendViaTwilio(wEntry), sendViaWhatsApp(wEntry)]);
      } else {
        wEntry.errorMessage = 'Dry-run routing verification (no live SMS/WhatsApp dispatched).';
      }

      store.wardMemberLogs.unshift(wEntry);
      store.dedupeKeys[wardDedupe] = wEntry.logId;
      wardMemberLog = wEntry;
      void mirrorLogToFirestore(wEntry, options?.idToken);
    }
  }

  // -----------------------------------------------------------------------
  // RULE 3: CITIZEN SMS RECEIPT & STATUS/RESOLUTION UPDATES
  // -----------------------------------------------------------------------
  const citizenPhoneNorm = normalizeIndianPhone(event.citizenPhone || '');
  const citizenWorthy = ['COMPLAINT_SUBMITTED', 'URGENT_ALERT', 'ASSIGNED', 'RESOLVED', 'STATUS_CHANGED'].includes(
    event.eventType
  );
  if (citizenPhoneNorm && citizenWorthy) {
    const citizenDedupe = buildDedupeKey(event, 'citizen', wardNum);
    if (store.dedupeKeys[citizenDedupe]) {
      skippedDuplicates.push(citizenDedupe);
    } else {
      const cEntry = createEntry(
        'CTZ',
        'citizen',
        event.citizenName || `Citizen (W${wardNum})`,
        wardNum,
        citizenPhoneNorm,
        citizenDedupe
      );
      if (!event.isTest) {
        await Promise.all([sendViaTwilio(cEntry), sendViaWhatsApp(cEntry)]);
      } else {
        cEntry.errorMessage = 'Dry-run citizen receipt verification (no live SMS dispatched).';
      }
      store.citizenLogs.unshift(cEntry);
      store.dedupeKeys[citizenDedupe] = cEntry.logId;
      citizenLog = cEntry;
      void mirrorLogToFirestore(cEntry, options?.idToken);
    }
  }

  saveStore(store);

  return {
    complaintId: event.complaintId,
    eventType: event.eventType,
    isUrgent,
    sarpanchLog,
    wardMemberLog,
    citizenLog,
    duplicateOfComplaintId: duplicateOf || undefined,
    skippedDuplicates,
    guardErrors,
  };
}

export function getNotificationLogs(opts?: {
  recipientType?: RecipientType | 'all';
  ward?: number;
  status?: DeliveryStatus | 'all';
  urgentOnly?: boolean;
  includeTests?: boolean;
  search?: string;
  limit?: number;
}): {
  sarpanchLogs: NotificationLogEntry[];
  wardMemberLogs: NotificationLogEntry[];
  citizenLogs: NotificationLogEntry[];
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
} {
  const limit = Math.min(200, Math.max(1, Number(opts?.limit) || 100));
  const search = (opts?.search || '').trim().toLowerCase();
  const includeTests = opts?.includeTests !== false;

  const filterList = (list: NotificationLogEntry[]) =>
    list.filter((l) => {
      if (!includeTests && l.isTest) return false;
      if (opts?.ward && opts.ward > 0 && l.complaintWard !== opts.ward) return false;
      if (opts?.status && opts.status !== 'all' && l.status !== opts.status) return false;
      if (opts?.urgentOnly && !l.isUrgent) return false;
      if (
        search &&
        !l.complaintId.toLowerCase().includes(search) &&
        !l.recipientName.toLowerCase().includes(search) &&
        !l.category.toLowerCase().includes(search) &&
        !l.summary.toLowerCase().includes(search)
      ) {
        return false;
      }
      return true;
    });

  const allReal = [...store.sarpanchLogs, ...store.wardMemberLogs, ...store.citizenLogs].filter(
    (l) => includeTests || !l.isTest
  );
  const summary = {
    sarpanchTotal: store.sarpanchLogs.filter((l) => includeTests || !l.isTest).length,
    wardTotal: store.wardMemberLogs.filter((l) => includeTests || !l.isTest).length,
    citizenTotal: store.citizenLogs.filter((l) => includeTests || !l.isTest).length,
    queued: allReal.filter((l) => l.status === 'queued').length,
    sent: allReal.filter((l) => l.status === 'sent').length,
    delivered: allReal.filter((l) => l.status === 'delivered').length,
    failed: allReal.filter((l) => l.status === 'failed').length,
    urgent: allReal.filter((l) => l.isUrgent).length,
    duplicatesSuppressed: allReal.filter((l) => l.providerStatus === 'duplicate_complaint_suppressed').length,
  };

  return {
    sarpanchLogs: opts?.recipientType && opts.recipientType !== 'all' && opts.recipientType !== 'sarpanch' ? [] : filterList(store.sarpanchLogs).slice(0, limit),
    wardMemberLogs: opts?.recipientType && opts.recipientType !== 'all' && opts.recipientType !== 'ward_member' ? [] : filterList(store.wardMemberLogs).slice(0, limit),
    citizenLogs: opts?.recipientType && opts.recipientType !== 'all' && opts.recipientType !== 'citizen' ? [] : filterList(store.citizenLogs).slice(0, limit),
    summary,
  };
}

export async function retryNotificationLogById(logId: string, idToken?: string): Promise<NotificationLogEntry | null> {
  const entry =
    store.sarpanchLogs.find((l) => l.logId === logId) ||
    store.wardMemberLogs.find((l) => l.logId === logId) ||
    store.citizenLogs.find((l) => l.logId === logId);
  if (!entry) return null;
  if (entry.status === 'delivered' || entry.isTest) return entry;

  if (entry.recipientType === 'sarpanch') {
    entry.toPhone = store.contacts.sarpanch.phone;
    entry.recipientName = store.contacts.sarpanch.name;
  } else if (entry.recipientType === 'ward_member') {
    const wc = store.contacts.wards.find((w) => w.ward === entry.complaintWard);
    if (wc && wc.ward === entry.complaintWard) {
      entry.toPhone = wc.phone;
      entry.recipientName = wc.name;
    }
  }

  entry.maxAttempts = Math.max(entry.maxAttempts, entry.attempts + 1);
  await Promise.all([sendViaTwilio(entry), sendViaWhatsApp(entry)]);
  saveStore(store);
  void mirrorLogToFirestore(entry, idToken);
  return entry;
}

export async function processDueRetries(): Promise<number> {
  if (isRetrying || (!isTwilioConfigured() && !isWhatsAppConfigured())) return 0;
  isRetrying = true;
  let processed = 0;
  try {
    const nowMs = Date.now();
    const candidates = [...store.sarpanchLogs, ...store.wardMemberLogs, ...store.citizenLogs].filter(
      (l) =>
        !l.isTest &&
        l.status === 'queued' &&
        l.providerStatus === 'retry_scheduled' &&
        l.nextRetryAt &&
        new Date(l.nextRetryAt).getTime() <= nowMs
    );
    for (const entry of candidates.slice(0, 10)) {
      await sendViaTwilio(entry);
      processed++;
    }
    if (processed > 0) saveStore(store);
  } finally {
    isRetrying = false;
  }
  return processed;
}

export function applyTwilioStatusWebhook(params: {
  messageSid: string;
  messageStatus: string;
  errorCode?: string;
  errorMessage?: string;
}): NotificationLogEntry | null {
  const sid = String(params.messageSid || '').trim();
  if (!sid) return null;
  const entry =
    store.sarpanchLogs.find((l) => l.providerSid === sid) ||
    store.wardMemberLogs.find((l) => l.providerSid === sid) ||
    store.citizenLogs.find((l) => l.providerSid === sid);
  if (!entry) return null;

  const statusLower = String(params.messageStatus || '').toLowerCase();
  const nowIso = new Date().toISOString();
  entry.updatedAt = nowIso;

  if (statusLower === 'delivered') {
    entry.status = 'delivered';
    entry.providerStatus = 'webhook_delivered';
    entry.deliveredAt = nowIso;
    entry.errorCode = undefined;
    entry.errorMessage = undefined;
  } else if (statusLower === 'sent' || statusLower === 'sending' || statusLower === 'queued') {
    if (entry.status !== 'delivered') {
      entry.status = statusLower === 'queued' ? 'queued' : 'sent';
      entry.providerStatus = 'twilio_sent';
    }
  } else if (statusLower === 'failed' || statusLower === 'undelivered') {
    entry.status = 'failed';
    entry.providerStatus = 'provider_error';
    entry.errorCode = params.errorCode || undefined;
    entry.errorMessage = (params.errorMessage || `Twilio status: ${statusLower}`).slice(0, 240);
  }

  saveStore(store);
  return entry;
}

export function verifyTwilioSignature(params: {
  signatureHeader: string;
  url: string;
  body: Record<string, string>;
}): boolean {
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (!authToken || !params.signatureHeader) return false;

  const sortedKeys = Object.keys(params.body).sort();
  let data = params.url;
  for (const key of sortedKeys) {
    data += key + String(params.body[key] ?? '');
  }

  const expected = crypto.createHmac('sha1', authToken).update(Buffer.from(data, 'utf-8')).digest('base64');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(params.signatureHeader.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function clearTestLogs(): number {
  const removedDedupeKeys = new Set<string>();
  const strip = (arr: NotificationLogEntry[]) =>
    arr.filter((l) => {
      if (l.isTest) {
        removedDedupeKeys.add(l.dedupeKey);
        return false;
      }
      return true;
    });
  const before = store.sarpanchLogs.length + store.wardMemberLogs.length + store.citizenLogs.length;
  store.sarpanchLogs = strip(store.sarpanchLogs);
  store.wardMemberLogs = strip(store.wardMemberLogs);
  store.citizenLogs = strip(store.citizenLogs);
  for (const k of removedDedupeKeys) {
    delete store.dedupeKeys[k];
  }
  saveStore(store);
  const after = store.sarpanchLogs.length + store.wardMemberLogs.length + store.citizenLogs.length;
  return before - after;
}

export async function runRoutingVerificationTest(): Promise<VerificationReport> {
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  const w1Id = `KNP-TEST-W1-${stamp}`;
  const w5Id = `KNP-TEST-W5-${stamp}`;
  const w5DupId = `KNP-TEST-W5D-${stamp}`;
  const w8Id = `KNP-TEST-W8-${stamp}`;
  const urgentId = `KNP-TEST-URG-${stamp}`;

  const events: ComplaintNotificationEvent[] = [
    {
      complaintId: w1Id,
      eventType: 'COMPLAINT_SUBMITTED',
      ward: 1,
      category: 'Street Lights',
      priority: 'Medium',
      status: 'Submitted',
      location: 'Main Road, Ward 1',
      summary: 'Two street lights near temple road are not turning on.',
      summaryTe: 'ఆలయ రహదారి వద్ద రెండు వీధి దీపాలు వెలగడం లేదు.',
      citizenPhone: '',
      isTest: true,
    },
    {
      complaintId: w5Id,
      eventType: 'COMPLAINT_SUBMITTED',
      ward: 5,
      category: 'Drinking Water',
      priority: 'High',
      status: 'Submitted',
      location: 'SC Colony, Ward 5',
      summary: 'Low water pressure in morning pipeline supply.',
      summaryTe: 'ఉదయం తాగునీటి సరఫరాలో తక్కువ పీడనం ఉంది.',
      citizenPhone: '',
      isTest: true,
    },
    {
      complaintId: w8Id,
      eventType: 'RESOLVED',
      ward: 8,
      category: 'Drainage',
      priority: 'Medium',
      status: 'Resolved',
      location: 'Canal Road, Ward 8',
      summary: 'Side drain cleared and repaired by sanitation staff.',
      summaryTe: 'పారిశుధ్య సిబ్బంది డ్రైనేజీ శుభ్రం చేశారు.',
      citizenPhone: '',
      isTest: true,
    },
    {
      complaintId: urgentId,
      eventType: 'URGENT_ALERT',
      ward: 5,
      category: 'Electricity',
      priority: 'Emergency',
      status: 'Submitted',
      location: 'Near Primary School Gate, Ward 5',
      summary: 'Live electric wire snapped across school road.',
      summaryTe: 'పాఠశాల రోడ్డుపై లైవ్ విద్యుత్ తీగ తెగిపడింది.',
      isUrgent: true,
      isTest: true,
    },
  ];

  const results: DispatchOutcome[] = [];
  for (const ev of events) {
    results.push(await dispatchComplaintEvent(ev));
  }
  // Exact duplicate event dedupe check
  const exactDup = await dispatchComplaintEvent(events[1]);
  // Similar non-urgent duplicate complaint check within 12h
  const similarDup = await dispatchComplaintEvent({
    complaintId: w5DupId,
    eventType: 'COMPLAINT_SUBMITTED',
    ward: 5,
    category: 'Drinking Water',
    priority: 'High',
    status: 'Submitted',
    location: 'SC Colony, Ward 5',
    summary: 'Low water pressure in morning pipeline supply near tank.',
    isTest: true,
  });

  const w5WardLogs = store.wardMemberLogs.filter((l) => l.complaintId === w5Id);
  const w5CrossLeaks = w5WardLogs.filter((l) => l.recipientWard !== 5);
  const urgentSarpanch = results[3].sarpanchLog;
  const urgentWard = results[3].wardMemberLog;
  const urgentHasFields = (log: NotificationLogEntry | null) =>
    Boolean(
      log &&
        log.messageBody.includes('URGENT PRIORITY') &&
        log.messageBody.includes('అత్యవసర ప్రాధాన్యత') &&
        log.messageBody.includes(urgentId) &&
        log.messageBody.includes('Ward: 5') &&
        log.messageBody.includes('Electricity') &&
        log.messageBody.includes('Primary School Gate') &&
        log.messageBody.includes('Live electric wire')
    );

  const checks: VerificationCheckResult[] = [
    {
      name: 'Sarpanch receives every ward complaint (W1, W5, W8, Urgent)',
      passed: results.every((r) => Boolean(r.sarpanchLog && r.sarpanchLog.recipientType === 'sarpanch')),
      detail: `${results.filter((r) => r.sarpanchLog).length}/${results.length} Sarpanch bilingual SMS/WhatsApp logs created.`,
    },
    {
      name: 'Ward 5 complaints route ONLY to Ward 5 (no cross-ward leak)',
      passed: w5WardLogs.length === 1 && w5WardLogs[0].recipientWard === 5 && w5CrossLeaks.length === 0,
      detail: `Ward 5 recipients: [${w5WardLogs.map((l) => `W${l.recipientWard}`).join(', ')}].`,
    },
    {
      name: 'Ward 1 & Ward 8 route strictly to their assigned wards',
      passed: results[0].wardMemberLog?.recipientWard === 1 && results[2].wardMemberLog?.recipientWard === 8,
      detail: `W1→W${results[0].wardMemberLog?.recipientWard ?? 'none'}, W8→W${results[2].wardMemberLog?.recipientWard ?? 'none'}.`,
    },
    {
      name: 'Urgent complaint includes bilingual URGENT PRIORITY / అత్యవసర ప్రాధాన్యత with full details to both',
      passed: urgentHasFields(urgentSarpanch) && urgentHasFields(urgentWard),
      detail: urgentHasFields(urgentSarpanch) && urgentHasFields(urgentWard)
        ? 'Both Sarpanch and Ward 5 bilingual Urgent alerts verified.'
        : 'Missing required bilingual urgent details.',
    },
    {
      name: 'Exact duplicate notification prevention blocks repeat Ward 5 event',
      passed:
        exactDup.sarpanchLog === null &&
        exactDup.wardMemberLog === null &&
        exactDup.skippedDuplicates.length >= 2,
      detail: `Blocked ${exactDup.skippedDuplicates.length} duplicate notification(s).`,
    },
    {
      name: 'Similar non-urgent complaint within 12h flagged & SMS storm suppressed',
      passed: Boolean(similarDup.duplicateOfComplaintId === w5Id),
      detail: similarDup.duplicateOfComplaintId
        ? `Suppressed duplicate alert matching ${similarDup.duplicateOfComplaintId}.`
        : 'Duplicate complaint suppression did not trigger.',
    },
    {
      name: 'Citizen SMS receipt & resolution alerts logged separately',
      passed: Boolean(results[0].citizenLog && results[2].citizenLog),
      detail: `${results.filter((r) => r.citizenLog).length} bilingual citizen receipts logged.`,
    },
  ];

  return {
    ok: checks.every((c) => c.passed),
    executedAt: new Date().toISOString(),
    twilioConfigured: isTwilioConfigured(),
    whatsappConfigured: isWhatsAppConfigured(),
    checks,
    testComplaintIds: [w1Id, w5Id, w5DupId, w8Id, urgentId],
    sarpanchLogsCreated: results.filter((r) => r.sarpanchLog).length,
    wardLogsCreated: results.filter((r) => r.wardMemberLog).length,
    citizenLogsCreated: results.filter((r) => r.citizenLog).length,
    duplicatesBlocked: exactDup.skippedDuplicates.length,
  };
}

// =========================================================================
// Sarpanch Bulk SMS Voice-Alert Broadcast to Ward Members
// =========================================================================
export interface WardBroadcastRecipientResult {
  logId: string;
  ward: number;
  wardNameEn: string;
  wardNameTe: string;
  recipientName: string;
  maskedPhone: string;
  status: DeliveryStatus;
  providerStatus: ProviderStatus;
  whatsappStatus: DeliveryStatus;
  errorMessage?: string;
  acknowledgedAt?: string | null;
  acknowledgedBy?: string;
  ackNote?: string;
}

export interface WardBroadcastOutcome {
  broadcastId: string;
  createdAt: string;
  title: string;
  transcriptTe: string;
  translationEn?: string;
  priority: 'Emergency' | 'High' | 'Medium' | 'Low';
  isUrgent: boolean;
  targetWards: number[];
  senderName: string;
  messageBody: string;
  recipients: WardBroadcastRecipientResult[];
  summary: {
    total: number;
    sent: number;
    queued: number;
    delivered: number;
    failed: number;
    acknowledged: number;
  };
  twilioConfigured: boolean;
  whatsappConfigured: boolean;
}

export interface WardBroadcastInboxItem {
  logId: string;
  broadcastId: string;
  ward: number;
  title: string;
  transcriptTe: string;
  translationEn?: string;
  priority: 'Emergency' | 'High' | 'Medium' | 'Low';
  isUrgent: boolean;
  status: DeliveryStatus;
  createdAt: string;
  acknowledgedAt: string | null;
  acknowledgedBy?: string;
  ackNote?: string;
}

function maskPhoneTail(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length <= 4) return '••••';
  return `••••${digits.slice(-4)}`;
}

function sanitizeText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLen);
}

export function buildVoiceBroadcastSmsBody(params: {
  broadcastId: string;
  title?: string;
  transcriptTe: string;
  translationEn?: string;
  priority: 'Emergency' | 'High' | 'Medium' | 'Low';
  senderName?: string;
}): string {
  const isUrgent = params.priority === 'Emergency';
  const titleLine = params.title ? ` (${params.title})` : '';
  const headerTe = isUrgent
    ? `అత్యవసర సర్పంచ్ వాయిస్ అలర్ట్${titleLine}`
    : `సర్పంచ్ వాయిస్ అలర్ట్${titleLine}`;
  const headerEn = isUrgent
    ? 'URGENT SARPANCH VOICE ALERT'
    : 'SARPANCH VOICE ALERT';

  return [
    `కొకనారాయణపాలెం గ్రామ పంచాయతీ`,
    headerTe,
    `---`,
    params.transcriptTe,
    params.translationEn ? `\nEN: ${params.translationEn}` : '',
    `---`,
    `${headerEn} [${params.priority.toUpperCase()}]`,
    params.senderName ? `From: ${params.senderName} | ID: ${params.broadcastId}` : `ID: ${params.broadcastId}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export async function dispatchWardBroadcastSms(
  params: {
    wards: number[];
    title?: string;
    transcriptTe: string;
    translationEn?: string;
    priority: 'Emergency' | 'High' | 'Medium' | 'Low';
    senderName: string;
  },
  options?: { idToken?: string }
): Promise<WardBroadcastOutcome> {
  const uniqueWards = Array.from(
    new Set(
      (Array.isArray(params.wards) ? params.wards : [])
        .map((w) => Number(w))
        .filter((w) => Number.isInteger(w) && w >= 1 && w <= 8)
    )
  ).sort((a, b) => a - b);

  if (uniqueWards.length === 0) {
    throw new Error('Select at least one ward (1–8) to broadcast.');
  }

  const transcriptTe = sanitizeText(params.transcriptTe, 1000);
  if (transcriptTe.length < 3) {
    throw new Error('Telugu voice-alert transcript must be at least 3 characters.');
  }

  const translationEn = sanitizeText(params.translationEn, 1000);
  const title = sanitizeText(params.title, 80);
  const senderName = sanitizeText(params.senderName, 100) || 'Sarpanch';
  const priority: 'Emergency' | 'High' | 'Medium' | 'Low' =
    ['Emergency', 'High', 'Medium', 'Low'].includes(params.priority) ? params.priority : 'High';
  const isUrgent = priority === 'Emergency';

  const broadcastId = `BCAST-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const createdAt = new Date().toISOString();
  const messageBody = buildVoiceBroadcastSmsBody({
    broadcastId,
    title,
    transcriptTe,
    translationEn,
    priority,
    senderName,
  });

  const recipients: WardBroadcastRecipientResult[] = [];

  for (const wNum of uniqueWards) {
    const wc = store.contacts.wards.find((w) => Number(w.ward) === wNum);
    const logId = makeLogId('WRD');
    const dedupeKey = `${broadcastId}::VOICE_BROADCAST::ward_member::W${wNum}`;
    const entry: NotificationLogEntry = {
      logId,
      dedupeKey,
      complaintId: broadcastId,
      eventType: 'VOICE_BROADCAST',
      recipientType: 'ward_member',
      recipientName: wc?.name || `Ward ${wNum} Member`,
      recipientWard: wNum,
      complaintWard: wNum,
      toPhone: wc?.phone || '',
      isUrgent,
      priority,
      statusLabel: title || 'Voice Broadcast',
      category: 'Voice Alert Broadcast',
      location: `Ward ${wNum}, Kokanarayanapalem`,
      summary: translationEn || transcriptTe.slice(0, 180),
      messageBody,
      channel: 'sms',
      status: 'queued',
      providerStatus: 'awaiting_credentials',
      whatsappStatus: 'queued',
      whatsappProviderStatus: 'awaiting_credentials',
      attempts: 0,
      maxAttempts: MAX_AUTO_ATTEMPTS,
      createdAt,
      updatedAt: createdAt,
    };

    if (!wc) {
      entry.status = 'failed';
      entry.providerStatus = 'missing_phone';
      entry.whatsappStatus = 'failed';
      entry.whatsappProviderStatus = 'missing_phone';
      entry.errorMessage = `No contact entry configured for Ward ${wNum}.`;
    } else if (!wc.active) {
      entry.status = 'failed';
      entry.providerStatus = 'inactive_recipient';
      entry.whatsappStatus = 'failed';
      entry.whatsappProviderStatus = 'inactive_recipient';
      entry.errorMessage = `Ward ${wNum} Member alerts are paused by admin.`;
    } else {
      await Promise.all([sendViaTwilio(entry), sendViaWhatsApp(entry)]);
    }

    store.wardMemberLogs.unshift(entry);
    store.dedupeKeys[dedupeKey] = entry.logId;
    void mirrorLogToFirestore(entry, options?.idToken);

    recipients.push({
      logId: entry.logId,
      ward: wNum,
      wardNameEn: wc?.wardNameEn || `Ward ${wNum}`,
      wardNameTe: wc?.wardNameTe || `వార్డు ${wNum}`,
      recipientName: entry.recipientName,
      maskedPhone: maskPhoneTail(entry.toPhone),
      status: entry.status,
      providerStatus: entry.providerStatus,
      whatsappStatus: entry.whatsappStatus,
      errorMessage: entry.errorMessage,
    });
  }

  saveStore(store);

  return {
    broadcastId,
    createdAt,
    title: title || (isUrgent ? 'Emergency Voice Alert' : 'Ward Voice Alert'),
    transcriptTe,
    translationEn: translationEn || undefined,
    priority,
    isUrgent,
    targetWards: uniqueWards,
    senderName,
    messageBody,
    recipients,
    summary: {
      total: recipients.length,
      sent: recipients.filter((r) => r.status === 'sent').length,
      queued: recipients.filter((r) => r.status === 'queued').length,
      delivered: recipients.filter((r) => r.status === 'delivered').length,
      failed: recipients.filter((r) => r.status === 'failed').length,
      acknowledged: recipients.filter((r) => Boolean(r.acknowledgedAt)).length,
    },
    twilioConfigured: isTwilioConfigured(),
    whatsappConfigured: isWhatsAppConfigured(),
  };
}

export function getRecentBroadcasts(limit = 20): WardBroadcastOutcome[] {
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
  const groups = new Map<string, NotificationLogEntry[]>();

  for (const log of store.wardMemberLogs) {
    if (log.eventType !== 'VOICE_BROADCAST') continue;
    const list = groups.get(log.complaintId) || [];
    list.push(log);
    groups.set(log.complaintId, list);
  }

  return Array.from(groups.entries())
    .slice(0, safeLimit)
    .map(([broadcastId, logs]) => {
      const sorted = [...logs].sort((a, b) => a.recipientWard - b.recipientWard);
      const head = sorted[0];
      const parts = head.messageBody.split('---');
      const transcriptTe = (parts[1] || head.summary || '').split('\nEN:')[0].trim();
      const enMatch = (parts[1] || '').split('\nEN:')[1];
      const translationEn = enMatch ? enMatch.trim() : undefined;
      const recipients: WardBroadcastRecipientResult[] = sorted.map((entry) => {
        const wc = store.contacts.wards.find((w) => Number(w.ward) === entry.recipientWard);
        return {
          logId: entry.logId,
          ward: entry.recipientWard,
          wardNameEn: wc?.wardNameEn || `Ward ${entry.recipientWard}`,
          wardNameTe: wc?.wardNameTe || `వార్డు ${entry.recipientWard}`,
          recipientName: entry.recipientName,
          maskedPhone: maskPhoneTail(entry.toPhone),
          status: entry.status,
          providerStatus: entry.providerStatus,
          whatsappStatus: entry.whatsappStatus,
          errorMessage: entry.errorMessage,
          acknowledgedAt: entry.acknowledgedAt || null,
          acknowledgedBy: entry.acknowledgedBy,
          ackNote: entry.ackNote,
        };
      });

      return {
        broadcastId,
        createdAt: head.createdAt,
        title: head.statusLabel || 'Voice Broadcast',
        transcriptTe,
        translationEn,
        priority: head.priority,
        isUrgent: head.isUrgent,
        targetWards: recipients.map((r) => r.ward),
        senderName: 'Sarpanch',
        messageBody: head.messageBody,
        recipients,
        summary: {
          total: recipients.length,
          sent: recipients.filter((r) => r.status === 'sent').length,
          queued: recipients.filter((r) => r.status === 'queued').length,
          delivered: recipients.filter((r) => r.status === 'delivered').length,
          failed: recipients.filter((r) => r.status === 'failed').length,
          acknowledged: recipients.filter((r) => Boolean(r.acknowledgedAt)).length,
        },
        twilioConfigured: isTwilioConfigured(),
        whatsappConfigured: isWhatsAppConfigured(),
      };
    });
}

export function getWardMemberBroadcasts(wardNum: number, limit = 25): WardBroadcastInboxItem[] {
  const safeWard = Number(wardNum);
  if (!Number.isInteger(safeWard) || safeWard < 1 || safeWard > 8) return [];
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 25));

  return store.wardMemberLogs
    .filter((entry) => entry.eventType === 'VOICE_BROADCAST' && Number(entry.recipientWard) === safeWard)
    .slice(0, safeLimit)
    .map((entry) => {
      const parts = entry.messageBody.split('---');
      const transcriptTe = (parts[1] || entry.summary || '').split('\nEN:')[0].trim();
      const enMatch = (parts[1] || '').split('\nEN:')[1];
      const translationEn = enMatch ? enMatch.trim() : undefined;
      return {
        logId: entry.logId,
        broadcastId: entry.complaintId,
        ward: entry.recipientWard,
        title: entry.statusLabel || 'Voice Broadcast',
        transcriptTe,
        translationEn,
        priority: entry.priority,
        isUrgent: entry.isUrgent,
        status: entry.status,
        createdAt: entry.createdAt,
        acknowledgedAt: entry.acknowledgedAt || null,
        acknowledgedBy: entry.acknowledgedBy,
        ackNote: entry.ackNote,
      };
    });
}

export function acknowledgeWardBroadcast(params: {
  broadcastId: string;
  ward: number;
  actorName: string;
  ackNote?: string;
}): WardBroadcastInboxItem | null {
  const safeWard = Number(params.ward);
  const safeId = sanitizeText(params.broadcastId, 80);
  if (!safeId || !Number.isInteger(safeWard) || safeWard < 1 || safeWard > 8) return null;

  const entry = store.wardMemberLogs.find(
    (l) =>
      l.eventType === 'VOICE_BROADCAST' &&
      l.complaintId === safeId &&
      Number(l.recipientWard) === safeWard
  );
  if (!entry) return null;

  const nowIso = new Date().toISOString();
  entry.acknowledgedAt = entry.acknowledgedAt || nowIso;
  entry.acknowledgedBy = sanitizeText(params.actorName, 120) || `Ward ${safeWard} Member`;
  if (params.ackNote !== undefined) {
    entry.ackNote = sanitizeText(params.ackNote, 240);
  }
  entry.updatedAt = nowIso;
  saveStore(store);

  const parts = entry.messageBody.split('---');
  const transcriptTe = (parts[1] || entry.summary || '').split('\nEN:')[0].trim();
  const enMatch = (parts[1] || '').split('\nEN:')[1];
  return {
    logId: entry.logId,
    broadcastId: entry.complaintId,
    ward: entry.recipientWard,
    title: entry.statusLabel || 'Voice Broadcast',
    transcriptTe,
    translationEn: enMatch ? enMatch.trim() : undefined,
    priority: entry.priority,
    isUrgent: entry.isUrgent,
    status: entry.status,
    createdAt: entry.createdAt,
    acknowledgedAt: entry.acknowledgedAt || null,
    acknowledgedBy: entry.acknowledgedBy,
    ackNote: entry.ackNote,
  };
}


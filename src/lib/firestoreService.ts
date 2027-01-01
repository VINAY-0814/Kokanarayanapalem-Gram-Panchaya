import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type { Lang, SmartUserRole, Ward } from '../types/portal';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  getOfficialWardMember,
  OFFICIAL_SARPANCH,
} from '../data/officialRepresentatives';
import {
  getCategoryLabel,
  getStatusLabel,
  randomWardCoordinates,
  type ComplaintPriority,
  type ComplaintStatus,
} from './smartData';
import { dispatchComplaintSmsEvent } from './smartApi';

import {
  ALLOWED_STATUS_TRANSITIONS,
  isAccountActive,
} from './rbac';

export interface SmartUserProfile {
  uid: string;
  displayName: string;
  role: SmartUserRole;
  ward: number;
  preferredLang: Lang;
  isActive?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SmartComplaint {
  complaintId: string;
  reporterUid: string;
  reporterName: string;
  isAnonymous: boolean;
  ward: number;
  category: string;
  priority: ComplaintPriority;
  status: ComplaintStatus;
  originalLang: Lang;
  descriptionTe: string;
  descriptionEn: string;
  audioMediaId?: string;
  audioUrl?: string;
  audioMimeType?: string;
  audioDurationSec?: number;
  photoMediaIds?: string[];
  photoUrls?: string[];
  videoMediaId?: string;
  videoUrl?: string;
  afterPhotoMediaId?: string;
  afterPhotoUrl?: string;
  assignedWardMemberName?: string;
  assignedStaffName?: string;
  resolutionNoteTe?: string;
  resolutionNoteEn?: string;
  rejectionReason?: string;
  mapX?: number;
  mapY?: number;
  slaHours?: number;
  lastEscalatedMs?: number;
  escalated: boolean;
  escalatedCount: number;
  dateLabel?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export function getPublicReporterLabel(
  complaint: SmartComplaint,
  viewer: SmartUserProfile | null,
  lang: Lang
): string {
  if (complaint.isAnonymous) {
    return lang === 'te' ? 'అనామక పౌరుడు' : 'Anonymous Citizen';
  }
  const canViewFull =
    viewer &&
    (viewer.uid === complaint.reporterUid ||
      ['admin', 'sarpanch', 'secretary'].includes(viewer.role) ||
      (viewer.role === 'ward_member' && viewer.ward === complaint.ward));
  if (canViewFull) return complaint.reporterName;
  return lang === 'te'
    ? `ధృవీకరించిన పౌరుడు (వార్డు ${complaint.ward})`
    : `Verified Citizen (W${complaint.ward})`;
}

export function maskPhoneNumber(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  return `••••••${digits.slice(-4)}`;
}

export function maskRationId(ration: string): string {
  const clean = (ration || '').trim();
  if (clean.length <= 4) return '••••';
  return `${clean.slice(0, 3)}••••${clean.slice(-2)}`;
}

export interface ComplaintHistoryEntry {
  id: string;
  status: string;
  noteTe?: string;
  noteEn?: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  audioMediaId?: string;
  createdAt?: Timestamp;
}

export interface SmartNotification {
  id: string;
  recipientUid: string;
  recipientRole: SmartUserRole;
  recipientWard: number;
  complaintId?: string;
  titleTe: string;
  titleEn: string;
  bodyTe: string;
  bodyEn: string;
  priority: ComplaintPriority;
  read: boolean;
  createdByUid: string;
  createdAt?: Timestamp;
}

export interface SmartAnnouncement {
  id: string;
  titleTe: string;
  titleEn: string;
  bodyTe: string;
  bodyEn: string;
  audioMediaId?: string;
  priority: 'normal' | 'urgent';
  ward: number;
  postedByUid: string;
  postedByName: string;
  createdAt?: Timestamp;
}

export interface SmartPoll {
  id: string;
  questionTe: string;
  questionEn: string;
  options: string[];
  voteCounts: number[];
  active: boolean;
  ward: number;
  createdByUid: string;
  createdAt?: Timestamp;
}

export interface SmartFeedback {
  id: string;
  complaintId: string;
  reporterUid: string;
  stars: number;
  sentiment: 'happy' | 'neutral' | 'unhappy';
  comment?: string;
  voiceMediaId?: string;
  reopenRequested: boolean;
  createdAt?: Timestamp;
}

export interface SmartAuditLog {
  id: string;
  action: string;
  targetId: string;
  actorUid: string;
  actorRole: string;
  summary: string;
  createdAt?: Timestamp;
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export function isComplaintOverdue(c: SmartComplaint): boolean {
  if (c.status === 'Resolved' || c.status === 'Closed' || c.status === 'Rejected') return false;
  if (!c.createdAt || typeof c.createdAt.toMillis !== 'function') return false;
  const slaMs = (c.slaHours || 72) * 3600 * 1000;
  return Date.now() - c.createdAt.toMillis() > slaMs;
}

const inflightProfileEnsures = new Map<string, Promise<SmartUserProfile>>();

export async function ensureUserProfile(
  fbUser: User,
  preferredLang: Lang,
  wardOverride?: number
): Promise<SmartUserProfile> {
  const existingPromise = inflightProfileEnsures.get(fbUser.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async (): Promise<SmartUserProfile> => {
    const ref = doc(db, 'users', fbUser.uid);
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        return snap.data() as SmartUserProfile;
      }

      const isBootAdmin =
        fbUser.emailVerified && fbUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
      const initialRole: SmartUserRole = isBootAdmin ? 'admin' : 'citizen';

      const phoneDigits = (fbUser.phoneNumber || '').replace(/\D/g, '');
      const fallbackDisplay =
        fbUser.displayName ||
        fbUser.email?.split('@')[0] ||
        (phoneDigits.length >= 4 ? `Citizen ${phoneDigits.slice(-4)}` : 'Citizen');

      const profilePayload = {
        uid: fbUser.uid,
        displayName: fallbackDisplay.slice(0, 120),
        role: initialRole,
        ward: wardOverride ?? 0,
        preferredLang,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(ref, profilePayload);
      } catch (writeErr) {
        // Another tab/listener may have just created users/{uid}; re-read before failing.
        const retrySnap = await getDoc(ref).catch(() => null);
        if (retrySnap && retrySnap.exists()) {
          return retrySnap.data() as SmartUserProfile;
        }
        throw writeErr;
      }

      // Save private email / phone doc isolated in users_private with normalized lookup keys
      try {
        const normalizedEmail = fbUser.email ? fbUser.email.trim().toLowerCase().slice(0, 160) : '';
        const last10Phone = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : phoneDigits;
        await setDoc(
          doc(db, 'users_private', fbUser.uid),
          {
            uid: fbUser.uid,
            ...(fbUser.email ? { email: fbUser.email.slice(0, 160), emailLower: normalizedEmail } : {}),
            ...(fbUser.phoneNumber ? { phone: fbUser.phoneNumber.slice(0, 20), phoneDigits: last10Phone } : {}),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch {
        // non-fatal
      }

      return {
        uid: fbUser.uid,
        displayName: profilePayload.displayName,
        role: initialRole,
        ward: profilePayload.ward,
        preferredLang,
        isActive: true,
      };
    } catch (err) {
      throw handleFirestoreError(err, OperationType.WRITE, `users/${fbUser.uid}`);
    }
  })();

  inflightProfileEnsures.set(fbUser.uid, run);
  try {
    return await run;
  } finally {
    inflightProfileEnsures.delete(fbUser.uid);
  }
}

export async function updateMyProfile(
  uid: string,
  patch: Partial<Pick<SmartUserProfile, 'displayName' | 'ward' | 'preferredLang'>>,
  phone?: string,
  address?: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
    if (phone !== undefined || address !== undefined) {
      await setDoc(
        doc(db, 'users_private', uid),
        {
          uid,
          ...(phone !== undefined ? { phone: phone.slice(0, 20) } : {}),
          ...(address !== undefined ? { address: address.slice(0, 300) } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function adminUpdateUserRole(
  targetUid: string,
  role: SmartUserRole,
  ward: number,
  actorUid: string,
  actorRole: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      role,
      ward,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'auditLogs', makeId('AUD')), {
      action: 'UPDATE_USER_ROLE',
      targetId: targetUid,
      actorUid,
      actorRole,
      summary: `Updated role to ${role} (Ward ${ward})`,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminSetUserActive(
  targetUid: string,
  isActive: boolean,
  actorUid: string,
  actorRole: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      isActive,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'auditLogs', makeId('AUD')), {
      action: isActive ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
      targetId: targetUid,
      actorUid,
      actorRole,
      summary: isActive ? `Reactivated user account` : `Deactivated user account`,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminCreateOfficialProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  role: SmartUserRole;
  ward: number;
  preferredLang: Lang;
  actorUid: string;
  actorRole: string;
}): Promise<SmartUserProfile> {
  const cleanName = params.displayName.trim().slice(0, 120) || 'Official';
  const cleanEmail = params.email.trim().toLowerCase().slice(0, 160);
  const wardNum = params.role === 'ward_member' ? Math.max(1, Math.min(8, Math.round(params.ward))) : 0;

  try {
    await setDoc(doc(db, 'users', params.uid), {
      uid: params.uid,
      displayName: cleanName,
      role: params.role,
      ward: wardNum,
      preferredLang: params.preferredLang,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'users_private', params.uid), {
      uid: params.uid,
      email: cleanEmail,
      emailLower: cleanEmail,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'auditLogs', makeId('AUD')), {
      action: 'CREATE_OFFICIAL_ACCOUNT',
      targetId: params.uid,
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      summary: `Created ${params.role} account for ${cleanName}${wardNum ? ` (Ward ${wardNum})` : ''}`,
      createdAt: serverTimestamp(),
    });
    return {
      uid: params.uid,
      displayName: cleanName,
      role: params.role,
      ward: wardNum,
      preferredLang: params.preferredLang,
      isActive: true,
    };
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `users/${params.uid}`);
  }
}

export async function adminGetUserEmail(targetUid: string): Promise<string | null> {
  try {
    const snap = await getDoc(doc(db, 'users_private', targetUid));
    if (!snap.exists()) return null;
    const data = snap.data() as { email?: string };
    return data.email ? String(data.email).trim() : null;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.GET, `users_private/${targetUid}`);
  }
}

export async function submitRoutedComplaint(params: {
  user: SmartUserProfile;
  ward: number;
  wardList: Ward[];
  category: string;
  priority: ComplaintPriority;
  slaHours: number;
  originalLang: Lang;
  descriptionTe: string;
  descriptionEn: string;
  isAnonymous: boolean;
  phone?: string;
  exactLandmark?: string;
  audioMediaId?: string;
  audioUrl?: string;
  audioMimeType?: string;
  audioDurationSec?: number;
  photoMediaIds?: string[];
  photoUrls?: string[];
  videoMediaId?: string;
  videoUrl?: string;
}): Promise<{
  complaintId: string;
  channelResults?: Record<string, { status: string; detail?: string }>;
}> {
  const complaintId = `KNP-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 899999)}`;
  const officialMember = getOfficialWardMember(params.ward);
  const wardInfo = params.wardList.find((w) => w.id === params.ward);
  const memberEn = officialMember?.fullName || wardInfo?.member || `Ward ${params.ward} Member`;
  const memberTe = officialMember?.fullNameTe || wardInfo?.memberTe || `వార్డు ${params.ward} సభ్యులు`;
  const wardMemberName = `${memberEn} (${memberTe})`;
  const { mapX, mapY } = randomWardCoordinates(params.ward);
  const dateLabel = new Date().toISOString().slice(0, 10);

  const complaintPayload: Record<string, unknown> = {
    complaintId,
    reporterUid: params.user.uid,
    reporterName: params.isAnonymous ? 'Anonymous Citizen / అనామక పౌరుడు' : params.user.displayName.slice(0, 120),
    isAnonymous: params.isAnonymous,
    ward: params.ward,
    category: params.category.slice(0, 80),
    priority: params.priority,
    status: 'Submitted',
    originalLang: params.originalLang,
    descriptionTe: params.descriptionTe.slice(0, 2000),
    descriptionEn: params.descriptionEn.slice(0, 2000),
    assignedWardMemberName: wardMemberName.slice(0, 120),
    mapX,
    mapY,
    slaHours: Math.max(1, Math.min(720, Math.round(params.slaHours || 72))),
    escalated: false,
    escalatedCount: 0,
    dateLabel,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.audioMediaId) complaintPayload.audioMediaId = params.audioMediaId;
  if (params.audioUrl) complaintPayload.audioUrl = params.audioUrl.slice(0, 1000);
  if (params.audioMimeType) complaintPayload.audioMimeType = params.audioMimeType;
  if (typeof params.audioDurationSec === 'number') complaintPayload.audioDurationSec = Math.min(600, Math.max(0, params.audioDurationSec));
  if (params.photoMediaIds && params.photoMediaIds.length > 0) complaintPayload.photoMediaIds = params.photoMediaIds.slice(0, 4);
  if (params.photoUrls && params.photoUrls.length > 0) complaintPayload.photoUrls = params.photoUrls.slice(0, 4);
  if (params.videoMediaId) complaintPayload.videoMediaId = params.videoMediaId;
  if (params.videoUrl) complaintPayload.videoUrl = params.videoUrl.slice(0, 1000);

  const batch = writeBatch(db);
  batch.set(doc(db, 'complaints', complaintId), complaintPayload);

  // Isolated PII doc for authorized routing only
  if (!params.isAnonymous && (params.phone || params.exactLandmark)) {
    const piiPayload: Record<string, unknown> = {
      complaintId,
      reporterUid: params.user.uid,
      ward: params.ward,
      createdAt: serverTimestamp(),
    };
    if (params.phone) piiPayload.phone = params.phone.slice(0, 20);
    if (params.exactLandmark) piiPayload.exactLandmark = params.exactLandmark.slice(0, 300);
    batch.set(doc(db, 'complaints_private', complaintId), piiPayload);
  }

  // Initial status history entry
  batch.set(doc(db, 'complaints', complaintId, 'history', makeId('HIS')), {
    status: 'Submitted',
    noteTe: `వార్డు ${params.ward} సభ్యులు ${memberTe} మరియు సర్పంచ్ ${OFFICIAL_SARPANCH.fullNameTe} కు స్వయంచాలకంగా పంపబడింది.`,
    noteEn: `Automatically routed to ${memberEn} (Ward ${params.ward} Member) and Sarpanch ${OFFICIAL_SARPANCH.fullName}.`,
    actorUid: params.user.uid,
    actorName: params.isAnonymous ? 'Anonymous' : params.user.displayName,
    actorRole: params.user.role,
    ...(params.audioMediaId ? { audioMediaId: params.audioMediaId } : {}),
    createdAt: serverTimestamp(),
  });

  const catTe = getCategoryLabel(params.category, 'te');
  const catEn = getCategoryLabel(params.category, 'en');

  // Notification 1: Exact Ward Member ONLY (no other ward!)
  batch.set(doc(db, 'notifications', makeId('NTF')), {
    recipientUid: `ward_${params.ward}`,
    recipientRole: 'ward_member',
    recipientWard: params.ward,
    complaintId,
    titleTe: `${memberTe} — వార్డు ${params.ward} కొత్త ఫిర్యాదు (${complaintId})`,
    titleEn: `${memberEn} — New Ward ${params.ward} Complaint (${complaintId})`,
    bodyTe: `మీ వార్డులో కొత్త ${catTe} ఫిర్యాదు నమోదైంది. దయచేసి పరిశీలించండి.`,
    bodyEn: `A new ${catEn} complaint in Ward ${params.ward} has been assigned to you (${memberEn}). Please review it.`,
    priority: params.priority,
    read: false,
    createdByUid: params.user.uid,
    createdAt: serverTimestamp(),
  });

  // Notification 2: Sarpanch (simultaneous alert for every ward)
  batch.set(doc(db, 'notifications', makeId('NTF')), {
    recipientUid: 'role_sarpanch',
    recipientRole: 'sarpanch',
    recipientWard: params.ward,
    complaintId,
    titleTe:
      params.priority === 'Emergency'
        ? `🚨 అత్యవసర ఫిర్యాదు - వార్డు ${params.ward} (${OFFICIAL_SARPANCH.fullNameTe})`
        : `కొత్త ఫిర్యాదు - వార్డు ${params.ward} (${OFFICIAL_SARPANCH.fullNameTe})`,
    titleEn:
      params.priority === 'Emergency'
        ? `🚨 Emergency Complaint - Ward ${params.ward}`
        : `New Complaint - Ward ${params.ward}`,
    bodyTe: `${catTe} ఫిర్యాదు (${complaintId}) వార్డు ${params.ward} సభ్యులు ${memberTe} కు కేటాయించబడింది.`,
    bodyEn: `${catEn} complaint (${complaintId}) routed to ${memberEn} (Ward ${params.ward} Member) and Sarpanch ${OFFICIAL_SARPANCH.fullName}.`,
    priority: params.priority,
    read: false,
    createdByUid: params.user.uid,
    createdAt: serverTimestamp(),
  });

  // Notification 3: Complainant confirmation
  batch.set(doc(db, 'notifications', makeId('NTF')), {
    recipientUid: params.user.uid,
    recipientRole: 'citizen',
    recipientWard: params.ward,
    complaintId,
    titleTe: `మీ ఫిర్యాదు నమోదైంది: ${complaintId}`,
    titleEn: `Complaint Registered: ${complaintId}`,
    bodyTe: `మీ ${catTe} ఫిర్యాదు వార్డు ${params.ward} సభ్యులు ${memberTe} మరియు సర్పంచ్ ${OFFICIAL_SARPANCH.fullNameTe} కు పంపబడింది.`,
    bodyEn: `Your ${catEn} complaint has been routed to ${memberEn} (Ward ${params.ward} Member) and Sarpanch ${OFFICIAL_SARPANCH.fullName}.`,
    priority: params.priority,
    read: false,
    createdByUid: params.user.uid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, `complaints/${complaintId}`);
  }

  // Authoritative backend SMS routing AFTER complaint is saved in Firestore
  let channelResults: Record<string, { status: string; detail?: string }> | undefined;
  try {
    const isUrgent = params.priority === 'Emergency';
    const smsOutcome = await dispatchComplaintSmsEvent({
      complaintId,
      eventType: isUrgent ? 'URGENT_ALERT' : 'COMPLAINT_SUBMITTED',
      ward: params.ward,
      category: params.category,
      priority: params.priority,
      status: 'Submitted',
      location: params.isAnonymous
        ? `Ward ${params.ward}, Kokanarayanapalem`
        : params.exactLandmark || `Ward ${params.ward}, Kokanarayanapalem`,
      summary: params.descriptionEn || params.descriptionTe,
      summaryTe: params.descriptionTe,
      citizenPhone: params.isAnonymous ? undefined : params.phone,
      isUrgent,
    });
    if (smsOutcome.ok) {
      channelResults = {
        sms_sarpanch: { status: smsOutcome.sarpanchStatus || 'queued' },
        sms_ward: { status: smsOutcome.wardMemberStatus || 'queued' },
        ...(smsOutcome.citizenStatus ? { sms_citizen: { status: smsOutcome.citizenStatus } } : {}),
        ...(smsOutcome.duplicateOfComplaintId
          ? { duplicate_check: { status: 'suppressed', detail: smsOutcome.duplicateOfComplaintId } }
          : {}),
      };
    }
  } catch {
    // ignore backend SMS dispatch failure; complaint is safely persisted
  }

  return { complaintId, channelResults };
}

export async function updateComplaintStatus(params: {
  complaint: SmartComplaint;
  actor: SmartUserProfile;
  newStatus: ComplaintStatus;
  noteTe: string;
  noteEn: string;
  assignedStaffName?: string;
  rejectionReason?: string;
  afterPhotoMediaId?: string;
  afterPhotoUrl?: string;
  voiceNoteMediaId?: string;
}): Promise<void> {
  const { complaint, actor, newStatus } = params;
  if (!isAccountActive(actor)) {
    throw new Error('This account has been deactivated.');
  }
  const isOfficial = ['admin', 'sarpanch', 'secretary'].includes(actor.role);
  const isSarpanchOrAdmin = actor.role === 'admin' || actor.role === 'sarpanch';
  if (newStatus !== complaint.status) {
    const allowed = ALLOWED_STATUS_TRANSITIONS[complaint.status] || [];
    if (!allowed.includes(newStatus) && !isSarpanchOrAdmin) {
      throw new Error(`Invalid status transition from "${complaint.status}" to "${newStatus}".`);
    }
  }
  const patch: Record<string, unknown> = {
    status: newStatus,
    updatedAt: serverTimestamp(),
  };

  if (params.noteTe) patch.resolutionNoteTe = params.noteTe.slice(0, 1000);
  if (params.noteEn) patch.resolutionNoteEn = params.noteEn.slice(0, 1000);
  if (params.assignedStaffName !== undefined) patch.assignedStaffName = params.assignedStaffName.slice(0, 120);
  if (params.rejectionReason !== undefined) patch.rejectionReason = params.rejectionReason.slice(0, 500);
  if (params.afterPhotoMediaId) patch.afterPhotoMediaId = params.afterPhotoMediaId;
  if (params.afterPhotoUrl) patch.afterPhotoUrl = params.afterPhotoUrl.slice(0, 1000);

  const batch = writeBatch(db);
  batch.update(doc(db, 'complaints', complaint.complaintId), patch);

  batch.set(doc(db, 'complaints', complaint.complaintId, 'history', makeId('HIS')), {
    status: newStatus,
    noteTe: (params.noteTe || `స్థితి "${getStatusLabel(newStatus, 'te')}" గా మార్చబడింది.`).slice(0, 600),
    noteEn: (params.noteEn || `Status updated to "${getStatusLabel(newStatus, 'en')}".`).slice(0, 600),
    actorUid: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    ...(params.voiceNoteMediaId ? { audioMediaId: params.voiceNoteMediaId } : {}),
    createdAt: serverTimestamp(),
  });

  // Always notify the citizen (unless citizen is the actor)
  if (actor.uid !== complaint.reporterUid) {
    batch.set(doc(db, 'notifications', makeId('NTF')), {
      recipientUid: complaint.reporterUid,
      recipientRole: 'citizen',
      recipientWard: complaint.ward,
      complaintId: complaint.complaintId,
      titleTe: `ఫిర్యాదు నవీకరణ: ${complaint.complaintId}`,
      titleEn: `Complaint Update: ${complaint.complaintId}`,
      bodyTe: `మీ ఫిర్యాదు స్థితి "${getStatusLabel(newStatus, 'te')}" గా మారింది.`,
      bodyEn: `Your complaint status is now "${getStatusLabel(newStatus, 'en')}".`,
      priority: complaint.priority,
      read: false,
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
    });
  }

  // Deduplicated routing: avoid echoing notifications back to the role performing the action
  const isImportantTransition =
    newStatus !== complaint.status || Boolean(params.assignedStaffName && params.assignedStaffName !== complaint.assignedStaffName);

  if (isImportantTransition) {
    const staffNoteEn = params.assignedStaffName ? ` (Staff: ${params.assignedStaffName})` : '';
    const staffNoteTe = params.assignedStaffName ? ` (సిబ్బంది: ${params.assignedStaffName})` : '';

    if (actor.role !== 'sarpanch') {
      batch.set(doc(db, 'notifications', makeId('NTF')), {
        recipientUid: 'role_sarpanch',
        recipientRole: 'sarpanch',
        recipientWard: complaint.ward,
        complaintId: complaint.complaintId,
        titleTe: `ఫిర్యాదు స్థితి: ${getStatusLabel(newStatus, 'te')} - వార్డు ${complaint.ward}`,
        titleEn: `Status ${newStatus} - Ward ${complaint.ward} (${complaint.complaintId})`,
        bodyTe: `${complaint.complaintId} (${getCategoryLabel(complaint.category, 'te')}) స్థితి "${getStatusLabel(newStatus, 'te')}" గా నవీకరించబడింది${staffNoteTe}.`,
        bodyEn: `${complaint.complaintId} (${getCategoryLabel(complaint.category, 'en')}) moved to "${newStatus}"${staffNoteEn}.`,
        priority: complaint.priority,
        read: false,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
      });
    }

    const isSameWardActor = actor.role === 'ward_member' && actor.ward === complaint.ward;
    if (!isSameWardActor) {
      batch.set(doc(db, 'notifications', makeId('NTF')), {
        recipientUid: `ward_${complaint.ward}`,
        recipientRole: 'ward_member',
        recipientWard: complaint.ward,
        complaintId: complaint.complaintId,
        titleTe: `వార్డు ${complaint.ward} నవీకరణ: ${getStatusLabel(newStatus, 'te')}`,
        titleEn: `Ward ${complaint.ward} Update: ${newStatus} (${complaint.complaintId})`,
        bodyTe: `${complaint.complaintId} (${getCategoryLabel(complaint.category, 'te')}) స్థితి "${getStatusLabel(newStatus, 'te')}" గా మారింది${staffNoteTe}.`,
        bodyEn: `${complaint.complaintId} (${getCategoryLabel(complaint.category, 'en')}) moved to "${newStatus}"${staffNoteEn}.`,
        priority: complaint.priority,
        read: false,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
      });
    }
  }

  if (isOfficial || newStatus === 'Resolved' || newStatus === 'Rejected') {
    batch.set(doc(db, 'auditLogs', makeId('AUD')), {
      action: 'UPDATE_COMPLAINT_STATUS',
      targetId: complaint.complaintId,
      actorUid: actor.uid,
      actorRole: actor.role,
      summary: `Ward ${complaint.ward} complaint moved to ${newStatus}`,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `complaints/${complaint.complaintId}`);
  }

  // Trigger authoritative backend SMS alerts AFTER successful Firestore update
  if (isImportantTransition) {
    const eventType =
      newStatus === 'Resolved'
        ? 'RESOLVED'
        : newStatus === 'Assigned' || (params.assignedStaffName && params.assignedStaffName !== complaint.assignedStaffName)
          ? 'ASSIGNED'
          : 'STATUS_CHANGED';
    void dispatchComplaintSmsEvent({
      complaintId: complaint.complaintId,
      eventType,
      ward: complaint.ward,
      category: complaint.category,
      priority: complaint.priority,
      status: newStatus,
      previousStatus: complaint.status,
      location: `Ward ${complaint.ward}, Kokanarayanapalem`,
      summary: params.noteEn || complaint.descriptionEn || complaint.descriptionTe,
      summaryTe: params.noteTe || complaint.descriptionTe,
      assignedStaffName: params.assignedStaffName,
      isUrgent: complaint.priority === 'Emergency' && newStatus !== 'Resolved',
    }).catch(() => undefined);
  }
}

export async function escalateComplaint(
  complaint: SmartComplaint,
  actor: SmartUserProfile,
  reason: string
): Promise<void> {
  if (!isAccountActive(actor)) {
    throw new Error('This account has been deactivated.');
  }
  const batch = writeBatch(db);
  batch.update(doc(db, 'complaints', complaint.complaintId), {
    status: 'Escalated',
    escalated: true,
    escalatedCount: (complaint.escalatedCount || 0) + 1,
    lastEscalatedMs: Date.now(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'complaints', complaint.complaintId, 'history', makeId('HIS')), {
    status: 'Escalated',
    noteTe: `గడువు ముగిసిన ఫిర్యాదు ఉన్నతాధికారులకు పంపబడింది: ${reason}`,
    noteEn: `Complaint escalated to Sarpanch: ${reason}`,
    actorUid: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });
  if (!(actor.role === 'ward_member' && actor.ward === complaint.ward)) {
    batch.set(doc(db, 'notifications', makeId('NTF')), {
      recipientUid: `ward_${complaint.ward}`,
      recipientRole: 'ward_member',
      recipientWard: complaint.ward,
      complaintId: complaint.complaintId,
      titleTe: `⚠ గడువు ముగిసిన ఫిర్యాదు రిమైండర్ (${complaint.complaintId})`,
      titleEn: `⚠ Overdue Reminder (${complaint.complaintId})`,
      bodyTe: `వార్డు ${complaint.ward} లోని ఈ ఫిర్యాదు తక్షణమే పరిష్కరించాలి.`,
      bodyEn: `This complaint in Ward ${complaint.ward} requires urgent attention.`,
      priority: 'High',
      read: false,
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
    });
  }
  if (actor.role !== 'sarpanch') {
    batch.set(doc(db, 'notifications', makeId('NTF')), {
      recipientUid: 'role_sarpanch',
      recipientRole: 'sarpanch',
      recipientWard: complaint.ward,
      complaintId: complaint.complaintId,
      titleTe: `⚠ ఎస్కలేషన్: వార్డు ${complaint.ward} (${complaint.complaintId})`,
      titleEn: `⚠ Escalated: Ward ${complaint.ward} (${complaint.complaintId})`,
      bodyTe: reason.slice(0, 500),
      bodyEn: reason.slice(0, 500),
      priority: 'High',
      read: false,
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
    });
  }
  if (actor.uid !== complaint.reporterUid) {
    batch.set(doc(db, 'notifications', makeId('NTF')), {
      recipientUid: complaint.reporterUid,
      recipientRole: 'citizen',
      recipientWard: complaint.ward,
      complaintId: complaint.complaintId,
      titleTe: `మీ ఫిర్యాదు సర్పంచ్‌కు ఎస్కలేట్ చేయబడింది (${complaint.complaintId})`,
      titleEn: `Your Complaint Was Escalated (${complaint.complaintId})`,
      bodyTe: `తక్షణ పరిష్కారం కోసం ఈ ఫిర్యాదును ఉన్నతాధికారుల దృష్టికి తీసుకెళ్లాము.`,
      bodyEn: `Your complaint has been escalated to the Sarpanch for urgent review.`,
      priority: 'High',
      read: false,
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `complaints/${complaint.complaintId}`);
  }

  void dispatchComplaintSmsEvent({
    complaintId: complaint.complaintId,
    eventType: 'ESCALATED',
    ward: complaint.ward,
    category: complaint.category,
    priority: 'High',
    status: 'Escalated',
    location: `Ward ${complaint.ward}, Kokanarayanapalem`,
    summary: reason || complaint.descriptionEn || complaint.descriptionTe,
    summaryTe: complaint.descriptionTe,
    isUrgent: true,
  }).catch(() => undefined);
}

export async function reassignComplaintWard(params: {
  complaint: SmartComplaint;
  actor: SmartUserProfile;
  newWard: number;
  wardList: Ward[];
  assignedStaffName?: string;
  reason?: string;
}): Promise<void> {
  const { complaint, actor, newWard } = params;
  if (!['admin', 'sarpanch'].includes(actor.role)) {
    throw new Error('Only Sarpanch or Administrator can reassign a complaint ward.');
  }
  const officialMember = getOfficialWardMember(newWard);
  const wardInfo = params.wardList.find((w) => w.id === newWard);
  const memberEn = officialMember?.fullName || wardInfo?.member || `Ward ${newWard} Member`;
  const memberTe = officialMember?.fullNameTe || wardInfo?.memberTe || `వార్డు ${newWard} సభ్యులు`;
  const assignedWardMemberName = `${memberEn} (${memberTe})`.slice(0, 120);
  const noteEn = `Reassigned from Ward ${complaint.ward} to Ward ${newWard} (${memberEn})${params.reason ? `: ${params.reason}` : '.'}`;
  const noteTe = `వార్డు ${complaint.ward} నుండి వార్డు ${newWard} (${memberTe}) కు బదిలీ చేయబడింది${params.reason ? `: ${params.reason}` : '.'}`;

  const batch = writeBatch(db);
  batch.update(doc(db, 'complaints', complaint.complaintId), {
    ward: newWard,
    assignedWardMemberName,
    ...(params.assignedStaffName !== undefined
      ? { assignedStaffName: params.assignedStaffName.slice(0, 120) }
      : {}),
    status: complaint.status === 'Submitted' || complaint.status === 'Reopened' ? 'Assigned' : complaint.status,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'complaints', complaint.complaintId, 'history', makeId('HIS')), {
    status: complaint.status === 'Submitted' || complaint.status === 'Reopened' ? 'Assigned' : complaint.status,
    noteTe: noteTe.slice(0, 600),
    noteEn: noteEn.slice(0, 600),
    actorUid: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', makeId('NTF')), {
    recipientUid: `ward_${newWard}`,
    recipientRole: 'ward_member',
    recipientWard: newWard,
    complaintId: complaint.complaintId,
    titleTe: `వార్డు ${newWard} కు కేటాయించిన ఫిర్యాదు (${complaint.complaintId})`,
    titleEn: `Complaint Assigned to Ward ${newWard} (${complaint.complaintId})`,
    bodyTe: noteTe.slice(0, 500),
    bodyEn: noteEn.slice(0, 500),
    priority: complaint.priority,
    read: false,
    createdByUid: actor.uid,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', makeId('NTF')), {
    recipientUid: complaint.reporterUid,
    recipientRole: 'citizen',
    recipientWard: newWard,
    complaintId: complaint.complaintId,
    titleTe: `మీ ఫిర్యాదు వార్డు ${newWard} కు బదిలీ అయింది`,
    titleEn: `Your Complaint Was Reassigned to Ward ${newWard}`,
    bodyTe: noteTe.slice(0, 500),
    bodyEn: noteEn.slice(0, 500),
    priority: complaint.priority,
    read: false,
    createdByUid: actor.uid,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'auditLogs', makeId('AUD')), {
    action: 'REASSIGN_COMPLAINT_WARD',
    targetId: complaint.complaintId,
    actorUid: actor.uid,
    actorRole: actor.role,
    summary: `Reassigned ${complaint.complaintId} from Ward ${complaint.ward} to Ward ${newWard}`,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `complaints/${complaint.complaintId}`);
  }
}

export async function closeComplaintByCitizen(
  complaint: SmartComplaint,
  user: SmartUserProfile
): Promise<void> {
  if (complaint.reporterUid !== user.uid) {
    throw new Error('Only the complaint submitter can confirm and close this complaint.');
  }
  if (complaint.status !== 'Resolved') {
    throw new Error('Only resolved complaints can be closed by the citizen.');
  }
  const batch = writeBatch(db);
  batch.update(doc(db, 'complaints', complaint.complaintId), {
    status: 'Closed',
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'complaints', complaint.complaintId, 'history', makeId('HIS')), {
    status: 'Closed',
    noteTe: 'సమస్య పరిష్కారమైందని పౌరుడు నిర్ధారించి ఫిర్యాదును మూసివేశారు.',
    noteEn: 'Citizen confirmed resolution and closed the complaint.',
    actorUid: user.uid,
    actorName: user.displayName,
    actorRole: user.role,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', makeId('NTF')), {
    recipientUid: `ward_${complaint.ward}`,
    recipientRole: 'ward_member',
    recipientWard: complaint.ward,
    complaintId: complaint.complaintId,
    titleTe: `ఫిర్యాదు మూసివేయబడింది (${complaint.complaintId})`,
    titleEn: `Complaint Closed by Citizen (${complaint.complaintId})`,
    bodyTe: `వార్డు ${complaint.ward} లోని ${complaint.complaintId} పరిష్కారాన్ని పౌరుడు నిర్ధారించారు.`,
    bodyEn: `Citizen confirmed the fix for ${complaint.complaintId} in Ward ${complaint.ward}.`,
    priority: 'Low',
    read: false,
    createdByUid: user.uid,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'notifications', makeId('NTF')), {
    recipientUid: 'role_sarpanch',
    recipientRole: 'sarpanch',
    recipientWard: complaint.ward,
    complaintId: complaint.complaintId,
    titleTe: `పౌరుడు నిర్ధారించిన పరిష్కారం (${complaint.complaintId})`,
    titleEn: `Verified Closure - Ward ${complaint.ward} (${complaint.complaintId})`,
    bodyTe: `వార్డు ${complaint.ward} లోని ${complaint.complaintId} ఫిర్యాదును పౌరుడు మూసివేశారు.`,
    bodyEn: `Citizen confirmed and closed ${complaint.complaintId} in Ward ${complaint.ward}.`,
    priority: 'Low',
    read: false,
    createdByUid: user.uid,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `complaints/${complaint.complaintId}`);
  }
}

export async function overrideComplaintPriority(params: {
  complaint: SmartComplaint;
  actor: SmartUserProfile;
  newPriority: ComplaintPriority;
  reason: string;
}): Promise<void> {
  const { complaint, actor, newPriority, reason } = params;
  const slaMap: Record<ComplaintPriority, number> = {
    Emergency: 6,
    High: 24,
    Medium: 72,
    Low: 120,
  };
  const batch = writeBatch(db);
  batch.update(doc(db, 'complaints', complaint.complaintId), {
    priority: newPriority,
    slaHours: slaMap[newPriority],
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'complaints', complaint.complaintId, 'history', makeId('HIS')), {
    status: complaint.status,
    noteTe: `ప్రాధాన్యత ${complaint.priority} నుండి ${newPriority} కి మార్చబడింది: ${reason}`,
    noteEn: `Priority adjusted from ${complaint.priority} to ${newPriority}: ${reason}`,
    actorUid: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'auditLogs', makeId('AUD')), {
    action: 'OVERRIDE_PRIORITY',
    targetId: complaint.complaintId,
    actorUid: actor.uid,
    actorRole: actor.role,
    summary: `Priority changed ${complaint.priority} -> ${newPriority}: ${reason.slice(0, 200)}`,
    createdAt: serverTimestamp(),
  });
  const upgradedToUrgent = newPriority === 'Emergency' && complaint.priority !== 'Emergency';
  if (upgradedToUrgent) {
    batch.set(doc(db, 'notifications', makeId('NTF')), {
      recipientUid: 'role_sarpanch',
      recipientRole: 'sarpanch',
      recipientWard: complaint.ward,
      complaintId: complaint.complaintId,
      titleTe: `🚨 అత్యవసర ప్రాధాన్యత - వార్డు ${complaint.ward} (${complaint.complaintId})`,
      titleEn: `🚨 URGENT PRIORITY - Ward ${complaint.ward} (${complaint.complaintId})`,
      bodyTe: reason.slice(0, 500),
      bodyEn: reason.slice(0, 500),
      priority: 'Emergency',
      read: false,
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', makeId('NTF')), {
      recipientUid: `ward_${complaint.ward}`,
      recipientRole: 'ward_member',
      recipientWard: complaint.ward,
      complaintId: complaint.complaintId,
      titleTe: `🚨 అత్యవసర ప్రాధాన్యత - వార్డు ${complaint.ward} (${complaint.complaintId})`,
      titleEn: `🚨 URGENT PRIORITY - Ward ${complaint.ward} (${complaint.complaintId})`,
      bodyTe: reason.slice(0, 500),
      bodyEn: reason.slice(0, 500),
      priority: 'Emergency',
      read: false,
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `complaints/${complaint.complaintId}`);
  }

  if (upgradedToUrgent) {
    void dispatchComplaintSmsEvent({
      complaintId: complaint.complaintId,
      eventType: 'PRIORITY_UPGRADED',
      ward: complaint.ward,
      category: complaint.category,
      priority: 'Emergency',
      status: complaint.status,
      location: `Ward ${complaint.ward}, Kokanarayanapalem`,
      summary: `${reason} — ${complaint.descriptionEn || complaint.descriptionTe}`.slice(0, 260),
      summaryTe: complaint.descriptionTe.slice(0, 240),
      isUrgent: true,
    }).catch(() => undefined);
  }
}

const ESCALATION_COOLDOWN_MS = 12 * 3600 * 1000;

export async function runAutoSlaEscalation(
  complaints: SmartComplaint[],
  actor: SmartUserProfile
): Promise<number> {
  if (!['admin', 'sarpanch', 'secretary'].includes(actor.role)) return 0;
  const now = Date.now();
  let escalatedCount = 0;

  for (const c of complaints) {
    if (!isComplaintOverdue(c)) continue;
    if ((c.escalatedCount || 0) >= 5) continue;
    if (c.lastEscalatedMs && now - c.lastEscalatedMs < ESCALATION_COOLDOWN_MS) continue;
    try {
      await escalateComplaint(
        c,
        actor,
        `Auto SLA breach (${c.slaHours || 72}h exceeded without resolution).`
      );
      escalatedCount++;
      if (escalatedCount >= 5) break; // cap per sweep
    } catch {
      // continue next item safely
    }
  }
  return escalatedCount;
}

export async function submitCitizenFeedback(params: {
  complaint: SmartComplaint;
  user: SmartUserProfile;
  stars: number;
  sentiment: 'happy' | 'neutral' | 'unhappy';
  comment?: string;
  voiceMediaId?: string;
  reopenRequested: boolean;
}): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, 'feedback', makeId('FBK')), {
    complaintId: params.complaint.complaintId,
    reporterUid: params.user.uid,
    stars: params.stars,
    sentiment: params.sentiment,
    ...(params.comment ? { comment: params.comment.slice(0, 1000) } : {}),
    ...(params.voiceMediaId ? { voiceMediaId: params.voiceMediaId } : {}),
    reopenRequested: params.reopenRequested,
    createdAt: serverTimestamp(),
  });

  if (params.reopenRequested && params.complaint.status === 'Resolved' && params.complaint.reporterUid === params.user.uid) {
    batch.update(doc(db, 'complaints', params.complaint.complaintId), {
      status: 'Reopened',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'complaints', params.complaint.complaintId, 'history', makeId('HIS')), {
      status: 'Reopened',
      noteTe: 'సమస్య పూర్తిగా పరిష్కారం కాలేదని పౌరుడు మళ్లీ తెరిచారు.',
      noteEn: 'Citizen reopened the complaint as issue was not fully resolved.',
      actorUid: params.user.uid,
      actorName: params.user.displayName,
      actorRole: params.user.role,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', makeId('NTF')), {
      recipientUid: `ward_${params.complaint.ward}`,
      recipientRole: 'ward_member',
      recipientWard: params.complaint.ward,
      complaintId: params.complaint.complaintId,
      titleTe: `పునఃప్రారంభించిన ఫిర్యాదు (${params.complaint.complaintId})`,
      titleEn: `Complaint Reopened - Ward ${params.complaint.ward} (${params.complaint.complaintId})`,
      bodyTe: 'సమస్య పూర్తిగా పరిష్కారం కాలేదని పౌరుడు మళ్లీ తెరిచారు. దయచేసి పరిశీలించండి.',
      bodyEn: 'Citizen reopened this resolved complaint because the issue persists.',
      priority: 'High',
      read: false,
      createdByUid: params.user.uid,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', makeId('NTF')), {
      recipientUid: 'role_sarpanch',
      recipientRole: 'sarpanch',
      recipientWard: params.complaint.ward,
      complaintId: params.complaint.complaintId,
      titleTe: `పునఃప్రారంభించిన ఫిర్యాదు - వార్డు ${params.complaint.ward}`,
      titleEn: `Reopened Complaint - Ward ${params.complaint.ward} (${params.complaint.complaintId})`,
      bodyTe: 'పరిష్కరించిన ఫిర్యాదును పౌరుడు మళ్లీ తెరిచారు.',
      bodyEn: 'A resolved complaint was reopened by the citizen for further action.',
      priority: 'High',
      read: false,
      createdByUid: params.user.uid,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, 'feedback');
  }
}

export async function publishVoiceAnnouncement(params: {
  actor: SmartUserProfile;
  titleTe: string;
  titleEn: string;
  bodyTe: string;
  bodyEn: string;
  priority: 'normal' | 'urgent';
  ward: number;
  audioMediaId?: string;
}): Promise<void> {
  const id = makeId('ANN');
  try {
    await setDoc(doc(db, 'announcements', id), {
      titleTe: params.titleTe.slice(0, 200),
      titleEn: params.titleEn.slice(0, 200),
      bodyTe: params.bodyTe.slice(0, 2000),
      bodyEn: params.bodyEn.slice(0, 2000),
      ...(params.audioMediaId ? { audioMediaId: params.audioMediaId } : {}),
      priority: params.priority,
      ward: params.ward,
      postedByUid: params.actor.uid,
      postedByName: params.actor.displayName,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `announcements/${id}`);
  }
}

export async function createCommunityPoll(params: {
  actor: SmartUserProfile;
  questionTe: string;
  questionEn: string;
  options: string[];
  ward: number;
}): Promise<void> {
  const id = makeId('POL');
  try {
    await setDoc(doc(db, 'polls', id), {
      questionTe: params.questionTe.slice(0, 300),
      questionEn: params.questionEn.slice(0, 300),
      options: params.options.slice(0, 6),
      voteCounts: params.options.slice(0, 6).map(() => 0),
      active: true,
      ward: params.ward,
      createdByUid: params.actor.uid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `polls/${id}`);
  }
}

export async function castPollVote(
  poll: SmartPoll,
  voterUid: string,
  optionIndex: number
): Promise<void> {
  const counts = [...(poll.voteCounts || poll.options.map(() => 0))];
  counts[optionIndex] = (counts[optionIndex] || 0) + 1;

  // Atomic batch required by firestore.rules existsAfter check
  const batch = writeBatch(db);
  batch.set(doc(db, 'polls', poll.id, 'votes', voterUid), {
    voterUid,
    optionIndex,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'polls', poll.id), {
    voteCounts: counts,
  });

  try {
    await batch.commit();
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, `polls/${poll.id}/votes/${voterUid}`);
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function markAllNotificationsRead(ids: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(ids)).slice(0, 50);
  if (uniqueIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const id of uniqueIds) {
      batch.update(doc(db, 'notifications', id), { read: true });
    }
    await batch.commit();
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, 'notifications/batch');
  }
}

export async function getComplaintHistory(complaintId: string): Promise<ComplaintHistoryEntry[]> {
  try {
    const q = query(
      collection(db, 'complaints', complaintId, 'history'),
      orderBy('createdAt', 'asc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ComplaintHistoryEntry, 'id'>) }));
  } catch (err) {
    console.warn('History fetch skipped:', err);
    return [];
  }
}

export async function getComplaintPrivatePii(
  complaintId: string
): Promise<{ phone?: string; exactLandmark?: string } | null> {
  try {
    const snap = await getDoc(doc(db, 'complaints_private', complaintId));
    if (!snap.exists()) return null;
    const d = snap.data();
    return { phone: d.phone, exactLandmark: d.exactLandmark };
  } catch {
    return null;
  }
}

export async function getAllUsersForAdmin(): Promise<SmartUserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(100)));
    return snap.docs.map((d) => d.data() as SmartUserProfile);
  } catch (err) {
    throw handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function getRecentAuditLogs(): Promise<SmartAuditLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(50))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SmartAuditLog, 'id'>) }));
  } catch {
    return [];
  }
}

export async function hasUserVotedPoll(pollId: string, uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'polls', pollId, 'votes', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export function subscribeComplaints(
  onData: (items: SmartComplaint[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'complaints'), orderBy('createdAt', 'desc'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as SmartComplaint));
    },
    (err) => {
      const wrapped = handleFirestoreError(err, OperationType.LIST, 'complaints');
      onError?.(wrapped);
    }
  );
}

export function subscribeNotifications(
  user: SmartUserProfile,
  onData: (items: SmartNotification[]) => void
): Unsubscribe {
  let q;
  if (user.role === 'admin' || user.role === 'sarpanch' || user.role === 'secretary') {
    q = query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(60));
  } else if (user.role === 'ward_member' && user.ward >= 1) {
    q = query(
      collection(db, 'notifications'),
      where('recipientWard', '==', user.ward),
      where('recipientRole', '==', 'ward_member'),
      limit(40)
    );
  } else {
    q = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', user.uid),
      limit(40)
    );
  }

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SmartNotification, 'id'>) }))
        .sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() || 0;
          const tb = b.createdAt?.toMillis?.() || 0;
          return tb - ta;
        });
      onData(list);
    },
    (err) => {
      console.warn('Notifications listener error:', err);
    }
  );
}

export function subscribeAnnouncements(onData: (items: SmartAnnouncement[]) => void): Unsubscribe {
  const q = query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(40));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SmartAnnouncement, 'id'>) })));
    },
    (err) => console.warn('Announcements listener error:', err)
  );
}

export function subscribePolls(onData: (items: SmartPoll[]) => void): Unsubscribe {
  const q = query(collection(db, 'polls'), orderBy('createdAt', 'desc'), limit(25));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SmartPoll, 'id'>) })));
    },
    (err) => console.warn('Polls listener error:', err)
  );
}

export function subscribeFeedback(onData: (items: SmartFeedback[]) => void): Unsubscribe {
  const q = query(collection(db, 'feedback'), orderBy('createdAt', 'desc'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SmartFeedback, 'id'>) })));
    },
    (err) => console.warn('Feedback listener error:', err)
  );
}

export async function lookupComplaintByPhone(
  phone: string,
  user: SmartUserProfile
): Promise<SmartComplaint[]> {
  const normalized = phone.replace(/\D/g, '').slice(-10);
  if (normalized.length < 10) return [];
  try {
    let q;
    if (['admin', 'sarpanch', 'secretary'].includes(user.role)) {
      q = query(collection(db, 'complaints_private'), where('phone', '==', normalized), limit(20));
    } else if (user.role === 'ward_member' && user.ward >= 1) {
      q = query(
        collection(db, 'complaints_private'),
        where('ward', '==', user.ward),
        where('phone', '==', normalized),
        limit(20)
      );
    } else {
      q = query(
        collection(db, 'complaints_private'),
        where('reporterUid', '==', user.uid),
        where('phone', '==', normalized),
        limit(20)
      );
    }
    const snap = await getDocs(q);
    const ids = snap.docs.map((d) => d.id);
    const found: SmartComplaint[] = [];
    for (const id of ids) {
      const cSnap = await getDoc(doc(db, 'complaints', id));
      if (cSnap.exists()) found.push(cSnap.data() as SmartComplaint);
    }
    return found;
  } catch (err) {
    console.warn('Phone lookup denied/unavailable:', err);
    return [];
  }
}

export function findPossibleDuplicates(
  existing: SmartComplaint[],
  ward: number,
  category: string
): SmartComplaint[] {
  return existing.filter(
    (c) =>
      c.ward === ward &&
      c.category === category &&
      c.status !== 'Resolved' &&
      c.status !== 'Closed' &&
      c.status !== 'Rejected'
  );
}

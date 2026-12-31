import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  storage,
} from './firebase';
import { OFFICIAL_TEMPLES, TEMPLE_CODES } from '../data/officialTemples';
import type {
  DonationCategory,
  ExpenseApprovalStatus,
  MaintenanceStatus,
  TempleAuditLog,
  TempleCommitteeMeeting,
  TempleCommitteeMember,
  TempleCommitteePrivate,
  TempleDonation,
  TempleDonationPrivate,
  TempleEvent,
  TempleExpense,
  TempleExpenseCategory,
  TempleId,
  TempleInventoryItem,
  TempleMaintenanceRequest,
  TemplePaymentMethod,
  TempleProfile,
  TempleReceipt,
} from '../types/temple';
import type { SmartUserProfile } from './firestoreService';

export function makeTempleId(prefix: string, templeId: TempleId): string {
  const code = TEMPLE_CODES[templeId] || 'TMP';
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}-${code}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export function makeReceiptNumber(templeId: TempleId, dateStr?: string): string {
  const code = TEMPLE_CODES[templeId] || 'TMP';
  const yr = (dateStr || new Date().toISOString()).slice(0, 4);
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const tail = String(Date.now()).slice(-4);
  return `RCP-${code}-${yr}-${tail}${rand}`;
}

function mergeTempleWithDefaults(raw: Partial<TempleProfile> & { id: TempleId }): TempleProfile {
  const def = OFFICIAL_TEMPLES.find((t) => t.id === raw.id) || OFFICIAL_TEMPLES[0];
  return {
    ...def,
    ...raw,
    // Keep bundled illustrative photo if Firestore photoURL is empty
    photoURL: raw.photoURL?.trim() ? raw.photoURL : def.photoURL,
    isIllustrativePhoto: raw.photoURL?.trim() ? Boolean(raw.isIllustrativePhoto) : true,
    openingBalance: Number(raw.openingBalance ?? 0),
    totalDonations: Number(raw.totalDonations ?? 0),
    totalOtherIncome: Number(raw.totalOtherIncome ?? 0),
    totalExpenses: Number(raw.totalExpenses ?? 0),
    pendingExpenses: Number(raw.pendingExpenses ?? 0),
    availableBalance: Number(raw.availableBalance ?? 0),
    lowBalanceAlertThreshold: Number(raw.lowBalanceAlertThreshold ?? 0),
    taxExemptionVerified: Boolean(raw.taxExemptionVerified),
  };
}

export interface TempleNotificationRecord {
  id: string;
  templeId: TempleId;
  templeName: string;
  eventType:
    | 'maintenance_new'
    | 'maintenance_completed'
    | 'expense_submitted'
    | 'expense_decided'
    | 'financial_update'
    | 'festival_upcoming'
    | 'low_balance';
  titleTe: string;
  titleEn: string;
  bodyTe: string;
  bodyEn: string;
  confidential: boolean;
  actorUid: string;
  createdAt: string;
}

export function sanitizeTempleNotificationPayload(payload: {
  templeId: TempleId;
  templeName: string;
  eventType:
    | 'maintenance_new'
    | 'maintenance_completed'
    | 'expense_submitted'
    | 'expense_decided'
    | 'financial_update'
    | 'festival_upcoming'
    | 'low_balance';
  titleTe: string;
  titleEn: string;
  bodyTe: string;
  bodyEn: string;
  confidential?: boolean;
}): Promise<void> {
  return (async () => {
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) return;
      const id = `TNOT-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const record: TempleNotificationRecord = {
        id,
        templeId: payload.templeId,
        templeName: payload.templeName.slice(0, 120),
        eventType: payload.eventType,
        titleTe: payload.titleTe.slice(0, 180),
        titleEn: payload.titleEn.slice(0, 180),
        bodyTe: payload.bodyTe.slice(0, 600),
        bodyEn: payload.bodyEn.slice(0, 600),
        confidential: Boolean(payload.confidential),
        actorUid: uid,
        createdAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'temple_notifications', id), record);
    } catch {
      // Non-fatal: primary DB transaction already committed safely
    }
  })();
}

export function subscribeTempleNotifications(
  templeId: TempleId,
  canViewConfidential: boolean,
  onData: (items: TempleNotificationRecord[]) => void
): Unsubscribe {
  const q = canViewConfidential
    ? query(
        collection(db, 'temple_notifications'),
        where('templeId', '==', templeId),
        limit(60)
      )
    : query(
        collection(db, 'temple_notifications'),
        where('templeId', '==', templeId),
        where('confidential', '==', false),
        limit(60)
      );

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as TempleNotificationRecord)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(items);
    },
    () => onData([])
  );
}

// ============================================================================
// Upload Temple Assets (Public Photos vs Private Invoices/Bills)
// ============================================================================
export async function uploadTempleAsset(
  templeId: TempleId,
  file: File,
  visibility: 'public' | 'invoices'
): Promise<{ url: string; path: string; fileName: string }> {
  const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const path = `temples/${templeId}/${visibility}/${safeName}`;
  const target = storageRef(storage, path);
  await uploadBytes(target, file, { contentType: file.type || 'application/octet-stream' });
  const url = await getDownloadURL(target);
  return { url, path, fileName: file.name };
}

// ============================================================================
// Real-time Subscriptions (Bounded by limit(...) & strictly clean unsubscribes)
// ============================================================================
export function subscribeTemples(onData: (temples: TempleProfile[]) => void): Unsubscribe {
  const q = query(collection(db, 'temples'), limit(10));
  return onSnapshot(
    q,
    (snap) => {
      const byId = new Map<TempleId, TempleProfile>();
      for (const t of OFFICIAL_TEMPLES) byId.set(t.id, t);
      for (const d of snap.docs) {
        const data = d.data() as Partial<TempleProfile>;
        if (data.id && (data.id === 'shivalayam' || data.id === 'ramalayam' || data.id === 'anjaneya')) {
          byId.set(data.id, mergeTempleWithDefaults({ ...data, id: data.id }));
        }
      }
      onData(OFFICIAL_TEMPLES.map((t) => byId.get(t.id) || t));
    },
    (err) => {
      console.warn('Temple listener fallback to defaults:', err);
      onData(OFFICIAL_TEMPLES);
    }
  );
}

export function subscribeTempleDonations(
  templeId: TempleId | 'all',
  onData: (items: TempleDonation[]) => void
): Unsubscribe {
  const q =
    templeId === 'all'
      ? query(collection(db, 'temple_donations'), limit(300))
      : query(collection(db, 'temple_donations'), where('templeId', '==', templeId), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as TempleDonation)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      onData(items);
    },
    (err) => console.warn('Donations listener warning:', err)
  );
}

export function subscribeTempleExpenses(
  templeId: TempleId | 'all',
  canViewUnapproved: boolean,
  onData: (items: TempleExpense[]) => void
): Unsubscribe {
  const baseCol = collection(db, 'temple_expenses');
  const constraints = [];
  if (templeId !== 'all') constraints.push(where('templeId', '==', templeId));
  if (!canViewUnapproved) constraints.push(where('approvalStatus', '==', 'Approved'));
  constraints.push(limit(300));
  const q = query(baseCol, ...constraints);
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as TempleExpense)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      onData(items);
    },
    (err) => console.warn('Expenses listener warning:', err)
  );
}

export function subscribeTempleMaintenance(
  templeId: TempleId | 'all',
  onData: (items: TempleMaintenanceRequest[]) => void
): Unsubscribe {
  const q =
    templeId === 'all'
      ? query(collection(db, 'temple_maintenance'), limit(200))
      : query(collection(db, 'temple_maintenance'), where('templeId', '==', templeId), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as TempleMaintenanceRequest)
        .sort((a, b) => (b.submissionDate || '').localeCompare(a.submissionDate || ''));
      onData(items);
    },
    (err) => console.warn('Maintenance listener warning:', err)
  );
}

export function subscribeTempleCommittee(
  isAdminOrSarpanch: boolean,
  onData: (items: TempleCommitteeMember[]) => void
): Unsubscribe {
  const q = isAdminOrSarpanch
    ? query(collection(db, 'temple_committee'), limit(100))
    : query(collection(db, 'temple_committee'), where('publishPublic', '==', true), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as TempleCommitteeMember));
    },
    (err) => console.warn('Committee listener warning:', err)
  );
}

export function subscribeTempleEvents(
  templeId: TempleId | 'all',
  onData: (items: TempleEvent[]) => void
): Unsubscribe {
  const q =
    templeId === 'all'
      ? query(collection(db, 'temple_events'), limit(200))
      : query(collection(db, 'temple_events'), where('templeId', '==', templeId), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as TempleEvent)
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      onData(items);
    },
    (err) => console.warn('Events listener warning:', err)
  );
}

export async function fetchTempleAuditLogs(templeId: TempleId): Promise<TempleAuditLog[]> {
  try {
    const q = query(
      collection(db, 'temple_audit_logs'),
      where('templeId', '==', templeId),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as TempleAuditLog)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch (err) {
    throw handleFirestoreError(err, OperationType.LIST, 'temple_audit_logs');
  }
}

export async function verifyReceiptByNumber(receiptNumber: string): Promise<TempleReceipt | null> {
  const cleaned = receiptNumber.trim().toUpperCase();
  if (!cleaned || !/^[A-Z0-9_-]{4,64}$/.test(cleaned)) return null;
  try {
    const snap = await getDoc(doc(db, 'temple_receipts', cleaned));
    if (!snap.exists()) return null;
    return snap.data() as TempleReceipt;
  } catch {
    return null;
  }
}

export async function fetchTempleDonationPrivate(
  donationId: string
): Promise<TempleDonationPrivate | null> {
  try {
    const snap = await getDoc(doc(db, 'temple_donations_private', donationId));
    return snap.exists() ? (snap.data() as TempleDonationPrivate) : null;
  } catch {
    return null;
  }
}

export async function fetchTempleCommitteePrivate(
  memberId: string
): Promise<TempleCommitteePrivate | null> {
  try {
    const snap = await getDoc(doc(db, 'temple_committee_private', memberId));
    return snap.exists() ? (snap.data() as TempleCommitteePrivate) : null;
  } catch {
    return null;
  }
}

// ============================================================================
// Admin Seeding of the 3 Empty Official Temple Profiles (Idempotent)
// ============================================================================
export async function initializeOfficialTemplesInFirestore(actor: SmartUserProfile): Promise<void> {
  try {
    for (const def of OFFICIAL_TEMPLES) {
      const ref = doc(db, 'temples', def.id);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ...def,
          photoURL: '', // Let client fall back to bundled illustrative photo unless Admin uploads verified photo
          isIllustrativePhoto: true,
          updatedAt: new Date().toISOString(),
          updatedBy: actor.displayName,
        });
      }
    }
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, 'temples');
  }
}

// ============================================================================
// Transactional Profile & Opening Balance Update
// ============================================================================
export async function updateTempleProfileTx(
  templeId: TempleId,
  patch: Partial<TempleProfile>,
  actor: SmartUserProfile
): Promise<void> {
  const templeRef = doc(db, 'temples', templeId);
  const auditRef = doc(db, 'temple_audit_logs', makeTempleId('AUD', templeId));
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(templeRef);
      const base = snap.exists()
        ? mergeTempleWithDefaults(snap.data() as Partial<TempleProfile> & { id: TempleId })
        : OFFICIAL_TEMPLES.find((t) => t.id === templeId)!;

      const openingBalance =
        patch.openingBalance !== undefined ? Math.max(0, Number(patch.openingBalance) || 0) : base.openingBalance;
      const availableBalance =
        openingBalance + base.totalDonations + base.totalOtherIncome - base.totalExpenses;

      const nextDoc = {
        ...base,
        ...patch,
        id: templeId,
        openingBalance,
        availableBalance,
        photoURL: (patch.photoURL !== undefined ? patch.photoURL : base.photoURL).slice(0, 1000),
        location: (patch.location ?? base.location).slice(0, 300),
        locationTe: (patch.locationTe ?? base.locationTe).slice(0, 300),
        description: (patch.description ?? base.description).slice(0, 2000),
        descriptionTe: (patch.descriptionTe ?? base.descriptionTe).slice(0, 2000),
        maintenanceInfo: (patch.maintenanceInfo ?? base.maintenanceInfo).slice(0, 1200),
        maintenanceInfoTe: (patch.maintenanceInfoTe ?? base.maintenanceInfoTe).slice(0, 1200),
        contactVerified: (patch.contactVerified ?? base.contactVerified).slice(0, 120),
        timings: (patch.timings ?? base.timings).slice(0, 160),
        timingsTe: (patch.timingsTe ?? base.timingsTe).slice(0, 160),
        lowBalanceAlertThreshold: Math.max(0, Number(patch.lowBalanceAlertThreshold ?? base.lowBalanceAlertThreshold) || 0),
        taxExemptionVerified: Boolean(patch.taxExemptionVerified ?? base.taxExemptionVerified),
        updatedAt: new Date().toISOString(),
        updatedBy: actor.displayName,
      };
      // Don't persist Vite hashed asset path if still illustrative
      if (nextDoc.isIllustrativePhoto && nextDoc.photoURL.startsWith('data:')) {
        nextDoc.photoURL = '';
      }
      tx.set(templeRef, nextDoc);
      tx.set(auditRef, {
        id: auditRef.id,
        templeId,
        action: 'UPDATE_PROFILE',
        entityType: 'temple',
        entityId: templeId,
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorRole: actor.role,
        summary: `Updated temple profile / opening balance (${openingBalance})`,
        createdAt: new Date().toISOString(),
      });
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, `temples/${templeId}`);
  }
}

// ============================================================================
// Transactional Donation Recording (Idempotent + Receipt + Isolated PII)
// ============================================================================
export interface RecordDonationInput {
  templeId: TempleId;
  amount: number;
  category: DonationCategory;
  date: string;
  paymentMethod: TemplePaymentMethod;
  donorName?: string;
  donorContact?: string;
  donorConsentPublic: boolean;
  paymentRef?: string;
  festivalId?: string;
  festivalName?: string;
  remarks: string;
  idempotencyKey?: string;
}

export async function recordTempleDonationTx(
  input: RecordDonationInput,
  actor: SmartUserProfile
): Promise<{ donation: TempleDonation; receipt: TempleReceipt; updatedTemple: TempleProfile }> {
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Donation amount must be greater than zero.');
  }

  const donationId = input.idempotencyKey
    ? `TDN-${TEMPLE_CODES[input.templeId]}-${input.idempotencyKey.replace(/[^a-zA-Z0-9_-]/g, '')}`
    : makeTempleId('TDN', input.templeId);
  const receiptNumber = makeReceiptNumber(input.templeId, input.date);
  const nowIso = new Date().toISOString();

  const templeRef = doc(db, 'temples', input.templeId);
  const donationRef = doc(db, 'temple_donations', donationId);
  const privateRef = doc(db, 'temple_donations_private', donationId);
  const receiptRef = doc(db, 'temple_receipts', receiptNumber);
  const auditRef = doc(db, 'temple_audit_logs', makeTempleId('AUD', input.templeId));

  let outDonation!: TempleDonation;
  let outReceipt!: TempleReceipt;
  let outTemple!: TempleProfile;

  try {
    await runTransaction(db, async (tx) => {
      const existingDon = await tx.get(donationRef);
      if (existingDon.exists()) {
        throw new Error('Duplicate donation transaction detected and prevented.');
      }
      const existingRcp = await tx.get(receiptRef);
      if (existingRcp.exists()) {
        throw new Error('Receipt number conflict — please submit again.');
      }
      const tSnap = await tx.get(templeRef);
      const base = tSnap.exists()
        ? mergeTempleWithDefaults(tSnap.data() as Partial<TempleProfile> & { id: TempleId })
        : OFFICIAL_TEMPLES.find((t) => t.id === input.templeId)!;

      const isOther = input.category === 'Other Temple Income';
      const nextTotalDonations = base.totalDonations + (isOther ? 0 : amount);
      const nextTotalOther = base.totalOtherIncome + (isOther ? amount : 0);
      const nextBalance = base.openingBalance + nextTotalDonations + nextTotalOther - base.totalExpenses;

      const cleanDonorName = (input.donorName || '').trim().slice(0, 120);
      const donorPublicLabel =
        input.donorConsentPublic && cleanDonorName ? cleanDonorName : 'Anonymous Devotee';

      outDonation = {
        id: donationId,
        templeId: input.templeId,
        templeName: base.name,
        amount,
        category: input.category,
        date: input.date.slice(0, 20),
        paymentMethod: input.paymentMethod,
        donorConsentPublic: Boolean(input.donorConsentPublic && cleanDonorName),
        donorPublicLabel,
        receiptNumber,
        festivalId: input.festivalId || '',
        festivalName: input.festivalName || '',
        recordedByUid: actor.uid,
        recordedByName: actor.displayName,
        remarks: (input.remarks || '').trim().slice(0, 600),
        verified: true,
        createdAt: nowIso,
      };

      const taxNote = base.taxExemptionVerified && base.taxExemptionRef
        ? `Verified registration: ${base.taxExemptionRef}`
        : 'Receipt acknowledges temple contribution only. Not a tax-exemption / 80G certificate unless legal registration is verified.';

      outReceipt = {
        id: receiptNumber,
        receiptNumber,
        donationId,
        templeId: input.templeId,
        templeName: base.name,
        templeNameTe: base.nameTe,
        templePhotoURL: base.photoURL.startsWith('http') ? base.photoURL : '',
        date: input.date.slice(0, 20),
        donorPublicLabel,
        amount,
        paymentMethod: input.paymentMethod,
        purpose: input.category,
        recordedByName: actor.displayName,
        taxExemptionVerified: base.taxExemptionVerified,
        taxExemptionNote: taxNote,
        verified: true,
        createdAt: nowIso,
      };

      outTemple = {
        ...base,
        totalDonations: nextTotalDonations,
        totalOtherIncome: nextTotalOther,
        availableBalance: nextBalance,
        updatedAt: nowIso,
        updatedBy: actor.displayName,
      };

      tx.set(templeRef, {
        ...outTemple,
        photoURL: outTemple.photoURL.startsWith('http') ? outTemple.photoURL : '',
      });
      tx.set(donationRef, outDonation);
      if (cleanDonorName || input.donorContact || input.paymentRef) {
        tx.set(privateRef, {
          id: donationId,
          templeId: input.templeId,
          donorName: cleanDonorName,
          donorContact: (input.donorContact || '').trim().slice(0, 120),
          paymentRef: (input.paymentRef || '').trim().slice(0, 120),
          createdAt: nowIso,
        });
      }
      tx.set(receiptRef, outReceipt);
      tx.set(auditRef, {
        id: auditRef.id,
        templeId: input.templeId,
        action: 'RECORD_DONATION',
        entityType: 'donation',
        entityId: donationId,
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorRole: actor.role,
        summary: `Recorded ${input.category} ₹${amount} (Receipt ${receiptNumber})`,
        createdAt: nowIso,
      });
    });

    void sanitizeTempleNotificationPayload({
      templeId: input.templeId,
      templeName: outTemple.name,
      eventType: 'financial_update',
      titleTe: `${outTemple.nameTe}: కొత్త విరాళం నమోదైంది`,
      titleEn: `${outTemple.name}: New Donation Recorded`,
      bodyTe: `${input.category} · ₹${amount} · రసీదు: ${receiptNumber}`,
      bodyEn: `${input.category} · ₹${amount} · Receipt: ${receiptNumber}`,
      confidential: true,
    });

    return { donation: outDonation, receipt: outReceipt, updatedTemple: outTemple };
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, 'temple_donations');
  }
}

// ============================================================================
// Transactional Expense Submission & Approval Workflow
// ============================================================================
export interface SubmitExpenseInput {
  templeId: TempleId;
  category: TempleExpenseCategory;
  amount: number;
  date: string;
  description: string;
  descriptionTe?: string;
  vendorName: string;
  billUrl?: string;
  billFileName?: string;
  billStoragePath?: string;
  festivalId?: string;
  festivalName?: string;
  remarks: string;
}

export async function submitTempleExpenseTx(
  input: SubmitExpenseInput,
  actor: SmartUserProfile
): Promise<TempleExpense> {
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Expense amount must be greater than zero.');
  }
  const expenseId = makeTempleId('TEX', input.templeId);
  const nowIso = new Date().toISOString();
  const templeRef = doc(db, 'temples', input.templeId);
  const expenseRef = doc(db, 'temple_expenses', expenseId);
  const auditRef = doc(db, 'temple_audit_logs', makeTempleId('AUD', input.templeId));

  let created!: TempleExpense;

  try {
    await runTransaction(db, async (tx) => {
      const tSnap = await tx.get(templeRef);
      const base = tSnap.exists()
        ? mergeTempleWithDefaults(tSnap.data() as Partial<TempleProfile> & { id: TempleId })
        : OFFICIAL_TEMPLES.find((t) => t.id === input.templeId)!;

      created = {
        id: expenseId,
        templeId: input.templeId,
        templeName: base.name,
        category: input.category,
        amount,
        date: input.date.slice(0, 20),
        description: input.description.trim().slice(0, 1000),
        descriptionTe: (input.descriptionTe || '').trim().slice(0, 1000),
        vendorName: (input.vendorName || '').trim().slice(0, 160),
        billUrl: input.billUrl || '',
        billFileName: input.billFileName || '',
        billStoragePath: input.billStoragePath || '',
        festivalId: input.festivalId || '',
        festivalName: input.festivalName || '',
        submittedByUid: actor.uid,
        submittedByName: actor.displayName,
        approvalStatus: 'Pending',
        remarks: (input.remarks || '').trim().slice(0, 600),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      tx.set(templeRef, {
        ...base,
        photoURL: base.photoURL.startsWith('http') ? base.photoURL : '',
        pendingExpenses: base.pendingExpenses + amount,
        updatedAt: nowIso,
        updatedBy: actor.displayName,
      });
      tx.set(expenseRef, created);
      tx.set(auditRef, {
        id: auditRef.id,
        templeId: input.templeId,
        action: 'SUBMIT_EXPENSE',
        entityType: 'expense',
        entityId: expenseId,
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorRole: actor.role,
        summary: `Submitted ${input.category} expense ₹${amount} (Pending approval)`,
        createdAt: nowIso,
      });
    });

    void sanitizeTempleNotificationPayload({
      templeId: input.templeId,
      templeName: created.templeName,
      eventType: 'expense_submitted',
      titleTe: `${created.templeName}: కొత్త ఖర్చు ఆమోదం కోసం వేచి ఉంది`,
      titleEn: `${created.templeName}: Expense Pending Approval`,
      bodyTe: `${input.category} · ₹${amount} · ${input.description.slice(0, 100)}`,
      bodyEn: `${input.category} · ₹${amount} · ${input.description.slice(0, 100)}`,
      confidential: true,
    });

    return created;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, 'temple_expenses');
  }
}

export async function decideTempleExpenseTx(
  expenseId: string,
  templeId: TempleId,
  decision: Extract<ExpenseApprovalStatus, 'Approved' | 'Rejected'>,
  note: string,
  actor: SmartUserProfile
): Promise<void> {
  const expenseRef = doc(db, 'temple_expenses', expenseId);
  const templeRef = doc(db, 'temples', templeId);
  const auditRef = doc(db, 'temple_audit_logs', makeTempleId('AUD', templeId));
  const nowIso = new Date().toISOString();

  let templeName = templeId as string;
  let lowBalanceHit = false;
  let nextBalanceVal = 0;

  try {
    await runTransaction(db, async (tx) => {
      const eSnap = await tx.get(expenseRef);
      if (!eSnap.exists()) throw new Error('Expense record not found.');
      const exp = eSnap.data() as TempleExpense;
      if (exp.templeId !== templeId) throw new Error('Cross-temple expense update blocked.');
      if (exp.approvalStatus !== 'Pending') {
        throw new Error(`Expense is already ${exp.approvalStatus}.`);
      }

      const tSnap = await tx.get(templeRef);
      const base = tSnap.exists()
        ? mergeTempleWithDefaults(tSnap.data() as Partial<TempleProfile> & { id: TempleId })
        : OFFICIAL_TEMPLES.find((t) => t.id === templeId)!;
      templeName = base.name;

      const amt = Number(exp.amount) || 0;
      const nextPending = Math.max(0, base.pendingExpenses - amt);
      const nextTotalExpenses = decision === 'Approved' ? base.totalExpenses + amt : base.totalExpenses;
      nextBalanceVal = base.openingBalance + base.totalDonations + base.totalOtherIncome - nextTotalExpenses;
      lowBalanceHit =
        decision === 'Approved' &&
        base.lowBalanceAlertThreshold > 0 &&
        nextBalanceVal < base.lowBalanceAlertThreshold;

      tx.update(expenseRef, {
        approvalStatus: decision,
        approvedByUid: actor.uid,
        approvedByName: actor.displayName,
        approvedAt: nowIso,
        rejectionReason: decision === 'Rejected' ? note.slice(0, 400) : '',
        remarks: note ? `${exp.remarks ? `${exp.remarks} | ` : ''}${note}`.slice(0, 600) : exp.remarks,
        updatedAt: nowIso,
      });

      tx.set(templeRef, {
        ...base,
        photoURL: base.photoURL.startsWith('http') ? base.photoURL : '',
        pendingExpenses: nextPending,
        totalExpenses: nextTotalExpenses,
        availableBalance: nextBalanceVal,
        updatedAt: nowIso,
        updatedBy: actor.displayName,
      });

      tx.set(auditRef, {
        id: auditRef.id,
        templeId,
        action: decision === 'Approved' ? 'APPROVE_EXPENSE' : 'REJECT_EXPENSE',
        entityType: 'expense',
        entityId: expenseId,
        actorUid: actor.uid,
        actorName: actor.displayName,
        actorRole: actor.role,
        summary: `${decision} expense ${expenseId} (₹${amt}). ${note}`.slice(0, 500),
        createdAt: nowIso,
      });
    });

    void sanitizeTempleNotificationPayload({
      templeId,
      templeName,
      eventType: 'expense_decided',
      titleTe: `${templeName}: ఖర్చు ${decision === 'Approved' ? 'ఆమోదించబడింది' : 'తిరస్కరించబడింది'}`,
      titleEn: `${templeName}: Expense ${decision}`,
      bodyTe: `ID: ${expenseId} · ${note || ''}`,
      bodyEn: `ID: ${expenseId} · ${note || ''}`,
      confidential: true,
    });

    if (lowBalanceHit) {
      void sanitizeTempleNotificationPayload({
        templeId,
        templeName,
        eventType: 'low_balance',
        titleTe: `${templeName}: తక్కువ నిధుల హెచ్చరిక`,
        titleEn: `${templeName}: Low Balance Alert`,
        bodyTe: `ప్రస్తుత నిల్వ ₹${nextBalanceVal} పరిమితి కంటే తక్కువగా ఉంది.`,
        bodyEn: `Available balance ₹${nextBalanceVal} dropped below the configured alert threshold.`,
        confidential: true,
      });
    }
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `temple_expenses/${expenseId}`);
  }
}

// ============================================================================
// Maintenance Requests
// ============================================================================
export async function createTempleMaintenanceRequest(
  req: Omit<TempleMaintenanceRequest, 'id' | 'updatedAt'>,
  actor: SmartUserProfile
): Promise<TempleMaintenanceRequest> {
  const id = makeTempleId('MNT', req.templeId);
  const nowIso = new Date().toISOString();
  const payload: TempleMaintenanceRequest = {
    ...req,
    id,
    title: req.title.trim().slice(0, 180),
    description: req.description.trim().slice(0, 1500),
    mediaUrls: (req.mediaUrls || []).slice(0, 6),
    completionPhotoUrls: [],
    estimatedCost: Math.max(0, Number(req.estimatedCost) || 0),
    submittedByUid: actor.uid,
    submittedByName: actor.displayName,
    updatedAt: nowIso,
  };
  try {
    await setDoc(doc(db, 'temple_maintenance', id), payload);
    await setDoc(doc(db, 'temple_audit_logs', makeTempleId('AUD', req.templeId)), {
      id: makeTempleId('AUD', req.templeId),
      templeId: req.templeId,
      action: 'CREATE_MAINTENANCE',
      entityType: 'maintenance',
      entityId: id,
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      summary: `Maintenance request submitted: ${payload.title} (${payload.priority})`,
      createdAt: nowIso,
    });
    void sanitizeTempleNotificationPayload({
      templeId: req.templeId,
      templeName: req.templeName,
      eventType: 'maintenance_new',
      titleTe: `${req.templeName}: కొత్త మరమ్మతు అభ్యర్థన`,
      titleEn: `${req.templeName}: New Maintenance Request`,
      bodyTe: `${payload.title} · ప్రాధాన్యత: ${payload.priority}`,
      bodyEn: `${payload.title} · Priority: ${payload.priority}`,
      confidential: false,
    });
    return payload;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, 'temple_maintenance');
  }
}

export async function updateTempleMaintenanceStatus(
  id: string,
  templeId: TempleId,
  templeName: string,
  patch: {
    status: MaintenanceStatus;
    assignedPerson?: string;
    actualCost?: number;
    completionPhotoUrls?: string[];
    resolutionRemarks?: string;
  },
  actor: SmartUserProfile
): Promise<void> {
  const nowIso = new Date().toISOString();
  try {
    await updateDoc(doc(db, 'temple_maintenance', id), {
      ...patch,
      updatedAt: nowIso,
    });
    if (patch.status === 'Completed') {
      void sanitizeTempleNotificationPayload({
        templeId,
        templeName,
        eventType: 'maintenance_completed',
        titleTe: `${templeName}: మరమ్మతు పని పూర్తయింది`,
        titleEn: `${templeName}: Maintenance Completed`,
        bodyTe: patch.resolutionRemarks || `అభ్యర్థన ${id} పూర్తయింది.`,
        bodyEn: patch.resolutionRemarks || `Request ${id} marked completed.`,
        confidential: false,
      });
    }
    await setDoc(doc(db, 'temple_audit_logs', makeTempleId('AUD', templeId)), {
      id: makeTempleId('AUD', templeId),
      templeId,
      action: 'UPDATE_MAINTENANCE',
      entityType: 'maintenance',
      entityId: id,
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      summary: `Maintenance ${id} → ${patch.status}`,
      createdAt: nowIso,
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `temple_maintenance/${id}`);
  }
}

// ============================================================================
// Committee Management (Deterministic ID supports Firestore RBAC Lookup)
// ============================================================================
export async function saveTempleCommitteeMember(
  member: Omit<TempleCommitteeMember, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  privateInfo: { verifiedPhone?: string; verifiedEmail?: string; notes?: string },
  actor: SmartUserProfile
): Promise<TempleCommitteeMember> {
  // Deterministic doc ID `${templeId}_${linkedUid}` enables instant O(1) security rule checks!
  const cleanUid = (member.linkedUid || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  const id =
    member.id ||
    (cleanUid ? `${member.templeId}_${cleanUid}` : makeTempleId('COM', member.templeId));
  const nowIso = new Date().toISOString();
  const payload: TempleCommitteeMember = {
    ...member,
    id,
    linkedUid: cleanUid,
    name: member.name.trim().slice(0, 120),
    nameTe: (member.nameTe || '').trim().slice(0, 140),
    responsibilities: (member.responsibilities || '').trim().slice(0, 600),
    photoURL: (member.photoURL || '').trim().slice(0, 1000),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  try {
    await setDoc(doc(db, 'temple_committee', id), payload, { merge: true });
    await setDoc(
      doc(db, 'temple_committee_private', id),
      {
        id,
        templeId: member.templeId,
        verifiedPhone: (privateInfo.verifiedPhone || '').trim().slice(0, 24),
        verifiedEmail: (privateInfo.verifiedEmail || '').trim().slice(0, 160),
        notes: (privateInfo.notes || '').trim().slice(0, 400),
        updatedAt: nowIso,
      },
      { merge: true }
    );
    await setDoc(doc(db, 'temple_audit_logs', makeTempleId('AUD', member.templeId)), {
      id: makeTempleId('AUD', member.templeId),
      templeId: member.templeId,
      action: 'SAVE_COMMITTEE_MEMBER',
      entityType: 'committee',
      entityId: id,
      actorUid: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
      summary: `Updated committee member ${payload.name} (${payload.designation})`,
      createdAt: nowIso,
    });
    return payload;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, 'temple_committee');
  }
}

// ============================================================================
// Festival & Event Management
// ============================================================================
export async function saveTempleEvent(
  event: Omit<TempleEvent, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  actor: SmartUserProfile
): Promise<TempleEvent> {
  const id = event.id || makeTempleId('EVT', event.templeId);
  const nowIso = new Date().toISOString();
  const payload: TempleEvent = {
    ...event,
    id,
    name: event.name.trim().slice(0, 180),
    nameTe: (event.nameTe || '').trim().slice(0, 180),
    description: (event.description || '').trim().slice(0, 1500),
    descriptionTe: (event.descriptionTe || '').trim().slice(0, 1500),
    posterUrl: (event.posterUrl || '').trim().slice(0, 1000),
    estimatedBudget: Math.max(0, Number(event.estimatedBudget) || 0),
    actualExpenditure: Math.max(0, Number(event.actualExpenditure) || 0),
    donationsCollected: Math.max(0, Number(event.donationsCollected) || 0),
    createdByUid: actor.uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  try {
    await setDoc(doc(db, 'temple_events', id), payload, { merge: true });
    if (event.notifyCitizens) {
      void sanitizeTempleNotificationPayload({
        templeId: event.templeId,
        templeName: event.templeName,
        eventType: 'festival_upcoming',
        titleTe: `${event.templeName}: ${payload.nameTe || payload.name}`,
        titleEn: `${event.templeName}: ${payload.name}`,
        bodyTe: `తేదీ: ${payload.date} · ${payload.startTime || ''}`,
        bodyEn: `Date: ${payload.date} · ${payload.startTime || ''}`,
        confidential: false,
      });
    }
    return payload;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, 'temple_events');
  }
}

// ============================================================================
// Temple Inventory (Pooja Materials, Lamps, Cleaning Supplies) & Committee Meetings
// ============================================================================
export function subscribeTempleInventory(
  templeId: TempleId,
  onData: (items: TempleInventoryItem[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'temple_inventory'),
    where('templeId', '==', templeId),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as TempleInventoryItem)
        .sort((a, b) => a.name.localeCompare(b.name));
      onData(items);
    },
    () => onData([])
  );
}

export async function saveTempleInventoryItem(
  item: Omit<TempleInventoryItem, 'id' | 'updatedAt' | 'updatedByUid' | 'updatedByName'> & { id?: string },
  actor: SmartUserProfile
): Promise<TempleInventoryItem> {
  const id = item.id || makeTempleId('INV', item.templeId);
  const payload: TempleInventoryItem = {
    ...item,
    id,
    name: item.name.trim().slice(0, 140),
    nameTe: (item.nameTe || '').trim().slice(0, 160),
    quantity: Math.max(0, Number(item.quantity) || 0),
    reorderLevel: Math.max(0, Number(item.reorderLevel) || 0),
    unit: (item.unit || 'units').trim().slice(0, 40),
    notes: (item.notes || '').trim().slice(0, 400),
    updatedByUid: actor.uid,
    updatedByName: actor.displayName,
    updatedAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'temple_inventory', id), payload, { merge: true });
    return payload;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, 'temple_inventory');
  }
}

export function subscribeTempleCommitteeMeetings(
  templeId: TempleId,
  onData: (items: TempleCommitteeMeeting[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'temple_meetings'),
    where('templeId', '==', templeId),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as TempleCommitteeMeeting)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      onData(items);
    },
    () => onData([])
  );
}

export async function saveTempleCommitteeMeeting(
  meeting: Omit<TempleCommitteeMeeting, 'id' | 'createdAt' | 'recordedByUid' | 'recordedByName'>,
  actor: SmartUserProfile
): Promise<TempleCommitteeMeeting> {
  const id = makeTempleId('TMT', meeting.templeId);
  const payload: TempleCommitteeMeeting = {
    ...meeting,
    id,
    title: meeting.title.trim().slice(0, 180),
    titleTe: (meeting.titleTe || '').trim().slice(0, 180),
    attendees: meeting.attendees.trim().slice(0, 600),
    decisions: meeting.decisions.trim().slice(0, 2000),
    recordedByUid: actor.uid,
    recordedByName: actor.displayName,
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'temple_meetings', id), payload);
    return payload;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, 'temple_meetings');
  }
}

export async function seedTempleRecordsFromSandboxToFirebase(
  _temples: TempleProfile[]
): Promise<void> {
  // Intentionally a no-op helper stub to ensure fake/sandbox records never pollute live DB.
  await Promise.resolve();
}

// Re-export helpers for direct module consumption
export { serverTimestamp };

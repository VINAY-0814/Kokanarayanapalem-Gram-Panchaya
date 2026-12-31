import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  CertificateRequest,
  CertificateStatus,
  TaxClaim,
  TaxReceiptRecord,
} from '../types/portal';
import type { SmartUserProfile } from './firestoreService';

export interface OfficialUpiConfig {
  upiId: string;
  payeeName: string;
  updatedAt?: string;
  updatedByUid?: string;
}

const CERT_CACHE_PREFIX = 'knp_cert_cache_v2_';
const TAX_CACHE_PREFIX = 'knp_tax_cache_v2_';
const UPI_CACHE_KEY = 'knp_official_upi_config_v2';

function makeServiceId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase().slice(-5)}${rand}`;
}

export function cacheGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function cacheSet<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export function subscribeCertificateRequests(
  user: SmartUserProfile | null,
  onData: (items: CertificateRequest[]) => void
): Unsubscribe {
  if (!user) {
    onData([]);
    return () => undefined;
  }
  const cacheKey = `${CERT_CACHE_PREFIX}${user.uid}`;
  const isOfficial = ['admin', 'sarpanch', 'secretary'].includes(user.role);
  const isWardMember = user.role === 'ward_member' && user.ward >= 1 && user.ward <= 8;

  const q = isOfficial
    ? query(collection(db, 'certificate_requests'), limit(200))
    : isWardMember
      ? query(
          collection(db, 'certificate_requests'),
          where('ward', '==', user.ward),
          limit(150)
        )
      : query(
          collection(db, 'certificate_requests'),
          where('ownerUid', '==', user.uid),
          limit(100)
        );

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as CertificateRequest)
        .sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
      cacheSet(cacheKey, items);
      onData(items);
    },
    (err) => {
      console.warn('Certificate requests listener warning:', err);
      onData(cacheGet<CertificateRequest[]>(cacheKey, []));
    }
  );
}

export async function createCertificateRequestInFirestore(
  input: Omit<CertificateRequest, 'id' | 'ownerUid' | 'status' | 'submittedAt' | 'updatedAt'>,
  user: SmartUserProfile
): Promise<CertificateRequest> {
  const id = makeServiceId('CERT');
  const today = new Date().toISOString().slice(0, 10);
  const payload: CertificateRequest = {
    id,
    ownerUid: user.uid,
    type: input.type,
    applicantName: input.applicantName.trim().slice(0, 120),
    ...(input.applicantNameTe?.trim() ? { applicantNameTe: input.applicantNameTe.trim().slice(0, 120) } : {}),
    ward: Math.min(8, Math.max(1, Math.round(input.ward))),
    houseId: input.houseId.trim().toUpperCase().slice(0, 32),
    phoneMasked: (input.phoneMasked || '••••').slice(0, 20),
    purpose: input.purpose.trim().slice(0, 240),
    feeAmount: Math.max(0, Number(input.feeAmount) || 0),
    status: 'Submitted',
    submittedAt: today,
    updatedAt: today,
  };

  try {
    await setDoc(doc(db, 'certificate_requests', id), payload);
    return payload;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `certificate_requests/${id}`);
  }
}

export async function updateCertificateStatusInFirestore(
  cert: CertificateRequest,
  nextStatus: CertificateStatus,
  feeReceiptRef: string,
  officialNote: string,
  actor: SmartUserProfile
): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const patch: Partial<CertificateRequest> = {
    status: nextStatus,
    ...(feeReceiptRef.trim() ? { feeReceiptRef: feeReceiptRef.trim().slice(0, 64) } : {}),
    ...(officialNote.trim() ? { officialNote: officialNote.trim().slice(0, 300) } : {}),
    reviewedBy: (actor.displayName || 'Gram Panchayat Office').slice(0, 120),
    updatedAt: today,
  };

  try {
    await updateDoc(doc(db, 'certificate_requests', cert.id), patch);

    // Best-effort bilingual in-app alert to the citizen owner when status changes
    if (cert.ownerUid && cert.ownerUid.trim().length > 0 && cert.ownerUid !== actor.uid) {
      const notifId = makeServiceId('NTF');
      await setDoc(doc(db, 'notifications', notifId), {
        recipientUid: cert.ownerUid,
        recipientRole: 'citizen',
        recipientWard: cert.ward,
        titleTe: `సర్టిఫికేట్ స్థితి: ${nextStatus} (${cert.id})`,
        titleEn: `Certificate Update: ${nextStatus} (${cert.id})`,
        bodyTe: `మీ ${cert.type} ధృవీకరణ పత్ర దరఖాస్తు స్థితి "${nextStatus}" గా నవీకరించబడింది.${officialNote.trim() ? ` గమనిక: ${officialNote.trim().slice(0, 180)}` : ''}`,
        bodyEn: `Your ${cert.type} certificate request (${cert.id}) is now "${nextStatus}".${officialNote.trim() ? ` Note: ${officialNote.trim().slice(0, 180)}` : ''}`,
        priority: nextStatus === 'Ready for Pickup' || nextStatus === 'Issued' ? 'High' : 'Medium',
        read: false,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
      }).catch((notifErr) => console.warn('Certificate notification warning:', notifErr));
    }
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `certificate_requests/${cert.id}`);
  }
}

export function subscribeTaxReceipts(
  user: SmartUserProfile | null,
  onData: (items: TaxReceiptRecord[]) => void
): Unsubscribe {
  if (!user) {
    onData([]);
    return () => undefined;
  }
  const cacheKey = `${TAX_CACHE_PREFIX}${user.uid}`;
  const isOfficial = ['admin', 'sarpanch', 'secretary'].includes(user.role);
  const isWardMember = user.role === 'ward_member' && user.ward >= 1 && user.ward <= 8;

  const q = isOfficial
    ? query(collection(db, 'tax_receipts'), limit(300))
    : isWardMember
      ? query(collection(db, 'tax_receipts'), where('ward', '==', user.ward), limit(200))
      : query(collection(db, 'tax_receipts'), where('ownerUid', '==', user.uid), limit(100));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as TaxReceiptRecord)
        .sort((a, b) => (b.paidDate || b.assessmentYear || '').localeCompare(a.paidDate || a.assessmentYear || ''));
      cacheSet(cacheKey, items);
      onData(items);
    },
    (err) => {
      console.warn('Tax receipts listener warning:', err);
      onData(cacheGet<TaxReceiptRecord[]>(cacheKey, []));
    }
  );
}

export async function createTaxReceiptInFirestore(
  input: Omit<TaxReceiptRecord, 'id' | 'status'> & { ownerUid?: string }
): Promise<TaxReceiptRecord> {
  const id = makeServiceId('TAX');
  const payload: TaxReceiptRecord = {
    id,
    houseId: input.houseId.trim().toUpperCase().slice(0, 32),
    ownerName: input.ownerName.trim().slice(0, 120),
    ...(input.ownerNameTe?.trim() ? { ownerNameTe: input.ownerNameTe.trim().slice(0, 120) } : {}),
    ...(input.ownerUid?.trim() ? { ownerUid: input.ownerUid.trim().slice(0, 128) } : {}),
    ward: Math.min(8, Math.max(1, Math.round(input.ward))),
    taxType: input.taxType,
    assessmentYear: input.assessmentYear.trim().slice(0, 16) || '2026-27',
    amount: Math.max(1, Math.round(Number(input.amount) || 0)),
    status: 'Pending',
  };

  try {
    await setDoc(doc(db, 'tax_receipts', id), payload);
    return payload;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `tax_receipts/${id}`);
  }
}

export async function logTaxPaymentInFirestore(
  tax: TaxReceiptRecord,
  paymentMode: NonNullable<TaxReceiptRecord['paymentMode']>,
  receiptRef: string,
  paidDate: string,
  actor: SmartUserProfile
): Promise<TaxReceiptRecord> {
  const patch: Partial<TaxReceiptRecord> = {
    status: 'Paid',
    paymentMode,
    receiptRef: receiptRef.trim().toUpperCase().slice(0, 64),
    paidDate: paidDate || new Date().toISOString().slice(0, 10),
    recordedBy: (actor.displayName || 'Panchayat Secretary').slice(0, 120),
  };

  try {
    await updateDoc(doc(db, 'tax_receipts', tax.id), patch);
    return { ...tax, ...patch };
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `tax_receipts/${tax.id}`);
  }
}

export async function lookupCitizenByContact(
  rawContact: string
): Promise<{ uid: string; matchedBy: 'email' | 'phone'; label: string } | null> {
  const trimmed = rawContact.trim();
  if (!trimmed) return null;

  try {
    if (trimmed.includes('@')) {
      const emailLower = trimmed.toLowerCase();
      const q = query(
        collection(db, 'users_private'),
        where('emailLower', '==', emailLower),
        limit(5)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        const d = snap.docs[0].data() as { uid?: string; email?: string };
        if (d.uid) return { uid: d.uid, matchedBy: 'email', label: d.email || emailLower };
      }
      // Fallback for older profiles created before emailLower was written
      const qLegacy = query(
        collection(db, 'users_private'),
        where('email', '==', trimmed),
        limit(5)
      );
      const legacySnap = await getDocs(qLegacy);
      if (!legacySnap.empty) {
        const d = legacySnap.docs[0].data() as { uid?: string; email?: string };
        if (d.uid) return { uid: d.uid, matchedBy: 'email', label: d.email || trimmed };
      }
      return null;
    }

    const digits = trimmed.replace(/\D/g, '');
    if (digits.length < 10) return null;
    const last10 = digits.slice(-10);
    const q = query(
      collection(db, 'users_private'),
      where('phoneDigits', '==', last10),
      limit(5)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const d = snap.docs[0].data() as { uid?: string; phone?: string };
      if (d.uid) return { uid: d.uid, matchedBy: 'phone', label: `••••••${last10.slice(-4)}` };
    }
    // Fallback for older profiles stored as +91XXXXXXXXXX
    const qLegacy = query(
      collection(db, 'users_private'),
      where('phone', '==', `+91${last10}`),
      limit(5)
    );
    const legacySnap = await getDocs(qLegacy);
    if (!legacySnap.empty) {
      const d = legacySnap.docs[0].data() as { uid?: string };
      if (d.uid) return { uid: d.uid, matchedBy: 'phone', label: `••••••${last10.slice(-4)}` };
    }
    return null;
  } catch (err) {
    console.warn('Citizen lookup warning:', err);
    return null;
  }
}

export async function linkTaxReceiptOwnerInFirestore(
  taxId: string,
  ownerUid: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tax_receipts', taxId), {
      ownerUid: ownerUid.trim().slice(0, 128),
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `tax_receipts/${taxId}`);
  }
}

export function subscribeOfficialUpiConfig(
  onData: (cfg: OfficialUpiConfig) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'tax_config', 'official'),
    (snap) => {
      if (snap.exists()) {
        const cfg = snap.data() as OfficialUpiConfig;
        cacheSet(UPI_CACHE_KEY, cfg);
        onData(cfg);
      } else {
        onData(cacheGet<OfficialUpiConfig>(UPI_CACHE_KEY, { upiId: '', payeeName: '' }));
      }
    },
    () => {
      onData(cacheGet<OfficialUpiConfig>(UPI_CACHE_KEY, { upiId: '', payeeName: '' }));
    }
  );
}

export async function saveOfficialUpiConfig(
  upiId: string,
  payeeName: string,
  actor: SmartUserProfile
): Promise<void> {
  const payload: OfficialUpiConfig = {
    upiId: upiId.trim().slice(0, 100),
    payeeName: (payeeName.trim() || 'Kokanarayanapalem Gram Panchayat').slice(0, 80),
    updatedAt: new Date().toISOString(),
    updatedByUid: actor.uid,
  };
  try {
    await setDoc(doc(db, 'tax_config', 'official'), payload);
    cacheSet(UPI_CACHE_KEY, payload);
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, 'tax_config/official');
  }
}

export async function saveBulkTaxReceiptsToFirestore(
  items: Array<Omit<TaxReceiptRecord, 'id'> & { id?: string; ownerUid?: string }>,
  actor: SmartUserProfile
): Promise<number> {
  if (!items.length) return 0;
  let written = 0;
  const CHUNK = 400;

  for (let i = 0; i < items.length; i += CHUNK) {
    const batch = writeBatch(db);
    const slice = items.slice(i, i + CHUNK);
    for (const row of slice) {
      const safeId = (row.id || makeServiceId('TAX'))
        .replace(/[^a-zA-Z0-9_-]/g, '-')
        .slice(0, 64);
      // Rules enforce status == 'Pending' on create; bulk import creates Pending assessments safely
      const payload: TaxReceiptRecord = {
        id: safeId,
        houseId: row.houseId.trim().toUpperCase().slice(0, 32),
        ownerName: row.ownerName.trim().slice(0, 120),
        ...(row.ownerNameTe?.trim() ? { ownerNameTe: row.ownerNameTe.trim().slice(0, 120) } : {}),
        ...(row.ownerUid?.trim() ? { ownerUid: row.ownerUid.trim().slice(0, 128) } : {}),
        ward: Math.min(8, Math.max(1, Math.round(Number(row.ward) || 1))),
        taxType: row.taxType === 'Water Tax' ? 'Water Tax' : 'House Tax',
        assessmentYear: (row.assessmentYear || '2026-27').trim().slice(0, 16),
        amount: Math.max(1, Math.round(Number(row.amount) || 0)),
        status: 'Pending',
        recordedBy: (actor.displayName || 'Panchayat CSV Import').slice(0, 120),
      };
      batch.set(doc(db, 'tax_receipts', safeId), payload);
      written += 1;
    }
    try {
      await batch.commit();
    } catch (err) {
      throw handleFirestoreError(err, OperationType.WRITE, 'tax_receipts (bulk CSV)');
    }
  }
  return written;
}

export function subscribeTaxClaims(
  user: SmartUserProfile | null,
  onData: (items: TaxClaim[]) => void
): Unsubscribe {
  if (!user) {
    onData([]);
    return () => undefined;
  }
  const isOfficial = ['admin', 'sarpanch', 'secretary'].includes(user.role);
  const q = isOfficial
    ? query(collection(db, 'tax_claims'), limit(200))
    : query(collection(db, 'tax_claims'), where('claimantUid', '==', user.uid), limit(50));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as TaxClaim)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(items);
    },
    (err) => {
      console.warn('Tax claims listener warning:', err);
      onData([]);
    }
  );
}

export async function createTaxClaimInFirestore(
  input: {
    houseId: string;
    ward: number;
    ownerNameOnBill: string;
    phoneMasked: string;
    note?: string;
  },
  user: SmartUserProfile
): Promise<TaxClaim> {
  const id = makeServiceId('CLM');
  const today = new Date().toISOString().slice(0, 10);
  const payload: TaxClaim = {
    id,
    claimantUid: user.uid,
    claimantName: (user.displayName || input.ownerNameOnBill || 'Citizen').trim().slice(0, 120),
    houseId: input.houseId.trim().toUpperCase().slice(0, 32),
    ward: Math.min(8, Math.max(1, Math.round(Number(input.ward) || 1))),
    ownerNameOnBill: input.ownerNameOnBill.trim().slice(0, 120),
    phoneMasked: (input.phoneMasked || '••••').slice(0, 20),
    ...(input.note?.trim() ? { note: input.note.trim().slice(0, 300) } : {}),
    status: 'Pending',
    createdAt: today,
    updatedAt: today,
  };
  try {
    await setDoc(doc(db, 'tax_claims', id), payload);
    return payload;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `tax_claims/${id}`);
  }
}

export async function reviewTaxClaimInFirestore(
  claim: TaxClaim,
  decision: 'Approved' | 'Rejected',
  reviewNote: string,
  actor: SmartUserProfile
): Promise<{ matchedCount: number }> {
  const today = new Date().toISOString().slice(0, 10);
  let matchedCount = 0;

  try {
    if (decision === 'Approved') {
      const q = query(
        collection(db, 'tax_receipts'),
        where('houseId', '==', claim.houseId.toUpperCase()),
        limit(50)
      );
      const snap = await getDocs(q);
      const batch = writeBatch(db);
      snap.docs.forEach((d) => {
        const rec = d.data() as TaxReceiptRecord;
        if (rec.ward === claim.ward && !rec.ownerUid) {
          batch.update(d.ref, { ownerUid: claim.claimantUid });
          matchedCount += 1;
        }
      });
      if (matchedCount > 0) {
        await batch.commit();
      }
    }

    await updateDoc(doc(db, 'tax_claims', claim.id), {
      status: decision,
      reviewedBy: (actor.displayName || 'Gram Panchayat Office').slice(0, 120),
      reviewNote: reviewNote.trim().slice(0, 300),
      matchedCount,
      updatedAt: today,
    });

    // Notify the citizen in-app
    const notifId = makeServiceId('NTF');
    await setDoc(doc(db, 'notifications', notifId), {
      recipientUid: claim.claimantUid,
      recipientRole: 'citizen',
      recipientWard: claim.ward,
      titleTe:
        decision === 'Approved'
          ? `ఇంటి ID ${claim.houseId} ధృవీకరించబడింది!`
          : `ఇంటి ID ${claim.houseId} క్లెయిమ్ తిరస్కరించబడింది`,
      titleEn:
        decision === 'Approved'
          ? `House ID ${claim.houseId} Linked!`
          : `House ID ${claim.houseId} Claim Rejected`,
      bodyTe:
        decision === 'Approved'
          ? `మీ ఖాతాకు ${matchedCount} పన్ను రసీదు(లు) లింక్ చేయబడ్డాయి. సేవలు → పన్ను రసీదులు లో చూడండి.`
          : `మీ క్లెయిమ్ తిరస్కరించబడింది.${reviewNote.trim() ? ` కారణం: ${reviewNote.trim().slice(0, 160)}` : ''}`,
      bodyEn:
        decision === 'Approved'
          ? `${matchedCount} tax bill(s) for ${claim.houseId} are now linked to your account.`
          : `Your claim was rejected.${reviewNote.trim() ? ` Reason: ${reviewNote.trim().slice(0, 160)}` : ''}`,
      priority: 'High',
      read: false,
      createdByUid: actor.uid,
      createdAt: serverTimestamp(),
    }).catch((err) => console.warn('Tax claim notification warning:', err));

    return { matchedCount };
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `tax_claims/${claim.id}`);
  }
}

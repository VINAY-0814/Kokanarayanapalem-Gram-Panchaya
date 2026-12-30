import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  Beneficiary,
  Disbursement,
  LedgerEntry,
  MeetingInput,
  MeetingRecord,
  PortalData,
  ProblemReport,
  ReviewItem,
  SchemeApplication,
  SchemeApplicationStatus,
  VillageMeta,
  Ward,
  WorkItem,
} from '../types/portal';
import { db, handleFirestoreError, OperationType } from './firebase';

export function maskHouseId(houseId: string): string {
  const clean = (houseId || '').trim();
  if (clean.length <= 2) return 'H-•••';
  const parts = clean.split('-');
  if (parts.length >= 2) return `${parts[0]}-••${parts[parts.length - 1].slice(-1)}`;
  return `${clean.slice(0, 2)}•••`;
}

export function maskRationIdForPublic(rationId: string): string {
  const clean = (rationId || '').trim();
  if (clean.length <= 4) return '••••';
  return `${clean.slice(0, 3)}••••${clean.slice(-2)}`;
}

export function maskPhoneForPublic(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  return `••••••${digits.slice(-4)}`;
}

export interface PrivateWelfarePii {
  houseId: string;
  rationId: string;
  aadhaar4: string;
  phone: string;
  guardian?: string;
  name?: string;
  applicantUid?: string;
}

export interface UnifiedVillageHandlers {
  onMeta?: (meta: Partial<VillageMeta> & { notice?: string; noticeTe?: string }) => void;
  onWards?: (wards: Ward[]) => void;
  onLedger?: (ledger: LedgerEntry[]) => void;
  onBeneficiaries?: (beneficiaries: Beneficiary[]) => void;
  onDisbursements?: (disbursements: Disbursement[]) => void;
  onWorks?: (works: WorkItem[]) => void;
  onMeetings?: (meetings: MeetingRecord[]) => void;
  onProblems?: (problems: ProblemReport[]) => void;
  onReviews?: (reviews: ReviewItem[]) => void;
  onSchemeApplications?: (apps: SchemeApplication[]) => void;
}

// Subscribe to all unified village portal collections in real time
export function subscribeUnifiedVillageData(handlers: UnifiedVillageHandlers): () => void {
  const unsubs: Unsubscribe[] = [];

  if (handlers.onMeta) {
    unsubs.push(
      onSnapshot(
        doc(db, 'portal_meta', 'main'),
        (snap) => {
          if (snap.exists()) handlers.onMeta?.(snap.data() as Partial<VillageMeta> & { notice?: string; noticeTe?: string });
        },
        () => undefined
      )
    );
  }

  if (handlers.onWards) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'wards'), limit(20)),
        (snap) => {
          if (snap.empty) return;
          const list = snap.docs
            .map((d) => {
              const x = d.data();
              return {
                id: Number(x.id),
                name: String(x.nameEn || x.name || `Ward ${x.id}`),
                te: String(x.nameTe || x.te || `వార్డు ${x.id}`),
                member: String(x.memberNameEn || x.member || ''),
                memberTe: String(x.memberNameTe || x.memberTe || ''),
                phone: String(x.phone || ''),
                pin: String(x.pin || ''),
                households: Number(x.households || 0),
                budget: Number(x.budget || 0),
              } as Ward;
            })
            .sort((a, b) => a.id - b.id);
          handlers.onWards?.(list);
        },
        () => undefined
      )
    );
  }

  if (handlers.onLedger) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'ledger'), limit(200)),
        (snap) => {
          if (snap.empty) return;
          const list = snap.docs
            .map((d) => d.data() as LedgerEntry)
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
          handlers.onLedger?.(list);
        },
        () => undefined
      )
    );
  }

  if (handlers.onBeneficiaries) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'beneficiaries'), limit(200)),
        (snap) => {
          if (snap.empty) return;
          const list = snap.docs
            .map((d) => d.data() as Beneficiary)
            .sort((a, b) => a.id.localeCompare(b.id));
          handlers.onBeneficiaries?.(list);
        },
        () => undefined
      )
    );
  }

  if (handlers.onDisbursements) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'disbursements'), limit(300)),
        (snap) => {
          if (snap.empty) return;
          const list = snap.docs
            .map((d) => d.data() as Disbursement)
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
          handlers.onDisbursements?.(list);
        },
        () => undefined
      )
    );
  }

  if (handlers.onWorks) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'works'), limit(100)),
        (snap) => {
          if (snap.empty) return;
          handlers.onWorks?.(snap.docs.map((d) => d.data() as WorkItem));
        },
        () => undefined
      )
    );
  }

  if (handlers.onMeetings) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'meetings'), limit(100)),
        (snap) => {
          if (snap.empty) return;
          const list = snap.docs
            .map((d) => d.data() as MeetingRecord)
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
          handlers.onMeetings?.(list);
        },
        () => undefined
      )
    );
  }

  if (handlers.onProblems) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'problems'), limit(150)),
        (snap) => {
          if (snap.empty) return;
          const list = snap.docs
            .map((d) => d.data() as ProblemReport)
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
          handlers.onProblems?.(list);
        },
        () => undefined
      )
    );
  }

  if (handlers.onReviews) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'reviews'), limit(100)),
        (snap) => {
          if (snap.empty) return;
          const list = snap.docs
            .map((d) => d.data() as ReviewItem)
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
          handlers.onReviews?.(list);
        },
        () => undefined
      )
    );
  }

  if (handlers.onSchemeApplications) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'scheme_applications'), limit(150)),
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as SchemeApplication)
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
          handlers.onSchemeApplications?.(list);
        },
        () => undefined
      )
    );
  }

  return () => {
    unsubs.forEach((fn) => fn());
  };
}

// One-time migration: pushes portalSeed.json records into live Firestore collections
export async function migratePortalSeedToFirestore(seed: PortalData): Promise<number> {
  const batch = writeBatch(db);
  let count = 0;

  batch.set(doc(db, 'portal_meta', 'main'), {
    village: seed.meta.village,
    villageTe: seed.meta.villageTe,
    openingBalance: seed.meta.openingBalance,
    lastUpdated: seed.meta.lastUpdated,
    notice: seed.notice,
    noticeTe: seed.noticeTe,
    updatedAt: serverTimestamp(),
  });
  count++;

  for (const w of seed.wards) {
    batch.set(doc(db, 'wards', `ward_${w.id}`), {
      id: w.id,
      nameEn: w.name,
      nameTe: w.te,
      memberNameEn: w.member,
      memberNameTe: w.memberTe,
      households: w.households,
      budget: w.budget,
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  for (const l of seed.ledger) {
    batch.set(doc(db, 'ledger', l.id), l);
    count++;
  }

  for (const b of seed.beneficiaries) {
    batch.set(doc(db, 'beneficiaries', b.id), {
      ...b,
      houseId: maskHouseId(b.houseId),
      rationId: maskRationIdForPublic(b.rationId),
      aadhaar4: 'XXXX',
      phone: maskPhoneForPublic(b.phone),
    });
    batch.set(doc(db, 'beneficiaries_private', b.id), {
      id: b.id,
      name: b.name,
      ward: b.ward,
      houseId: b.houseId,
      rationId: b.rationId,
      aadhaar4: b.aadhaar4,
      phone: b.phone || '',
      guardian: b.guardian || 'Self',
      updatedAt: serverTimestamp(),
    });
    count++;
  }

  for (const d of seed.disbursements) {
    batch.set(doc(db, 'disbursements', d.id), d);
    count++;
  }

  for (const wk of seed.works) {
    batch.set(doc(db, 'works', wk.id), wk);
    count++;
  }

  for (const m of seed.meetings) {
    batch.set(doc(db, 'meetings', m.id), m);
    count++;
  }

  for (const p of seed.problems) {
    batch.set(doc(db, 'problems', p.id), p);
    count++;
  }

  for (const r of seed.reviews || []) {
    batch.set(doc(db, 'reviews', r.id), r);
    count++;
  }

  try {
    await batch.commit();
    return count;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, 'portal_seed_migration');
  }
}

export async function saveNoticeToFirestore(notice: string, noticeTe: string): Promise<void> {
  try {
    await setDoc(
      doc(db, 'portal_meta', 'main'),
      {
        notice,
        noticeTe,
        lastUpdated: new Date().toISOString().slice(0, 10),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, 'portal_meta/main');
  }
}

export async function saveLedgerEntryToFirestore(entry: LedgerEntry): Promise<void> {
  try {
    await setDoc(doc(db, 'ledger', entry.id), entry);
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `ledger/${entry.id}`);
  }
}

export async function saveBeneficiaryToFirestore(b: Beneficiary): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, 'beneficiaries', b.id), {
    ...b,
    houseId: maskHouseId(b.houseId),
    rationId: maskRationIdForPublic(b.rationId),
    aadhaar4: 'XXXX',
    phone: maskPhoneForPublic(b.phone),
  });
  batch.set(doc(db, 'beneficiaries_private', b.id), {
    id: b.id,
    name: b.name,
    ward: b.ward,
    houseId: b.houseId.toUpperCase(),
    rationId: b.rationId.toUpperCase(),
    aadhaar4: b.aadhaar4,
    phone: b.phone || '',
    guardian: b.guardian || 'Self',
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `beneficiaries/${b.id}`);
  }
}

export async function fetchAllBeneficiariesPrivate(): Promise<Map<string, PrivateWelfarePii>> {
  const map = new Map<string, PrivateWelfarePii>();
  try {
    const snap = await getDocs(query(collection(db, 'beneficiaries_private'), limit(200)));
    snap.docs.forEach((d) => {
      map.set(d.id, d.data() as PrivateWelfarePii);
    });
  } catch {
    // non-official callers cannot read private PII
  }
  return map;
}

export async function fetchAllSchemeApplicationsPrivate(): Promise<Map<string, PrivateWelfarePii>> {
  const map = new Map<string, PrivateWelfarePii>();
  try {
    const snap = await getDocs(query(collection(db, 'scheme_applications_private'), limit(150)));
    snap.docs.forEach((d) => {
      map.set(d.id, d.data() as PrivateWelfarePii);
    });
  } catch {
    // non-official callers cannot list private PII
  }
  return map;
}

export async function fetchSchemeApplicationPrivate(appId: string): Promise<PrivateWelfarePii | null> {
  try {
    const snap = await getDoc(doc(db, 'scheme_applications_private', appId));
    if (!snap.exists()) return null;
    return snap.data() as PrivateWelfarePii;
  } catch {
    return null;
  }
}

export async function syncWardNameToFirestore(params: {
  ward: number;
  wardNameEn: string;
  wardNameTe: string;
  memberNameEn: string;
  memberNameTe: string;
  memberUid?: string;
}): Promise<void> {
  try {
    const payload: Record<string, unknown> = {
      id: params.ward,
      nameEn: params.wardNameEn.slice(0, 100),
      nameTe: params.wardNameTe.slice(0, 120),
      memberNameEn: params.memberNameEn.slice(0, 120),
      memberNameTe: params.memberNameTe.slice(0, 140),
      updatedAt: serverTimestamp(),
    };
    if (params.memberUid) {
      payload.memberUid = params.memberUid.slice(0, 128);
    }
    await setDoc(doc(db, 'wards', `ward_${params.ward}`), payload, { merge: true });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `wards/ward_${params.ward}`);
  }
}

export async function saveDisbursementToFirestore(d: Disbursement): Promise<void> {
  try {
    await setDoc(doc(db, 'disbursements', d.id), d);
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `disbursements/${d.id}`);
  }
}

export async function saveWorkToFirestore(w: WorkItem): Promise<void> {
  try {
    await setDoc(doc(db, 'works', w.id), w);
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `works/${w.id}`);
  }
}

export async function updateWorkInFirestore(
  id: string,
  progress: number,
  spent: number,
  status: string,
  beforePhoto?: string | null,
  afterPhoto?: string | null
): Promise<void> {
  try {
    const payload: Record<string, unknown> = { progress, spent, status };
    if (beforePhoto !== undefined) payload.beforePhoto = beforePhoto;
    if (afterPhoto !== undefined) payload.afterPhoto = afterPhoto;
    await updateDoc(doc(db, 'works', id), payload);
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `works/${id}`);
  }
}

export async function saveMeetingToFirestore(m: MeetingRecord): Promise<void> {
  try {
    await setDoc(doc(db, 'meetings', m.id), m);
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `meetings/${m.id}`);
  }
}

export async function appendMeetingInputInFirestore(
  meeting: MeetingRecord,
  input: MeetingInput
): Promise<void> {
  try {
    await updateDoc(doc(db, 'meetings', meeting.id), {
      inputs: [...(meeting.inputs || []), input],
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `meetings/${meeting.id}`);
  }
}

export async function updateMeetingMinutesInFirestore(
  id: string,
  decisions: string,
  attendance: string,
  status: string,
  decisionsTe?: string,
  attendanceTe?: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'meetings', id), {
      decisions,
      decisionsTe: decisionsTe ?? decisions,
      attendance,
      attendanceTe: attendanceTe ?? attendance,
      status,
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `meetings/${id}`);
  }
}

export async function saveProblemToFirestore(p: ProblemReport): Promise<void> {
  try {
    await setDoc(doc(db, 'problems', p.id), p);
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `problems/${p.id}`);
  }
}

export async function updateProblemInFirestore(
  id: string,
  status: string,
  note: string,
  resPhoto: string | null
): Promise<void> {
  try {
    await updateDoc(doc(db, 'problems', id), { status, note, noteTe: note, resPhoto });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `problems/${id}`);
  }
}

export async function saveReviewToFirestore(r: ReviewItem): Promise<void> {
  try {
    await setDoc(doc(db, 'reviews', r.id), r);
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `reviews/${r.id}`);
  }
}

export async function submitSchemeApplicationToFirestore(app: SchemeApplication): Promise<void> {
  const batch = writeBatch(db);
  // Public doc stores ONLY masked identifiers — zero raw phone/ration/aadhaar/houseId leak!
  batch.set(doc(db, 'scheme_applications', app.id), {
    ...app,
    houseId: maskHouseId(app.houseId),
    rationId: maskRationIdForPublic(app.rationId),
    aadhaar4: 'XXXX',
    phone: maskPhoneForPublic(app.phone),
    updatedAt: new Date().toISOString().slice(0, 10),
  });
  // Isolated private doc readable only by applicant owner or authorized officials
  batch.set(doc(db, 'scheme_applications_private', app.id), {
    id: app.id,
    applicantUid: app.applicantUid,
    name: app.name.slice(0, 120),
    ward: app.ward,
    houseId: app.houseId.trim().toUpperCase().slice(0, 40),
    rationId: app.rationId.trim().toUpperCase().slice(0, 40),
    aadhaar4: app.aadhaar4.trim(),
    phone: (app.phone || '').trim().slice(0, 20),
    guardian: (app.guardian || 'Self').slice(0, 120),
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `scheme_applications/${app.id}`);
  }
}

export async function updateSchemeApplicationStatusInFirestore(
  id: string,
  status: SchemeApplicationStatus,
  reviewerNote: string,
  reviewedBy: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'scheme_applications', id), {
      status,
      reviewerNote,
      reviewedBy,
      updatedAt: new Date().toISOString().slice(0, 10),
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `scheme_applications/${id}`);
  }
}

export function extractAadhaarLast4(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length === 12) return digits.slice(-4);
  if (digits.length === 4) return digits;
  return '';
}

export function formatMaskedAadhaar(raw: string): string {
  const last4 = extractAadhaarLast4(raw);
  return last4 ? `XXXX-XXXX-${last4}` : 'XXXX-XXXX-XXXX';
}

export async function saveBulkBeneficiariesToFirestore(
  items: Beneficiary[],
  chunkSize = 150
): Promise<number> {
  let written = 0;
  for (let i = 0; i < items.length; i += chunkSize) {
    const slice = items.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const b of slice) {
      const safeLast4 = extractAadhaarLast4(b.aadhaar4) || '0000';
      // Public record: strictly masked identifiers, zero raw Aadhaar or phone
      batch.set(doc(db, 'beneficiaries', b.id), {
        id: b.id,
        name: b.name.trim().slice(0, 140),
        nameTe: (b.nameTe || b.name).trim().slice(0, 140),
        ward: Math.min(8, Math.max(1, Number(b.ward) || 1)),
        category: (b.category || 'Eligible Family').slice(0, 80),
        houseId: maskHouseId(b.houseId),
        rationId: maskRationIdForPublic(b.rationId),
        aadhaar4: 'XXXX',
        age: Math.max(0, Math.min(130, Number(b.age) || 0)),
        guardian: (b.guardian || 'Self').slice(0, 120),
        guardianTe: (b.guardianTe || b.guardian || 'Self').slice(0, 120),
        phone: maskPhoneForPublic(b.phone),
        status: (b.status || 'Verified').slice(0, 40),
        verifiedBy: (b.verifiedBy || 'Admin Import').slice(0, 120),
      });
      // Private record: official-only audit fields with ONLY last-4 Aadhaar digits (never full 12-digit Aadhaar)
      batch.set(doc(db, 'beneficiaries_private', b.id), {
        id: b.id,
        name: b.name.trim().slice(0, 140),
        ward: Math.min(8, Math.max(1, Number(b.ward) || 1)),
        houseId: (b.houseId || '').trim().toUpperCase().slice(0, 40),
        rationId: (b.rationId || '').trim().toUpperCase().slice(0, 40),
        aadhaar4: safeLast4,
        phone: (b.phone || '').replace(/\D/g, '').slice(-10).slice(0, 20),
        guardian: (b.guardian || 'Self').slice(0, 120),
        updatedAt: serverTimestamp(),
      });
      written++;
    }
    try {
      await batch.commit();
    } catch (err) {
      throw handleFirestoreError(err, OperationType.WRITE, 'beneficiaries_bulk_import');
    }
  }
  return written;
}

export async function batchVerifyBeneficiariesInFirestore(
  items: Beneficiary[],
  newStatus: 'Verified' | 'Pending Verification' | 'Flagged',
  verifiedBy: string
): Promise<number> {
  let updated = 0;
  for (let i = 0; i < items.length; i += 200) {
    const slice = items.slice(i, i + 200);
    const batch = writeBatch(db);
    for (const b of slice) {
      batch.set(
        doc(db, 'beneficiaries', b.id),
        {
          id: b.id,
          name: b.name.slice(0, 140),
          ward: Math.min(8, Math.max(1, Number(b.ward) || 1)),
          status: newStatus,
          aadhaar4: 'XXXX',
          verifiedBy: verifiedBy.slice(0, 120),
        },
        { merge: true }
      );
      updated++;
    }
    try {
      await batch.commit();
    } catch (err) {
      throw handleFirestoreError(err, OperationType.UPDATE, 'beneficiaries_bulk_verify');
    }
  }
  return updated;
}

export async function saveBulkLedgerToFirestore(
  entries: LedgerEntry[],
  chunkSize = 200
): Promise<number> {
  let written = 0;
  for (let i = 0; i < entries.length; i += chunkSize) {
    const slice = entries.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const entry of slice) {
      batch.set(doc(db, 'ledger', entry.id), {
        ...entry,
        desc: entry.desc.slice(0, 1000),
        descTe: (entry.descTe || entry.desc).slice(0, 1200),
        ward: Math.min(8, Math.max(0, Number(entry.ward) || 0)),
        amount: Math.max(0, Number(entry.amount) || 0),
      });
      written++;
    }
    try {
      await batch.commit();
    } catch (err) {
      throw handleFirestoreError(err, OperationType.WRITE, 'ledger_bulk_import');
    }
  }
  return written;
}

export async function saveBulkWardsToFirestore(wards: Ward[]): Promise<number> {
  const batch = writeBatch(db);
  for (const w of wards) {
    const wid = Math.min(8, Math.max(1, Number(w.id) || 1));
    batch.set(
      doc(db, 'wards', `ward_${wid}`),
      {
        id: wid,
        nameEn: (w.name || `Ward ${wid}`).slice(0, 100),
        nameTe: (w.te || `వార్డు ${wid}`).slice(0, 120),
        memberNameEn: (w.member || '').slice(0, 120),
        memberNameTe: (w.memberTe || w.member || '').slice(0, 140),
        households: Math.max(0, Math.min(5000, Math.round(Number(w.households) || 0))),
        budget: Math.max(0, Number(w.budget) || 0),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }
  try {
    await batch.commit();
    return wards.length;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, 'wards_bulk_import');
  }
}


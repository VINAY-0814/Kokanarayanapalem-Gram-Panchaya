import {
  collection,
  deleteDoc,
  doc,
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
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  EmergencyContact,
  PublicAsset,
  SuggestionCategory,
  SuggestionStatus,
  VillageSuggestion,
} from '../types/portal';
import type { SmartUserProfile } from './firestoreService';

export const VERIFIED_NATIONAL_HELPLINES: EmergencyContact[] = [
  {
    id: 'NAT-100',
    category: 'Police',
    nameEn: 'Police Emergency',
    nameTe: 'పోలీస్ అత్యవసర సేవ',
    phone: '100',
    descriptionEn: 'National 24x7 emergency police helpline',
    descriptionTe: '24 గంటల జాతీయ పోలీస్ అత్యవసర నంబర్',
    isNationalVerified: true,
    hours: '24x7',
  },
  {
    id: 'NAT-108',
    category: 'Medical',
    nameEn: 'Ambulance / Emergency Medical (108)',
    nameTe: 'అంబులెన్స్ / అత్యవసర వైద్య సేవ (108)',
    phone: '108',
    descriptionEn: 'Andhra Pradesh free emergency ambulance service',
    descriptionTe: 'ఆంధ్రప్రదేశ్ ఉచిత అత్యవసర అంబులెన్స్ సేవ',
    isNationalVerified: true,
    hours: '24x7',
  },
  {
    id: 'NAT-101',
    category: 'Fire',
    nameEn: 'Fire & Rescue Service',
    nameTe: 'అగ్నిమాపక సేవ (101)',
    phone: '101',
    descriptionEn: 'Emergency fire brigade and rescue',
    descriptionTe: 'అత్యవసర అగ్నిమాపక మరియు రక్షణ సేవ',
    isNationalVerified: true,
    hours: '24x7',
  },
  {
    id: 'NAT-1098',
    category: 'Child Helpline',
    nameEn: 'Childline India (1098)',
    nameTe: 'చైల్డ్‌లైన్ (1098)',
    phone: '1098',
    descriptionEn: '24x7 national helpline for children in distress',
    descriptionTe: 'పిల్లల రక్షణ కోసం 24 గంటల ఉచిత హెల్ప్‌లైన్',
    isNationalVerified: true,
    hours: '24x7',
  },
  {
    id: 'NAT-181',
    category: 'Women Helpline',
    nameEn: 'Women Helpline (181)',
    nameTe: 'మహిళా హెల్ప్‌లైన్ (181)',
    phone: '181',
    descriptionEn: '24x7 national helpline for women safety and support',
    descriptionTe: 'మహిళల భద్రత మరియు సహాయం కోసం 24 గంటల సేవ',
    isNationalVerified: true,
    hours: '24x7',
  },
  {
    id: 'NAT-1912',
    category: 'Electricity',
    nameEn: 'Electricity Fault Helpline (1912)',
    nameTe: 'విద్యుత్ అంతరాయ ఫిర్యాదు (1912)',
    phone: '1912',
    descriptionEn: 'Official power outage and electrical safety complaint line',
    descriptionTe: 'విద్యుత్ సమస్యలు మరియు భద్రత కోసం అధికారిక నంబర్',
    isNationalVerified: true,
    hours: '24x7',
  },
];

export const SUGGESTION_CATEGORIES: Array<{ key: SuggestionCategory; te: string }> = [
  { key: 'Roads & Drains', te: 'రోడ్లు & డ్రైనేజీ' },
  { key: 'Water Supply', te: 'తాగునీటి సరఫరా' },
  { key: 'Sanitation & Waste', te: 'పారిశుధ్యం & చెత్త' },
  { key: 'Streetlights & Power', te: 'వీధి దీపాలు & విద్యుత్' },
  { key: 'Schools & Anganwadi', te: 'పాఠశాలలు & అంగన్‌వాడీ' },
  { key: 'Health & Nutrition', te: 'ఆరోగ్యం & పోషకాహారం' },
  { key: 'Digital Services', te: 'డిజిటల్ సేవలు' },
  { key: 'Greening & Environment', te: 'హరితహారం & పర్యావరణం' },
];

export const ASSET_CATEGORIES: Array<{ key: PublicAsset['category']; te: string }> = [
  { key: 'Roads', te: 'రోడ్లు' },
  { key: 'Streetlights', te: 'వీధి దీపాలు' },
  { key: 'Water Tanks', te: 'నీటి ట్యాంకులు' },
  { key: 'Drains', te: 'డ్రైనేజీ కాలువలు' },
  { key: 'Community Buildings', te: 'సామాజిక భవనాలు' },
  { key: 'Public Toilets', te: 'ప్రజా మరుగుదొడ్లు' },
  { key: 'Sanitation Equipment', te: 'పారిశుధ్య పరికరాలు' },
  { key: 'Public Spaces', te: 'ప్రజా స్థలాలు / పార్కులు' },
];

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

// ============================================================================
// Village Suggestions & Duplicate-Vote Prevention
// ============================================================================
export function subscribeSuggestions(onData: (items: VillageSuggestion[]) => void): Unsubscribe {
  const q = query(collection(db, 'suggestions'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as VillageSuggestion)
        .sort((a, b) => (b.votesCount || 0) - (a.votesCount || 0));
      onData(items);
    },
    (err) => {
      console.warn('Suggestions listener warning:', err);
      onData([]);
    }
  );
}

export function subscribeUserSuggestionVotes(
  uid: string,
  onData: (votedIds: Set<string>) => void
): Unsubscribe {
  const q = query(collection(db, 'suggestion_votes'), where('voterUid', '==', uid), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const ids = new Set<string>();
      for (const d of snap.docs) {
        const data = d.data() as { suggestionId?: string };
        if (data.suggestionId) ids.add(data.suggestionId);
      }
      onData(ids);
    },
    () => onData(new Set())
  );
}

export async function createSuggestion(
  input: {
    title: string;
    description: string;
    category: SuggestionCategory;
    ward: number;
  },
  actor: SmartUserProfile
): Promise<VillageSuggestion> {
  const id = makeId('SUG');
  const nowIso = new Date().toISOString();
  const payload: VillageSuggestion = {
    id,
    title: input.title.trim().slice(0, 180),
    description: input.description.trim().slice(0, 2000),
    category: input.category,
    ward: input.ward,
    authorUid: actor.uid,
    authorName: actor.displayName,
    status: 'Open',
    votesCount: 0,
    date: nowIso.slice(0, 10),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  try {
    await setDoc(doc(db, 'suggestions', id), payload);

    // Best-effort bilingual in-app alerts for Sarpanch/Officials and the Ward Member
    const cleanTitle = payload.title.slice(0, 120);
    const sarpanchNotifId = makeId('NTF');
    const wardNotifId = makeId('NTF');
    await Promise.all([
      setDoc(doc(db, 'notifications', sarpanchNotifId), {
        recipientUid: 'sarpanch_officials',
        recipientRole: 'sarpanch',
        recipientWard: payload.ward,
        suggestionId: id,
        titleTe: `కొత్త గ్రామ సూచన · వార్డు ${payload.ward}`,
        titleEn: `New Village Suggestion · Ward ${payload.ward}`,
        bodyTe: `${payload.authorName}: "${cleanTitle}" (${payload.category})`,
        bodyEn: `${payload.authorName}: "${cleanTitle}" (${payload.category})`,
        priority: 'Medium',
        read: false,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
      }),
      setDoc(doc(db, 'notifications', wardNotifId), {
        recipientUid: `ward_role_${payload.ward}`,
        recipientRole: 'ward_member',
        recipientWard: payload.ward,
        suggestionId: id,
        titleTe: `మీ వార్డులో కొత్త సూచన (వార్డు ${payload.ward})`,
        titleEn: `New Suggestion in Ward ${payload.ward}`,
        bodyTe: `${payload.authorName}: "${cleanTitle}"`,
        bodyEn: `${payload.authorName}: "${cleanTitle}"`,
        priority: 'Medium',
        read: false,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
      }),
    ]).catch((notifErr) => console.warn('Suggestion notification warning:', notifErr));

    return payload;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, 'suggestions');
  }
}

export async function voteSuggestionTx(suggestionId: string, actor: SmartUserProfile): Promise<void> {
  const voteDocId = `${suggestionId}_${actor.uid}`;
  const sugRef = doc(db, 'suggestions', suggestionId);
  const voteRef = doc(db, 'suggestion_votes', voteDocId);
  try {
    await runTransaction(db, async (tx) => {
      const existingVote = await tx.get(voteRef);
      if (existingVote.exists()) {
        throw new Error('You have already supported this suggestion.');
      }
      const sugSnap = await tx.get(sugRef);
      if (!sugSnap.exists()) {
        throw new Error('Suggestion not found.');
      }
      const current = Number((sugSnap.data() as VillageSuggestion).votesCount || 0);
      tx.set(voteRef, {
        id: voteDocId,
        suggestionId,
        voterUid: actor.uid,
        createdAt: new Date().toISOString(),
      });
      tx.update(sugRef, {
        votesCount: current + 1,
        updatedAt: new Date().toISOString(),
      });
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `suggestions/${suggestionId}`);
  }
}

export async function updateSuggestionStatus(
  suggestionId: string,
  status: SuggestionStatus,
  officialNote: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'suggestions', suggestionId), {
      status,
      officialNote: officialNote.trim().slice(0, 600),
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    throw handleFirestoreError(err, OperationType.UPDATE, `suggestions/${suggestionId}`);
  }
}

// ============================================================================
// Public Assets Management
// ============================================================================
export function subscribePublicAssets(onData: (items: PublicAsset[]) => void): Unsubscribe {
  const q = query(collection(db, 'public_assets'), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as PublicAsset)
        .sort((a, b) => a.ward - b.ward || a.name.localeCompare(b.name));
      onData(items);
    },
    (err) => {
      console.warn('Public assets listener warning:', err);
      onData([]);
    }
  );
}

export async function savePublicAsset(
  asset: Omit<PublicAsset, 'id' | 'updatedAt'> & { id?: string }
): Promise<PublicAsset> {
  const id = asset.id || makeId('AST');
  const payload: PublicAsset = {
    ...asset,
    id,
    name: asset.name.trim().slice(0, 160),
    location: asset.location.trim().slice(0, 260),
    lastInspectionNote: (asset.lastInspectionNote || '').trim().slice(0, 600),
    updatedAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'public_assets', id), payload, { merge: true });
    return payload;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, 'public_assets');
  }
}

export async function deletePublicAsset(assetId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'public_assets', assetId));
  } catch (err) {
    throw handleFirestoreError(err, OperationType.DELETE, `public_assets/${assetId}`);
  }
}

// ============================================================================
// Emergency & Important Contacts (Verified National + Admin-Added Local)
// ============================================================================
export function subscribeEmergencyContacts(onData: (items: EmergencyContact[]) => void): Unsubscribe {
  const q = query(collection(db, 'emergency_contacts'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const custom = snap.docs.map((d) => d.data() as EmergencyContact);
      onData(custom);
    },
    () => onData([])
  );
}

export async function saveEmergencyContact(
  contact: Omit<EmergencyContact, 'id' | 'updatedAt'> & { id?: string }
): Promise<EmergencyContact> {
  const id = contact.id || makeId('EMG');
  const payload: EmergencyContact = {
    ...contact,
    id,
    nameEn: contact.nameEn.trim().slice(0, 120),
    nameTe: contact.nameTe.trim().slice(0, 140),
    phone: contact.phone.trim().slice(0, 24),
    descriptionEn: (contact.descriptionEn || '').trim().slice(0, 240),
    descriptionTe: (contact.descriptionTe || '').trim().slice(0, 240),
    hours: (contact.hours || '').trim().slice(0, 60),
    isNationalVerified: false,
    updatedAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'emergency_contacts', id), payload, { merge: true });
    return payload;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.WRITE, 'emergency_contacts');
  }
}

export async function deleteEmergencyContact(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'emergency_contacts', id));
  } catch (err) {
    throw handleFirestoreError(err, OperationType.DELETE, `emergency_contacts/${id}`);
  }
}

export { serverTimestamp };

import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { SmartUserProfile } from './firestoreService';
import type { ComplaintPriority } from './smartData';

export interface FirestoreWardBroadcast {
  id: string;
  title: string;
  transcriptTe: string;
  translationEn?: string;
  priority: ComplaintPriority;
  isUrgent: boolean;
  targetWards: number[];
  senderUid: string;
  senderName: string;
  messageBody: string;
  createdAt: string;
  smsStatus?: 'queued' | 'sent' | 'failed';
  whatsappStatus?: 'queued' | 'sent' | 'failed';
}

export interface FirestoreWardBroadcastAck {
  id: string; // deterministic: `${broadcastId}_W${ward}`
  broadcastId: string;
  ward: number;
  acknowledgedByUid: string;
  acknowledgedByName: string;
  ackNote?: string;
  acknowledgedAt: string;
}

export function makeBroadcastAckId(broadcastId: string, ward: number): string {
  return `${broadcastId}_W${ward}`;
}

export async function saveWardBroadcastToFirestore(
  input: Omit<FirestoreWardBroadcast, 'createdAt' | 'senderUid' | 'senderName'> & {
    createdAt?: string;
  },
  actor: SmartUserProfile
): Promise<FirestoreWardBroadcast> {
  const safeId = input.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const payload: FirestoreWardBroadcast = {
    id: safeId,
    title: input.title.trim().slice(0, 120) || 'Ward Voice Alert',
    transcriptTe: input.transcriptTe.trim().slice(0, 1200),
    ...(input.translationEn?.trim() ? { translationEn: input.translationEn.trim().slice(0, 1200) } : {}),
    priority: input.priority,
    isUrgent: input.priority === 'Emergency' || Boolean(input.isUrgent),
    targetWards: Array.from(new Set(input.targetWards.filter((w) => Number.isInteger(w) && w >= 1 && w <= 8))).sort(
      (a, b) => a - b
    ),
    senderUid: actor.uid,
    senderName: (actor.displayName || 'Sarpanch').slice(0, 120),
    messageBody: input.messageBody.slice(0, 2500),
    createdAt: input.createdAt || new Date().toISOString(),
    ...(input.smsStatus ? { smsStatus: input.smsStatus } : {}),
    ...(input.whatsappStatus ? { whatsappStatus: input.whatsappStatus } : {}),
  };

  try {
    await setDoc(doc(db, 'ward_broadcasts', safeId), payload);
    return payload;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `ward_broadcasts/${safeId}`);
  }
}

export async function acknowledgeWardBroadcastInFirestore(
  broadcastId: string,
  ward: number,
  ackNote: string,
  actor: SmartUserProfile
): Promise<FirestoreWardBroadcastAck> {
  const safeBroadcastId = broadcastId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const safeWard = Math.min(8, Math.max(1, Math.round(ward)));
  const ackId = makeBroadcastAckId(safeBroadcastId, safeWard);
  const cleanNote = ackNote.trim().slice(0, 300);

  const payload: FirestoreWardBroadcastAck = {
    id: ackId,
    broadcastId: safeBroadcastId,
    ward: safeWard,
    acknowledgedByUid: actor.uid,
    acknowledgedByName: (actor.displayName || `Ward ${safeWard} Member`).slice(0, 120),
    ...(cleanNote ? { ackNote: cleanNote } : {}),
    acknowledgedAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, 'ward_broadcast_acks', ackId), payload);
    return payload;
  } catch (err) {
    throw handleFirestoreError(err, OperationType.CREATE, `ward_broadcast_acks/${ackId}`);
  }
}

export function subscribeWardBroadcasts(
  actor: SmartUserProfile | null,
  onData: (items: FirestoreWardBroadcast[]) => void
): Unsubscribe {
  if (!actor || actor.isActive === false || !['admin', 'sarpanch', 'ward_member'].includes(actor.role)) {
    onData([]);
    return () => undefined;
  }
  const q = query(collection(db, 'ward_broadcasts'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as FirestoreWardBroadcast)
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(items);
    },
    (err) => {
      console.warn('Ward broadcasts listener warning:', err);
      onData([]);
    }
  );
}

export function subscribeWardBroadcastAcks(
  actor: SmartUserProfile | null,
  onData: (items: FirestoreWardBroadcastAck[]) => void
): Unsubscribe {
  if (!actor || actor.isActive === false) {
    onData([]);
    return () => undefined;
  }
  const isBroadcastAdmin = ['admin', 'sarpanch'].includes(actor.role);
  if (!isBroadcastAdmin && actor.role !== 'ward_member') {
    onData([]);
    return () => undefined;
  }

  const q = isBroadcastAdmin
    ? query(collection(db, 'ward_broadcast_acks'), limit(300))
    : query(
        collection(db, 'ward_broadcast_acks'),
        where('ward', '==', actor.ward || 0),
        limit(100)
      );

  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as FirestoreWardBroadcastAck));
    },
    (err) => {
      console.warn('Ward broadcast acks listener warning:', err);
      onData([]);
    }
  );
}

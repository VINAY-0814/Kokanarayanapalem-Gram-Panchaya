import type { Lang } from '../types/portal';
import type { ComplaintPriority } from './smartData';

export interface OfflineVoiceDraft {
  id: string;
  createdAt: number;
  ward: number;
  category: string;
  priority: ComplaintPriority;
  slaHours: number;
  originalLang: Lang;
  descriptionTe: string;
  descriptionEn: string;
  isAnonymous: boolean;
  phone?: string;
  exactLandmark?: string;
  audioBlob?: Blob;
  audioName?: string;
  audioDurationSec?: number;
  photoBlobs?: Array<{ blob: Blob; name: string }>;
  videoBlob?: { blob: Blob; name: string };
}

const DB_NAME = 'knp_offline_drafts_v1';
const STORE_NAME = 'voice_complaints';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflineDraft(draft: OfflineVoiceDraft): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(draft);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listOfflineDrafts(): Promise<OfflineVoiceDraft[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const list = (req.result as OfflineVoiceDraft[]).sort((a, b) => b.createdAt - a.createdAt);
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function deleteOfflineDraft(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

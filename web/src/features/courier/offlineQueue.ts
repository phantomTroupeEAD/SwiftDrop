import { portalRequest } from '@/features/customer-merchant/portal/api';

export type OfflinePodItem = {
  id: string;
  parcelId: string;
  trackingNumber: string;
  type: 'complete_photo' | 'complete_signature' | 'failed';
  idempotencyKey: string;
  receivedByName?: string;
  photoBlob?: Blob;
  signatureData?: string;
  failureReasonCode?: string;
  notes?: string;
  createdAt: string;
};

const DB_NAME = 'swiftdrop-courier-offline-v1';
const STORE_NAME = 'pod_queue';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open offline queue'));
  });
}

export async function enqueueOfflineAction(item: OfflinePodItem): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save offline action'));
  });
  db.close();
}

export async function listOfflineActions(): Promise<OfflinePodItem[]> {
  try {
    const db = await openDb();
    const items = await new Promise<OfflinePodItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as OfflinePodItem[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  } catch {
    return [];
  }
}

export async function removeOfflineAction(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup failures
  }
}

export async function flushOfflineQueue(
  token: string | null,
  onSynced?: (item: OfflinePodItem) => void,
): Promise<{ synced: number; remaining: number }> {
  if (!token || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    const existing = await listOfflineActions();
    return { synced: 0, remaining: existing.length };
  }

  const items = await listOfflineActions();
  let synced = 0;

  for (const item of items) {
    const basePath = `/deliveries/${encodeURIComponent(item.parcelId)}`;
    try {
      if (item.type === 'complete_photo' && item.photoBlob) {
        const form = new FormData();
        form.set('file', new File([item.photoBlob], `proof_${item.parcelId}.jpg`, { type: item.photoBlob.type || 'image/jpeg' }));
        const uploaded = await portalRequest<{ photo_url: string }>(`${basePath}/proof-photo`, {
          method: 'POST',
          token,
          body: form,
        });
        await portalRequest(`${basePath}/complete`, {
          method: 'POST',
          token,
          idempotencyKey: item.idempotencyKey,
          body: {
            proof_type: 'PHOTO',
            proof_url: uploaded.photo_url,
            received_by_name: item.receivedByName || 'Recipient',
          },
        });
      } else if (item.type === 'complete_signature' && item.signatureData) {
        await portalRequest(`${basePath}/complete`, {
          method: 'POST',
          token,
          idempotencyKey: item.idempotencyKey,
          body: {
            proof_type: 'SIGNATURE',
            signature_data: item.signatureData,
            received_by_name: item.receivedByName || 'Recipient',
          },
        });
      } else if (item.type === 'failed' && item.failureReasonCode) {
        await portalRequest(`${basePath}/failed`, {
          method: 'POST',
          token,
          body: {
            failure_reason_code: item.failureReasonCode,
            notes: item.notes || '',
          },
        });
      }
      await removeOfflineAction(item.id);
      synced += 1;
      onSynced?.(item);
    } catch {
      // Stop on first network/server error; preserve order for retry
      break;
    }
  }

  const remaining = (await listOfflineActions()).length;
  return { synced, remaining };
}

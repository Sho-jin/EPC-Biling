import { openDB, DBSchema, IDBPDatabase } from 'idb';

export interface WizardDraft {
  id: string; // draft UUID or local ID
  serverBillId?: string;
  serverRevisionId?: string;
  billNumber?: string;
  revisionNumber?: number;
  correctionNote?: string;
  projectId: string;
  contractId: string;
  billType: string;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  billDate: string;
  selectedItems: Array<{
    boqItemId: string;
    serverBillItemId?: string;
    itemNo: string;
    description: string;
    unit: string;
    contractRate: number;
    partRatePct: number;
    previousCumulativeQty: number;
    measurements: Array<{
      id: string;
      sign: number; // +1 or -1
      description?: string;
      chainageOrLocation?: string;
      numberUnits: number;
      length?: number;
      width?: number;
      heightOrDepth?: number;
      calculatedQty: number;
      formulaTemplate?: string;
      rowVersion: number;
    }>;
  }>;
  documents: Array<{
    id: string;
    documentType: string;
    fileName: string;
    fileSize: number;
    syncStatus: 'LOCAL_ONLY' | 'SYNCING' | 'SYNCED' | 'SYNC_FAILED';
    /** Stable client-side identity retained across retries and draft reloads. */
    idempotencyKey?: string;
    /** Database document UUID returned only after API persistence succeeds. */
    serverDocumentId?: string;
    mimeType?: string;
    fileBlob?: Blob;
    storageKey?: string;
  }>;
  updatedAt: string;
}

interface BillFlowDB extends DBSchema {
  drafts: {
    key: string;
    value: WizardDraft;
  };
  syncQueue: {
    key: string;
    value: {
      id: string;
      type: 'MEASUREMENT' | 'DOCUMENT' | 'BILL_SUBMISSION';
      payload: any;
      retries: number;
      createdAt: string;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<BillFlowDB>> | null = null;
const memoryDrafts = new Map<string, WizardDraft>();

export function getDB() {
  if (typeof indexedDB === 'undefined') {
    return null;
  }
  if (!dbPromise) {
    dbPromise = openDB<BillFlowDB>('epc_billflow_db', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('drafts')) {
          db.createObjectStore('drafts', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('syncQueue')) {
          db.createObjectStore('syncQueue', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveDraftToIDB(draft: WizardDraft): Promise<void> {
  const payload = {
    ...draft,
    updatedAt: new Date().toISOString(),
  };
  const db = await getDB();
  if (!db) {
    memoryDrafts.set(payload.id, payload);
    return;
  }
  await db.put('drafts', payload);
}

export async function getDraftFromIDB(id: string): Promise<WizardDraft | undefined> {
  const db = await getDB();
  if (!db) {
    return memoryDrafts.get(id);
  }
  return db.get('drafts', id);
}

export async function getAllDraftsFromIDB(): Promise<WizardDraft[]> {
  const db = await getDB();
  if (!db) {
    return Array.from(memoryDrafts.values());
  }
  return db.getAll('drafts');
}

export async function deleteDraftFromIDB(id: string): Promise<void> {
  const db = await getDB();
  if (!db) {
    memoryDrafts.delete(id);
    return;
  }
  await db.delete('drafts', id);
}

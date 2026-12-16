import {
  ActivityEvent,
  ContextStore,
  RecoveryRecord,
  RestoreOperation,
  Workspace
} from '../app/types';

const DB_NAME = 'ContextVaultDB';
const DB_VERSION = 2;
const STORES = {
  WORKSPACES: 'workspaces',
  RECOVERY: 'recoveryRecords',
  RESTORES: 'restoreOperations',
  RESTORE_RUNS: 'restoreRuns',
  EVENTS: 'activityEvents',
  META: 'meta'
} as const;

let cachedDbPromise: Promise<IDBDatabase | null> | null = null;

export function hasIndexedDbSupport(): boolean {
  return typeof indexedDB !== 'undefined';
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    try {
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }
  return false;
}

export async function openContextDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDbSupport()) return null;
  if (cachedDbPromise) return cachedDbPromise;

  cachedDbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORES.WORKSPACES)) {
          const ws = db.createObjectStore(STORES.WORKSPACES, { keyPath: 'id' });
          ws.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.RECOVERY)) {
          const rec = db.createObjectStore(STORES.RECOVERY, { keyPath: 'id' });
          rec.createIndex('createdAt', 'createdAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.RESTORES)) {
          const rst = db.createObjectStore(STORES.RESTORES, { keyPath: 'id' });
          rst.createIndex('executedAt', 'executedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.RESTORE_RUNS)) {
          const runs = db.createObjectStore(STORES.RESTORE_RUNS, { keyPath: 'id' });
          runs.createIndex('startedAt', 'startedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.EVENTS)) {
          const evt = db.createObjectStore(STORES.EVENTS, { keyPath: 'id' });
          evt.createIndex('timestamp', 'timestamp', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.META)) {
          db.createObjectStore(STORES.META, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          cachedDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        cachedDbPromise = null;
        resolve(null);
      };
    } catch {
      cachedDbPromise = null;
      resolve(null);
    }
  });

  return cachedDbPromise;
}

function replaceStoreItems<T>(store: IDBObjectStore, items: T[]) {
  store.clear();
  for (const item of items) {
    store.put(item);
  }
}

function readAllFromStore<T>(store: IDBObjectStore): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Mirrors heavy historical datasets (workspaces + checkpoints, recovery records, restore logs, events)
 * into durable IndexedDB inside a single atomic readwrite transaction.
 */
export async function syncHeavyStateToIndexedDb(
  store: ContextStore
): Promise<{ ok: boolean; error?: string }> {
  const db = await openContextDb();
  if (!db) {
    return hasIndexedDbSupport()
      ? { ok: false, error: 'Could not open ContextVaultDB IndexedDB transaction.' }
      : { ok: true };
  }

  return new Promise<{ ok: boolean; error?: string }>((resolve) => {
    try {
      const tx = db.transaction(
        [STORES.WORKSPACES, STORES.RECOVERY, STORES.RESTORES, STORES.RESTORE_RUNS, STORES.EVENTS, STORES.META],
        'readwrite'
      );
      replaceStoreItems(tx.objectStore(STORES.WORKSPACES), store.workspaces);
      replaceStoreItems(tx.objectStore(STORES.RECOVERY), store.recoveryRecords);
      replaceStoreItems(tx.objectStore(STORES.RESTORES), store.restoreOperations);
      replaceStoreItems(tx.objectStore(STORES.RESTORE_RUNS), store.restoreRuns ?? []);
      replaceStoreItems(tx.objectStore(STORES.EVENTS), store.activityEvents);
      tx.objectStore(STORES.META).put({ key: 'lastSyncedAt', value: Date.now() });

      tx.oncomplete = () => resolve({ ok: true });
      tx.onerror = () =>
        resolve({ ok: false, error: tx.error?.message || 'IndexedDB sync transaction failed.' });
      tx.onabort = () =>
        resolve({ ok: false, error: tx.error?.message || 'IndexedDB sync transaction aborted.' });
    } catch (err) {
      resolve({
        ok: false,
        error: err instanceof Error ? err.message : 'IndexedDB sync error.'
      });
    }
  });
}

export async function readHeavyStateFromIndexedDb(): Promise<{
  workspaces: Workspace[];
  recoveryRecords: RecoveryRecord[];
  restoreOperations: RestoreOperation[];
  activityEvents: ActivityEvent[];
} | null> {
  const db = await openContextDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(
        [STORES.WORKSPACES, STORES.RECOVERY, STORES.RESTORES, STORES.EVENTS],
        'readonly'
      );
      Promise.all([
        readAllFromStore<Workspace>(tx.objectStore(STORES.WORKSPACES)),
        readAllFromStore<RecoveryRecord>(tx.objectStore(STORES.RECOVERY)),
        readAllFromStore<RestoreOperation>(tx.objectStore(STORES.RESTORES)),
        readAllFromStore<ActivityEvent>(tx.objectStore(STORES.EVENTS))
      ])
        .then(([workspaces, recoveryRecords, restoreOperations, activityEvents]) => {
          if (
            workspaces.length === 0 &&
            recoveryRecords.length === 0 &&
            restoreOperations.length === 0 &&
            activityEvents.length === 0
          ) {
            resolve(null);
            return;
          }
          resolve({ workspaces, recoveryRecords, restoreOperations, activityEvents });
        })
        .catch(() => resolve(null));
    } catch {
      resolve(null);
    }
  });
}

export async function isIndexedDbAvailable(): Promise<boolean> {
  const db = await openContextDb();
  return Boolean(db);
}

export async function getStorageQuotaEstimate(): Promise<{
  quota: number | null;
  usage: number | null;
}> {
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return {
        quota: typeof est.quota === 'number' ? est.quota : null,
        usage: typeof est.usage === 'number' ? est.usage : null
      };
    } catch {
      return { quota: null, usage: null };
    }
  }
  return { quota: null, usage: null };
}
export async function clearContextIndexedDb(): Promise<void> {
  const db = await openContextDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(
        [STORES.WORKSPACES, STORES.RECOVERY, STORES.RESTORES, STORES.RESTORE_RUNS, STORES.EVENTS, STORES.META],
        'readwrite'
      );
      tx.objectStore(STORES.WORKSPACES).clear();
      tx.objectStore(STORES.RECOVERY).clear();
      tx.objectStore(STORES.RESTORES).clear();
      tx.objectStore(STORES.RESTORE_RUNS).clear();
      tx.objectStore(STORES.EVENTS).clear();
      tx.objectStore(STORES.META).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

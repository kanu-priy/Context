import { BackupHealthReport, ContextStore } from '../app/types';
import {
  clearContextIndexedDb,
  getStorageQuotaEstimate,
  isIndexedDbAvailable,
  readHeavyStateFromIndexedDb,
  requestPersistentStorage,
  syncHeavyStateToIndexedDb
} from './indexedDbClient';
import {
  buildExportEnvelope,
  createEmptyStore,
  migrateAndValidateStore
} from './schema';

const STORAGE_KEY = 'context_store_v1';
const PALETTE_CACHE_KEY = 'context_theme_palette_v1';
const MODE_CACHE_KEY = 'context_theme_mode_v1';
const SYNC_CHANNEL_NAME = 'context-db-sync';

let lastIdbSyncError: string | null = null;

export class StorageUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageUnavailableError';
  }
}

export function hasChromeStorage(): boolean {
  return (
    typeof chrome !== 'undefined' &&
    Boolean(chrome.storage) &&
    Boolean(chrome.storage.local)
  );
}

export function cacheThemeForBoot(palette: string, mode: string) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PALETTE_CACHE_KEY, palette);
      window.localStorage.setItem(MODE_CACHE_KEY, mode);
    }
  } catch {
    // Ignore storage cache errors inside restricted contexts
  }
}

export function broadcastStoreSync(reason = 'store_updated') {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      ch.postMessage({ type: reason, at: Date.now() });
      ch.close();
    }
  } catch {
    // BroadcastChannel unavailable in older/worker environments
  }
}

export function subscribeStoreSync(onSync: () => void): () => void {
  let ch: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      ch.onmessage = () => onSync();
    }
  } catch {
    ch = null;
  }

  const handleChromeChange = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string
  ) => {
    if (areaName === 'local' && STORAGE_KEY in changes) {
      onSync();
    }
  };

  if (hasChromeStorage() && chrome.storage.onChanged?.addListener) {
    chrome.storage.onChanged.addListener(handleChromeChange);
  }

  return () => {
    ch?.close();
    if (hasChromeStorage() && chrome.storage.onChanged?.removeListener) {
      chrome.storage.onChanged.removeListener(handleChromeChange);
    }
  };
}

/**
 * Reads the Context store from chrome.storage.local (or localStorage in preview mode).
 * Runs schema validation and migration on every load, and requests persistent IndexedDB grant.
 */
export async function loadStore(): Promise<ContextStore> {
  void requestPersistentStorage();

  if (hasChromeStorage()) {
    try {
      const result = await chrome.storage.local.get(STORAGE_KEY);
      if (chrome.runtime?.lastError) {
        throw new StorageUnavailableError(chrome.runtime.lastError.message || 'Chrome storage read error.');
      }
      if (!result || !(STORAGE_KEY in result)) {
        const recoveredIdb = await readHeavyStateFromIndexedDb().catch(() => null);
        if (recoveredIdb && (recoveredIdb.workspaces.length > 0 || recoveredIdb.recoveryRecords.length > 0)) {
          return migrateAndValidateStore({
            ...createEmptyStore(),
            workspaces: recoveredIdb.workspaces,
            recoveryRecords: recoveredIdb.recoveryRecords,
            restoreOperations: recoveredIdb.restoreOperations,
            activityEvents: recoveredIdb.activityEvents
          });
        }
        return createEmptyStore();
      }
      const migrated = migrateAndValidateStore(result[STORAGE_KEY]);
      cacheThemeForBoot(migrated.settings.themePalette, migrated.settings.theme);
      return migrated;
    } catch (err) {
      if (err instanceof StorageUnavailableError) throw err;
      throw new StorageUnavailableError(
        err instanceof Error ? err.message : 'Unable to read local extension storage.'
      );
    }
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh = createEmptyStore();
      const cachedPalette = window.localStorage.getItem(PALETTE_CACHE_KEY);
      const cachedMode = window.localStorage.getItem(MODE_CACHE_KEY);
      if (
        cachedPalette === 'studio' ||
        cachedPalette === 'orbit' ||
        cachedPalette === 'greenhouse' ||
        cachedPalette === 'archive'
      ) {
        fresh.settings.themePalette = cachedPalette;
      }
      if (cachedMode === 'dark' || cachedMode === 'light') {
        fresh.settings.theme = cachedMode;
      }
      return fresh;
    }
    const migrated = migrateAndValidateStore(JSON.parse(raw));
    cacheThemeForBoot(migrated.settings.themePalette, migrated.settings.theme);
    return migrated;
  } catch (err) {
    throw new StorageUnavailableError(
      err instanceof Error ? err.message : 'Browser localStorage is unavailable.'
    );
  }
}

/**
 * Serializes writes through a promise chain and mirrors heavy datasets atomically to IndexedDB.
 */
let writeQueue: Promise<void> = Promise.resolve();

export async function saveStore(store: ContextStore): Promise<ContextStore> {
  const validated = migrateAndValidateStore(store);
  cacheThemeForBoot(validated.settings.themePalette, validated.settings.theme);

  const runWrite = async () => {
    if (hasChromeStorage()) {
      try {
        await chrome.storage.local.set({ [STORAGE_KEY]: validated });
        if (chrome.runtime?.lastError) {
          throw new StorageUnavailableError(chrome.runtime.lastError.message || 'Chrome storage write error.');
        }
      } catch (err) {
        if (err instanceof StorageUnavailableError) throw err;
        throw new StorageUnavailableError(
          err instanceof Error ? err.message : 'Unable to write to local extension storage.'
        );
      }
    } else {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(validated));
      } catch (err) {
        throw new StorageUnavailableError(
          err instanceof Error ? err.message : 'Unable to write to browser localStorage.'
        );
      }
    }

    const idbRes = await syncHeavyStateToIndexedDb(validated);
    lastIdbSyncError = idbRes.ok ? null : (idbRes.error || 'IndexedDB mirror sync failed.');
    broadcastStoreSync();
  };

  const next = writeQueue.then(runWrite, runWrite);
  writeQueue = next.catch(() => {});
  await next;
  return validated;
}

export async function clearAllLocalData(): Promise<ContextStore> {
  lastIdbSyncError = null;
  const empty = createEmptyStore();
  cacheThemeForBoot(empty.settings.themePalette, empty.settings.theme);
  if (hasChromeStorage()) {
    await chrome.storage.local.remove(STORAGE_KEY);
    const storageSession = (chrome.storage as unknown as { session?: chrome.storage.StorageArea }).session;
    if (storageSession?.clear) {
      await storageSession.clear().catch(() => {});
    }
  } else {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore if unavailable
    }
  }
  await clearContextIndexedDb();
  broadcastStoreSync('store_wiped');
  return empty;
}

export async function getStorageUsageBytes(): Promise<number | null> {
  if (hasChromeStorage() && typeof chrome.storage.local.getBytesInUse === 'function') {
    try {
      return await chrome.storage.local.getBytesInUse(STORAGE_KEY);
    } catch {
      return null;
    }
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? new Blob([raw]).size : 0;
  } catch {
    return null;
  }
}

export function exportStoreToJson(store: ContextStore): string {
  const envelope = buildExportEnvelope(store);
  return JSON.stringify(envelope, null, 2);
}

export async function getBackupHealthReport(
  store: ContextStore,
  storageError: string | null = null
): Promise<BackupHealthReport> {
  const [usedBytes, idbHealthy, est] = await Promise.all([
    getStorageUsageBytes(),
    isIndexedDbAvailable(),
    getStorageQuotaEstimate()
  ]);

  const latestLocalSnapshotAt = store.recoveryRecords.length > 0
    ? Math.max(...store.recoveryRecords.map((r) => r.createdAt))
    : null;

  const checkpointCount = store.workspaces.reduce(
    (sum, w) => sum + (w.checkpoints?.length ?? 0),
    0
  );

  const warnings: string[] = [];
  if (storageError) {
    warnings.push(`Primary storage warning: ${storageError}`);
  }
  if (lastIdbSyncError) {
    warnings.push(`IndexedDB mirror sync warning: ${lastIdbSyncError}`);
  }
  if (!idbHealthy) {
    warnings.push('IndexedDB vault unavailable in this context; relying on primary local storage only.');
  }
  if (!store.lastPortableExportAt && store.workspaces.length > 0) {
    warnings.push('No portable JSON backup exported yet. Local snapshots stay on this device only.');
  } else if (
    store.lastPortableExportAt &&
    Date.now() - store.lastPortableExportAt > 14 * 24 * 60 * 60 * 1000
  ) {
    warnings.push('Last portable JSON export is over 14 days old.');
  }

  return {
    primaryStorageHealthy: !storageError,
    indexedDbHealthy: idbHealthy,
    persistenceMode: hasChromeStorage() ? 'chrome_storage_and_idb' : 'preview_localstorage_and_idb',
    usedBytes,
    quotaEstimateBytes: est.quota,
    quotaUsageBytes: est.usage,
    lastLocalSnapshotAt: latestLocalSnapshotAt,
    lastPortableExportAt: store.lastPortableExportAt ?? null,
    workspaceCount: store.workspaces.length,
    checkpointCount,
    warnings
  };
}

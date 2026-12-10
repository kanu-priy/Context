import { openFullWorkspaceApp, openSidePanelForActiveWindow, queryCurrentTabs } from '../browser/chromeClient';
import { loadStore, saveStore } from '../storage/storageService';
import {
  markActiveRunsInterruptedInStore,
  markWorkspaceOpenedInStore,
  recordRestoreOperationInStore
} from '../workspace/workspaceService';
import { restoreWorkspace } from '../workspace/restoreService';
import { createId } from '../utils/id';

const SESSION_INVENTORY_KEY = 'context_live_inventory_v1';
const ROLLING_ALARM_NAME = 'context_rolling_recovery_alarm';
const QUIET_DEBOUNCE_MS = 350;
const MAX_WAIT_MS = 1200;

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let firstEventAt: number | null = null;
const connectedPorts = new Set<chrome.runtime.Port>();

function broadcastToPorts(eventType: string, payload?: unknown) {
  for (const port of connectedPorts) {
    try {
      port.postMessage({ type: eventType, payload, at: Date.now() });
    } catch {
      connectedPorts.delete(port);
    }
  }
}

/**
 * Dual-threshold debouncer (350ms quiet window / 1200ms maxWait ceiling)
 * to keep live inventory and toolbar badge responsive without event thrashing.
 */
function scheduleInventoryReconcile() {
  const now = Date.now();
  if (firstEventAt === null) {
    firstEventAt = now;
  }
  if (now - firstEventAt >= MAX_WAIT_MS) {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = null;
    firstEventAt = null;
    void reconcileLiveInventory();
    return;
  }
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    firstEventAt = null;
    void reconcileLiveInventory();
  }, QUIET_DEBOUNCE_MS);
}

async function reconcileLiveInventory() {
  try {
    const store = await loadStore();
    if (store.settings.discoveryPaused) {
      await chrome.action.setBadgeText({ text: 'OFF' }).catch(() => {});
      broadcastToPorts('DISCOVERY_PAUSED');
      return;
    }

    const { tabs } = await queryCurrentTabs(store.settings.excludedDomains, {
      includeIncognito: store.settings.incognitoOptIn,
      includeContextSurface: store.settings.showContextTabInLiveDesk
    });
    const activeCount = tabs.filter((t) => !t.isRestricted && !t.isExcluded).length;

    await chrome.action.setBadgeBackgroundColor({ color: '#1F543D' }).catch(() => {});
    await chrome.action
      .setBadgeText({ text: activeCount > 0 ? String(activeCount) : '' })
      .catch(() => {});

    // Ephemeral session cache for fast SW restart recovery (never durable browsing history)
    const storageSession = (chrome.storage as unknown as { session?: chrome.storage.StorageArea }).session;
    if (storageSession) {
      await storageSession
        .set({
          [SESSION_INVENTORY_KEY]: {
            updatedAt: Date.now(),
            tabCount: activeCount,
            // Strip incognito URLs from session cache snapshot as defense in depth unless opt-in
            tabsSummary: tabs.filter((t) => !t.incognito && !t.isRestricted).slice(0, 300)
          }
        })
        .catch(() => {});
    }

    broadcastToPorts('INVENTORY_UPDATED', { tabCount: activeCount });
  } catch {
    // Permission may not yet be granted or storage unavailable; stay silent cleanly
  }
}

async function captureRollingCrashGuard() {
  try {
    const store = await loadStore();
    if (store.settings.discoveryPaused) return;
    // Never capture incognito tabs inside rolling durable crash recovery
    const { tabs } = await queryCurrentTabs(store.settings.excludedDomains, {
      includeIncognito: false,
      includeContextSurface: false
    });
    const saveable = tabs.filter((t) => !t.isRestricted && !t.isExcluded && !t.incognito);
    if (saveable.length === 0) return;

    const latestRolling = store.recoveryRecords.find((r) => r.recordType === 'rolling_crash_guard');
    if (
      latestRolling &&
      latestRolling.tabCount === saveable.length &&
      Date.now() - latestRolling.createdAt < 5 * 60 * 1000
    ) {
      return;
    }

    const rollingEntry = {
      id: createId(),
      recordType: 'rolling_crash_guard' as const,
      label: `Live session backup (${saveable.length} tabs across ${new Set(saveable.map((t) => t.windowIndex)).size} windows)`,
      tabCount: saveable.length,
      liveTabsSnapshot: saveable.map((t) => ({
        title: t.title,
        url: t.url,
        domain: t.domain,
        faviconUrl: t.faviconUrl,
        pinned: t.pinned,
        windowIndex: t.windowIndex
      })),
      createdAt: Date.now(),
      expiresAt: null
    };

    const nonRolling = store.recoveryRecords.filter((r) => r.recordType !== 'rolling_crash_guard');
    const rollingOnly = [
      rollingEntry,
      ...store.recoveryRecords.filter((r) => r.recordType === 'rolling_crash_guard')
    ].slice(0, 6);

    await saveStore({
      ...store,
      recoveryRecords: [...rollingOnly, ...nonRolling].slice(0, 40)
    });
  } catch {
    // Safe background skip
  }
}

function ensureRollingAlarm() {
  if (chrome.alarms?.create) {
    chrome.alarms.create(ROLLING_ALARM_NAME, { periodInMinutes: 2 });
  }
}

// Synchronous top-level MV3 listeners (mandatory for SW wake reliability)
chrome.runtime.onInstalled.addListener(async (details) => {
  try {
    ensureRollingAlarm();
    const store = await loadStore();
    await saveStore(store);
    if (details.reason === 'install' && !store.settings.onboardingCompleted) {
      await openFullWorkspaceApp();
    }
    await reconcileLiveInventory();
  } catch {
    // Surfaced cleanly when UI opens
  }
});

chrome.runtime.onStartup.addListener(async () => {
  ensureRollingAlarm();
  try {
    const store = await loadStore();
    const updated = markActiveRunsInterruptedInStore(store);
    if (updated !== store) {
      await saveStore(updated);
    }
  } catch {
    // Non-fatal
  }
  void reconcileLiveInventory();
});

chrome.alarms?.onAlarm?.addListener((alarm) => {
  if (alarm.name === ROLLING_ALARM_NAME) {
    void captureRollingCrashGuard();
  }
});

chrome.commands?.onCommand?.addListener((command) => {
  if (command === 'open-side-panel') {
    void openSidePanelForActiveWindow();
  }
});

chrome.runtime.onConnect?.addListener((port) => {
  if (port.name === 'ui-live-desk') {
    connectedPorts.add(port);
    port.onDisconnect.addListener(() => connectedPorts.delete(port));
  }
});

chrome.tabs.onCreated.addListener(() => scheduleInventoryReconcile());
chrome.tabs.onUpdated.addListener((_tabId, changeInfo) => {
  if (changeInfo.url || changeInfo.title || changeInfo.pinned !== undefined || changeInfo.groupId !== undefined || changeInfo.status === 'complete') {
    scheduleInventoryReconcile();
  }
});
chrome.tabs.onRemoved.addListener(() => scheduleInventoryReconcile());
chrome.tabs.onAttached.addListener(() => scheduleInventoryReconcile());
chrome.tabs.onDetached.addListener(() => scheduleInventoryReconcile());
chrome.tabs.onReplaced?.addListener(() => scheduleInventoryReconcile());
chrome.windows.onCreated.addListener(() => scheduleInventoryReconcile());
chrome.windows.onRemoved.addListener(() => scheduleInventoryReconcile());
chrome.tabGroups?.onCreated?.addListener(() => scheduleInventoryReconcile());
chrome.tabGroups?.onUpdated?.addListener(() => scheduleInventoryReconcile());
chrome.tabGroups?.onRemoved?.addListener(() => scheduleInventoryReconcile());

export interface BackgroundMessage {
  type: 'OPEN_WORKSPACE_APP' | 'OPEN_SIDE_PANEL' | 'RESUME_WORKSPACE' | 'RECONCILE_DISCOVERY';
  workspaceId?: string;
  query?: string;
}

chrome.runtime.onMessage.addListener((message: BackgroundMessage, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (message.type === 'OPEN_WORKSPACE_APP') {
    openFullWorkspaceApp(message.query ?? '')
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err instanceof Error ? err.message : 'Failed to open app' }));
    return true;
  }

  if (message.type === 'OPEN_SIDE_PANEL') {
    openSidePanelForActiveWindow()
      .then((opened) => sendResponse({ ok: opened }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === 'RECONCILE_DISCOVERY') {
    reconcileLiveInventory()
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === 'RESUME_WORKSPACE' && message.workspaceId) {
    (async () => {
      try {
        const store = await loadStore();
        const ws = store.workspaces.find((w) => w.id === message.workspaceId);
        if (!ws) {
          sendResponse({ ok: false, error: 'Workspace not found.' });
          return;
        }
        const result = await restoreWorkspace(ws, {
          mode: store.settings.restoreMode,
          skipAlreadyOpenTabs: store.settings.skipAlreadyOpenTabs
        });
        let updated = markWorkspaceOpenedInStore(store, ws.id);
        updated = recordRestoreOperationInStore(updated, {
          workspaceId: ws.id,
          workspaceName: ws.name,
          mode: store.settings.restoreMode,
          onlyRemaining: false,
          openedCount: result.openedCount,
          skippedDuplicateCount: result.skippedDuplicateCount,
          failedTabs: result.failedTabs,
          targetWindowId: result.targetWindowId,
          executedAt: Date.now()
        });
        await saveStore(updated);
        sendResponse({ ok: true, result });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Workspace restoration failed.'
        });
      }
    })();
    return true;
  }

  return false;
});

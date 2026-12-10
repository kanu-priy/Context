import {
  DuplicatePolicy,
  FailedTabRestore,
  LiveTab,
  OpenTabMatchInfo,
  PreflightTabInspection,
  RestoreLayoutMode,
  RestoreMode,
  RestorePreflightReport,
  RestoreResult,
  RestoreRun,
  SavedTab,
  Workspace
} from '../app/types';
import { isChromeExtensionContext } from '../browser/chromeClient';
import { createId } from '../utils/id';
import {
  extractDomain,
  normalizeUrlForComparison,
  normalizeUrlHostPathOnly,
  validateSafeUrl
} from '../utils/url';

const activeRestores = new Set<string>();
const activeRunIds = new Map<string, string>(); // workspaceId -> runId
const stopRequestedRunIds = new Set<string>();

export interface RestoreOptions {
  mode: RestoreMode;
  skipAlreadyOpenTabs: boolean;
  onlyRemaining?: boolean;
  threadId?: string;
  applyChromeTabGroups?: boolean;
}

export function isRestoreInFlight(workspaceId: string): string | undefined {
  return activeRunIds.get(workspaceId);
}

export function requestStopRestoreRun(runId: string): void {
  stopRequestedRunIds.add(runId);
}

/**
 * Restores a single saved tab safely in Chrome (or opens in new browser tab in preview mode).
 */
export async function restoreSingleTab(tab: SavedTab): Promise<{ ok: boolean; reason?: string }> {
  const check = validateSafeUrl(tab.url);
  if (!check.valid) {
    return { ok: false, reason: check.reason || 'Invalid URL' };
  }

  if (!isChromeExtensionContext()) {
    window.open(check.normalizedUrl, '_blank', 'noopener,noreferrer');
    return { ok: true };
  }

  try {
    await chrome.tabs.create({
      url: check.normalizedUrl,
      pinned: tab.pinned,
      active: true
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Chrome refused to open this URL.'
    };
  }
}

/**
 * Conservative preflight inspection against currently open browser tabs (without altering any window).
 */
export async function inspectRestorePreflight(params: {
  workspace: Workspace;
  checkpointId?: string;
  liveTabs?: LiveTab[];
}): Promise<RestorePreflightReport> {
  const { workspace, checkpointId = 'current', liveTabs = [] } = params;

  const checkpoint =
    checkpointId !== 'current'
      ? workspace.checkpoints?.find((c) => c.id === checkpointId)
      : undefined;

  const sourceTabs = checkpoint ? checkpoint.tabs : workspace.tabs;
  const sourceThreads = checkpoint ? checkpoint.threads ?? workspace.threads ?? [] : workspace.threads ?? [];
  const checkpointLabel = checkpoint ? checkpoint.label : 'Current task state';
  const checkpointTimestamp = checkpoint ? checkpoint.createdAt : workspace.updatedAt;

  // Gather currently open tabs across normal Chrome windows when running in extension
  let openTabsList: Array<{
    chromeTabId?: number;
    windowId: number;
    windowIndex: number;
    title: string;
    url: string;
  }> = [];

  if (isChromeExtensionContext()) {
    try {
      const windows = await chrome.windows.getAll({ populate: true, windowTypes: ['normal'] });
      windows.forEach((win, idx) => {
        for (const t of win.tabs ?? []) {
          const u = t.url || t.pendingUrl;
          if (!u) continue;
          openTabsList.push({
            chromeTabId: t.id,
            windowId: win.id ?? 0,
            windowIndex: idx + 1,
            title: t.title || extractDomain(u),
            url: u
          });
        }
      });
    } catch {
      // Fall back to passed liveTabs
      openTabsList = liveTabs.map((t) => ({
        chromeTabId: t.chromeTabId,
        windowId: t.windowId,
        windowIndex: t.windowIndex,
        title: t.title,
        url: t.url
      }));
    }
  } else {
    openTabsList = liveTabs.map((t) => ({
      chromeTabId: t.chromeTabId,
      windowId: t.windowId,
      windowIndex: t.windowIndex,
      title: t.title,
      url: t.url
    }));
  }

  const exactByNorm = new Map<string, OpenTabMatchInfo>();
  const possibleByHostPath = new Map<string, OpenTabMatchInfo>();

  for (const ot of openTabsList) {
    const exactKey = normalizeUrlForComparison(ot.url);
    if (!exactByNorm.has(exactKey)) {
      exactByNorm.set(exactKey, {
        chromeTabId: ot.chromeTabId,
        windowId: ot.windowId,
        windowIndex: ot.windowIndex,
        title: ot.title,
        url: ot.url,
        matchKind: 'exact'
      });
    }
    const hpKey = normalizeUrlHostPathOnly(ot.url);
    if (!possibleByHostPath.has(hpKey)) {
      possibleByHostPath.set(hpKey, {
        chromeTabId: ot.chromeTabId,
        windowId: ot.windowId,
        windowIndex: ot.windowIndex,
        title: ot.title,
        url: ot.url,
        matchKind: 'possible'
      });
    }
  }

  const inspectedTabs: PreflightTabInspection[] = [];
  const matchedWindowIds = new Set<number>();
  let exactDuplicateCount = 0;
  let possibleDuplicateCount = 0;
  let invalidCount = 0;
  let validCount = 0;

  const sortedTabs = [...sourceTabs].sort((a, b) => a.position - b.position);
  for (const tab of sortedTabs) {
    const check = validateSafeUrl(tab.url);
    const thread =
      sourceThreads.find((th) => th.id === tab.threadId || th.tabIds.includes(tab.id));
    const exactKey = normalizeUrlForComparison(tab.url);
    const hpKey = normalizeUrlHostPathOnly(tab.url);

    let exactMatch: OpenTabMatchInfo | undefined;
    let possibleMatch: OpenTabMatchInfo | undefined;

    if (check.valid) {
      validCount += 1;
      exactMatch = exactByNorm.get(exactKey);
      if (exactMatch) {
        exactDuplicateCount += 1;
        matchedWindowIds.add(exactMatch.windowId);
      } else {
        const candidate = possibleByHostPath.get(hpKey);
        if (candidate && normalizeUrlForComparison(candidate.url) !== exactKey) {
          possibleMatch = candidate;
          possibleDuplicateCount += 1;
        }
      }
    } else {
      invalidCount += 1;
    }

    inspectedTabs.push({
      tab,
      threadId: thread?.id,
      threadName: thread?.name ?? 'General',
      validUrl: check.valid,
      invalidReason: check.reason,
      exactMatch,
      possibleMatch
    });
  }

  // Detect new live tabs related to this workspace that are NOT in the selected checkpoint
  const savedKeys = new Set(sourceTabs.map((t) => normalizeUrlForComparison(t.url)));
  const savedDomains = new Set(sourceTabs.map((t) => extractDomain(t.url).toLowerCase()));
  const titleTerms = new Set(
    `${workspace.name} ${workspace.contextNote} ${workspace.nextStep}`
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length >= 4)
  );

  const newRelatedLiveTabs = liveTabs.filter((lt) => {
    if (lt.isRestricted || lt.isInternal || lt.isExcluded) return false;
    const key = normalizeUrlForComparison(lt.url);
    if (savedKeys.has(key)) return false;
    const dom = extractDomain(lt.url).toLowerCase();
    if (savedDomains.has(dom) && dom !== 'google.com') return true;
    const ltWords = lt.title.toLowerCase().split(/\W+/);
    return ltWords.some((w) => w.length >= 4 && titleTerms.has(w));
  });

  const allAlreadyOpen = validCount > 0 && exactDuplicateCount === validCount;

  return {
    taskId: workspace.id,
    checkpointId,
    checkpointLabel,
    checkpointTimestamp,
    inspectedTabs,
    exactDuplicateCount,
    possibleDuplicateCount,
    invalidCount,
    allAlreadyOpen,
    openWindowSpreadCount: matchedWindowIds.size,
    newRelatedLiveTabs: newRelatedLiveTabs.slice(0, 10)
  };
}

export interface JournaledRestoreInput {
  workspace: Workspace;
  checkpointId: string;
  selectedTabs: SavedTab[];
  duplicatePolicy: DuplicatePolicy;
  perTabDuplicateOverride?: Record<string, 'open_copy' | 'skip'>;
  layoutMode: RestoreLayoutMode;
  applyChromeTabGroups: boolean;
  onProgress?: (run: RestoreRun) => Promise<void> | void;
  existingInterruptedRun?: RestoreRun;
}

/**
 * Durable journaled RestoreRun executor supporting:
 * - Strict in-flight double-click lock
 * - Pre-action and per-tab journal persistence
 * - Conservative duplicate skip / separate copies + per-tab overrides
 * - Pinned tab priority + relative order preservation
 * - Controlled batching & user cancellation ("Stop opening remaining tabs")
 * - Native Chrome Tab Group rebuild with graceful permission fallback
 * - Resuming interrupted runs without blindly duplicating already opened tabs
 */
export async function executeJournaledRestore(
  input: JournaledRestoreInput
): Promise<RestoreRun> {
  const { workspace, checkpointId, duplicatePolicy, layoutMode, applyChromeTabGroups, onProgress } = input;

  if (activeRestores.has(workspace.id)) {
    throw new Error(`A restore operation is already active for "${workspace.name}".`);
  }

  const runId = input.existingInterruptedRun?.id ?? createId();
  stopRequestedRunIds.delete(runId);

  const persistProgress = async (runState: RestoreRun) => {
    if (onProgress) {
      await onProgress({ ...runState });
    }
  };

  activeRestores.add(workspace.id);
  activeRunIds.set(workspace.id, runId);

  const orderedSelected = [...input.selectedTabs].sort((a, b) => a.position - b.position);
  // Chrome requires pinned tabs before unpinned tabs; preserve relative order within each
  const pinnedOrdered = [
    ...orderedSelected.filter((t) => t.pinned),
    ...orderedSelected.filter((t) => !t.pinned)
  ];

  const baseRun: RestoreRun = input.existingInterruptedRun
    ? {
        ...input.existingInterruptedRun,
        status: 'running',
        completedAt: undefined
      }
    : {
        id: runId,
        taskId: workspace.id,
        taskName: workspace.name,
        checkpointId,
        status: 'preparing',
        duplicatePolicy,
        layoutMode,
        applyChromeTabGroups,
        plannedTabIds: pinnedOrdered.map((t) => t.id),
        targetWindowIds: [],
        createdTabIds: [],
        skippedTabIds: [],
        failedTabs: [],
        currentIndex: 0,
        startedAt: Date.now()
      };

  const currentRun: RestoreRun = {
    ...baseRun,
    createdTabIds: [...baseRun.createdTabIds],
    skippedTabIds: [...baseRun.skippedTabIds],
    failedTabs: [...baseRun.failedTabs],
    targetWindowIds: [...baseRun.targetWindowIds]
  };

  try {
    await persistProgress(currentRun);

    // Reconcile already-created tabs if resuming an interrupted run
    const alreadyCreatedIds = new Set(currentRun.createdTabIds.map((c) => c.savedTabId));
    let reusableTargetWindowId: number | undefined = currentRun.targetWindowIds[0];

    if (isChromeExtensionContext() && reusableTargetWindowId !== undefined) {
      try {
        const existingWin = await chrome.windows.get(reusableTargetWindowId, { populate: true });
        if (!existingWin || existingWin.id === undefined) {
          reusableTargetWindowId = undefined;
          currentRun.targetWindowIds = [];
        }
      } catch {
        // Target window was closed by user; clear stale window ID so remaining tabs open cleanly in a fresh window
        reusableTargetWindowId = undefined;
        currentRun.targetWindowIds = [];
      }
    }

    // Build open canonical URLs right before creating tabs (maps to live tabId for reassemble_window)
    const openCanonicalSet = new Set<string>();
    const openTabIdByCanonical = new Map<string, number>();
    if (isChromeExtensionContext()) {
      const openTabs = await chrome.tabs.query({}).catch(() => []);
      for (const t of openTabs) {
        const u = t.url || t.pendingUrl;
        if (u) {
          const norm = normalizeUrlForComparison(u);
          openCanonicalSet.add(norm);
          if (typeof t.id === 'number' && !openTabIdByCanonical.has(norm)) {
            openTabIdByCanonical.set(norm, t.id);
          }
        }
      }
    }

    currentRun.status = 'running';
    await persistProgress(currentRun);

    const createdByWindowAndThread = new Map<number, Map<string, number[]>>();
    const trackCreatedTab = (windowId: number, tab: SavedTab, createdTabId?: number) => {
      if (typeof createdTabId !== 'number' || tab.pinned) return;
      const threadKey = tab.threadId || '__general__';
      let byThread = createdByWindowAndThread.get(windowId);
      if (!byThread) {
        byThread = new Map();
        createdByWindowAndThread.set(windowId, byThread);
      }
      const list = byThread.get(threadKey) ?? [];
      list.push(createdTabId);
      byThread.set(threadKey, list);
    };

    const windowMapByGroupIndex = new Map<number, number>();
    if (reusableTargetWindowId !== undefined) {
      windowMapByGroupIndex.set(0, reusableTargetWindowId);
    }

    let previewPopupBlocked = false;

    for (let i = 0; i < pinnedOrdered.length; i++) {
      const tab = pinnedOrdered[i];
      currentRun.currentIndex = i;
      currentRun.currentTabTitle = tab.title;

      if (stopRequestedRunIds.has(runId)) {
        currentRun.status = 'cancelled';
        currentRun.completedAt = Date.now();
        await persistProgress(currentRun);
        return currentRun;
      }

      if (alreadyCreatedIds.has(tab.id)) {
        continue;
      }

      const urlCheck = validateSafeUrl(tab.url);
      if (!urlCheck.valid) {
        currentRun.failedTabs.push({
          savedTabId: tab.id,
          title: tab.title,
          url: tab.url,
          errorCode: 'INVALID_URL',
          message: urlCheck.reason || 'Invalid or restricted URL'
        });
        await persistProgress(currentRun);
        continue;
      }

      const perTabPolicy = input.perTabDuplicateOverride?.[tab.id];
      const normUrl = normalizeUrlForComparison(urlCheck.normalizedUrl);
      const existingOpenTabId = openTabIdByCanonical.get(normUrl);

      const shouldSkipThisTab =
        perTabPolicy === 'skip' ||
        (perTabPolicy !== 'open_copy' &&
          duplicatePolicy === 'skip_existing' &&
          openCanonicalSet.has(normUrl));

      if (shouldSkipThisTab) {
        currentRun.skippedTabIds.push(tab.id);
        await persistProgress(currentRun);
        continue;
      }

      // Option C: Explicit User-Authorized Window Re-Assembly (gathers already open matching tabs into task window)
      if (
        isChromeExtensionContext() &&
        perTabPolicy !== 'open_copy' &&
        duplicatePolicy === 'reassemble_window' &&
        typeof existingOpenTabId === 'number' &&
        chrome.tabs.move
      ) {
        try {
          const winKey = layoutMode === 'original_windows' ? (tab.windowGroupIndex ?? 0) : 0;
          let targetWinId = windowMapByGroupIndex.get(winKey);
          if (targetWinId === undefined) {
            const winCreated = await chrome.windows.create({ tabId: existingOpenTabId, focused: true });
            if (winCreated?.id !== undefined) {
              targetWinId = winCreated.id;
              windowMapByGroupIndex.set(winKey, targetWinId);
              if (!currentRun.targetWindowIds.includes(targetWinId)) {
                currentRun.targetWindowIds.push(targetWinId);
              }
            }
          } else {
            await chrome.tabs.move(existingOpenTabId, { windowId: targetWinId, index: -1 });
          }
          if (tab.pinned) {
            await chrome.tabs.update(existingOpenTabId, { pinned: true }).catch(() => {});
          }
          if (targetWinId !== undefined) {
            trackCreatedTab(targetWinId, tab, existingOpenTabId);
          }
          currentRun.createdTabIds.push({
            savedTabId: tab.id,
            browserTabId: existingOpenTabId,
            windowId: targetWinId ?? 0,
            url: urlCheck.normalizedUrl,
            title: tab.title,
            loadingState: 'complete',
            createdAt: Date.now()
          });
          await persistProgress(currentRun);
          continue;
        } catch {
          // If move fails cleanly (e.g. closed in the meantime), fall through to normal tab creation
        }
      }

      // Preview mode fallback (non-extension web preview)
      if (!isChromeExtensionContext()) {
        const win = previewPopupBlocked
          ? null
          : window.open(urlCheck.normalizedUrl, '_blank', 'noopener,noreferrer');
        if (win) {
          currentRun.createdTabIds.push({
            savedTabId: tab.id,
            browserTabId: 9000 + i,
            windowId: 1,
            url: urlCheck.normalizedUrl,
            title: tab.title,
            loadingState: 'created',
            createdAt: Date.now()
          });
          if (!currentRun.targetWindowIds.includes(1)) currentRun.targetWindowIds.push(1);
        } else {
          previewPopupBlocked = true;
          currentRun.failedTabs.push({
            savedTabId: tab.id,
            title: tab.title,
            url: urlCheck.normalizedUrl,
            errorCode: 'POPUP_BLOCKED',
            message: 'Browser popup blocker prevented opening additional tabs in web preview.'
          });
        }
        await persistProgress(currentRun);
        continue;
      }

      // Batch yield for large collections (>10 tabs) so UI updates smoothly without Chrome lockups
      if (i > 0 && i % 5 === 0 && pinnedOrdered.length > 10) {
        await new Promise((r) => setTimeout(r, 35));
      }

      const winKey = layoutMode === 'original_windows' ? (tab.windowGroupIndex ?? 0) : 0;
      let targetWinId = windowMapByGroupIndex.get(winKey);

      try {
        if (targetWinId === undefined) {
          const createdWindow = await chrome.windows.create({
            url: urlCheck.normalizedUrl,
            focused: windowMapByGroupIndex.size === 0
          });
          if (!createdWindow?.id) {
            throw new Error('Browser could not create a dedicated task window.');
          }
          targetWinId = createdWindow.id;
          windowMapByGroupIndex.set(winKey, targetWinId);
          if (!currentRun.targetWindowIds.includes(targetWinId)) {
            currentRun.targetWindowIds.push(targetWinId);
          }

          const createdTab = createdWindow.tabs?.[0];
          const createdTabId = createdTab?.id ?? -1;
          if (tab.pinned && createdTabId > 0) {
            await chrome.tabs.update(createdTabId, { pinned: true }).catch(() => {});
          }
          trackCreatedTab(targetWinId, tab, createdTabId > 0 ? createdTabId : undefined);
          currentRun.createdTabIds.push({
            savedTabId: tab.id,
            browserTabId: createdTabId,
            windowId: targetWinId,
            url: urlCheck.normalizedUrl,
            title: tab.title,
            loadingState:
              createdTab?.status === 'complete'
                ? 'complete'
                : createdTab?.status === 'loading'
                  ? 'loading'
                  : 'created',
            createdAt: Date.now()
          });
        } else {
          const createdTab = await chrome.tabs.create({
            windowId: targetWinId,
            url: urlCheck.normalizedUrl,
            pinned: tab.pinned,
            active: false
          });
          const createdTabId = createdTab?.id ?? -1;
          trackCreatedTab(targetWinId, tab, createdTabId > 0 ? createdTabId : undefined);
          currentRun.createdTabIds.push({
            savedTabId: tab.id,
            browserTabId: createdTabId,
            windowId: targetWinId,
            url: urlCheck.normalizedUrl,
            title: tab.title,
            loadingState:
              createdTab?.status === 'complete'
                ? 'complete'
                : createdTab?.status === 'loading'
                  ? 'loading'
                  : 'created',
            createdAt: Date.now()
          });
        }
      } catch (err) {
        currentRun.failedTabs.push({
          savedTabId: tab.id,
          title: tab.title,
          url: urlCheck.normalizedUrl,
          errorCode: 'CREATE_FAILED',
          message: err instanceof Error ? err.message : 'Browser refused to create tab.'
        });
      }

      // Persist after every tab operation (Scenario 7 safety: if storage fails, halt cleanly)
      await persistProgress(currentRun);
    }

    // Rebuild saved Threads as native Chrome Tab Groups when requested and permitted
    if (isChromeExtensionContext() && applyChromeTabGroups) {
      const hasPermission =
        chrome.permissions?.contains
          ? await chrome.permissions.contains({ permissions: ['tabGroups'] }).catch(() => true)
          : true;

      if (!hasPermission || !chrome.tabs.group) {
        currentRun.chromeGroupsUnavailableReason =
          'Native Chrome Tab Groups permission is unavailable. Tabs remain open and Context preserved your thread organization.';
      } else {
        for (const [winId, byThread] of createdByWindowAndThread.entries()) {
          for (const [threadKey, tabIds] of byThread.entries()) {
            if (tabIds.length === 0) continue;
            try {
              const groupId = await chrome.tabs.group({
                tabIds: tabIds as [number, ...number[]],
                createProperties: { windowId: winId }
              });
              const threadName =
                threadKey === '__general__'
                  ? workspace.name
                  : workspace.threads?.find((th) => th.id === threadKey)?.name ?? workspace.name;
              await chrome.tabGroups?.update?.(groupId, {
                title: threadName.slice(0, 40),
                color: 'green'
              }).catch(() => {});
            } catch {
              currentRun.chromeGroupsUnavailableReason =
                'Some threads could not be grouped natively by Chrome, though all tabs opened safely.';
            }
          }
        }
      }
    }

    currentRun.currentIndex = pinnedOrdered.length;
    currentRun.currentTabTitle = undefined;
    currentRun.completedAt = Date.now();

    if (currentRun.createdTabIds.length === 0 && currentRun.failedTabs.length > 0) {
      currentRun.status = 'failed';
    } else if (currentRun.failedTabs.length > 0) {
      currentRun.status = 'partial';
    } else {
      currentRun.status = 'completed';
    }

    try {
      await persistProgress(currentRun);
    } catch {
      currentRun.status = 'interrupted';
    }

    return currentRun;
  } catch (err) {
    currentRun.status = 'interrupted';
    currentRun.completedAt = Date.now();
    if (err instanceof Error && currentRun.failedTabs.length === 0) {
      currentRun.failedTabs.push({
        savedTabId: 'journal',
        title: 'Restore Journal Error',
        url: '',
        errorCode: 'STORAGE_WRITE_FAILED',
        message: err.message
      });
    }
    return currentRun;
  } finally {
    activeRestores.delete(workspace.id);
    activeRunIds.delete(workspace.id);
    stopRequestedRunIds.delete(runId);
  }
}

/**
 * Legacy / Quick-Restore entrypoint (used cleanly by Popup quick resume & existing unit tests).
 */
export async function restoreWorkspace(
  workspace: Workspace,
  options: RestoreOptions
): Promise<RestoreResult> {
  if (activeRestores.has(workspace.id)) {
    return {
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      status: 'restoring',
      openedCount: 0,
      skippedDuplicateCount: 0,
      failedTabs: [],
      message: 'Restoration is already in progress for this workspace.'
    };
  }

  activeRestores.add(workspace.id);

  try {
    const orderedAll = [...workspace.tabs]
      .filter((t) => (options.threadId ? t.threadId === options.threadId : true))
      .sort((a, b) => a.position - b.position);
    const orderedTabs = options.onlyRemaining
      ? orderedAll.filter((t) => !t.done)
      : orderedAll;

    const pinnedFirstTabs = [
      ...orderedTabs.filter((t) => t.pinned),
      ...orderedTabs.filter((t) => !t.pinned)
    ];

    const failedTabs: FailedTabRestore[] = [];
    const validTabs: Array<{ tab: SavedTab; url: string }> = [];

    for (const tab of pinnedFirstTabs) {
      const check = validateSafeUrl(tab.url);
      if (!check.valid) {
        failedTabs.push({
          tabId: tab.id,
          title: tab.title,
          url: tab.url,
          reason: check.reason || 'Invalid or unsafe URL'
        });
      } else {
        validTabs.push({ tab, url: check.normalizedUrl });
      }
    }

    if (validTabs.length === 0) {
      return {
        workspaceId: workspace.id,
        workspaceName: workspace.name,
        status: 'failed',
        openedCount: 0,
        skippedDuplicateCount: 0,
        failedTabs,
        message: 'None of the saved URLs in this selection could be restored.'
      };
    }

    if (!isChromeExtensionContext()) {
      let openedCount = 0;
      for (const item of validTabs) {
        const win = window.open(item.url, '_blank', 'noopener,noreferrer');
        if (win) {
          openedCount += 1;
        } else {
          failedTabs.push({
            tabId: item.tab.id,
            title: item.tab.title,
            url: item.url,
            reason: 'Browser popup blocker prevented opening additional tabs in web preview.'
          });
        }
      }
      return buildResult(workspace, openedCount, 0, failedTabs);
    }

    let tabsToOpen = validTabs;
    let skippedDuplicateCount = 0;
    if (options.skipAlreadyOpenTabs) {
      const openTabs = await chrome.tabs.query({});
      const openUrlSet = new Set(
        openTabs
          .map((t) => t.url || t.pendingUrl)
          .filter((u): u is string => Boolean(u))
          .map(normalizeUrlForComparison)
      );

      tabsToOpen = [];
      for (const item of validTabs) {
        if (openUrlSet.has(normalizeUrlForComparison(item.url))) {
          skippedDuplicateCount += 1;
        } else {
          tabsToOpen.push(item);
        }
      }

      if (tabsToOpen.length === 0) {
        return {
          workspaceId: workspace.id,
          workspaceName: workspace.name,
          status: failedTabs.length > 0 ? 'partial' : 'success',
          openedCount: 0,
          skippedDuplicateCount,
          failedTabs,
          message:
            skippedDuplicateCount > 0
              ? `All ${skippedDuplicateCount} saved tabs are already open in your browser.`
              : 'No tabs needed to be opened.'
        };
      }
    }

    let targetWindowId: number | undefined;
    let openedCount = 0;
    let startIdx = 0;
    const openedTabsByThread = new Map<string, number[]>();

    const trackCreatedTabId = (savedTab: SavedTab, createdTabId?: number) => {
      if (typeof createdTabId !== 'number' || savedTab.pinned) return;
      const key = savedTab.threadId || '__main__';
      const arr = openedTabsByThread.get(key) ?? [];
      arr.push(createdTabId);
      openedTabsByThread.set(key, arr);
    };

    if (options.mode === 'new-window') {
      const first = tabsToOpen[0];
      try {
        const createdWindow = await chrome.windows.create({
          url: first.url,
          focused: true
        });
        targetWindowId = createdWindow?.id;
        if (targetWindowId !== undefined) {
          openedCount += 1;
          startIdx = 1;
          const createdFirstTabId = createdWindow?.tabs?.[0]?.id;
          if (first.tab.pinned && createdFirstTabId !== undefined) {
            await chrome.tabs.update(createdFirstTabId, { pinned: true }).catch(() => {});
          }
          trackCreatedTabId(first.tab, createdFirstTabId);
        }
      } catch (err) {
        failedTabs.push({
          tabId: first.tab.id,
          title: first.tab.title,
          url: first.url,
          reason: err instanceof Error ? err.message : 'Could not create new browser window.'
        });
        startIdx = 1;
      }
    } else {
      const focusedWindow = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null);
      targetWindowId = focusedWindow?.id;
    }

    for (let i = startIdx; i < tabsToOpen.length; i++) {
      const item = tabsToOpen[i];
      if (i > startIdx && i % 5 === 0 && tabsToOpen.length > 10) {
        await new Promise((r) => setTimeout(r, 35));
      }

      try {
        if (options.mode === 'new-window' && targetWindowId === undefined) {
          const fallbackWin = await chrome.windows.create({ url: item.url, focused: true });
          targetWindowId = fallbackWin?.id;
          const firstId = fallbackWin?.tabs?.[0]?.id;
          if (item.tab.pinned && firstId !== undefined) {
            await chrome.tabs.update(firstId, { pinned: true }).catch(() => {});
          }
          trackCreatedTabId(item.tab, firstId);
          openedCount += 1;
          continue;
        }

        const created = await chrome.tabs.create({
          windowId: targetWindowId,
          url: item.url,
          pinned: item.tab.pinned,
          active: i === 0 && options.mode === 'current-window'
        });
        trackCreatedTabId(item.tab, created?.id);
        openedCount += 1;
      } catch (err) {
        failedTabs.push({
          tabId: item.tab.id,
          title: item.tab.title,
          url: item.url,
          reason: err instanceof Error ? err.message : 'Failed to open tab.'
        });
      }
    }

    if (options.applyChromeTabGroups && targetWindowId !== undefined && chrome.tabs.group) {
      for (const [threadKey, tabIds] of openedTabsByThread.entries()) {
        if (tabIds.length === 0) continue;
        try {
          const groupId = await chrome.tabs.group({
            tabIds: tabIds as [number, ...number[]],
            createProperties: { windowId: targetWindowId }
          });
          const threadName =
            threadKey === '__main__'
              ? workspace.name
              : workspace.threads?.find((th) => th.id === threadKey)?.name ?? workspace.name;
          if (chrome.tabGroups?.update) {
            await chrome.tabGroups
              .update(groupId, { title: threadName.slice(0, 40), color: 'green' })
              .catch(() => {});
          }
        } catch {
          // Non-fatal
        }
      }
    }

    return buildResult(workspace, openedCount, skippedDuplicateCount, failedTabs, targetWindowId);
  } finally {
    activeRestores.delete(workspace.id);
  }
}

function buildResult(
  workspace: Workspace,
  openedCount: number,
  skippedDuplicateCount: number,
  failedTabs: FailedTabRestore[],
  targetWindowId?: number
): RestoreResult {
  if (openedCount === 0 && failedTabs.length > 0) {
    return {
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      status: 'failed',
      openedCount,
      skippedDuplicateCount,
      failedTabs,
      targetWindowId,
      message: `Could not restore "${workspace.name}". ${failedTabs.length} tab(s) failed.`
    };
  }

  if (failedTabs.length > 0) {
    return {
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      status: 'partial',
      openedCount,
      skippedDuplicateCount,
      failedTabs,
      targetWindowId,
      message: `Opened ${openedCount} tab${openedCount === 1 ? '' : 's'}, but ${failedTabs.length} saved URL${failedTabs.length === 1 ? '' : 's'} could not be restored.`
    };
  }

  const skippedSuffix =
    skippedDuplicateCount > 0
      ? ` (${skippedDuplicateCount} already open skipped)`
      : '';

  return {
    workspaceId: workspace.id,
    workspaceName: workspace.name,
    status: 'success',
    openedCount,
    skippedDuplicateCount,
    failedTabs: [],
    targetWindowId,
    message: `Resumed ${openedCount} tab${openedCount === 1 ? '' : 's'}${skippedSuffix}. Other windows untouched.`
  };
}

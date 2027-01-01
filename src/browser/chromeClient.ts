import { BrowserRuntimeMode, LiveTab } from '../app/types';
import {
  extractDomain,
  isInternalBrowserUrl,
  isSafeFaviconUrl,
  normalizeUrlForComparison
} from '../utils/url';
import { getSimulatedPreviewTabs } from './demoData';

export class PermissionDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermissionDeniedError';
  }
}

const previewParkedUrls = new Set<string>();

export function reopenPreviewParkedTabs(urls: string[]): number {
  if (isChromeExtensionContext()) return 0;
  let restored = 0;
  for (const url of urls) {
    if (url && previewParkedUrls.delete(normalizeUrlForComparison(url))) {
      restored += 1;
    }
  }
  return restored;
}

export function syncPreviewParkedOperations(
  parkOperations: Array<{ status: string; tabs: Array<{ url: string }> }>
): void {
  if (isChromeExtensionContext()) return;
  previewParkedUrls.clear();
  for (const op of parkOperations) {
    if (op.status !== 'committed') continue;
    for (const t of op.tabs) {
      if (t.url) {
        previewParkedUrls.add(normalizeUrlForComparison(t.url));
      }
    }
  }
}

export interface QueryCurrentTabsOptions {
  includeIncognito?: boolean;
  includeContextSurface?: boolean;
}

export function isChromeExtensionContext(): boolean {
  return (
    typeof chrome !== 'undefined' &&
    Boolean(chrome.runtime?.id) &&
    Boolean(chrome.tabs)
  );
}

export function getRuntimeMode(): BrowserRuntimeMode {
  return isChromeExtensionContext() ? 'extension' : 'preview';
}

export async function checkTabsPermission(): Promise<boolean> {
  if (!isChromeExtensionContext()) {
    return true;
  }
  if (!chrome.permissions?.contains) {
    return true;
  }
  try {
    return await chrome.permissions.contains({ permissions: ['tabs'] });
  } catch {
    return false;
  }
}

export async function requestTabsPermission(): Promise<boolean> {
  if (!isChromeExtensionContext()) {
    return true;
  }
  if (!chrome.permissions?.request) {
    return checkTabsPermission();
  }
  try {
    return await chrome.permissions.request({ permissions: ['tabs'] });
  } catch {
    return false;
  }
}

export async function checkIncognitoAccess(): Promise<boolean | null> {
  if (!isChromeExtensionContext()) return null;
  if (!chrome.extension?.isAllowedIncognitoAccess) return null;
  try {
    return await new Promise<boolean>((resolve) => {
      chrome.extension.isAllowedIncognitoAccess((allowed) => resolve(Boolean(allowed)));
    });
  } catch {
    return null;
  }
}

export function describeRestrictedTab(url: string): { isRestricted: boolean; reason?: string } {
  if (!url) {
    return { isRestricted: true, reason: 'Tab has no accessible URL yet.' };
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'chrome:' || parsed.protocol === 'edge:') {
      return { isRestricted: true, reason: 'Browser internal page cannot be inspected or reopened.' };
    }
    if (parsed.protocol === 'chrome-extension:' || parsed.protocol === 'devtools:') {
      return { isRestricted: true, reason: 'Extension or developer tools page is protected by Chrome.' };
    }
    if (parsed.protocol === 'about:') {
      return { isRestricted: true, reason: 'Blank/internal browser page.' };
    }
    if (parsed.protocol === 'file:') {
      return { isRestricted: true, reason: 'Local file URL requires explicit Chrome file-access opt-in.' };
    }
    return { isRestricted: false };
  } catch {
    return { isRestricted: true, reason: 'URL could not be parsed.' };
  }
}

export function mapChromeTabToLiveTab(
  tab: chrome.tabs.Tab,
  windowIndex: number,
  isFocusedWindow: boolean,
  excludedDomains: string[] = [],
  tabGroupMeta?: Map<number, { title?: string; color?: string }>,
  options: QueryCurrentTabsOptions = {}
): LiveTab | null {
  if (tab.incognito && !options.includeIncognito) {
    return null;
  }

  const url = tab.url || tab.pendingUrl || '';
  if (!url) return null;

  if (isChromeExtensionContext() && !options.includeContextSurface) {
    const selfPrefix = chrome.runtime.getURL('');
    if (url.startsWith(selfPrefix)) return null;
  }

  const restricted = describeRestrictedTab(url);
  const internal = isInternalBrowserUrl(url);
  const domain = extractDomain(url);
  const excludedSet = new Set(excludedDomains.map((d) => d.toLowerCase().replace(/^www\./, '')));
  const groupId = typeof tab.groupId === 'number' && tab.groupId >= 0 ? tab.groupId : undefined;
  const groupInfo = groupId !== undefined ? tabGroupMeta?.get(groupId) : undefined;

  const now = Date.now();
  return {
    chromeTabId: tab.id,
    openerTabId: tab.openerTabId,
    windowId: tab.windowId ?? 0,
    windowIndex,
    isFocusedWindow,
    title: (tab.title || '').trim() || domain || url,
    url,
    domain,
    faviconUrl: isSafeFaviconUrl(tab.favIconUrl) ? tab.favIconUrl : undefined,
    position: tab.index,
    pinned: Boolean(tab.pinned),
    active: Boolean(tab.active),
    incognito: Boolean(tab.incognito),
    nativeGroupId: groupId,
    nativeGroupTitle: groupInfo?.title,
    nativeGroupColor: groupInfo?.color,
    isDuplicate: false,
    duplicateOfCount: 1,
    isInternal: internal,
    isRestricted: restricted.isRestricted,
    restrictedReason: restricted.reason,
    isExcluded: excludedSet.has(domain.toLowerCase()),
    firstSeenAt: now,
    lastActivatedAt: tab.active ? now : undefined,
    lastUpdatedAt: now
  };
}

export function annotateLiveTabDuplicates(tabs: LiveTab[], excludedDomains: string[] = []): LiveTab[] {
  const excludedSet = new Set(excludedDomains.map((d) => d.toLowerCase().replace(/^www\./, '')));
  const counts = new Map<string, number>();

  for (const item of tabs) {
    if (item.isRestricted || item.isInternal) continue;
    const key = normalizeUrlForComparison(item.url);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return tabs.map((item) => {
    const key = normalizeUrlForComparison(item.url);
    const dupCount = item.isRestricted || item.isInternal ? 1 : (counts.get(key) ?? 1);
    return {
      ...item,
      isDuplicate: dupCount > 1,
      duplicateOfCount: dupCount,
      isExcluded: excludedSet.has(item.domain.toLowerCase())
    };
  });
}

/**
 * Reads open tabs across all normal Chrome windows (or explicitly labeled simulated tabs outside Chrome).
 */
export async function queryCurrentTabs(
  excludedDomains: string[] = [],
  options: QueryCurrentTabsOptions = {}
): Promise<{
  mode: BrowserRuntimeMode;
  tabs: LiveTab[];
}> {
  if (!isChromeExtensionContext()) {
    const simulated = getSimulatedPreviewTabs(excludedDomains).filter(
      (t) => !previewParkedUrls.has(normalizeUrlForComparison(t.url))
    );
    return {
      mode: 'preview',
      tabs: simulated
    };
  }

  const permitted = await checkTabsPermission();
  if (!permitted) {
    throw new PermissionDeniedError(
      'Context needs permission to read open tab titles and URLs. Grant tab access to view your live browser tabs.'
    );
  }

  const incognitoAllowed = options.includeIncognito ? await checkIncognitoAccess() : false;
  const effectiveIncludeIncognito = Boolean(options.includeIncognito && incognitoAllowed !== false);

  const windows = await chrome.windows.getAll({ populate: true, windowTypes: ['normal'] });
  const lastFocused = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null);
  const focusedId = lastFocused?.id;

  const tabGroupMeta = new Map<number, { title?: string; color?: string }>();
  if (chrome.tabGroups?.query) {
    try {
      const groups = await chrome.tabGroups.query({});
      for (const g of groups) {
        tabGroupMeta.set(g.id, { title: g.title, color: g.color });
      }
    } catch {
      // Optional permission not available; skip labels safely
    }
  }

  const sortedWindows = [...windows].sort((a, b) => {
    if (a.id === focusedId) return -1;
    if (b.id === focusedId) return 1;
    return (a.id ?? 0) - (b.id ?? 0);
  });

  const rawList: LiveTab[] = [];

  sortedWindows.forEach((win, wIdx) => {
    const winTabs = [...(win.tabs ?? [])].sort((a, b) => a.index - b.index);
    const isFocused = win.id === focusedId || win.focused === true;
    for (const tab of winTabs) {
      const mapped = mapChromeTabToLiveTab(
        tab,
        wIdx + 1,
        isFocused,
        excludedDomains,
        tabGroupMeta,
        { ...options, includeIncognito: effectiveIncludeIncognito }
      );
      if (mapped) rawList.push(mapped);
    }
  });

  return {
    mode: 'extension',
    tabs: annotateLiveTabDuplicates(rawList, excludedDomains)
  };
}

/**
 * Explicitly applies a Context group to Chrome's native Tab Groups ONLY when user requests it.
 */
export async function applyGroupToChromeTabs(
  groupName: string,
  tabs: LiveTab[]
): Promise<{ ok: boolean; groupedCount: number; reason?: string }> {
  if (!isChromeExtensionContext()) {
    return {
      ok: false,
      groupedCount: 0,
      reason: 'Native Chrome Tab Groups can only be modified when running as an installed Chrome extension.'
    };
  }

  if (chrome.permissions?.contains && chrome.permissions?.request) {
    const hasTabGroups = await chrome.permissions
      .contains({ permissions: ['tabGroups'] })
      .catch(() => false);
    if (!hasTabGroups) {
      const granted = await chrome.permissions
        .request({ permissions: ['tabGroups'] })
        .catch(() => false);
      if (!granted) {
        return {
          ok: false,
          groupedCount: 0,
          reason: 'Tab Groups permission was declined. Native Chrome tabs were left untouched.'
        };
      }
    }
  }

  if (!chrome.tabs.group) {
    return {
      ok: false,
      groupedCount: 0,
      reason: 'This browser version does not expose chrome.tabs.group.'
    };
  }

  const byWindow = new Map<number, number[]>();
  for (const t of tabs) {
    if (typeof t.chromeTabId !== 'number' || t.isRestricted) continue;
    const list = byWindow.get(t.windowId) ?? [];
    list.push(t.chromeTabId);
    byWindow.set(t.windowId, list);
  }

  let groupedCount = 0;
  for (const [windowId, tabIds] of byWindow.entries()) {
    if (tabIds.length === 0) continue;
    try {
      const groupId = await chrome.tabs.group({
        tabIds: tabIds as [number, ...number[]],
        createProperties: { windowId }
      });
      groupedCount += tabIds.length;
      if (chrome.tabGroups?.update) {
        await chrome.tabGroups
          .update(groupId, {
            title: groupName.slice(0, 40),
            color: 'green'
          })
          .catch(() => {});
      }
    } catch (err) {
      return {
        ok: groupedCount > 0,
        groupedCount,
        reason: err instanceof Error ? err.message : 'Failed to apply Chrome tab group.'
      };
    }
  }

  return { ok: groupedCount > 0, groupedCount };
}

export async function focusLiveChromeTab(chromeTabId: number, windowId?: number): Promise<boolean> {
  if (!isChromeExtensionContext()) return false;
  try {
    await chrome.tabs.update(chromeTabId, { active: true });
    if (typeof windowId === 'number') {
      await chrome.windows.update(windowId, { focused: true });
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Closes ONLY explicitly saved live Chrome tabs when the user intentionally requests "Park Task".
 * Never closes restricted tabs or Context's own extension tab.
 */
export async function closeSpecificLiveTabs(tabs: LiveTab[]): Promise<number> {
  if (!isChromeExtensionContext()) {
    let closed = 0;
    for (const t of tabs) {
      if (!t.isRestricted && !t.isInternal && t.url) {
        previewParkedUrls.add(normalizeUrlForComparison(t.url));
        closed += 1;
      }
    }
    return closed;
  }
  const ids = tabs
    .filter((t) => !t.isRestricted && !t.isInternal && typeof t.chromeTabId === 'number')
    .map((t) => t.chromeTabId as number);
  if (ids.length === 0) return 0;
  try {
    await chrome.tabs.remove(ids);
    return ids.length;
  } catch {
    let closed = 0;
    for (const id of ids) {
      try {
        await chrome.tabs.remove(id);
        closed += 1;
      } catch {
        // Tab may have already closed cleanly
      }
    }
    return closed;
  }
}

export async function openSidePanelForActiveWindow(): Promise<boolean> {
  if (!isChromeExtensionContext()) return false;
  const sidePanelApi = (chrome as unknown as {
    sidePanel?: { open?: (opts: { windowId: number }) => Promise<void> };
  }).sidePanel;
  if (!sidePanelApi?.open) return false;
  try {
    const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
    if (typeof win?.id === 'number') {
      await sidePanelApi.open({ windowId: win.id });
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export async function openFullWorkspaceApp(query = ''): Promise<void> {
  if (!isChromeExtensionContext()) return;
  const targetUrl = chrome.runtime.getURL(`index.html${query}`);
  const existing = await chrome.tabs.query({ url: `${chrome.runtime.getURL('index.html')}*` });
  if (existing.length > 0 && existing[0].id !== undefined) {
    await chrome.tabs.update(existing[0].id, { active: true, url: targetUrl });
    if (existing[0].windowId !== undefined) {
      await chrome.windows.update(existing[0].windowId, { focused: true });
    }
    return;
  }
  await chrome.tabs.create({ url: targetUrl });
}

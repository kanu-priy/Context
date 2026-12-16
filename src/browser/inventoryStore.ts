import { LiveTab } from '../app/types';
import {
  annotateLiveTabDuplicates,
  isChromeExtensionContext,
  mapChromeTabToLiveTab,
  QueryCurrentTabsOptions
} from './chromeClient';

/**
 * Incremental live tab inventory keyed by session chromeTabId.
 * Avoids full-browser re-queries on every tab navigation, move, or activation event,
 * handles duplicate/stale events safely, and reconciles cleanly after startup/wake.
 */
export class LiveTabInventory {
  private byTabId = new Map<number, LiveTab>();
  private windowOrder = new Map<number, number>();
  private focusedWindowId: number | undefined;
  private excludedDomains: string[] = [];
  private options: QueryCurrentTabsOptions = {};

  setExcludedDomains(domains: string[]) {
    this.excludedDomains = domains;
  }

  setOptions(options: QueryCurrentTabsOptions) {
    this.options = options;
  }

  reconcile(tabs: LiveTab[], excludedDomains?: string[], options?: QueryCurrentTabsOptions): LiveTab[] {
    if (excludedDomains) {
      this.excludedDomains = excludedDomains;
    }
    if (options) {
      this.options = options;
    }
    this.byTabId.clear();
    this.windowOrder.clear();
    this.focusedWindowId = undefined;

    for (const tab of tabs) {
      if (tab.incognito && !this.options.includeIncognito) continue;
      if (tab.isFocusedWindow) {
        this.focusedWindowId = tab.windowId;
      }
      if (!this.windowOrder.has(tab.windowId)) {
        this.windowOrder.set(tab.windowId, tab.windowIndex);
      }
      if (typeof tab.chromeTabId === 'number') {
        const prev = this.byTabId.get(tab.chromeTabId);
        this.byTabId.set(tab.chromeTabId, {
          ...tab,
          firstSeenAt: prev?.firstSeenAt ?? tab.firstSeenAt ?? Date.now(),
          lastActivatedAt: tab.lastActivatedAt ?? prev?.lastActivatedAt
        });
      }
    }
    return this.getSnapshot();
  }

  upsertChromeTab(chromeTab: chrome.tabs.Tab): LiveTab[] | null {
    if (typeof chromeTab.id !== 'number') return null;
    if (chromeTab.incognito && !this.options.includeIncognito) {
      if (this.byTabId.has(chromeTab.id)) {
        this.byTabId.delete(chromeTab.id);
        return this.getSnapshot();
      }
      return null;
    }

    const windowId = chromeTab.windowId ?? 0;

    if (isChromeExtensionContext() && !this.options.includeContextSurface) {
      const selfPrefix = chrome.runtime.getURL('');
      const url = chromeTab.url || chromeTab.pendingUrl || '';
      if (url.startsWith(selfPrefix)) {
        this.byTabId.delete(chromeTab.id);
        return this.getSnapshot();
      }
    }

    if (!this.windowOrder.has(windowId)) {
      this.windowOrder.set(windowId, this.windowOrder.size + 1);
    }

    const windowIndex = this.windowOrder.get(windowId) ?? 1;
    const isFocused = windowId === this.focusedWindowId;
    const mapped = mapChromeTabToLiveTab(
      chromeTab,
      windowIndex,
      isFocused,
      this.excludedDomains,
      undefined,
      this.options
    );
    if (!mapped) return null;

    const existing = this.byTabId.get(chromeTab.id);
    if (
      existing &&
      existing.url === mapped.url &&
      existing.title === mapped.title &&
      existing.position === mapped.position &&
      existing.pinned === mapped.pinned &&
      existing.active === mapped.active &&
      existing.windowId === mapped.windowId &&
      existing.nativeGroupId === mapped.nativeGroupId
    ) {
      return null;
    }

    this.byTabId.set(chromeTab.id, {
      ...mapped,
      firstSeenAt: existing?.firstSeenAt ?? mapped.firstSeenAt ?? Date.now(),
      lastActivatedAt: mapped.active
        ? Date.now()
        : existing?.lastActivatedAt ?? mapped.lastActivatedAt
    });
    return this.getSnapshot();
  }

  applyMoved(tabId: number, windowId: number, toIndex: number): LiveTab[] | null {
    const existing = this.byTabId.get(tabId);
    if (!existing || existing.windowId !== windowId) return null;
    this.byTabId.set(tabId, { ...existing, position: toIndex });
    return this.getSnapshot();
  }

  applyActivated(tabId: number, windowId: number): LiveTab[] | null {
    let changed = false;
    const now = Date.now();
    for (const [id, tab] of this.byTabId.entries()) {
      if (tab.windowId !== windowId) continue;
      const shouldBeActive = id === tabId;
      if (tab.active !== shouldBeActive) {
        this.byTabId.set(id, {
          ...tab,
          active: shouldBeActive,
          lastActivatedAt: shouldBeActive ? now : tab.lastActivatedAt
        });
        changed = true;
      }
    }
    return changed ? this.getSnapshot() : null;
  }

  applyWindowFocus(windowId: number): LiveTab[] | null {
    if (windowId < 0 || this.focusedWindowId === windowId) return null;
    this.focusedWindowId = windowId;
    for (const [id, tab] of this.byTabId.entries()) {
      this.byTabId.set(id, { ...tab, isFocusedWindow: tab.windowId === windowId });
    }
    return this.getSnapshot();
  }

  removeTab(tabId: number): LiveTab[] | null {
    if (!this.byTabId.has(tabId)) return null;
    this.byTabId.delete(tabId);
    return this.getSnapshot();
  }

  removeWindow(windowId: number): LiveTab[] | null {
    let removed = false;
    for (const [id, tab] of this.byTabId.entries()) {
      if (tab.windowId === windowId) {
        this.byTabId.delete(id);
        removed = true;
      }
    }
    this.windowOrder.delete(windowId);
    return removed ? this.getSnapshot() : null;
  }

  getSnapshot(): LiveTab[] {
    const sorted = [...this.byTabId.values()].sort((a, b) => {
      if (a.isFocusedWindow !== b.isFocusedWindow) return a.isFocusedWindow ? -1 : 1;
      if (a.windowIndex !== b.windowIndex) return a.windowIndex - b.windowIndex;
      return a.position - b.position;
    });
    return annotateLiveTabDuplicates(sorted, this.excludedDomains);
  }
}
